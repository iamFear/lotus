---
title: Arquitectura de la demo
tags:
  - lotus
  - arquitectura
revisado: 2026-12-04
---

# Arquitectura de la demo

Next.js 16.4.6 con App Router, React 19.3.0, TypeScript, Tailwind 4.3.3 con loader de Turbopack y Recharts 3.11.0 según el manifiesto y lockfile. El proyecto incluye `date-fns`, `@supabase/ssr` y `@supabase/supabase-js`. `next.config.ts` desactiva `cacheComponents` y `partialPrefetching`.

| Entrada | Archivo y responsabilidad |
|---|---|
| `/` | `src/app/page.tsx` presenta Lotus y enlaza a login y registro. |
| `/login` | `src/app/login/page.tsx` llama a `loginLocal`. Un correo desconocido ofrece `/register?email=…`. |
| `/register` | `src/app/register/page.tsx` usa `registerLocal` y lee el correo precargado desde los parámetros dentro de Suspense. |
| `/dashboard` | `src/app/dashboard/page.tsx` valida la sesión en el cliente, carga el dataset y calcula gráficos, KPIs y tabla. Cerrar sesión borra la sesión y vuelve a `/`. |
| Lógica local | `src/lib/demo.ts` implementa identidad, almacenamiento, generación y agregaciones. |
| Formatos y estilo | `src/lib/format.ts` muestra cifras y fechas en es-CO. `src/app/globals.css` define blanco, morado `#7C3AED`, morado oscuro y lavanda `#ECE9F7`. |
| Integración futura | `src/lib/supabaseClient.ts` y `supabase/migrations/` preparan la beta. Véase [[Supabase y entornos]]. |

## Recorrido de datos

```mermaid
flowchart LR
    A[Registro o login] --> B[demo.ts]
    B --> C[(localStorage)]
    C --> D[Sesión y dataset del usuario]
    D --> E[Dashboard]
    E --> F[KPIs y gráficos]
    E --> G[Tabla con búsqueda y paginación]
```

- El registro normaliza el correo, exige al menos seis caracteres de contraseña y guarda el hash de demostración. Aplica valores de nombre y negocio cuando quedan vacíos. La sesión local referencia el ID del usuario.
- `lotus_users_v1` contiene cuentas, `lotus_session_v1` identifica al usuario activo y `lotus_tx_<id>_v1` guarda el dataset por usuario. El aislamiento corresponde al comportamiento de la UI en un navegador. La beta requiere identidad y permisos de servidor.
- `seedTransactionsFor` usa `mulberry32(hashEmail(email))` y la fecha base local. Genera 365 días de movimientos simulados con estacionalidad y crecimiento. El conjunto es reproducible con el mismo correo y fecha base. Volver a entrar carga los movimientos persistidos.
- `Transaction` guarda `id`, `date` ISO, `amount` entero COP, `method`, `status`, `type`, `customer` y `description`. Los métodos simulados son Tarjeta, PSE, Nequi, Bre-B y Link.
- El dashboard abre en Mes. `filterByRange` alimenta resumen, donut y tabla. El área toma su propia entrada sin filtrar. La búsqueda ordena y filtra la tabla por cliente, concepto, método, estado y monto. Cada página presenta 12 filas.

Véase [[Métricas y QA]] para las fórmulas y diferencias con la spec.
