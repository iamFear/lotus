---
title: Suscripciones con Mercado Pago
tags:
  - lotus
  - pagos
  - propuesta
revisado: 2026-12-04
---

# Suscripciones con Mercado Pago

> [!warning] Documento histórico
> El 4 de diciembre se decidió usar **Wompi sandbox** en lugar de Mercado Pago. Las secciones de entidades, saldo y reversos pueden reutilizarse, pero el circuito de plan y checkout alojado ya no aplica. Ver [[Guardado de tarjetas con Wompi]]. Siguen vigentes: Next.js, una sola cuenta receptora y cuentas nuevas vacías.

> [!info] Alcance del documento
> Diseño del 27 de noviembre, todavía rotulado como borrador para aprobación. Los endpoints, estados externos y campos de API son candidatos del diseño y esperan validación en sandbox.

## Circuito propuesto

1. El comercio autenticado configura concepto, monto por cuota en COP, frecuencia en días o meses y número de cuotas o recurrencia indefinida. El servidor crea el plan en Mercado Pago y guarda su ID, URL de checkout y slug.
2. El comercio comparte `/p/<slug>`. El pagador ve quién le cobra, cuánto, con qué frecuencia, el total si aplica y cómo cancelar. El checkout alojado maneja la tarjeta.
3. El servidor recibe eventos en `POST /api/webhooks/mercadopago`, verifica autenticidad y ambiente, registra el evento y consulta el recurso en la API. La pantalla de retorno informa el siguiente estado al usuario. El servidor confirma el cobro con el recurso consultado.
4. La cuota reconocida aparece para el comercio correspondiente y actualiza su saldo una sola vez. Un administrador registra una transferencia realizada afuera de Lotus y el saldo baja.
5. Pausar o archivar debe impedir nuevas altas y mantener las suscripciones existentes, según el borrador. Validar el comportamiento del enlace directo del proveedor.

La propuesta elige el enfoque de plan y checkout alojado. La primera prueba de integración debe verificar si el pagador puede completar el alta sin cuenta de Mercado Pago. El borrador contempla buscar una alternativa con suscripción sin plan si el enlace exige login. También queda por validar cómo recuperar un procesamiento interrumpido después de confirmar recepción del webhook.

## Entidades y reglas

| Entidad | Para qué sirve |
|---|---|
| `profiles` | Rol comercio/admin, comisión configurable y datos de transferencia. |
| `plans` | Pertenencia, estado, condiciones, slug y referencia externa. Cambiar monto, frecuencia o cuotas requiere un plan nuevo. |
| `subscriptions` | Alta del pagador, estado y referencia única externa. |
| `charges` | Una fila por cuota, con importes, estado e identificadores externos. |
| `balance_adjustments` | Un ajuste negativo por cuota revertida por reembolso o contracargo. |
| `payouts` | Transferencia registrada por un administrador con monto, fecha y referencia bancaria. |
| `webhook_events` | Recepción, estado de procesamiento, reintentos y trazabilidad. |

- **Neto por cuota** = bruto − comisión del procesador − comisión Lotus − IVA propuesto sobre la comisión Lotus. Registrar la comisión real del procesador y congelar el cálculo de Lotus al reconocer la cuota.
- **Saldo** = suma del neto de cuotas que alguna vez se aprobaron + ajustes − transferencias registradas. Un reembolso de una cuota ya pagada puede dejar un saldo negativo. Un pago manual por encima del saldo se rechaza. El borrador prevé que Lotus conserve su comisión en reversos.
- **Ejemplo del PDF.** Sobre $1.000.000 COP, con comisión ilustrativa del procesador de $35.000 y comisión Lotus de $30.800 más $5.852 de IVA, el neto ilustrativo es $928.348 por cuota. Los importes del ejemplo provienen de supuestos de la propuesta.
- **Definición pendiente.** La revisión del borrador define «Neto» del dashboard como ingresos menos comisiones MP y Lotus. El modelo de cuotas sí descuenta el IVA de Lotus. Acordar la fórmula y las etiquetas antes de reconciliar dashboard, saldo y vista previa.

## Prueba de aceptación

Con tres cuotas mensuales de $1.000.000 COP en test, validar total de $3.000.000, alta, cuota única ante reintentos y concurrencia, rechazo de eventos inválidos, aislamiento entre comercios, transferencia administrativa y reverso único posterior al pago. Los requisitos candidatos S-01 a S-09 están en el borrador original.

El flujo propuesto recibe fondos en la cuenta de Mercado Pago de Lotus y contempla transferencias manuales. El piloto con dinero real queda sujeto a revisión especializada y aprobación explícita del equipo. Véase [[Hoja de ruta y decisiones]].

> [!warning] Términos de Mercado Pago (revisado 4-dic-2026)
> Los términos de uso de Mercado Pago Colombia solo permiten usar el servicio "en nombre propio y no en representación y/o por cuenta de terceros". Recaudar para varios comercios en una sola cuenta choca con esa cláusula. Alternativa y cálculo en [[Comisión por transacción]].
