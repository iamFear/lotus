---
title: Revisión de código (6 dic 2026)
tags:
  - lotus
  - revision
  - seguridad
revisado: 2026-12-06
---

# Revisión de código · `main` @ `6d34352` con correcciones

Revisión completa de `origin/main` (seguridad, rendimiento, correctitud y mantenibilidad), con correcciones en la rama `claude/code-review-fixes-2026-12-06`. Retoma los pendientes de [[2026-12-05 Revisión de código main]]. Volver a [[Inicio]].

## Resumen

`main` sigue sin problemas críticos: no mueve dinero, RLS y privilegios están bien cerrados y no hay secretos en el código. Corregí los pendientes de la revisión del 5 de diciembre que aún aplicaban a `main`: zona horaria de Bogotá en las fechas, carga limitada a 365 días, migraciones versionadas, datos demo que envejecían y documentación desactualizada sobre el proveedor de pagos.

> [!warning] Relación con el PR #5 (links de suscripción)
> El PR #5 (`claude/project-thread-0l1idj`) corrige varios de estos puntos por su lado. Para no chocar, en las piezas compartidas usé **el mismo contenido** que ese PR: las dos migraciones aplicadas, `format.ts`, `format.test.mts`, `schema.sql` y `tsconfig.json` son idénticos y se fusionan sin conflicto. Una fusión de prueba con el PR #5 da conflictos pequeños solo en `src/lib/transactions.ts`, `docs/SPEC.md`, `docs/TECH-STACK.md` y `.env.example`; el resto (incluidos `SPRINTS.md`, `dashboard/page.tsx` y la bóveda) se fusiona solo. Si el PR #5 entra primero, en `transactions.ts` hay que quedarse con su versión, que ya trae el límite de 365 días.

## Hallazgos

Severidad: 🔴 crítico · 🟠 importante · 🟡 menor · ⚪ informativo.

