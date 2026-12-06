---
title: Capa de pagos
tags:
  - lotus
  - pagos
  - arquitectura
revisado: 2026-12-06
---

# Capa de pagos

Lotus no habla con ninguna pasarela directamente: todo pasa por la interfaz `PaymentProvider` (`src/lib/payments/provider.ts`). Hoy hay un solo proveedor, `mock`, que simula aprobaciones y rechazos sin dinero real ni tarjetas. Integrar la pasarela final (Mercado Pago o Wompi) es **escribir un adaptador y un webhook**; el resto de la app no cambia. Requisitos B-08 a B-15 en `docs/SPEC.md`.

> [!warning] Proveedor final sin cerrar
> El 4 dic se decidió Wompi sandbox (ver [[Hoja de ruta y decisiones]] y [[Guardado de tarjetas con Wompi]]). El encargo del 6 dic menciona Mercado Pago como pasarela final. La capa sirve para ambas; falta que Daniel confirme cuál se implementa primero.

## Piezas

| Archivo | Qué hace |
|---|---|
| `src/lib/payments/provider.ts` | Interfaz `PaymentProvider` (`startSubscription`, `chargeInstallment`, `cancelSubscription`) y tipos de entrada/salida. Marcas `sandbox` y `supportsSimulation`. |
| `src/lib/payments/mock.ts` | Proveedor simulado. Aprueba o rechaza según la elección del checkout o del panel. |
| `src/lib/payments/index.ts` | Registro y `getPaymentProvider()`, elegido con `PAYMENT_PROVIDER` (por defecto `mock`). |
| `src/lib/payments/fees.ts` | Comisión de Lotus 4,49 % + $1.200 con aritmética entera y neto estimado. |
| `src/lib/payments/tokens.ts` | Token privado de gestión del suscriptor (256 bits; solo se guarda el SHA-256). |
| `src/lib/checkout/subscribe.ts` | Alta: lee el link desde la base (nunca confía en el navegador), llama al proveedor y registra con `lotus_start_subscription`; si la base falla, cancela en el proveedor (compensación). |
| `src/lib/checkout/charges.ts` | `chargeNextInstallment` y `cancelSubscriptionById`, que reutilizan el panel y la futura tarea programada. |
| `supabase/migrations/20261206053413_…sql` | Tablas, RLS y funciones solo-servicio `lotus_start_subscription`, `lotus_apply_charge`, `lotus_cancel_subscription`. |

## Cómo implementar el adaptador de Mercado Pago (o Wompi)

1. Crear `src/lib/payments/mercadopago.ts` que exporte un `PaymentProvider` con `id: "mercadopago"`, `sandbox` según el entorno y `supportsSimulation: false`.
2. `startSubscription`: crear la fuente de pago o suscripción en la pasarela **con el token que genera su widget** (Lotus nunca toca el número de tarjeta) y devolver `providerRef` y el resultado del primer cobro.
3. `chargeInstallment`: cobrar la cuota siguiente. Con Wompi lo dispara una tarea programada de Lotus; con planes de Mercado Pago puede llegar por webhook.
4. Registrarlo en `REGISTRY` de `index.ts` y fijar `PAYMENT_PROVIDER` y sus llaves privadas **solo en variables de entorno del servidor**.
5. Crear `src/app/api/webhooks/<proveedor>/route.ts`: validar la firma oficial, leer el cobro real del proveedor, comprobar monto y moneda contra la base y llamar a `lotus_apply_charge`. Esa función ya es idempotente por (proveedor, referencia): un evento repetido no duplica nada.
6. Cambiar `ProviderId` en `provider.ts` si el id es nuevo y añadir pruebas en `scripts/tests/payments.test.mts`.
7. Extender el checkout con el widget del proveedor (tokenización) en `CheckoutForm`; hoy solo ofrece «simular».

## Datos

- `payment_links`: condiciones del link (monto, frecuencia, cuotas, estado). Monto, frecuencia y cuotas son inmutables tras crearlo.
- `subscriptions`: copia de las condiciones aceptadas, hash del token de gestión, fecha de aceptación. Único por (link, correo) mientras esté viva.
- `charges`: una fila por intento. Única por (proveedor, referencia). Solo una aprobada por cuota. Columna generada `net_cop`.
- `transactions`: los cobros aprobados se proyectan aquí con `source = 'mock'` (o `'provider'` para cobros reales) y `charge_id`; el dashboard los marca «prueba».

## Seguridad y límites

- El cliente (rol `authenticated`) no puede escribir suscripciones, cobros ni movimientos. Solo `service_role` ejecuta las funciones `lotus_*` (B-03, B-15). `SUPABASE_SERVICE_ROLE_KEY` es solo del servidor; sin ella el checkout responde que los cobros de prueba no están habilitados.
- Anónimo: solo `get_public_link(slug)`.
- Pendiente: límite de tasa y captcha en `/p/<slug>`, tarea programada de cobros vencidos, QR del link.

## Estado de la migración

`20261206053413_payment_links_subscriptions.sql` se probó con Postgres embebido (`npm run test:sql`) y **se aplicó a la base real el 6 dic 2026** con autorización de Daniel (el archivo lleva el sello de versión que le asignó Supabase). Comprobado en vivo: RLS activo en las tres tablas nuevas, `amount_cop` es `bigint`, las 3.000 filas de la cuenta de testing se conservaron, `anon` y `authenticated` no pueden ejecutar las funciones `lotus_*`, `service_role` sí, y `anon` solo ejecuta `get_public_link` (el aviso del linter sobre esa función es intencional: es la lectura pública del link).
