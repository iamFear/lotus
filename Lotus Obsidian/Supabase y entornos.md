---
title: Supabase y entornos
tags:
  - lotus
  - datos
  - arquitectura
revisado: 2026-12-06
---

# Supabase y entornos

## Base disponible

- `getSupabaseBrowser()` prepara un cliente si están presentes `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Los flujos activos siguen usando `demo.ts`.
- `profiles.id` referencia `auth.users.id`. `transactions.user_id` referencia al perfil. El esquema registra montos enteros no negativos, fecha `timestamptz`, método, estado y dirección, con índice por usuario y fecha descendente.
- El SQL activa RLS y declara políticas `FOR ALL` sobre filas propias en ambas tablas. B-03 requiere comprobar permisos efectivos y reservar al servidor las escrituras de movimientos de pago.
- Mapeo inicial de la demo a SQL: `date` → `occurred_at`, `amount` → `amount_cop`, `type` → `direction`.

## Entrega de identidad y persistencia

- **B-01 y B-03.** Configuración explícita de entornos, registro y login reales, sesión comprobada antes de servir datos privados y aislamiento probado con dos cuentas y una sesión anónima.
- **B-02 y B-04.** El plan de noviembre 24 propone aprovisionar perfiles y datasets sintéticos de forma idempotente y reconciliar el dashboard con 3.000 filas. El borrador del 27 propone cuentas de Supabase vacías y conservar todos los datos sintéticos en la demo local. Hay que conciliar la spec antes de definir las migraciones.
- Identidad local, hashes demo y sesiones de `localStorage` quedan en la demo. Las operaciones privilegiadas de la beta corresponden al servidor.
- Vercel y Supabase Cloud son destinos previstos. Faltan confirmación de proyectos, responsables y evidencias de aislamiento y despliegue.
- Para el borrador de suscripciones, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` y `SUPABASE_SERVICE_ROLE_KEY` quedan del lado servidor. La plantilla de entorno actual solo prepara el cliente público de Supabase.

Véase [[Arquitectura de la demo]] para el flujo vigente y [[Suscripciones con Mercado Pago]] para las entidades futuras.

## Login y registro con Supabase Auth (4 dic 2026)

> [!success] Implementado en la rama `claude/project-thread-2apzhu` (sin push ni PR aún)
> Proyecto Supabase **`lotus`** (`us-east-1`, organización Astodev, plan gratis). Para poder crearlo hubo que pausar `qualy-production`, porque el plan gratis permite 2 proyectos activos. Se puede reactivar desde el panel.

- **Datos del usuario.** Registro con nombre, apellido, correo, celular colombiano y negocio opcional. El celular se guarda normalizado (`+573XXXXXXXXX`). La contraseña la maneja solo Supabase Auth (hash bcrypt); Lotus nunca la guarda ni la registra.
- **Dónde se valida.** Servidor (`src/lib/auth/validation.ts`, Server Actions en `src/app/auth/actions.ts`) y también la base (restricciones `check` en `profiles`), porque la API de Auth es pública y alguien puede llamarla sin pasar por la app. Probado: un alta directa sin celular o con celular inválido falla.
- **Perfil.** Lo crea el trigger `on_auth_user_created` desde los metadatos. El cliente no inserta ni borra perfiles. Solo puede leer el suyo y editar nombre, apellido, celular y negocio (privilegio por columna: no puede cambiar `email` ni `id`).
- **Movimientos.** `transactions` es solo lectura para el cliente (B-03). Las escrituras irán desde el servidor con la service role.
- **Sesión.** `src/proxy.ts` refresca la sesión (`getClaims`) y saca de `/login` y `/register` a quien ya tiene sesión. El dashboard valida con `auth.getUser()` y carga el perfil bajo RLS.
- **Confirmación por correo.** Activa (por defecto de Supabase). El enlace llega a `/auth/callback` (PKCE o `token_hash`). El mensaje tras registrarse es el mismo exista o no el correo, para no revelar cuentas.
- **Demo.** La cuenta demo sigue siendo local y solo se activa con el botón «Explorar la demo». Se corrigió el defecto de que cualquier login la activaba. Las cuentas nuevas empiezan vacías.
- **Llaves.** Solo `NEXT_PUBLIC_SUPABASE_URL` y la llave publicable van al navegador. Viven en `.env.local` (ignorado por git); `.env.example` solo trae marcadores. La service role no se usa todavía y, cuando se use, será solo de servidor y sin prefijo `NEXT_PUBLIC_`.

