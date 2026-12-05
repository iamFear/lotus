---
title: Comisión por transacción
tags:
  - lotus
  - negocio
  - mercado-pago
revisado: 2026-12-04
---

# Comisión por transacción

Cálculo de cuánto debe cobrar Lotus por cada cuota cobrada para que la transacción sea rentable, con el dinero entrando a una sola cuenta de Mercado Pago (la personal de Daniel por ahora) y pagos manuales a los comercios. Ver [[Suscripciones con Mercado Pago]] y [[Producto y negocio]].

> [!warning] Hallazgo del 4-dic: los términos de Mercado Pago Colombia prohíben este flujo
> Términos y condiciones de uso, sección del Servicio de Gestión de Pagos, literal c) "Utilización del servicio por cuenta propia": *"Solamente se permite utilizar los Servicios en nombre propio y no en representación y/o por cuenta de terceros. El Usuario no revenderá los Servicios de Gestión de Pagos a terceros."* Además, los retiros solo van a una cuenta bancaria del mismo titular, y Mercado Pago puede suspender la cuenta o bloquear retiros si detecta uso contrario a los términos. Recaudar las suscripciones de varios comercios en la cuenta personal de Daniel choca con esa cláusula. Ver "Alternativa compatible" más abajo.

> [!important] Recomendación de tarifa (pendiente de aprobación de Daniel)
> **Tarifa única "todo incluido": 4,49 % + $1.200 COP por cuota aprobada**, con Mercado Pago configurado para liberar el dinero **a 14 días**. Lotus absorbe la comisión de Mercado Pago y su IVA. Margen de Lotus de 0,9 % a 3,4 % del ticket en todos los tamaños de 10.000 a 1.000.000 COP.
>
> El valor del borrador (2,99 % + $900) **pierde dinero** si es todo incluido (−0,6 % a −1,2 % del ticket), porque solo Mercado Pago ya cuesta más que eso. Solo es rentable como recargo sobre Mercado Pago. Con liberación a 14 días, en una cuota de $10.000 el comercio paga $1.199 a Lotus y $1.284 a Mercado Pago con IVA, para un total de $2.483 (24,83 %).

> [!success] Decisión de Daniel (4-dic-2026)
> Cada comercio elige entre dos modalidades:
> 1. **Cuenta propia conectada**: el dinero llega directo al comercio, que paga a la pasarela; Lotus cobra aparte **1,5 % + $300 por cuota cobrada** (propuesta, se factura o descuenta mensualmente).
> 2. **Recaudo en la cuenta de Lotus** (hoy la personal de Daniel): tarifa única **4,49 % + $1.200 por cuota**, con la comisión de la pasarela incluida, y pago manual al comercio.
> Los riesgos de la modalidad 2 (términos de la pasarela, DIAN) siguen vigentes; ver abajo.

> [!note] Pasarela para la demo (4-dic-2026)
> Mercado Pago no le dejó a Daniel crear la cuenta. Para tener la demo hoy se recomienda **Wompi** en sandbox: llaves de prueba al registrarse en comercios.wompi.co, API `https://sandbox.wompi.co/v1`, tarjeta de prueba 4242 4242 4242 4242 (aprobada) y 4111 1111 1111 1111 (rechazada). Wompi no tiene planes de suscripción nativos: la recurrencia se hace con **fuentes de pago** (tokenizar la tarjeta una vez y cobrar cada cuota con `payment_source_id` desde un job programado de Lotus), es decir, el enfoque C del borrador. Tarifa publicada 2,65 % + $700 + IVA: con 4,49 % + $1.200 el margen de Lotus sube a $471–$10.732 por cuota (1,1 % a 4,7 %). Wompi no ofrece OAuth: en la modalidad 1 el comercio pegaría sus propias llaves.

## Costos de Mercado Pago Colombia (verificado el 4-dic-2026)

Tarifa publicada para checkout y suscripciones, igual para todos los medios de pago. Se cobra **más IVA del 19 %** sobre la comisión.

| Liberación del dinero | Comisión | Costo real con IVA, ticket $100.000 |
|---|---|---|
| Al instante | 3,29 % + $800 | $4.867 (4,87 %) |
| 7 días | 2,99 % + $800 | $4.510 (4,51 %) |
| 14 días | 2,79 % + $800 | $4.272 (4,27 %) |