| # | Archivo | Problema | Sev. | Corregido |
|---|---|---|---|---|
| 1 | `src/lib/format.ts` | `shortDate()` mostraba la hora del navegador, no la de Bogotá; los KPIs sí agrupan en Bogotá. Además creaba un `Intl.*` nuevo en cada celda. | 🟠 | Sí: formatos creados una vez y con `timeZone: "America/Bogota"` (igual que en el PR #5). Prueba en tres zonas horarias. |
| 2 | `src/lib/transactions.ts` | Descargaba todo el historial (hasta 100 peticiones de 1.000 filas) aunque el dashboard solo usa 365 días; con más de 100.000 filas el dashboard quedaba vacío. | 🟠 | Sí: `.gte("occurred_at", hace 366 días)`. |
| 3 | `supabase/` | La base tenía migraciones que el repo no versionaba (solo `schema.sql`). | 🟠 | Sí: `supabase/migrations/` con las dos migraciones del 4 dic, comparadas contra `supabase_migrations.schema_migrations` de la base. `schema.sql` queda marcado como histórico. |
| 4 | `src/lib/demo.ts` | El dataset demo se generaba una vez y no se renovaba: a los pocos días Día y Semana salían vacíos. Además usaba la hora local del navegador. | 🟠 | Sí: si el movimiento más reciente tiene más de 36 h, se regenera (determinista por correo). El seed usa el calendario de Bogotá. Requisito A-05 actualizado y pruebas nuevas. |
| 5 | `docs/SPEC.md`, `docs/SPRINTS.md`, `docs/TECH-STACK.md`, `.env.example`, spec de Mercado Pago | Decían que Wompi era «candidato histórico», que B1 trae datos sintéticos, que las rutas aún usan `demo.ts`, que el build no se había verificado y que el Sprint 5 no había empezado. | 🟠 | Sí: Wompi sandbox como proveedor decidido el 4 dic, cuentas nuevas vacías (B-02), migraciones como fuente del esquema y spec de Mercado Pago marcada como histórica. |
| 6 | Supabase Auth (panel) | La protección contra contraseñas filtradas (HaveIBeenPwned) sigue desactivada según el advisor de seguridad. | 🟠 | No: se activa en el panel. **Pendiente de Daniel.** |
| 7 | `src/app/dashboard/page.tsx` | `export const dynamic = "force-dynamic"` en un componente cliente no tiene efecto. | 🟡 | Sí: eliminado (igual que en el PR #5). |
| 8 | `src/app/dashboard/page.tsx` | La tabla volvía a ordenar todo el rango en cada tecla de la búsqueda. | 🟡 | Sí: los datos ya llegan ordenados; solo se filtra. |
| 9 | Migración `20261204163246` | `sync_profile_email` falla si un usuario queda sin correo (alta por teléfono u OAuth futura), porque `profiles.email` es `not null`. | 🟡 | No: necesita una migración nueva en la base real. Pendiente antes de habilitar otros métodos de alta. |
| 10 | `src/app/login/LoginForm.tsx`, `src/app/page.tsx`, `src/app/layout.tsx` | El texto comercial promete «2.99 % take rate», «T+1 desembolso», links/QR y API como si existieran. La tarifa calculada es 4,49 % + $1.200 (ver [[Comisión por transacción]]). | 🟡 | No: es decisión de producto y copy. Pendiente de Daniel. |
| 11 | `next.config.ts` | No hay Content-Security-Policy (las demás cabeceras de seguridad sí están). | 🟡 | No: una CSP estricta requiere nonces; conviene hacerla antes de cargar el widget de Wompi. |
| 12 | `src/proxy.ts` | `/dashboard` no se protege en el servidor. Hoy RLS protege los datos y la página verifica la sesión, así que no hay fuga. | 🟡 | No: aplicar cuando haya datos servidos desde el servidor (B2). |
| 13 | `package-lock.json` | `npm audit` reporta 1 vulnerabilidad baja en `minimatch` (dependencia de desarrollo de ESLint). Producción: 0. | ⚪ | No: `npm audit fix` toca el lockfile, que también cambia el PR #5. Hacerlo después de fusionarlo. |
| 14 | Base `lotus` | La base ya tiene una tercera migración aplicada (`20261206053413_payment_links_subscriptions`), pero el archivo del PR #5 se llama `20261206120000_…`. El código de `main` sigue funcionando con la base. | ⚪ | No: renombrar el archivo en el PR #5 al número real, o `supabase db push` intentará aplicarla otra vez. |
| 15 | Base `lotus` | El advisor avisa que `get_public_link` es `security definer` ejecutable por `anon`. Es intencional en el diseño del PR #5 (ficha pública del link), pero conviene confirmar que solo devuelve campos públicos. | ⚪ | No: corresponde al PR #5. |
| 16 | `tsconfig.json`, `scripts/tests/` | Las pruebas necesitaban `@ts-expect-error` para importar `.ts`. | ⚪ | Sí: `allowImportingTsExtensions`, igual que en el PR #5. |

Corrección a la revisión anterior: el tope de `integer` en `amount_cop` es de unos 2.147 **millones** de pesos por movimiento, no 2,1 millones. La base ya lo pasó a `bigint` con la migración del PR #5.

## Lo que está bien

- RLS y privilegios: el cliente solo lee sus filas; el perfil se actualiza por columna; las políticas usan `(select auth.uid())`.
- Funciones `security definer` con `search_path = ''` y `execute` revocado.
- Validación en servidor y en Postgres; callback de correo solo PKCE; `safeNextPath` contra redirecciones abiertas; mensajes que no revelan si un correo existe.
- Sin `dangerouslySetInnerHTML`, `eval` ni llaves privilegiadas en el código. `.gitignore` excluye `.env*` y el `workspace.json` de Obsidian.

## Verificación (6 dic 2026, macOS, Node 22)

| Comando | Resultado |
|---|---|
| `npm run lint` | Pasa, sin avisos |
| `npx next typegen && npx tsc --noEmit --incremental false` | Pasa |
| `npm test` | 7 de 7 pruebas pasan, también con `TZ=Asia/Tokyo` y `TZ=America/Los_Angeles` |
| `npm run build` | Compila |
| `npm audit --omit=dev` | 0 vulnerabilidades |
| Migraciones contra la base | Las dos del 4 dic coinciden con `supabase_migrations.schema_migrations` |

No cambié nada en el panel de Supabase, en Vercel ni en la base de producción.

## Pendientes para Daniel

1. Activar la protección contra contraseñas filtradas en Supabase → Authentication → Attack Protection.
2. Definir el texto comercial del login y la landing (tarifa, plazos de desembolso y funciones aún no disponibles).
3. En el PR #5: renombrar la migración al número aplicado (`20261206053413`) y resolver los conflictos con este PR en el orden que prefieras.
4. Antes de abrir otros métodos de alta: migración para que `sync_profile_email` tolere correos nulos.
5. Después de fusionar ambos PR: `npm audit fix` y una CSP con nonces antes de integrar el widget de Wompi.