### Verificación (4 dic)

| Comprobación | Resultado |
|---|---|
| Aislamiento A / B / anónimo contra la API real | A y B ven solo lo propio. Anónimo: 401. Insertar, editar y borrar movimientos o perfiles: denegado. Cambiar `email` o `id`: denegado. Asesores de seguridad y rendimiento de Supabase: sin avisos. |
| `npm audit` | 1 crítica (`cross-spawn`) corregida con `npm audit fix`. Ahora 0. |
| Semgrep (reglas p/default, typescript, react, nextjs, secrets, owasp) | 0 hallazgos antes. Después, 1 informativo en `src/proxy.ts` (regla de Koa aplicada a cookies de Next; falso positivo, las opciones de cookie las define `@supabase/ssr`). |
| Escaneo de secretos (patrones en árbol e historial git) | Sin coincidencias antes y después. `.env.local` no está versionado. `gitleaks` no está instalado: es un buen candidato para CI. |
| `tsc`, `eslint`, `next build` | Pasan. Se eliminaron los 2 errores `set-state-in-effect` del dashboard. |

### CAPTCHA (4 dic, tarde)
- Daniel activó **hCaptcha** en Supabase (Auth > Attack Protection). Comprobado contra la API real: sin token, `signInWithPassword` responde `captcha_failed`; con un token falso también lo rechaza, o sea que Supabase sí lo valida en el servidor.
- Consecuencia: sin widget en el formulario nadie puede registrarse ni entrar (la cuenta demo es local y no se afecta). Por eso el login y el registro llevan el widget de hCaptcha (`src/components/CaptchaField.tsx`): escribe el token en un campo oculto `captchaToken`, la Server Action lo pasa como `options.captchaToken` y, si Supabase responde `captcha_failed`, muestra un mensaje genérico. El token es de un solo uso: el widget se reinicia tras cada respuesta del servidor.
- Variable: `NEXT_PUBLIC_HCAPTCHA_SITE_KEY` (llave pública del sitio; el secreto vive solo en Supabase). Sin ella no se dibuja el widget (útil en local con el CAPTCHA apagado).
- En hCaptcha el sitio permite solo `lotus-demo-col.vercel.app`: el panel no deja agregar `localhost`. Consecuencia: en local con este proyecto de Supabase no se puede iniciar sesión real (Auth exige el token y la llave real no funciona en localhost). Para desarrollo local, usar la cuenta demo o probar el login real en el dominio desplegado; la llave real está solo en Vercel (`NEXT_PUBLIC_HCAPTCHA_SITE_KEY`), no en `.env.local`. Con la llave de prueba de hCaptcha (`10000000-ffff-ffff-ffff-000000000001`) el widget se dibuja en local, pero Supabase rechaza esos tokens.
- La llave del sitio es `0954f93a-…` (pública); el secreto está solo en Supabase.
- Cuando se agregue una CSP estricta (antes de Wompi) habrá que permitir `https://js.hcaptcha.com` y `https://*.hcaptcha.com` en `script-src`, `frame-src`, `style-src` y `connect-src`.
- Nota: primero se implementó Turnstile por suposición mía; Daniel había configurado hCaptcha y se cambió.

### Revisión de código (4 dic, revisor Opus)

Corregido: redirección abierta en `/auth/callback` (`next` con tabulador o `/a/..//evil.com`; ahora se valida el origen y se rechazan controles), login CSRF por `token_hash` (el callback solo acepta PKCE `?code=`), URL del enlace de confirmación solo desde `NEXT_PUBLIC_SITE_URL` en producción, nombres con símbolos o dígitos rechazados también por la base, `profiles.email` sincronizado con Auth por trigger, el logout limpia una sesión demo olvidada y el aviso «Modo simulado» solo sale en la demo, y el proxy conserva las cabeceras de no-cache al redirigir. Verificado en la base con un bloque de pruebas que se deshace al terminar.

