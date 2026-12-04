---
title: Supabase y entornos
tags:
  - lotus
  - datos
  - arquitectura
revisado: 2026-12-04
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
