---
title: Lotus
aliases:
  - Inicio de Lotus
tags:
  - lotus
  - indice
revisado: 2026-12-08
---

# Lotus

Lotus busca que negocios colombianos puedan cobrar y entender cuánto reciben en pesos colombianos. El código disponible es una demo con datos ficticios. La propuesta más reciente pone el foco en **suscripciones y cobros recurrentes con tarjeta**, con un enlace explicativo y un saldo por comercio.

> [!important] Punto de partida
> Ya existe un recorrido local de registro, login y dashboard. La beta con Supabase y la integración de Wompi siguen pendientes. Decisiones del 4 de diciembre: Next.js se queda, el proveedor es Wompi en sandbox (Mercado Pago quedó descartado), una sola cuenta receptora (la de Daniel por ahora) y las cuentas nuevas empiezan vacías. El borrador del 27 de noviembre documenta decisiones de producto y deja abierta la aprobación del equipo.

| Para | Nota |
|---|---|
| Entender qué existe y qué se verificó | [[Estado actual]] |
| Entender el cliente, la propuesta y los números | [[Producto y negocio]] |
| Recorrer las rutas y entender dónde se guardan los datos | [[Arquitectura de la demo]] |
| Trabajar sobre el dashboard y validar sus cifras | [[Métricas y QA]] |
| Diseñar la beta de identidad y persistencia | [[Supabase y entornos]] |
| Ver la capa de pagos, los links de suscripción y cómo enchufar la pasarela real | [[Capa de pagos]] |
| Entender cómo se guardan las tarjetas y se cobra cada cuota (Wompi) | [[Guardado de tarjetas con Wompi]] |
| Ver el diseño anterior con Mercado Pago (histórico) | [[Suscripciones con Mercado Pago]] |
| Decidir cuánto cobra Lotus por cuota | [[Comisión por transacción]] |
| Alinear el siguiente trabajo y decidir qué falta | [[Hoja de ruta y decisiones]] |
| Arrancar en local y volver a los documentos originales | [[Operación local y fuentes]] |
| Saber cómo se reparte el trabajo entre agentes (Haiku lee, Sonnet programa) | [[Reglas para agentes]] |
| Revisar hallazgos de la última revisión de código (main, 6 dic) y sus pendientes | [[2026-12-06 Revisión de código]] |
| Ver la revisión anterior (main, 5 dic) | [[2026-12-05 Revisión de código main]] |

Mantener los requisitos y criterios en `docs/SPEC.md` y la evidencia de entrega en `docs/SPRINTS.md`. Actualizar este mapa cuando cambien el estado o las decisiones.
