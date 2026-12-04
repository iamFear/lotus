---
title: Producto y negocio
tags:
  - lotus
  - producto
revisado: 2026-12-04
---

# Producto y negocio

Lotus parte de una pregunta de caja para negocios colombianos: cuánto entró, cuánto salió y qué explica lo que queda. La evolución propuesta convierte esa claridad en parte del flujo de cobro. Un comercio configura su plan recurrente en COP, comparte el enlace y ve cómo cada cuota contribuye a su saldo.

| Segmento | Trabajo que busca resolver |
|---|---|
| Freelancers exportadores | Compartir un enlace de cobro y entender lo que recibirían en COP. El manejo internacional sigue en el backlog. |
| Hoteles boutique y turismo | Identificar pagos de reservas y revisar ingresos y egresos. |
| Comercio electrónico | Identificar cobros por canal y entender deducciones de la liquidación. |

El informe histórico prioriza freelancers y hoteles boutique. La propuesta de suscripciones busca entre 3 y 5 negocios para probar en sandbox. La spec propone otra medida para la demo: al menos 4 de 5 participantes ubican y explican el neto del último mes sin ayuda. Ambos son objetivos de validación.

## Modelo comercial

La hipótesis original combina freemium SaaS y un cargo futuro por transacción. Estos precios, límites y metas vienen de `docs/BUSINESS-MODEL.md` y son referencias de planificación.

| Plan | Hipótesis documentada |
|---|---|
| Starter | $0 COP/mes y 50 transacciones al mes. Comisión futura de 2,99 % + $900 COP por transacción al activar un procesador. |
| Grow | $49.000 COP/mes. La propuesta histórica incluía transacciones ilimitadas, DIAN, suscripciones, API, roles y payouts instantáneos. |
| Scale | 1,2 % más acuerdo comercial. Incluye como hipótesis conciliación multisede, split, SLA y onboarding. |

El modelo también plantea FX, adelantos y un complemento contable. Sus metas de CAC inferior a $120.000 COP, LTV superior a $1.200.000 COP y churn mensual inferior al 4 % son objetivos. El escenario de 1.000 cuentas Grow equivale a $49 millones COP de MRR de suscripción bajo el precio propuesto.

Para suscripciones, el borrador cambia el centro del ingreso hacia una comisión configurable por comercio y por cuota, con 2,99 % + $900 COP como valor inicial ilustrativo. Incluye un desglose de la comisión del procesador y el IVA sobre la comisión de Lotus. La tarifa, el tratamiento fiscal y el flujo de fondos requieren validación antes de un piloto real. Véase [[Suscripciones con Mercado Pago]] y [[Hoja de ruta y decisiones]].
