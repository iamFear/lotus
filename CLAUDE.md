@AGENTS.md

# Lotus

SaaS fintech para negocios colombianos (freelancers exportadores, hoteles boutique, e-commerce) que explica **cuánto recibieron, cuánto enviaron y qué explica su neto** en COP. Propuesta de valor: claridad + software frente a Wompi/Bold, que cobran por transacción sin explicar el neto (comisiones, IVA 19 %, retenciones). Modelo: planes Gratis / Premium $29.900 / Pro $79.900 con límites de uso, con la comisión por cuota guardada como alterno — ver `docs/BUSINESS-MODEL.md`.

Idioma del producto y de la documentación: **español (es-CO)**. Montos en COP sin decimales, fechas y agrupación en `America/Bogota`.

## Documentación fuente (leer antes de cambiar comportamiento)

- `docs/SPEC.md` — requisitos con IDs (A-01…A-08, B-01…B-07), reglas de métricas y casos QA-01…QA-06. **Es la fuente de verdad.**
- `docs/SPRINTS.md` — plan por sprints, estado actual y definición de terminado.
- `docs/TECH-STACK.md`, `docs/DESIGN-SYSTEM.md`, `docs/BUSINESS-MODEL.md` — contexto (algunas menciones son históricas, p. ej. "Next.js 14").
- `Lotus-Informe-Ejecutivo-para-equipo.pdf` — informe ejecutivo histórico (generado por `scripts/generar_informe.py`).

## Etapas

| Etapa | Estado |
|---|---|
| A · MVP simulado (todo en `localStorage`, datos ficticios) | Implementado; defectos de Sprint 4 corregidos en la rama de Supabase |
| B1 · Beta con Supabase Auth + Postgres + RLS | En curso: proyecto `lotus` creado, registro/login (nombre, apellido, correo, celular) y dashboard leyendo de Postgres, probado con cuenta de testing. Demo local aparte (botón explícito) |
| B2 · Suscripciones y cobro COP con **Mercado Pago sandbox** (8 dic: el dueño del proyecto ya tiene cuenta; Wompi en pausa) | Sprint 6 en el vault, con aprobación por entrega (MP-00 a MP-07). Aprobadas el 8 dic: MP-00 (recaudo central en una sola cuenta de Mercado Pago, la de Lotus) MP-06a y MP-06b (planes). El diseño con Mercado Pago (`docs/superpowers/specs/2026-11-27-…`) quedó histórico |
| C · Operación comercial con dinero real | Visión futura; requiere aprobación separada |

## Stack

Next.js 16.4.6 (App Router) · React 19.3 · TypeScript · Tailwind 4.3 (vía `@tailwindcss/turbopack`) · Recharts 3.11 · date-fns · Supabase (`@supabase/ssr`, `@supabase/supabase-js`). Node.js 22+. Deploy previsto: Vercel + Supabase Cloud. Repo **público** en GitHub (`iamFear/lotus`, rama `main`): ver «Qué no se publica».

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
supabase/migrations/        esquema versionado (perfiles, movimientos, links, suscripciones, cobros) + RLS; schema.sql es histórico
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
- **Proveedor de pagos: Mercado Pago en sandbox** (8 dic: el dueño del proyecto ya tiene cuenta; Wompi, elegido el 4 dic porque no había cuenta de Mercado Pago, queda en pausa). El modelo de fondos quedó decidido en MP-00 (ver abajo).
- **Tarjetas:** Lotus nunca toca el número. El componente seguro de la pasarela tokeniza la tarjeta y el servidor solo recibe un token de un solo uso. Llaves privadas solo en variables de entorno del servidor. Detalle en la nota del vault.
- **Modelo de fondos (MP-00, 8 dic):** una sola cuenta de Mercado Pago, la de Lotus, recauda todos los cobros; no hay OAuth ni cuentas de comercios. Lotus lleva el saldo de cada comercio y lo liquida (manual en la beta). Dinero real exige aprobación aparte (etapa C) y resolver antes términos de la pasarela y tributación.
- **Precios (MP-06b, 8 dic):** planes Gratis / Premium / Pro con límites de uso y plazo de retiro T+X (Gratis solo a 14 días); comisión por cuota (1,5 % + $300) guardada como alterno en `src/lib/payments/billing.ts`. Gratis durante la beta.
- **21st.dev** (MCP y CLI) se usa para el desarrollo de la interfaz.
- **Las cuentas nuevas empiezan vacías**: sin transacciones ni datos sintéticos. Solo la cuenta demo (`demo@lotus.co`) conserva el seed determinista. Esto resuelve la pregunta abierta sobre el dataset sintético para cuentas de Supabase.
- **La bóveda de Obsidian** es la de notas del proyecto y se mantiene al día junto con `docs/`. Vive **fuera del repo**, en `~/Documents/Lotus-privado/Lotus Obsidian/`, y no se versiona (`Lotus Obsidian/` sigue en `.gitignore` por si alguien la copia dentro). Ahí están el sprint en curso y sus aprobaciones (`Sprint 6 Mercado Pago/`).

