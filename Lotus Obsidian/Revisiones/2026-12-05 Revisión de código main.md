---
title: Revisión de código de main (5 dic 2026)
tags:
  - lotus
  - revision
  - seguridad
revisado: 2026-12-05
---

# Revisión de código · `main` @ `6d34352`

Revisión de solo lectura de `origin/main` (merge del PR #4) en un worktree aparte; el árbol de trabajo no se tocó. Volver a [[Inicio]].

## Resumen

La base de B1 (Supabase Auth + RLS) está bien hecha: privilegios mínimos, RLS con `(select auth.uid())`, funciones `security definer` cerradas, ninguna llave privilegiada en el código ni en la historia de git, y validación repetida en servidor y en Postgres. **Todavía no existe código de Wompi** (ni webhook, ni cobros, ni cálculo de comisión), así que esos puntos se evalúan como requisitos para B2. Los problemas reales son de correctitud menor (zona horaria en la tabla, datos demo que envejecen), rendimiento de la carga del dashboard, deriva entre migraciones y `schema.sql`, y documentación que se contradice.

### Verificaciones ejecutadas (resultados reales)

| Comando | Resultado |
|---|---|
| `npm run lint` (`eslint`) | ✅ código de salida 0, sin avisos |
| `npx next typegen && npx tsc --noEmit --incremental false` | ✅ código de salida 0 |
| `npm test` | ✅ 2/2 archivos (`metrics.test.mts`, `validation.test.mts`) |
| `npx next build` | ✅ compila; `/dashboard` sale como **○ estática** (ver S1) |
| `npm audit --omit=dev` | ✅ 0 vulnerabilidades |
| Búsqueda de secretos en `git log -p --all` | ✅ sin llaves (`sb_secret_`, JWT, `prv_`, service role) |
| Supabase advisors (proyecto `lotus`) | ⚠️ seguridad: *Leaked password protection* desactivada. Rendimiento: sin hallazgos |

## Problemas críticos

No hay problemas 🔴 (explotables o con pérdida de dinero) en el código actual, porque aún no se mueve dinero.

| # | Archivo | Línea | Problema | Severidad |
|---|---|---|---|---|
| 1 | `src/lib/format.ts` | 17–23 | `shortDate()` llama a `toLocaleDateString("es-CO", …)` **sin `timeZone: "America/Bogota"`**: la tabla muestra la hora del navegador. Un usuario fuera de Colombia (o un servidor en UTC) ve fechas distintas a las de los KPIs, que sí agrupan en Bogotá (`metrics.ts:9`). Incumple la regla de CLAUDE.md. | 🟠 |
| 2 | `src/lib/transactions.ts` | 23–52 | Descarga **todo el historial** del usuario al navegador, en hasta 100 peticiones secuenciales de 1.000 filas, aunque el rango máximo del dashboard es 365 días (`metrics.ts:7`). Con volumen real es lento y pesado; y con más de 100.000 filas devuelve `txs: []` con error, es decir, el dashboard queda vacío. Falta `.gte("occurred_at", hace365d)` y, a futuro, agregar en SQL (RPC/vista) en vez de en el cliente. | 🟠 |
| 3 | `supabase/schema.sql` | 1–130 | **Deriva de esquema**: la base `lotus` tiene dos migraciones aplicadas (`20261204162640_auth_profiles_transactions_rls`, `20261204163246_profiles_name_checks_and_email_sync`) pero el repo no tiene `supabase/migrations/`; solo un `schema.sql` "idempotente". No hay forma de reconstruir ni revisar en git exactamente lo que corre en producción. | 🟠 |
| 4 | Config. de Supabase Auth (fuera del repo) | — | El advisor de seguridad reporta **protección contra contraseñas filtradas desactivada** (HaveIBeenPwned). Para un producto fintech conviene activarla ([docs](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)); puede requerir plan Pro. | 🟠 |
| 5 | `src/lib/demo.ts` | 124, 144–195 | Los datos de la cuenta demo se generan **una sola vez** hasta "hoy" y se guardan en `localStorage`; `loginLocal` no los regenera. A los pocos días, Día y Semana aparecen vacíos o parciales. Los tests no lo detectan porque generan datos frescos (`metrics.test.mts:8`). Además el seed usa la hora local del navegador (`setHours`), no la de Bogotá. | 🟠 |
| 6 | `docs/SPEC.md` | 24, 25, 90 | La fuente de verdad contradice las decisiones vigentes: dice que "las rutas aún llaman a `demo.ts`" (falso desde B1), que B1 trae "datos sintéticos protegidos por usuario" y B-02 exige "crear dataset sintético" (las cuentas nuevas empiezan **vacías**), y que Wompi es "el candidato histórico" (ya es **el proveedor decidido**). | 🟠 |

## Sugerencias

| # | Archivo | Línea | Sugerencia | Categoría |
|---|---|---|---|---|
| S1 | `src/app/dashboard/page.tsx` | 1–3 | `export const dynamic = "force-dynamic"` en un componente `"use client"` se ignora (el build la marca ○ estática). Quitarla o mover la página a un Server Component que verifique sesión y pase datos. | Mantenibilidad |
| S2 | `src/proxy.ts` | 24–39 | `/dashboard` no se protege en el servidor; hoy basta porque RLS protege los datos y la página verifica con `getUser()`. Cuando haya datos servidos desde el servidor (B2), redirigir a `/login` sin sesión en el proxy o en la página. | Seguridad |
| S3 | `supabase/schema.sql` | 35–47 | Antes de B2: agregar a `transactions` columnas `source` (`demo`/`wompi`), `provider_tx_id` con **índice único** (idempotencia del webhook), `reference` única por comercio, y valorar `bigint` para `amount_cop` (`integer` tope ≈ 2.147 M COP). | Correctitud / B2 |
| S4 | — (no existe) | — | Requisitos para el webhook `POST /api/webhooks/wompi`: verificar `signature.checksum` (SHA-256 de las propiedades indicadas + `timestamp` + `WOMPI_EVENTS_SECRET`) con comparación en tiempo constante; recalcular monto, moneda y referencia contra el cobro guardado; upsert idempotente por id de transacción; no retroceder estados terminales; escribir solo con service role desde el servidor. El monto de cada cuota debe salir de la BD, nunca del cliente. | Seguridad / B2 |
| S5 | — (no existe) | — | Cobro recurrente: tomar cada cuota con un bloqueo (`select … for update skip locked` o clave de idempotencia por `suscripción + período`) para que dos ejecuciones del job no cobren dos veces; calcular la comisión (4,49 % + $1.200) con enteros, redondear una sola vez y documentar la regla (hacia arriba o al peso más cercano). | Correctitud / B2 |
| S6 | `src/lib/format.ts` | 1–24 | Crear los `Intl.NumberFormat`/`DateTimeFormat` una vez a nivel de módulo; hoy se instancian en cada celda (cientos por render). | Rendimiento |
| S7 | `src/app/dashboard/page.tsx` | 106–113 | La tabla vuelve a ordenar todo el rango en cada búsqueda; los datos remotos ya llegan ordenados. Ordenar una vez al cargar. | Rendimiento |
| S8 | `src/app/login/LoginForm.tsx` | 43–53 | Anuncia "2.99% take rate objetivo", "T+1 desembolso" y PSE/Nequi/Bre-B: contradice la tarifa conversada (4,49 % + $1.200), los pagos manuales a comercios y el alcance real. Mismo caso en la landing (`src/app/page.tsx`) y `layout.tsx:7`. | Producto / Docs |
| S9 | `docs/SPRINTS.md` | 11, 16 | Sprint 0 dice "verificación de build abierta" (el build pasa) y Sprint 5 dice "Planificado" mientras la línea 63 lo da en curso. | Docs |
| S10 | `docs/TECH-STACK.md` | 3, 27, 36, 39 | Título "Next.js 14", Inngest para webhooks (no decidido), "anon key" (se usa la publicable) y "migrar `demo.ts`" (ya hecho). | Docs |
| S11 | `Lotus Obsidian/Comisión por transacción.md` (en main) | 1–25 | La nota sigue centrada en Mercado Pago (tag `mercado-pago`, cuenta MP de Daniel); la recomendación de Wompi queda como párrafo secundario. `docs/BUSINESS-MODEL.md:6` y `Producto y negocio.md` siguen con 2,99 % + $900. Unificar la tarifa vigente. | Docs |
| S12 | `docs/superpowers/specs/2026-11-27-suscripciones-mercadopago-design.md` | 3 | Marcar el estado como "Histórico, reemplazado por Wompi" en vez de "borrador para aprobación". | Docs |
| S13 | `scripts/tests/` | — | Cobertura baja: no hay tests de `auth/actions.ts`, `auth/callback/route.ts`, `proxy.ts`, la paginación de `transactions.ts` ni de `format.ts`, ni tests SQL de RLS (pgTAP o script con cuentas A/B/anónimo, como el de la evidencia manual). El test de `mods/cache-caliente` no corre con `npm test`. | Tests |
| S14 | `src/lib/demo.ts` | 47–59, 85–126 | El registro/login local completo (hash `shaDemo`, varios usuarios) solo se usa para la cuenta demo. Reducirlo a "abrir demo" quita código muerto y la tentación de reusarlo. | Mantenibilidad |
| S15 | `supabase/schema.sql` | 73–83 | `sync_profile_email` falla si `new.email` es nulo (alta por teléfono u OAuth futuro) porque `profiles.email` es `not null`, y bloquearía el cambio en Auth. Proteger con `coalesce` o un `when (new.email is not null)`. | Correctitud |

## Lo que está bien

- **RLS y privilegios** (`schema.sql:100-130`): `revoke all` y luego `grant` mínimo; el cliente solo puede leer; el `update` de perfil está limitado por columna (no `email` ni `id`); las políticas usan `(select auth.uid())` (eficiente).
- **Funciones `security definer`** con `search_path = ''` y `revoke … from public, anon, authenticated`.
- **Validación en dos capas**: `validation.ts` en el servidor y `check` en Postgres (celular `+573…`, longitudes, caracteres), así que un alta directa por la API de Auth también cumple las reglas.
- **Sin service role en el código**; `.env.example` deja claro qué va al navegador y qué no, y ya nombra `WOMPI_PRIVATE_KEY` y `WOMPI_EVENTS_SECRET` como solo servidor. `.gitignore` excluye `.env*`.
- **Auth bien pensada**: callback solo PKCE (sin `token_hash`), `safeNextPath` contra redirecciones abiertas con buenos casos de prueba, mensajes que no revelan si un correo existe, origen del enlace de confirmación solo desde la configuración en producción, hCaptcha con token que no se recorta.
- **Métricas** puras y probadas (corte inclusivo/exclusivo, neto con signo, buckets en hora de Bogotá, área = KPI).
- **Cabeceras de seguridad** (`next.config.ts:8-21`): HSTS, `nosniff`, `X-Frame-Options`, Referrer y Permissions Policy.
- Lint, tipos, tests, build y `npm audit` limpios.

## Veredicto

**Apto para seguir con B1 y empezar B2**, sin bloqueantes de seguridad. Antes de escribir la integración de Wompi conviene: (1) versionar las migraciones de Supabase en el repo, (2) corregir la zona horaria de la tabla y limitar la carga a 365 días, (3) actualizar `SPEC.md` (B-02, etapas) con las decisiones del 4 de diciembre, y (4) diseñar el esquema de cobros con idempotencia (S3–S5) antes de la primera línea del webhook.
