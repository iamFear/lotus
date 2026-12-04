@AGENTS.md

# Lotus

SaaS fintech para negocios colombianos (freelancers exportadores, hoteles boutique, e-commerce) que explica **cuánto recibieron, cuánto enviaron y qué explica su neto** en COP. Propuesta de valor: claridad + software frente a Wompi/Bold, que cobran por transacción sin explicar el neto (comisiones, IVA 19 %, retenciones). Modelo freemium (Starter / Grow / Scale) — ver `docs/BUSINESS-MODEL.md`.

Idioma del producto y de la documentación: **español (es-CO)**. Montos en COP sin decimales, fechas y agrupación en `America/Bogota`.

## Documentación fuente (leer antes de cambiar comportamiento)

- `docs/SPEC.md` — requisitos con IDs (A-01…A-08, B-01…B-07), reglas de métricas y casos QA-01…QA-06. **Es la fuente de verdad.**
- `docs/SPRINTS.md` — plan por sprints, estado actual y definición de terminado.
- `docs/TECH-STACK.md`, `docs/DESIGN-SYSTEM.md`, `docs/BUSINESS-MODEL.md` — contexto (algunas menciones son históricas, p. ej. "Next.js 14").
- `Lotus-Informe-Ejecutivo-para-equipo.pdf` — informe ejecutivo histórico (generado por `scripts/generar_informe.py`).

## Etapas

| Etapa | Estado |
|---|---|
| A · MVP simulado (todo en `localStorage`, datos ficticios) | Implementado con defectos — **Sprint 4 (estabilización) es el siguiente** |
| B1 · Beta con Supabase Auth + Postgres + RLS | Planificado (Sprint 5). Cliente y `supabase/schema.sql` existen pero las rutas aún usan `demo.ts` |
| B2 · Suscripciones y cobro COP con **Wompi sandbox** (fuente de pago por cliente, cobro mensual propio, webhook `POST /api/webhooks/wompi`) | Planificado. Sin código aún. Diseño de tarjetas: `Lotus Obsidian/Guardado de tarjetas con Wompi.md`. El diseño con Mercado Pago (`docs/superpowers/specs/2026-11-27-…`) quedó histórico |
| C · Operación comercial con dinero real | Visión futura; requiere aprobación separada |

## Stack

Next.js 16.4.6 (App Router) · React 19.3 · TypeScript · Tailwind 4.3 (vía `@tailwindcss/turbopack`) · Recharts 3.11 · date-fns · Supabase (`@supabase/ssr`, `@supabase/supabase-js`). Node.js 22+. Deploy previsto: Vercel + Supabase Cloud. Repo privado en GitHub (`iamFear/lotus`, rama `main`).

`next.config.ts` tiene `cacheComponents: false` a propósito (el dashboard usa `new Date()` en cliente).

## Estructura

```
src/app/page.tsx            landing
src/app/login/page.tsx      login (client) — demo: demo@lotus.co / lotus123
src/app/register/page.tsx   registro (client + Suspense para searchParams)
src/app/dashboard/page.tsx  dashboard (client): KPIs, área, donut, barras, tabla con búsqueda/paginación
src/lib/demo.ts             auth local, seed determinista por email (mulberry32), filterByRange, summarize, groupForChart, byMethod
src/lib/format.ts           cop(), num(), pct(), shortDate() en es-CO
src/lib/supabaseClient.ts   getSupabaseBrowser() + isSupabaseConfigured
supabase/schema.sql         profiles + transactions + RLS
```

Claves de `localStorage`: `lotus_users_v1`, `lotus_session_v1`, `lotus_tx_<id>_v1`.
Mapeo demo → Postgres: `date`→`occurred_at`, `amount`→`amount_cop`, `type`→`direction`.

## Comandos

```bash
npm ci
npm run dev                                   # http://localhost:3000
npm run lint
npx --no-install next typegen
npx --no-install tsc --noEmit --incremental false
npm run build
```

## Decisiones vigentes (4 dic 2026)

- **Next.js se queda** como framework de la app (no se migra).
- **Proveedor de pagos: Wompi en sandbox** (decisión revisada el 4 dic; antes se había elegido Mercado Pago, que queda descartado). Wompi no tiene planes de suscripción: Lotus guarda la fuente de pago y cobra cada cuota con una tarea programada.
- **Tarjetas:** Lotus nunca toca el número. El widget de Wompi en modo tokenización genera el token; el servidor crea la fuente de pago y guarda solo su id, marca, últimos 4 y vencimiento. Llaves privadas solo en variables de entorno del servidor. Detalle en la nota del vault.
- **Una sola cuenta receptora** de Wompi: por ahora la de Daniel (dueño del proyecto). Las transferencias a los comercios se registran a mano. Dinero real exige aprobación aparte (etapa C).
- **21st.dev** (MCP y CLI) se usa para el desarrollo de la interfaz.
- **Las cuentas nuevas empiezan vacías**: sin transacciones ni datos sintéticos. Solo la cuenta demo (`demo@lotus.co`) conserva el seed determinista. Esto resuelve la pregunta abierta sobre el dataset sintético para cuentas de Supabase.
- **`Lotus Obsidian/`** es la bóveda de notas del proyecto y se mantiene al día junto con `docs/`.

## Defectos conocidos (objetivo de Sprint 4)

- El gráfico de área no cuadra con el KPI de Ingresos (recibe todas las transacciones; los buckets de Mes omiten fechas). Debe sumar solo recibidas aprobadas — ver A-06.
- Las barras ocultan el Neto negativo.
- `npm run lint` falla con 2 errores `react-hooks/set-state-in-effect` en `src/app/dashboard/page.tsx`.
- El aprovisionamiento de la cuenta demo se dispara en cualquier intento de login y depende de un import asíncrono + espera fija.
- El logout queda oculto en móvil junto con el sidebar; faltan nombres accesibles en varios controles.
- Landing/login anuncian como disponibles funciones futuras (links/QR, API, DIAN…).

## Reglas de trabajo

- Cambios dirigidos por spec: primero actualizar el requisito en `docs/SPEC.md` (manteniendo IDs), luego implementar, luego registrar evidencia en `docs/SPRINTS.md`.
- Métricas (ver SPEC §3): Ingresos = recibidas aprobadas; Enviado = enviadas aprobadas; Neto conserva signo; Aprobación = (R+E)/T. KPIs, gráficos y tabla deben usar el mismo corte temporal (inicio inclusivo, fin exclusivo).
- Design system implementado: blanco + morado (`#7C3AED`, `#5B21B6`, `#4C1D95`), fondo lavanda. El prompt navy/emerald de DESIGN-SYSTEM.md es una variante histórica.
- Nunca poner credenciales privilegiadas de Supabase en el cliente; los movimientos de pago solo se escriben desde el servidor (B-03).
- `daniel-burgoa-cv-pavus.pdf` es un archivo personal ajeno al proyecto.