## Defectos conocidos

- Links, suscriptores y `/s/<token>` en móvil no se han recorrido con una cuenta real (hCaptcha bloquea el login real en local).
- (Corregidos el 8 dic, A-09: landing/login anunciaban funciones futuras; controles sin nombre accesible o menores de 44 px en móvil.)
- (Corregidos el 4 dic en la rama de Supabase: área vs KPI, neto negativo, logout en móvil, lint, activación indebida de la cuenta demo.)

## Reglas de trabajo

- Cambios dirigidos por spec: primero actualizar el requisito en `docs/SPEC.md` (manteniendo IDs), luego implementar, luego registrar evidencia en `docs/SPRINTS.md`.
- Métricas (ver SPEC §3): Ingresos = recibidas aprobadas; Enviado = enviadas aprobadas; Neto conserva signo; Aprobación = (R+E)/T. KPIs, gráficos y tabla deben usar el mismo corte temporal (inicio inclusivo, fin exclusivo).
- Design system implementado: blanco + morado (`#7C3AED`, `#5B21B6`, `#4C1D95`), fondo lavanda. El prompt navy/emerald de DESIGN-SYSTEM.md es una variante histórica.
- Nunca poner credenciales privilegiadas de Supabase en el cliente; los movimientos de pago solo se escriben desde el servidor (B-03).

## Qué no se publica

El repositorio es público. No se suben a git:

- La bóveda `Lotus Obsidian/` ni informes internos (finanzas, comisiones, cuentas receptoras, situación tributaria, pendientes de seguridad, revisiones de código).
- Datos personales del equipo: nombres, rutas locales, cuentas bancarias o de pasarelas, documentos personales.
- Llaves, contraseñas, tokens, URLs de paneles o identificadores de proyectos de Supabase, Vercel o Wompi.

`docs/` contiene solo especificación de producto. Lo interno va a la bóveda local.

## Delegación de agentes (obligatoria)

### Haiku para lectura en fuerza bruta

Toda tarea de **leer o extraer mucha información de forma repetitiva** se delega a un subagente con `model: "haiku"`: recorrer correos, chats, paneles (Supabase, Vercel, Wompi) o páginas uno por uno; scraping de listados o documentación; copiar datos a CSV o tablas; revisar en bloque muchos archivos para encontrar o clasificar información.

El modelo principal (Opus/Sonnet) solo: (1) planifica la extracción y fija el esquema exacto de salida (p. ej. columnas del CSV) y la ruta del archivo; (2) lanza el o los subagentes Haiku con esas instrucciones; (3) revisa una muestra y hace el análisis, las conclusiones y las recomendaciones.

Reglas del subagente Haiku: solo lee; nunca envía mensajes, hace clic en enviar, borra, archiva ni cambia nada en ninguna app o panel; no copia secretos (llaves, contraseñas, tokens) a ningún archivo; los datos crudos con nombres, correos o teléfonos van fuera del repo o en una carpeta ignorada por git; informa cuántos elementos procesó y cuáles no pudo leer.

### Sonnet en esfuerzo medio para programar

Toda tarea de programación se delega a un subagente con `model: "sonnet"` y `effort: "medium"`: escribir o modificar código, componentes, páginas, estilos, migraciones SQL y configuración; corregir errores de compilación o bugs; refactorizar, crear scripts y escribir pruebas.

El modelo principal solo:

1. Revisa el vault, `docs/SPEC.md` y el código para definir qué cambiar y por qué: IDs de requisito, rutas, archivos y criterio de terminado.
2. Lanza el subagente Sonnet con instrucciones concretas, las reglas de este archivo y de `AGENTS.md` (leer `node_modules/next/dist/docs/` antes de tocar Next.js), y la indicación de correr `npm run lint`, `npx --no-install tsc --noEmit --incremental false`, `npm test` y `npm run build`.
3. Revisa el diff y el resultado, lo verifica en el navegador cuando es visual, actualiza `docs/SPRINTS.md` y el vault, e informa al dueño del proyecto.

El subagente no hace commit ni push, no aplica migraciones a la base real ni toca paneles externos, salvo que el dueño del proyecto lo pida.