Como Lotus paga a los comercios manualmente, conviene la opción de 14 días: es la más barata y el comercio igual espera la transferencia. El fijo de $800 + IVA ($952) hace que los tickets bajos sean caros: en $10.000 Mercado Pago se lleva 12,8 %.

## Supuestos del modelo

- Costo por cuota = comisión MP con IVA + reserva de 0,3 % del ticket para contracargos y saldos negativos que no se recuperen.
- Lotus no cobra IVA sobre su comisión mientras Daniel no sea responsable de IVA, y no puede descontar el IVA que cobra Mercado Pago (por eso es costo).
- GMF (4x1000): Daniel confirmó (4-dic) que su cuenta puede quedar exenta. La exención cubre una sola cuenta por persona y hasta 350 UVT al mes (~$18,3 M); por encima se paga 0,4 % del exceso (columna "peor caso"). Como Mercado Pago solo retira a cuentas del mismo titular, el pago a cada comercio sale de la cuenta bancaria de Daniel: esa es la que conviene marcar exenta.
- Transferencias a comercios por Bre-B: hoy sin costo para personas. Si se usa ACH interbancario, cuesta por transferencia (no por cuota), así que conviene pagar por lote semanal o quincenal.
- Retención en la fuente del 1,5 % en pagos con tarjeta: el Gobierno anunció eliminarla desde el 1-mar-2026 (proyecto de decreto, ene-2026). Además no es costo sino anticipo de renta. Confirmar que Mercado Pago no la practica.
- Costos fijos: $0 por ahora (Daniel, 4-dic: la demo es gratuita). No hay punto de equilibrio que cubrir; cada cuota aprobada ya deja margen.

## Escenarios por ticket (liberación a 14 días)

| Ticket | Costo MP con IVA | Reserva 0,3 % | Lotus cobra 4,49 % + $1.200 | Margen Lotus | Margen peor caso con GMF |
|---|---|---|---|---|---|
| $10.000 | $1.284 | $30 | $1.649 | $335 (3,35 %) | $302 |
| $20.000 | $1.616 | $60 | $2.098 | $422 (2,11 %) | $350 |
| $50.000 | $2.612 | $150 | $3.445 | $683 (1,37 %) | $497 |
| $100.000 | $4.272 | $300 | $5.690 | $1.118 (1,12 %) | $741 |
| $300.000 | $10.912 | $900 | $14.670 | $2.858 (0,95 %) | $1.716 |
| $1.000.000 | $34.153 | $3.000 | $46.100 | $8.947 (0,89 %) | $5.131 |

Con liberación **al instante** la misma tarifa deja solo 0,3 % a 0,5 % en tickets altos y se vuelve negativa con GMF desde $300.000. Si se ofrece pago rápido al comercio, debe costar aparte.

Otras tarifas evaluadas (margen con ticket $100.000 a 14 días): 3,99 % + $900 → $318 (0,32 %), negativo con GMF; 4,49 % + $900 → $818; 4,99 % + $1.500 → $1.918.

**Piso de rentabilidad** sin costos fijos: el costo por cuota es 3,62 % + $952 (MP a 14 días con IVA + reserva). Cualquier tarifa por encima deja margen. Opción más agresiva: 3,99 % + $1.200 deja $285 a $3.947 por cuota (0,39 % a 2,85 %), pero queda casi en cero si se superan los ~$18,3 M mensuales exentos de 4x1000.

## Comparación de mercado (tarifas publicadas, antes de IVA)

Bold 2,99 % + $900 (tarjeta), Wompi 2,65 % + $700, ePayco 2,64 % a 3,29 % + ~$700, Mercado Pago directo 2,79 % a 3,29 % + $800. Lotus a 4,49 % + $1.200 queda ~1,5 puntos por encima: se justifica por plan recurrente sin código, página explicativa y desglose del neto. Si el mercado lo rechaza, el piso rentable es ~4,29 % + $1.000.

## Alternativa: traslado de la comisión de Mercado Pago

Lo que dice hoy el borrador: el comercio paga la comisión real de MP más la de Lotus. Con Lotus en 1,5 % + $500, Lotus gana $1.700 en un ticket de $100.000, pero el comercio paga 6,27 % en total (19 % en un ticket de $10.000). Es más rentable para Lotus pero más difícil de vender y de explicar. Se recomienda la tarifa única.

