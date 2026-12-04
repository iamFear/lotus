---
title: Hoja de ruta y decisiones
tags:
  - lotus
  - roadmap
revisado: 2026-12-04
---

# Hoja de ruta y decisiones

Los documentos del 24 de noviembre plantean Sprint 4 (estabilizar la demo), Sprint 5 (Supabase) y Sprint 6 (cobro COP en sandbox; Wompi era el candidato, ya descartado). El borrador del 27 de noviembre recoge la elección de Mercado Pago para suscripciones y propone empezar por Supabase, seguir con planes y webhooks, luego saldos y transferencias, y retomar después el Sprint 4 original. Falta constancia de aprobación del equipo y que esos cambios pasen a la spec y al plan de sprints.

| Hito | Evidencia para cerrar |
|---|---|
| Alinear alcance | Aprobar o ajustar el borrador, incorporar S-01 a S-09 en la spec, resolver B-02 y fijar cuándo cerrar la demo. |
| Identidad y datos | Mismo comercio en dos navegadores, sesión comprobada, aislamiento con dos cuentas y anónimo, permisos de escritura verificados. |
| Plan y suscripción en test | Tres cuotas mensuales de ejemplo, enlace público, verificación de checkout, alta y primera cuota visible para el comercio correcto. |
| Saldo y operación interna | Cálculo conciliable, reversos, reintentos, permisos y registro de transferencia por un administrador. |
| Estabilizar demo | Validar QA-01 a QA-06, lint, TypeScript, build y recorrido móvil. La posición de este hito sigue abierta. |
| Pilotos | Reclutar 3–5 negocios para pruebas. Definir quién gestiona cuenta de proveedor, soporte y transferencias. Producción exige aprobación separada. |

## Decisiones confirmadas (4 de diciembre de 2026)

Daniel confirmó estas decisiones. Prevalecen sobre lo que digan los documentos del 24 y 27 de noviembre.

- **Next.js se queda.** No se migra el framework de la app.
- **Mercado Pago, no Wompi.** Las suscripciones y cobros de prueba van con Mercado Pago. Wompi queda descartado como candidato.
- **Una sola cuenta receptora.** Por ahora todos los cobros entran a la cuenta personal de Daniel en Mercado Pago, no a una cuenta empresarial de Lotus. Cambiarla antes de dinero real es una decisión pendiente.
- **Las cuentas nuevas empiezan vacías.** Sin movimientos ni datos sintéticos. Solo la cuenta demo conserva el seed determinista. Esto cierra la pregunta abierta sobre el dataset sintético.
- **Repositorio privado en GitHub** (`iamFear/lotus`, rama `main`) como fuente del código y de estas notas.

## Decisiones registradas en el borrador

- El producto se concentra en cobros recurrentes con tarjeta mediante un enlace explicativo y checkout alojado.
- Mercado Pago es el proveedor elegido en la propuesta. La cuenta receptora es, por ahora, la personal de Daniel (ver decisiones confirmadas), con transferencias manuales registradas desde un panel interno.
- Los reversos descuentan el neto de la cuota, incluso si el comercio recibió el pago. El saldo puede compensarse con cuotas posteriores.

## Decisiones abiertas

- **Producto y desarrollo.** Confirmar el orden de entregas, los responsables y el entorno compartido. Acordar rangos y buckets de Bogotá. Dataset sintético: resuelto, las cuentas nuevas empiezan vacías.
- **Integración.** Validar checkout sin cuenta, eventos, estados, límites, referencias y desglose de comisiones con respuestas de prueba. Acordar el mecanismo de recuperación y reproceso de eventos.
- **Negocio.** Validar comisiones, tratamiento del IVA y fórmula visible de neto. Asignar responsable de la cuenta de proveedor y frecuencia operativa de transferencias.
- **Salida a producción.** Revisar el modelo de recaudo y transferencias, confirmar el alcance y obtener aprobación explícita antes de procesar fondos reales.

El backlog histórico incluye conciliación, más canales, QR o API comercial, USD/FX, DIAN y automatización de payouts. El borrador de suscripciones sitúa esas extensiones después del circuito de prueba. Consulta [[Estado actual]], [[Supabase y entornos]] y [[Suscripciones con Mercado Pago]].
