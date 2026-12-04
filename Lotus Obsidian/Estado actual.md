---
title: Estado actual
tags:
  - lotus
  - estado
revisado: 2026-12-04
---

# Estado actual

| Área | Estado observado |
|---|---|
| Demo local | Landing, registro, login y dashboard. Sesión y movimientos en el almacenamiento del navegador, con cuenta demo y datos sintéticos por cuenta. |
| Dashboard | Cuatro tarjetas de KPIs, área, donut, barras y tabla con búsqueda, cuatro rangos y paginación. Hay diferencias entre la serie de área y el KPI, y la barra recorta netos negativos. |
| Supabase | Proyecto `lotus` creado. Registro, login y logout con Supabase Auth (nombre, apellido, correo, celular), perfiles con RLS y movimientos de solo lectura para el cliente, en la rama `claude/project-thread-2apzhu` (sin push). Ver [[Supabase y entornos]]. Los movimientos del dashboard para cuentas reales todavía no se leen de Postgres (cuentas nuevas vacías). |
| Cobros y suscripciones | Planes, enlace público, checkout, webhooks, saldo y panel administrativo están descritos en el borrador (con Mercado Pago, hoy descartado). El guardado de tarjetas con Wompi está diseñado en [[Guardado de tarjetas con Wompi]]. El árbol local carece de esas rutas e integraciones. |
| Despliegue | Vercel y Supabase Cloud figuran como destino. El código vive en el repositorio privado de GitHub `iamFear/lotus` (rama `main`). Estado de entornos externos sin confirmar. |

## Verificación del 4 de diciembre

| Comprobación | Resultado |
|---|---|
| TypeScript con tipos generados disponibles | Pasa con `./node_modules/.bin/tsc --noEmit --incremental false`. |
| ESLint | Dos errores `react-hooks/set-state-in-effect` en `src/app/dashboard/page.tsx`, líneas 40 y 44. Afectan la carga inicial y el reinicio de página. |
| Build de producción | Pendiente de repetir. La revisión del 24 de noviembre registró que Turbopack se detuvo al intentar abrir un puerto interno para el loader de CSS. |
| Pruebas funcionales del 24 de noviembre | La verificación aislada de `demo.ts` pasó para identidad y persistencia. Dos cuentas de prueba produjeron 2.673 y 2.645 movimientos. Son ejemplos sintéticos, con conteo variable. |
| Recorrido completo y pilotos | Criterios de navegador, accesibilidad, p95, métricas comerciales y resultados de piloto pendientes de confirmar. |

## Defectos que afectan la demostración

- El área se alimenta de todo el dataset y devuelve buckets incompletos en Semana y Mes. El título del gráfico usa el rango filtrado, así que el texto puede coincidir con el KPI aunque la serie difiera.
- Las barras llevan el neto negativo a cero. El KPI conserva el signo.
- El primer intento de login puede crear y activar la cuenta demo incluso con otro correo. El flujo depende de un import asíncrono y una espera fija.
- El sidebar oculta el único botón de salida en móvil. Hay controles que requieren nombres accesibles.
- La landing, el login y los metadatos anuncian capacidades de pago y liquidación que aún figuran como futuras.

Más detalle en [[Arquitectura de la demo]], [[Métricas y QA]] y [[Hoja de ruta y decisiones]].


## Actualización del 4 de diciembre (tarde)

- **Defectos de la demo corregidos:** el área suma exactamente los Ingresos (ventana móvil única, buckets en hora de Bogotá), la barra de Neto muestra valores negativos en rojo, hay botón «Salir» en móvil y `npm run lint` queda sin errores.
- **Dashboard con Supabase:** las cuentas reales leen sus movimientos de Postgres (paginado de 1.000 en 1.000 bajo RLS). Las cuentas nuevas empiezan vacías.
- **Cuenta de testing:** `testing@lotus-test.invalid` con 3.000 movimientos reproducibles (`supabase/seed-test-account.sql`). La contraseña está en `.env.local` (ignorado por git), no en el repositorio. Con ella los KPIs de Día, Semana, Mes y Año coincidieron con las sumas SQL.
- **Pruebas:** `npm test` ejecuta validación de cuentas y reglas de métricas.