## Alternativa compatible: cada comercio cobra en su propia cuenta

Cada comercio conecta su cuenta de Mercado Pago a Lotus por OAuth y Lotus crea los planes de suscripción con el token del comercio (los términos para desarrolladores permiten actuar en nombre de otra persona con su autorización, cláusula 17.1). El dinero llega directo al comercio, Mercado Pago le cobra su comisión y Lotus cobra solo su tarifa de servicio aparte (factura mensual o cobro recurrente al comercio). Ventajas: sin custodia de dinero ajeno, sin choque con los términos, sin volumen ajeno ante la DIAN y probablemente fuera de la figura de agregador. Costo: Lotus ya no descuenta su comisión del saldo, así que corre riesgo de cartera, y el comercio necesita cuenta de Mercado Pago. Con este modelo la tarifa de Lotus sería solo el margen (por ejemplo 1,5 % + $300 por cuota cobrada), porque el comercio paga a Mercado Pago directamente. Hay que verificar en test que el split de pagos (marketplace_fee) no aplica a suscripciones.

## Riesgos y decisiones abiertas para Daniel

1. **DIAN y cuenta personal.** Mercado Pago y los bancos reportan movimientos a la DIAN (información exógena), así que todo el volumen de los comercios aparece a nombre de Daniel. Consecuencias si no se documenta: (a) la DIAN puede presumir que esas consignaciones son ingreso propio y gravarlas en renta; (b) consignaciones de más de 1.400 UVT al año (~$73,3 M con UVT 2026 de $52.374) obligan a declarar renta; (c) si el ingreso bruto se toma como propio y supera 3.500 UVT (~$183 M), Daniel pasaría a ser responsable de IVA. Mitigación: tratarlo como **ingresos recibidos para terceros** (no son ingreso propio; solo la comisión de Lotus lo es), con contrato de mandato con cada comercio, soporte de cada cobro y de cada transferencia, y saldo por pagar a 31 de diciembre declarado como pasivo con documentos de fecha cierta. El modelo de datos (charges + payouts) ya sirve como soporte. Revisar con contador antes del primer cobro real.
2. **Términos de Mercado Pago.** Prohíben usar el servicio por cuenta de terceros (ver aviso arriba). Riesgo: suspensión de la cuenta o bloqueo de retiros con dinero de comercios dentro.
3. **Regulación** de agregador o recaudador (ya anotado como requisito S-09).
4. Confirmar en test el campo `fee_details` para ver la comisión real cobrada en suscripciones.

## Fuentes

- [Mercado Pago Colombia · Checkout](https://www.mercadopago.com.co/herramientas-para-vender/check-out) y [Suscripciones](https://www.mercadopago.com.co/herramientas-para-vender/suscripciones)
- [Comparativa de pasarelas en Colombia 2026 (Dardo Studio)](https://dardo.studio/es/blog/pasarelas-de-pago-colombia/)
- [Eliminación de retención del 1,5 % en tarjetas (La República)](https://www.larepublica.co/finanzas/gobierno-eliminara-retencion-de-1-5-a-pagos-con-tarjeta-y-desisten-de-gravar-a-bre-b-4312966), [El Espectador](https://www.elespectador.com/economia/finanzas-personales/gobierno-elimina-retencion-en-la-fuente-para-pagos-con-tarjetas-desde-marzo-de-2026/)
- [GMF 4x1000 en 2026](https://dian.com.co/4x1000-colombia-2026-gravamen-movimientos-financieros/)
- [Términos y condiciones de uso de Mercado Pago Colombia](https://www.mercadopago.com.co/ayuda/terminos-y-condiciones_299) y [para desarrolladores](https://www.mercadopago.com.co/developers/es/docs/resources/legal/terms-and-conditions)
- [Wompi · fuentes de pago](https://docs.wompi.co/en/docs/colombia/fuentes-de-pago/) y [datos de prueba](https://docs.wompi.co/en/docs/colombia/datos-de-prueba-en-sandbox/)
- [Ingresos recibidos para terceros (Gerencie)](https://www.gerencie.com/ingresos-recibidos-para-terceros-como-declararlos.html)
- Modelo calculado el 4-dic-2026; recalcular si cambian las tarifas.
