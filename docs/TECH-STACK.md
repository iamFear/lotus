# LOTUS — Tech Stack & Arquitectura

## Decisión: Next.js 16 + Supabase + Vercel (híbrido Astryx)
- **Frontend:** Next.js 16 (App Router) + React 19 + TypeScript + Tailwind v4. Una sola app para landing + auth + dashboard.
- **Auth:** Supabase Auth email/password (prod) + fallback local `localStorage` (demo actual). RLS por `user_id`.
- **DB:** Postgres (Supabase). Tablas `profiles`, `transactions`. Índices por `(user_id, occurred_at)`.
- **Gráficos:** Recharts (Area/Pie/Bar) solo en cliente.
- **Deploy:** Vercel (front) + Supabase Cloud (back). Sin Docker en MVP.

## Estructura
```
src/app/page.tsx            → landing
src/app/login/page.tsx      → login (client)
src/app/register/page.tsx   → registro (client + Suspense searchParams)
src/app/dashboard/page.tsx  → dashboard (client, filtros + gráficos + tabla)
src/lib/demo.ts             → auth local + seed + agregaciones
src/lib/format.ts           → COP, fechas es-CO
src/lib/supabaseClient.ts   → getSupabaseBrowser() + flag isSupabaseConfigured
supabase/migrations/        → tablas + RLS prod (schema.sql es histórico)
.env.example                → plantilla keys
scripts/generar_informe.py  → genera PDF ejecutivo
docs/                       → SPEC, SPRINTS, STACK, DESIGN, BUSINESS
```

## Por etapa
- **A MVP simulado:** todo local, $0 costo, sin compliance.
- **B Beta:** + Wompi sandbox (decidido el 4 dic 2026; webhook en una Route Handler de Next). Cola de eventos y facturación DIAN sin decidir.
- **C Producción:** NestJS + Redis + adquirencia propia + PCI-DSS L1 + SARLAFT. Solo con tracción.

## Decisiones clave
1. `cacheComponents: false` en `next.config.ts` — Next 16 prerenderiza y falla con `new Date()` en cliente; desactivarlo evita el error sin mover todo a Suspense.
2. Seed determinista por email — cada cuenta ve un negocio distinto pero estable entre recargas.
3. Sin SSR para dashboard — todo cómputo en `useMemo` cliente para que filtros sean <500ms.

## Cómo conectar Supabase real (5 min)
1. Crea proyecto en supabase.com → copia URL + llave publicable (`sb_publishable_…`).
2. `cp .env.example .env.local` y pega valores.
3. Aplica en orden los archivos de `supabase/migrations/` (SQL Editor o `supabase db push`). `supabase/schema.sql` es solo referencia histórica.
4. El dashboard ya lee de Postgres para cuentas reales; `demo.ts` queda solo para la cuenta demo local.
