---
title: Métricas y QA
tags:
  - lotus
  - dashboard
  - qa
revisado: 2026-12-04
---

# Métricas y QA

Para la demo, **T** representa todos los movimientos del rango, **R** las recibidas aprobadas y **E** las enviadas aprobadas. Pendientes, fallidas y reembolsos aparecen en la tabla y cuentan para el denominador de aprobación.

| Componente | Contrato de la spec |
|---|---|
| Ingresos y Enviado | Suma de R y suma de E, respectivamente. |
| Neto simulado | Ingresos menos Enviado, con signo. |
| Ticket promedio | Ingresos / cantidad de R, o 0. |
| Aprobación | 100 × (cantidad de R + cantidad de E) / cantidad de T, o 0. |
| Área | Suma de R por intervalo. La suma de puntos iguala a Ingresos. |
| Donut | Importe y conteo de R y E agrupados por método. |
| Barras | Ingresos, Enviado y Neto sobre el mismo corte. |
| Tabla | Todas las direcciones y estados, del más reciente al más antiguo. Búsqueda y paginación solo cambian la tabla. |

A-06 propone un solo reloj para toda la vista, intervalos móviles de 24 horas, 7, 30 y 365 días, inicio inclusivo y fin exclusivo. Los datos usan instantes ISO y la presentación y agregación deben usar `America/Bogota`. El área agrupa por bloques de 2 horas en Día, fecha en Semana y Mes, y mes calendario en Año. Los buckets parciales cuentan.

## Diferencias observadas en el código

- `filterByRange` resta días en la zona horaria del navegador y aplica solo el límite inicial. El área recibe `txs` completo desde la página. `groupForChart` vuelve a consultar la hora y usa etiquetas locales como claves.
- La vista Mes precalcula un bucket cada dos días y solo devuelve esos buckets. Año usa el mes sin año como clave y Día agrupa por hora del reloj local.
- `summarize` conserva el signo del neto, pero el dato mostrado en barras pasa por `Math.max(0, …)`.

## Aceptación pendiente de Sprint 4

| Caso | Qué comprobar |
|---|---|
| QA-01 | Demo en navegador limpio, errores de login, alta duplicada, dos cuentas, recarga y cierre de sesión móvil. |
| QA-02 | Recibidas PSE $120.000 y $60.000, enviada Tarjeta $40.000, todas aprobadas. Más tres movimientos pendientes, fallidos o reembolsados. Esperado en COP: ingresos y área $180.000, enviado $40.000, neto $140.000, ticket $90.000, donut $220.000, aprobación 50,0 % y 6 filas. |
| QA-03 | Cuatro límites por intervalo con reloj fijo, cruce de medianoche en Bogotá, fechas consecutivas en Mes y cambio de año. |
| QA-04 | 13 filas producen páginas de 12 y 1. Buscar o cambiar rango reinicia la página. Rango vacío en ceros y caso de neto negativo visible. |
| QA-05 | Almacenamiento dañado o inaccesible y sesión huérfana. Preservar el dataset válido y evitar sesiones a medias. |
| QA-06 | Recorrido con teclado y 360 px, contraste, nombres accesibles, controles táctiles de 44 px y p95 inferior a 500 ms en 20 cambios de rango con 3.000 registros. |

La aceptación completa con datos y criterios vive en `docs/SPEC.md`. Las cuotas, comisiones y saldos propuestos se explican en [[Suscripciones con Mercado Pago]].