### Pendiente y decisiones para Daniel

- **Ajustes en el panel de Supabase (Auth) que no se pueden hacer desde el código:** mínimo de contraseña 8 y exigir letras y números, «Confirm email» activo, desactivar proveedores sin uso (teléfono, anónimo), CAPTCHA (Turnstile o hCaptcha) y revisar los límites de intentos. Las llamadas a Auth salen desde el servidor, así que Supabase ve una sola IP: conviene además limitar intentos por IP y por correo en la propia acción (Upstash/KV de Vercel) antes de abrir el registro al público. «Prevent use of leaked passwords» requiere plan Pro.
- **CSP estricta con nonce** antes de B2: la sesión del navegador vive en una cookie no HttpOnly por diseño de `@supabase/ssr`, así que un XSS futuro es el riesgo principal.

- Probar un alta real con tu propio correo y el flujo de confirmación de punta a punta.
- Cuando haya dominio, agregarlo en Auth > URL Configuration (Site URL y Redirect URLs) y definir `NEXT_PUBLIC_SITE_URL`.
- Configurar un SMTP propio: el correo integrado de Supabase está muy limitado y no es para producción.
- Antes de datos reales: valorar plan Pro, copias de seguridad, protección contra contraseñas filtradas (Pro), CAPTCHA y límites de intentos en Auth, y una CSP estricta (hoy hay cabeceras básicas).
- Los nombres, celulares y correos son datos personales: revisar la política de tratamiento de datos (Ley 1581 de 2012) antes de abrir el registro al público.

## Despliegue en Vercel (4 dic 2026)

- **Proyecto:** `lotus` en el equipo ASTODEV, conectado a `iamFear/lotus`. Cada push despliega. La rama `claude/project-thread-2apzhu` tiene su propia URL de vista previa; la producción es `main` (aún sin estos cambios hasta que se fusione el PR).
- **URL:** https://lotus-demo-col.vercel.app. Está protegida con Vercel Authentication (hay que iniciar sesión en Vercel para verla), lo que sirve como candado mientras sea beta.
- **Variables de entorno** (en Vercel, no en el repo): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y `NEXT_PUBLIC_SITE_URL`. Todas son públicas por diseño (URL y llave publicable). No hay ninguna llave secreta en Vercel.
- **Para que el registro por correo funcione en esa URL:** en Supabase > Authentication > URL Configuration, poner como *Site URL* `https://lotus-demo-col.vercel.app` y agregar `https://lotus-demo-col.vercel.app/auth/callback` (y `http://localhost:3000/auth/callback` para local) en *Redirect URLs*. Sin eso Supabase rechaza el enlace de confirmación.
- **Cuenta de testing:** `testing@lotus-test.invalid` (3.000 movimientos). La contraseña está solo en `.env.local` del Mac de Daniel. Para validar sin registrarse, iniciar sesión con ella. Para quitarla: `delete from auth.users where email = 'testing@lotus-test.invalid';`

## Migraciones versionadas y tablas de links (6 dic 2026)

- `supabase/migrations/` es la fuente de verdad: `20261204162640_auth_profiles_transactions_rls.sql` y `20261204163246_profiles_name_checks_and_email_sync.sql` (copias fieles de lo aplicado en la base) y `20261206053413_payment_links_subscriptions.sql` (aplicada a la base real el 6 dic 2026 con autorización de Daniel). `supabase/schema.sql` es solo histórico.
- La nueva migración agrega `payment_links`, `subscriptions`, `charges`, `transactions.source`/`charge_id`/`amount_cop bigint`, la función anónima `get_public_link` y las funciones `lotus_*` solo para `service_role`. Ver [[Capa de pagos]].
- Se prueba en local con Postgres embebido: `npm run test:sql` (roles de Supabase simulados). No sustituye una prueba en la base real.
- Variable nueva de servidor: `SUPABASE_SERVICE_ROLE_KEY` (y `PAYMENT_PROVIDER`). Nunca en el cliente.

