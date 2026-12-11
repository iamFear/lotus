# LOTUS — Modelo de negocio

> Lotus cobra por **claridad y software**, no por ser la pasarela. Lotus recauda los cobros de los suscriptores en su cuenta de Mercado Pago, explica el neto de cada cobro y liquida a cada comercio su saldo.

Revisado el 8 dic 2026. Reemplaza el esquema anterior (Starter / Grow / Scale con take rate).

## Modelo activo: planes Gratis, Premium y Pro

| | **Gratis** | **Premium** | **Pro** |
|---|---|---|---|
| Precio mensual | $0 | $29.900 | $79.900 |
| Precio anual (2 meses gratis) | — | $299.000 | $799.000 |
| Links activos | 1 | Ilimitados | Ilimitados |
| Suscriptores activos | Ilimitados | 300 | Ilimitados |
| Comisión de Lotus | 1 % por cobro aprobado | Sin comisión de Lotus | Sin comisión de Lotus |
| Cobrado con Lotus al mes | Hasta $2.000.000 | Hasta $15.000.000 | Hasta $60.000.000 |
| Cuándo se retira el dinero de cada cobro | A 14 días (T+14) | El mismo día (T+0) | El mismo día (T+0) |
| Historial en el dashboard | 3 meses | Completo | Completo |
| Checkout | Con «Cobrado con Lotus» | Logo propio | Logo propio |
| Exportar a CSV y recordatorios por correo | — | Sí | Sí |
| Usuarios del equipo | 1 | 1 | Hasta 5 |
| Varias marcas o sedes | — | — | Sí |
| Soporte | Correo | WhatsApp | WhatsApp prioritario |

Por encima de $60.000.000 al mes: **A medida** (cotización).

Reglas:

1. **Nunca se frenan los cobros a suscriptores que ya existen.** Al llegar a un límite de links o suscriptores, el comercio no puede crear links ni recibir altas nuevas hasta subir de plan o liberar cupo. Se avisa al 80 % y al 100 %.
2. Si pasa el tope de monto cobrado, tiene un mes de gracia antes de que se le pida subir de plan.
3. Retirar el mismo día (T+0) es función de Premium y Pro. En Gratis el dinero de cada cobro se puede retirar a los 14 días. El plazo no cambia la comisión: Lotus guarda el dinero hasta que se cumple.
4. El plan se descuenta del saldo por liquidar o se paga con una suscripción de Mercado Pago.
5. **Comisión de Lotus del plan Gratis (decidida el 11 dic):** 1 % sobre cada cobro aprobado (un solo redondeo al peso, sin fijo; p. ej. $100.000 → $1.000). Es distinta de la de Mercado Pago, se suma a ella y se muestra como línea propia en el neto. Premium, Pro y A medida no pagan ese 1 %; su ingreso es la suscripción del plan. Se calcula con el plan real del comercio, nunca con uno simulado.
6. **Durante la beta en sandbox todo es gratis**, con los límites de Premium. Los planes se muestran para medir intención de compra.
7. Precios finales, sin IVA adicional mientras Lotus no sea responsable de IVA. Las funciones que aún no existen se muestran como «próximamente».

## Modelo alterno (guardado): comisión por cuota

1,5 % + $300 COP por cuota aprobada, facturado al comercio aparte. Gana más con comercios grandes, pero encarece mucho a los pequeños. Como Lotus recauda, se descontaría del saldo antes de liquidar. Está implementado en `src/lib/payments/billing.ts` y se activa cambiando el modelo activo.

## Lo que cuesta la pasarela

Mercado Pago descuenta su comisión en la cuenta de Lotus y Lotus la traslada al comercio sin margen. La cuenta de Lotus recibe el dinero el mismo día, así que todos los cobros pagan la tarifa de Suscripciones de Mercado Pago Colombia del mismo día: 3,294 % + $800 por cobro, más IVA 19 % sobre la comisión, y las retenciones que apliquen (en la fuente e ICA según la ciudad). El monto mínimo por cuota es $1.600. La herramienta de suscripciones es gratis. Lotus muestra la estimación antes de crear el link y la cifra real con cada cobro.

## Por qué gana Lotus

Mercado Pago, Wompi y Bold cobran por transacción pero no explican el neto (comisión, IVA 19 %, retenciones). Lotus dice «de $150.000 te llegan $137.000 y por qué», con links que se comparten por WhatsApp y suscriptores que se autogestionan.

## Futuro (requiere la etapa C)

Payouts, facturación DIAN, FX USD→COP, adelantos y add-on contable quedan fuera hasta operar con dinero real, y exigen aprobación aparte.

## Riesgos

- Términos de la pasarela y tributación: recaudar en una sola cuenta por cuenta de terceros debe resolverse con Mercado Pago (producto de agregador o marketplace) y con asesoría contable antes de operar con dinero real.
- Fraude y contracargos: llegan a la cuenta de Lotus; se descuentan del saldo del comercio afectado y se explican en el dashboard.
- Liquidaciones: en la beta son manuales y simuladas.
- Dependencia de una sola pasarela: el adaptador `PaymentProvider` permite sumar otra.
