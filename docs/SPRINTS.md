# Lotus — Plan de desarrollo por sprints

**24 de noviembre de 2026 · Próximo sprint propuesto: estabilización del MVP simulado**

[Especificación y criterios de aceptación](SPEC.md). Duraciones orientativas en días hábiles para una persona de desarrollo, con revisión de producto al cierre. La disponibilidad del equipo y de los entornos aún está por acordar.

## Punto de partida

| Sprint | Entrega | Estado al revisar el proyecto | Evidencia y seguimiento |
|---|---|---|---|
| 0 | Base Next.js, TypeScript, Tailwind y archivos iniciales de Supabase | Implementado. | TypeScript, ESLint y `next build` pasan (verificado de nuevo el 6 dic 2026). |
| 1 | Registro, login, credencial demo y guard de sesión local | Implementado en demo. | Las funciones de identidad pasaron una prueba aislada. El acceso en navegador limpio y el cierre de sesión móvil quedan en Sprint 4. Supabase Auth se integra en Sprint 5. |
| 2 | Transacciones sintéticas y persistencia por cuenta | Implementado en demo. | Dos cuentas de prueba conservaron datasets distintos. Manejo de persistencia fallida en Sprint 4. |
| 3 | KPIs, tres gráficos, filtros y tabla | Implementado con defectos de consistencia. | Se reprodujo una diferencia entre ingresos y gráfico de área. El código recorta el neto negativo en barras. Corregir en Sprint 4. |
| 4 | Estabilización y cierre de demo | Listo para iniciar. | Revisión y documentación realizadas. Quedan correcciones, recorrido manual y aprobación de entrega. |
| 5 | Beta con Supabase | En curso (ver avance abajo). | Auth, RLS, dashboard con Postgres y migraciones versionadas. Faltan las pruebas de dos navegadores y sesión expirada. |
| 6 | Cobro COP de prueba integrado al dashboard | Planificado, después del Sprint 5. | Proveedor: Wompi sandbox (decisión del 4 dic). Requiere llaves sandbox y el contrato del webhook documentado. |
| 7+ | Validación comercial y expansión | Backlog de producto. | Decidir secuencia con resultados del piloto. |

### Comprobaciones de esta revisión

| Comprobación | Resultado |
|---|---|
| `./node_modules/.bin/tsc --noEmit --incremental false` | Pasa en el workspace con tipos de ruta generados. |
| `npm run lint` | Falla con dos errores `react-hooks/set-state-in-effect` en `src/app/dashboard/page.tsx`, en la inicialización de sesión/datos y al reiniciar la paginación. |
| `npm run build` | Turbopack se detuvo al intentar abrir un puerto interno con el loader de CSS. Compilación de producción pendiente de comprobar en un entorno compatible. |
| Ejecución aislada de `demo.ts` con almacenamiento en memoria | Correo normalizado, dos datasets distintos y persistentes, login con mayúsculas, detección de correo inexistente y cierre de sesión pasan. El gráfico de área no coincide con Ingresos en los cuatro rangos del dataset de prueba. |
| Informe ejecutivo | Abre y permite leer sus tres páginas. Sirve como contexto histórico del plan. |

## Cómo se trabaja cada sprint

1. **Planificar.** Producto confirma el objetivo del sprint y la aceptación. Desarrollo estima las tareas vinculadas a la spec. QA puede ser una segunda persona del equipo. Los responsables se asignan al iniciar cada sprint.
2. **Construir.** Priorizar un flujo demostrable. Cubrir con pruebas reproducibles las fórmulas, los límites temporales, el aislamiento y los reintentos cuando cambien.
3. **Demostrar.** Ejecutar los criterios de la spec y hacer un recorrido breve del flujo. Registrar comandos, entorno, resultado, evidencia y responsable de pendientes.
4. **Cerrar.** Producto acepta el incremento con evidencia. El equipo anota qué funcionó, qué bloqueó la entrega y qué ajustará. Los criterios pendientes se trasladan como tareas con estado explícito.

**Definición de terminado.** Requisitos y pruebas del sprint enlazados. `npm run lint`, comprobación de TypeScript y `npm run build` pasan en un entorno compatible. Se prueba el flujo principal y su caso de error, se actualizan los comandos o configuración documentada si cambiaron y se registra cómo recuperar la entrega previa cuando el cambio afecte datos o entornos. Si falla un criterio obligatorio, el sprint queda abierto.

## Sprint 4 · Estabilizar y cerrar el MVP simulado

**Objetivo.** Entregar una demo cuyo gráfico reconcilie con los KPIs y cuyo acceso sea usable en móvil y escritorio. **Estimación.** 3–5 días.

| Orden | Tarea | Requisitos | Validación de cierre |
|---|---|---|---|
| 1 | Unificar el corte temporal y usar las mismas transacciones en KPIs, área, donut, barras y tabla. Corregir buckets y mostrar neto negativo. | A-06 | QA-02, QA-03 y caso de neto negativo de QA-04. |
| 2 | Hacer determinista la creación de la cuenta demo en el primer acceso y corregir el manejo de estado del dashboard. Manejar fallos de persistencia preservando cuentas y datasets anteriores. | A-02 a A-05, A-07 | QA-01, QA-05 y `npm run lint`. |
| 3 | Resolver logout móvil, nombres accesibles y layout estrecho. Ajustar landing y auth para describir lo que se puede probar hoy. | A-01, A-04, A-08 | Probar los CTA, teclado y una vista de 360 px. |
| 4 | Validar los casos QA-01 a QA-06, medir rendimiento y documentar en el README cómo iniciar Lotus, sus rutas y el modo local. | A-01 a A-08 | Registrar resultados, entorno y p95. Ejecutar los comandos de cierre y comprobar que el PDF se puede abrir. |

**Entrega 3 · Checkout con tarjeta de Mercado Pago (MP-03, 9 dic, hecha en código).** B-18 a B-21. `src/lib/payments/mercadopago.ts` crea la suscripción autorizada (`POST /preapproval`) con la cuenta de Lotus: condiciones leídas del link, `external_reference` = comercio + link + suscripción, descripción de hasta 60 caracteres, clave de idempotencia por intento y fecha de inicio de al menos ahora + 60 s (Mercado Pago rechaza fechas pasadas). Busca el primer pago en la cuota autorizada (~5 s en sandbox) y, de respaldo, por referencia; registra comisión y retenciones reales de `charges_details`. Rechazos de tarjeta, monto bajo y correo que no es de prueba se muestran en el formulario. Si el pago no se confirma, la suscripción queda «pendiente» (la confirma MP-04). Cancelar llama primero a Mercado Pago; si falla, se ve «Cancelación en curso» y se reintenta. Con Mercado Pago el panel no ofrece «Cobrar cuota». `/p/<slug>` monta el Card Payment Brick; al servidor solo llega el token. Migración nueva (`lotus_start_subscription` con modo pendiente, `cancel_requested_at`, `lotus_request_cancel`), aplicada a la base real el 9 dic con autorización del dueño (versión 20261209155327; solo `service_role` puede ejecutar las funciones). El formulario usa el morado de Lotus y oculta su propio campo de correo cuando el pagador ya escribió el suyo en Lotus. Evidencia: lint y `tsc --noEmit` sin errores, `npm test` 61/61 (24 del adaptador con `fetch` simulado), `npm run test:sql` y `npm run build` correctos. Contra el sandbox real, el adaptador: aprobó y leyó comisión $2.128 y retenciones $574 de un cobro de $30.000; rechazó la tarjeta `FUND`, el correo que no es de prueba y $1.599 con mensajes claros; canceló dos veces sin error. En el navegador (local, con Mercado Pago activo): `/p/<slug>` muestra el aviso de modo de prueba, las condiciones y el formulario de tarjeta; sin errores en consola; en móvil (375 px) sin desplazamiento horizontal. Pendiente: alta completa en local (falta la llave de servidor de Supabase en las variables locales) y la prueba del dueño desde el celular.

**Demo de cierre.** Abrir un navegador limpio, usar la credencial demo, registrar una segunda cuenta, recorrer los cuatro rangos mostrando la conciliación del área con el KPI, filtrar la tabla y cerrar sesión desde móvil. La salida es el MVP simulado listo para mostrar al equipo. Si hay revisión de usuarios, reportar el resultado de la tarea de lectura de neto descrita en la spec.

## Sprint 5 · Beta con identidad y persistencia en Supabase

**Objetivo.** Una misma cuenta recupera sus datos en dos navegadores con aislamiento comprobado. **Estimación.** 4–5 días desde que el entorno esté disponible. **Entrada.** Sprint 4 cerrado y entorno de pruebas Supabase asignado con credenciales públicas para el cliente.

| Orden | Tarea | Requisitos | Validación de cierre |
|---|---|---|---|
| 1 | Versionar el esquema aplicable y definir selección explícita del entorno. Revisar políticas y permisos para lectura propia y escritura de transacciones desde servidor. | B-01, B-03 | Aplicar migraciones en pruebas. Verificar perfiles propios, accesos cruzados, acceso anónimo y ausencia de credenciales privilegiadas en el cliente. |
| 2 | Integrar registro, login y logout con Supabase Auth. Verificar sesión al solicitar datos y controlar los estados de carga y error. Mantener el flujo local en su entorno. | B-01, B-03 | Mismo usuario en dos navegadores, sesión expirada o cerrada, acceso directo a la ruta y beta mal configurada. Probar demo local por separado. |
| 3 | Aprovisionar perfil y dataset sintético de forma repetible y consultar Postgres mediante el mismo contrato de métricas del MVP. | B-02, B-04 | Repetir alta concurrente y simular fallo parcial. Comprobar un único dataset, identidad correcta y agregación completa de 3.000 filas. |
| 4 | Publicar un entorno compartido de prueba en la infraestructura acordada y documentar configuración, migración y recuperación. | B-01 a B-04 | Repetir QA-02 a QA-04 sobre datos de prueba y recorrer el flujo con cuentas A, B y una sesión anónima. |

**Avance (4 dic 2026, rama `claude/project-thread-2apzhu`).** Tareas 1 y 2 hechas en lo esencial: proyecto Supabase `lotus` (`us-east-1`), esquema versionado en `supabase/schema.sql` (perfiles con celular, trigger desde `auth.users`, RLS, privilegios por columna, movimientos solo lectura para el cliente), registro/login/logout con Server Actions, `src/proxy.ts` y callback de confirmación. Evidencia: cuentas A y B y sesión anónima contra la API real (A y B solo ven lo propio, anónimo recibe 401, nadie inserta/edita/borra movimientos, no se puede cambiar `email` ni `id`, celular inválido rechazado, registro por API directa sin celular rechazado); login, logout y redirecciones verificados en navegador; `tsc`, `eslint` (0 errores) y `next build` pasan; `npm audit` 0; Semgrep sin hallazgos relevantes. **Avance (4 dic, tarde).** Defectos de la demo corregidos (área vs KPI, neto negativo, logout en móvil, lint) y dashboard conectado a Postgres: cuenta de testing con 3.000 movimientos (`supabase/seed-test-account.sql`), KPIs de Día, Semana, Mes y Año idénticos a las agregaciones SQL, carga paginada y neto negativo verificado. `npm test` (validación y métricas) pasa. Pendiente: alta con correo real, dos navegadores con la misma cuenta, sesión expirada, y el aprovisionamiento de movimientos desde el servidor (los reales llegan con Wompi, B2).

**Revisión de código (6 dic 2026, rama `claude/code-review-fixes-2026-12-06`).** Migraciones del 4 dic versionadas en `supabase/migrations/` (comparadas contra la base), fechas de la tabla en `America/Bogota`, carga del dashboard limitada a 366 días, dataset demo que se regenera cuando queda viejo (A-05) y documentación alineada con Wompi sandbox. `npm run lint`, `tsc`, `npm test` (7 pruebas, en tres zonas horarias) y `npm run build` pasan. Informe y pendientes en la bóveda: «Revisiones/2026-12-06 Revisión de código».

**Demo de cierre.** Una cuenta se autentica en dos navegadores y ve las mismas cifras. Una segunda cuenta consulta solo sus propios datos. Se demuestra que el comercio no puede modificar sus movimientos de pago desde el cliente.

## Sprint 5.5 · Links de suscripción con pasarela simulada

**Objetivo.** Que un comercio cree un link de cobro recurrente, un suscriptor lo use y ambos lados lo gestionen, sin dinero real y dejando lista la capa para enchufar la pasarela. **Rama.** `claude/project-thread-0l1idj`. **Requisitos.** B-08 a B-15.

| Tarea | Estado | Evidencia (6 dic 2026, macOS, Node 22, Next 16.4.6) |
|---|---|---|
| Migraciones versionadas (`supabase/migrations/`): copia fiel de las 2 ya aplicadas + `20261206053413_payment_links_subscriptions.sql` (links, suscripciones, cobros, RLS, funciones solo-servicio, `get_public_link`, `transactions.amount_cop` a `bigint`, `source`, `charge_id`) | Hecho y **aplicada a la base real el 6 dic 2026** (autorizada por el dueño del proyecto). | `npm run test:sql` (Postgres embebido con roles de Supabase simulados): privilegios por rol, RLS entre dos comercios, anónimo solo por `get_public_link`, restricciones de datos, idempotencia de `lotus_apply_charge`, cuotas en orden, cancelación idempotente, link pausado rechaza altas. Todo pasa. |
| Modelo puro de links (condiciones, calendario Bogotá sin deriva, MRR, validación) | Hecho | `npm test`: 18 pruebas, también con `TZ=Asia/Tokyo` y `TZ=America/Bogota`. |
| Capa de pagos: interfaz `PaymentProvider`, proveedor `mock`, registro por `PAYMENT_PROVIDER`, comisión estimada, tokens de gestión | Hecho | Pruebas de comisión (aritmética entera), tokens (256 bits, solo hash) y mock. |
| UI del comercio: crear con vista previa en vivo, lista, detalle, editar, pausar/archivar/duplicar, `/dashboard/suscriptores` (MRR, cancelar, simular cobro) y barra lateral/nav móvil compartidas | Hecho | `tsc`, `eslint` y `next build` pasan; revisión visual en escritorio y 360 px con datos ficticios (arnés temporal, eliminado). |
| Checkout público `/p/<slug>` y autogestión `/s/<token>` | Hecho | Compila y se revisó visualmente. **Sin probar de punta a punta contra la base real** (ver pendientes). |
| Pendiente zona horaria Bogotá en `format.ts`; `amount_cop` bigint; fallback si falta `source` | Hecho | `scripts/tests/format.test.mts` en tres zonas horarias. |

**Pendientes y riesgos conocidos.**
1. (Hecho el 6 dic: migración aplicada a la base real con autorización del dueño del proyecto.) Definir `SUPABASE_SERVICE_ROLE_KEY` en Vercel y `.env.local`.
2. Prueba de punta a punta autenticada con datos reales: el login local no es posible por el hCaptcha de Supabase Auth; se debe hacer en el dominio desplegado.
3. Límite de tasa y captcha en el checkout público (hoy cualquiera puede crear suscripciones de prueba en un link activo).
4. Tarea programada que cobre las cuotas vencidas y webhook del proveedor real; adaptador de Mercado Pago o Wompi.
5. Vistas SQL de agregación para el panel cuando haya volumen (hoy se agrega en servidor).
6. QR del link.

## Sprint 5.6 · Experiencia móvil (A-09)

Revisión del 8 dic 2026 a 375 × 812 (Chrome con emulación móvil), con referencia de calidad Stripe/PayPal. Implementado por subagentes Sonnet (esfuerzo medio) con archivos separados, y revisado y verificado en el navegador por el modelo principal.

| Hallazgo antes | Cambio | Evidencia |
|---|---|---|
| Navegación móvil en una fila con scroll horizontal; «Salir» de 30 px | Barra superior fija con menú de cuenta (avatar, correo, modo, Cerrar sesión; cierra con Escape) y barra inferior fija con Resumen, Links y Suscriptores, con área segura | Menú y Escape probados; la paginación queda por encima de la barra inferior (pag. 647–716 px, barra 753 px) |
| Tabla de movimientos de 760 px con scroll lateral; monto y estado fuera de la pantalla | Lista móvil agrupada por día en hora de Bogotá («Hoy», «Ayer»), con ícono de entrada/salida, monto con signo y estado; la tabla queda desde `md` | `dayKey`, `dayLabel`, `timeOnly` con pruebas de cruce de medianoche en Bogotá |
| KPIs en 4 tarjetas altas; «ticket · aprobación» juntos; emoji en el saludo | Tarjeta principal de Neto (rojo si es negativo) con Ingresos y Enviado, más Ticket y Aprobación; sin emojis, íconos lucide | Captura a 375 px |
| Ejes «6.0M» y «88.1%» | `copCompact` («6,0 M») y `pct` es-CO («88,1 %») | `format.test.mts` |
| Búsqueda de 14 px (zoom en iOS), rangos de 32 px, paginación de 34 px | Campos de 16 px; controles de 44 px o más en todas las pantallas | Auditoría por script: 0 controles menores de 44 px en el dashboard; ancho de página = 375 px (sin scroll horizontal) |
| Landing: cabecera partida, CTA de dos líneas, funciones futuras como disponibles, credenciales demo desactualizadas | Cabecera fija sin cortes, CTA apilados, «Disponible (beta)» / «Próximamente», «Métodos planeados», pie de página (A-01) | Capturas a 375 px |
| Login/registro sin marca en móvil, sin mostrar contraseña, cifras de mercado sin fuente | Marca, `PasswordField` con mostrar/ocultar, teclados correctos, spinner, sin cifras no verificadas | Capturas a 375 px |
| Checkout `/p/<slug>` sin señales de confianza | Comercio primero, «Pago seguro con Lotus», tarjetas de simulación, líneas de confianza | Captura con el link activo de prueba |
| Links y suscriptores: tabla de 820 px, cinco botones en fila | Tarjetas móviles, Compartir (Web Share API o copiar) y WhatsApp, copiar con aviso, confirmación de cancelación en diálogo, barra fija de «Crear link» | Revisado en código; no se probó en el navegador (el login real local lo bloquea hCaptcha) |
| Favicon por defecto de create-next-app (triángulo de Vercel) en todas las rutas | Marca Lotus (cuadro #7C3AED con ◈): `icon.svg`, `favicon.ico` (16/32/48), `apple-icon.png` 180 px, `manifest.ts` con íconos 192/512 y maskable; se regeneran con `node scripts/icons/generate-icons.mjs` | `<link rel="icon">`, `apple-touch-icon` y `manifest` presentes en `/`, `/login`, `/register`, `/dashboard`, `/p/<slug>` y `/s/<token>`; archivos responden 200 sin sesión |

Verificación: `npm run lint`, `tsc --noEmit`, `npm test` (24/24), `npm run test:sql` y `npm run build` pasan. Pendiente: recorrer links, suscriptores y `/s/<token>` con una cuenta real en el dominio desplegado, y medir contraste con herramienta.

## Sprint 6 · Cobro COP en sandbox

**Objetivo.** Crear un enlace de pago de prueba y ver el resultado confirmado en el dashboard. **Estimación.** 4–5 días una vez validado el contrato del proveedor. **Entrada.** Sprint 5 cerrado, ambiente sandbox disponible y flujo inicial elegido. Proveedor decidido (8 dic): **Mercado Pago en sandbox**, con una sola cuenta de Mercado Pago de Lotus que recauda y liquida a los comercios (Wompi en pausa). El sprint se aprueba por entregas.

| Orden | Tarea | Requisitos | Validación de cierre |
|---|---|---|---|
| 1 | Registrar contrato del proveedor y modelar cobro, referencia única, pertenencia al comercio, entorno y estados. Elegir un método de pago de prueba. | B-05, B-06 | El contrato cubre unidades monetarias, verificación de eventos, transiciones válidas e identificadores para evitar duplicados. |
| 2 | Crear el cobro en el servidor y abrir el checkout alojado del entorno de pruebas. | B-05 | Probar monto válido, monto inválido, sesión ausente y enlace compartible con etiqueta sandbox. |
| 3 | Recibir y verificar los eventos del proveedor. Aplicar actualización y proyección idempotentes, con registros de procesamiento que permitan seguimiento por referencia. | B-06, B-07 | Probar eventos aprobado, fallido, repetido, concurrente, fuera de orden, inválido y con monto o referencia no coincidente. Simular un fallo parcial y reintentar. |
| 4 | Mostrar el pago confirmado en el dashboard y demostrar el circuito completo con dos comercios. | B-07 | Un pago aprobado produce una sola fila visible al comercio correcto. La referencia permite seguir el caso desde creación hasta tablero. |

**Entrega 0 · Modelo de fondos y precios (8 dic, hecha).** Recaudo central en una sola cuenta de Mercado Pago; la comisión de la pasarela se traslada al comercio sin margen. Se retira la tarifa 4,49 % + $1.200. La vista previa (B-09) y el proveedor `mock` estiman la comisión de Mercado Pago (3,29 % + $800 + IVA 19 %, liberación inmediata) en `src/lib/payments/fees.ts`. Los dos modelos de cobro de Lotus viven en `src/lib/payments/billing.ts`: planes por monto cobrado (activo) y 1,5 % + $300 por cuota (alterno). Evidencia: `npm run lint` y `tsc --noEmit` sin errores; `npm test` 26/26 (incluye 100.000 → 4.867, 1.500 → 1.011, bordes de tramos en 3 M, 20 M y 80 M, y comisión total menor que la cuota mínima en ambos modelos); `npm run build` correcto. No se recorrió en navegador con cuenta real: el login real en local sigue bloqueado por hCaptcha.

**Entrega 0b · Planes Gratis, Premium y Pro (8 dic, hecha).** `src/lib/payments/billing.ts` define los tres planes y A medida con sus límites (links, suscriptores, monto cobrado al mes, funciones), la regla de límites para crear links o altas nuevas con aviso al 80 % (`checkPlanLimit`; nunca detiene cobros existentes) y el plazo de retiro T+X (Gratis solo a 14 días). `src/lib/payments/fees.ts` estima la comisión de Mercado Pago por plazo (3,29 % / 2,99 % / 2,79 % + $800 + IVA). La vista previa del link deja elegir el plazo. En la beta todos tienen los límites de Premium (`BETA_EFFECTIVE_PLAN`). Los límites aún no se aplican en las acciones del servidor: eso entra con la página de plan (B-23). Evidencia: lint y `tsc --noEmit` sin errores, `npm test` 30/30 (100.000 → 4.867 / 4.510 / 4.272 según plazo; bordes de tramos en 2 M, 15 M y 60 M; límites de Gratis y Premium), `npm run build` correcto.

**Entrega 1 · Spike en sandbox y ajuste del plazo de retiro (9 dic, hecha).** El spike con usuarios de prueba mostró que el plazo de liberación de Mercado Pago es de la cuenta, no de cada cobro, y que el mínimo por cuota en Colombia es $1.600. Decisión: todos los cobros pagan la tarifa del mismo día (3,29 % + $800 + IVA); retirar el mismo día es función de Premium y Pro, y Gratis retira a 14 días. `fees.ts` calcula una sola comisión; `billing.ts` da un plazo por plan (`releaseTermForPlan`); la vista previa del link ya no tiene selector de plazo; `AMOUNT_MIN` y la restricción de `payment_links` suben a $1.600 (migración nueva, `NOT VALID`; la base real no tiene links por debajo de $1.600). Evidencia: lint y `tsc --noEmit` sin errores, `npm test` 31/31 (100.000 → 4.867; 50.000 → 2.910; 1.599 inválido y 1.600 válido), `npm run test:sql` y `npm run build` correctos. Migración aplicada a la base real el 9 dic con autorización del dueño (versión 20261209150449).

**Entrega 2 · Saldos y liquidación (MP-02, 9 dic, hecha en código).** B-16: `/dashboard/ajustes` guarda los datos de liquidación con el servidor (el número de cuenta y el documento nunca llegan al navegador; `authenticated` no tiene permiso de leer esas columnas) y muestra el saldo por liquidar, disponible y en camino según el plazo del plan, con comisión y retenciones (`charges.withholding_cop`, $0 con el mock) y el historial de liquidaciones. Con un proveedor distinto del mock, un link no se crea ni se reanuda sin datos de liquidación. B-17: `/admin/liquidaciones` solo para los IDs de `LOTUS_ADMIN_USER_IDS` (los demás reciben 404); `lotus_record_payout` es idempotente, bloquea por comercio y no supera el disponible. Evidencia: lint y `tsc --noEmit` sin errores, `npm test` 37/37, `npm run test:sql` (saldo con cobros aprobados, fallidos, reembolsados y retenciones; 0 y 14 días; liquidación repetida y mayor al disponible; aislamiento entre comercios y columnas sensibles) y `npm run build` correctos; en el navegador, `/admin/liquidaciones` sin sesión → 404, `/dashboard/ajustes` sin sesión → login, y la barra móvil muestra «Ajustes». Migración aplicada a la base real el 9 dic con autorización del dueño (versión 20261209152600; verificado que `authenticated` no puede leer el número de cuenta ni registrar liquidaciones). Pendiente: recorrido con una cuenta real (hCaptcha bloquea el login local).

**Demo de cierre.** Un comercio crea y comparte un enlace COP de prueba, completa el checkout y encuentra la transacción una sola vez en el tablero tras recibir el evento. Los métodos adicionales quedan sujetos a disponibilidad y a una entrega trazable.

## Backlog después de la beta

| Candidato | Resultado para validar | Dependencia |
|---|---|---|
| Conciliación y neto explicado | Mostrar bruto, comisiones, ajustes y neto estimado con datos de prueba y reglas acordadas. | Datos de liquidación de ejemplo y validación de supuestos con el responsable contable. Se propone como primer candidato porque responde a la hipótesis central de Lotus. |
| Más canales, links y API | Añadir otro riel de pago, QR o acceso por API según evidencia de uso. | Elegir la siguiente integración con resultados de la beta y contrato del proveedor. |
| USD/FX | Probar un flujo internacional simulado que muestre moneda original, conversión y monto esperado. | Elegir proveedor y modelo operativo a partir de demanda validada. |
| DIAN y facturación | Validar emisión y seguimiento en pruebas con un proveedor elegido. | Reglas del proceso y responsable contable confirmados. |
| Payouts y operación comercial | Definir flujo, conciliación y criterios de lanzamiento para fondos reales. | Revisión especializada, aprobación de producto y autorización de lanzamiento. |

## Arranque y registro de evidencia

Desde la raíz de Lotus, con Node.js 22 LTS. La versión de Supabase del lockfile requiere Node.js 22 o superior.

```bash
npm ci
npm run dev
```

Abrir `http://localhost:3000`. Para el modo local se usan las credenciales públicas de demo publicadas en la [spec](SPEC.md). Registrar una segunda cuenta de prueba con correo y contraseña ficticios.

```bash
npm run lint
npx --no-install next typegen
npx --no-install tsc --noEmit --incremental false
npm run build
```

| Requisito o caso | Validación | Resultado | Evidencia y entorno | Pendiente y responsable |
|---|---|---|---|---|
| A-06 / QA-03 | Dataset con fechas al borde de cada rango | Pendiente de Sprint 4 | Adjuntar datos de prueba y comparación de totales | Asignar al planificar |

**Orden de ejecución propuesto.** Terminar la demo local, conectar Supabase en un entorno de pruebas y después integrar el cobro COP en sandbox. Producto confirma duración, responsables y proveedor al preparar cada sprint.

**Entrega 3 · Webhooks y conciliación (MP-04, 9 dic, hecha en código; migración aplicada).** B-22: `POST /api/webhooks/mercadopago` valida `x-signature` (HMAC-SHA256, tiempo constante, ventana de ±10 min; sin firma válida → 401 sin tocar la base), guarda el aviso crudo en `payment_events` con clave única y procesa con `after()`. Solo se cree lo que se consulta a Mercado Pago (monto, moneda y `external_reference`); repetidos, concurrentes o fuera de orden dejan una sola cuota y un solo movimiento, y un rechazo tardío no revierte un aprobado. B-24: `GET /api/cron/conciliar` (Bearer `CRON_SECRET`, cada hora desde `vercel.json`) recupera cobros cuyo aviso se perdió y reintenta eventos en error. Evidencia: lint y `tsc --noEmit` sin errores, `npm test` 84/84 (23 nuevas: firma falsa, vieja y válida; aviso repetido y en paralelo; rechazado tras aprobado; monto distinto; referencia desconocida; Mercado Pago caído), `npm run test:sql` y `npm run build` correctos. Decisiones: la pausa queda en `subscriptions.paused_at` (sin estado nuevo); un pago aprobado sobre una suscripción cancelada o completada queda `rechazado` con motivo `suscripcion_no_cobrable` para revisión manual; el comercio se identifica por `external_reference`, no por `user_id`; `src/proxy.ts` excluye `api/webhooks` y `api/cron`. Migración aplicada a la base real el 10 dic con autorización del dueño (versión 20261210200409; verificado: RLS activo, `anon` y `authenticated` no leen `payment_events` ni ejecutan las funciones, solo `service_role`). Pendiente: cargar `MP_WEBHOOK_SECRET` y `CRON_SECRET` en Vercel, registrar la URL del webhook en Mercado Pago y probar la firma real y el cron en la vista previa (las formas de `authorized_payments` están supuestas).

**MP-04 · ajuste (10 dic).** Con usuarios de prueba, Mercado Pago no envió ningún aviso real a la URL del panel (historial de notificaciones vacío; solo el simulador llegó y se procesó bien: firma válida, aviso guardado). Cada suscripción nueva lleva ahora su propia `notification_url` (`<NEXT_PUBLIC_SITE_URL>/api/webhooks/mercadopago`, solo si es https). La firma no se debilita: sin firma válida sigue siendo 401. Evidencia: lint, `tsc`, `npm test` 86/86 y build correctos. Sin probar: que `POST /preapproval` acepte el campo y que Mercado Pago firme esos avisos con la misma clave; se confirma con una suscripción de prueba nueva y su cancelación, mirando `payment_events` y los logs de Vercel.

**MP-04 · cierre (11 dic, hecha en sandbox).** Prueba final con el despliegue de `main`: un pago con la tarjeta de prueba (una cuota aprobada, un movimiento) y su cancelación desde el panel quedaron correctos en Lotus; Mercado Pago aceptó `notification_url` en `POST /preapproval`. En 14 minutos no llegó ningún aviso real y el historial de notificaciones de la aplicación siguió vacío: con cuentas de prueba Mercado Pago no emitió avisos, ni por el panel ni por suscripción (no se halló defecto de Lotus; la documentación de Mercado Pago indica que los pagos de prueba no envían notificaciones). Lo verificado: firma, guardado y procesamiento con el simulador del panel (200; aviso con id inexistente queda en error y luego rechazado), 86/86 pruebas, cron horario con secreto (200/401). Queda abierto para la etapa C: ver un aviso real firmado, que B-24 recupere un cobro cuyo aviso se perdió en producción y revisar a mano los eventos rechazados con motivo `suscripcion_no_cobrable`.

**Entrega 4 · Neto real en el dashboard (MP-05, 11 dic, hecha en código; migración aplicada).** B-25: cada cobro con comisión abre un detalle (hoja inferior en móvil, diálogo en escritorio) con bruto → comisión de Mercado Pago → IVA de la comisión → retenciones → neto y «Disponible el …»; las cuentas reales ven Ingresos, Comisiones y retenciones y Neto (Enviado y Reembolsos solo si son mayores que cero) y la cuenta demo conserva sus KPIs. El IVA se deriva (comisión − comisión/1,19) y no se guarda; `mp_net_cop` solo concilia. Reembolsos y contracargos: movimientos negativos ligados al cobro (`lotus_record_reversal`, idempotente, nunca supera el cobro), sin ruta de webhook porque en sandbox no llegan avisos. Etiqueta «sandbox» y vista previa del link con «comisión estimada de Mercado Pago». Evidencia: lint y `tsc` sin errores, `npm test` 104/104, `npm run test:sql` correcto, `npm run build` correcto; detalle revisado en móvil con la cuenta demo (Escape cierra y el foco vuelve al botón). Sin probar: el desglose con un cobro real de sandbox (`money_release_date` y `net_received_amount` son supuestos, quedan nulos si no vienen), el join a `charges` bajo RLS con un cliente real y el dashboard con una cuenta real. Aviso: la estimación de `fees.ts` da $2.910 para $50.000 y el sandbox dio $2.912.

Migración de MP-05 aplicada a la base real el 11 dic con autorización del dueño (versión 20261211010410): 3 cobros de Mercado Pago marcados sandbox, 0 reversos, y `authenticated` no puede ejecutar `lotus_record_reversal` ni `lotus_set_charge_details` (solo `service_role`).

**MP-05 · cierre (11 dic, hecha).** Prueba real en sandbox con un cobro de $50.000: Mercado Pago sí informa `money_release_date` (el mismo instante del pago) y `net_received_amount` ($46.131); el neto de Lotus (monto − comisión $2.912 − retenciones $957) coincide con el de Mercado Pago, diferencia $0. Dashboard revisado en producción con la cuenta real: los netos por fila suman igual que el KPI. La estimación de `fees.ts` pasa a 3,294 % + $800 + IVA, que reproduce los tres cobros reales del sandbox ($30.000 → $2.128, $50.000 → $2.912, $100.000 → $4.872); SPEC B-09 y BUSINESS-MODEL actualizados. También se corrigió la separación entre las chips de filtro y la tabla (PR #17). Las menciones de 3,29 % en entregas anteriores de este archivo son históricas. Queda para la etapa C: reembolsos y contracargos de punta a punta y los cobros anteriores a MP-05 sin fecha de disponibilidad.

**MP-05b · Correo de confirmación al suscriptor (11 dic, hecha en código; migración aplicada).** B-26: al aprobarse la primera cuota, el suscriptor recibe un solo correo (comercio, link, monto, frecuencia, cuotas, fecha del cobro y del próximo, enlace `/s/<token>`; sin comisiones ni tarjeta). Envío por la API de Resend con `fetch` (sin dependencias nuevas), disparado después de responder (`after()`) desde el checkout y desde el aviso de Mercado Pago, con reintento en la conciliación horaria (máx. 5 intentos). Reclamo atómico en la base (`confirmation_sent_at`): un aviso repetido o la conciliación no envían un segundo correo, y un fallo del correo no afecta el cobro. En cobros de prueba el correo se redirige a `MAIL_SANDBOX_REDIRECT` con asunto «[PRUEBA]»; sin llave o sin redirección no se envía. Sin dominio verificado se usa `onboarding@resend.dev`, que solo entrega al correo de la cuenta de Resend: el envío a pagadores reales queda apagado hasta tener dominio. Las suscripciones anteriores a la migración se marcan como ya enviadas. Línea «Te enviaremos un correo de confirmación.» en el formulario de pago. Lint, tipos, `npm test` 128/128, pruebas SQL y build correctos. Sin probar: el envío real, el aspecto del HTML en Gmail/Outlook y el checkout en móvil.

Migración de MP-05b aplicada a la base real el 11 dic con autorización del dueño (versión 20261211115036): 6 suscripciones existentes marcadas como ya enviadas, 0 pendientes, y `authenticated` y `anon` no pueden ejecutar las funciones (solo `service_role`).

**MP-05b · cierre (11 dic, hecha).** Probada de punta a punta con el despliegue de `main`: dos pagos de prueba (`APRO`) generaron cada uno un correo «[PRUEBA]» en la bandeja del dueño, con `confirmation_sent_at` escrito unos 0,4 s después de crear la suscripción, `confirmation_attempts` en 0 y sin reclamos pendientes; ambas suscripciones se cancelaron. Sigue abierto: el envío a pagadores reales exige un dominio verificado en Resend (hoy el remitente es `onboarding@resend.dev`, que solo entrega al correo de la cuenta), el aspecto del HTML en Gmail/Outlook y el formulario de pago en móvil.

**MP-06 · ajuste Gratis (11 dic).** Decisión del dueño (B-23): el plan Gratis pasa a 1 link activo, suscriptores sin tope de cantidad (sigue el tope de $2.000.000 al mes) y una comisión de Lotus del 1 % sobre cada cobro aprobado (`lotusFeeForPlan`, un solo redondeo); Premium, Pro y A medida, 0 %. La comisión se calcula con el plan real del comercio (en la beta, Premium: $0), se incluye en la comisión total guardada del cobro y se guarda aparte en `charges.lotus_fee_cop` (migración de MP-06, sin aplicar) para mostrar la línea «Comisión de Lotus» en el neto, la vista previa del link y `/dashboard/plan`. Pruebas unitarias y SQL actualizadas; sin cambios cuando la comisión es 0.

**MP-06 · Plan de Lotus para el comercio (11 dic, hecha en código; migración aplicada).** B-23: `/dashboard/plan` con plan, uso del mes (links, suscriptores, monto) y avisos al 80 % y 100 %; límites aplicados en el servidor al crear, duplicar y reanudar links y antes de cobrar un alta nueva (nunca se frenan cobros existentes); «Quiero este plan» registra interés sin cobrar; interruptor de plan simulado solo para administradores. Gratis: 1 link activo, suscriptores sin tope y 1 % de comisión de Lotus por cobro (Premium y Pro, 0 %), calculada con el plan real; en la beta todos operan como Premium. Lint, tipos, `npm test` 146/146, pruebas SQL y build correctos. Riesgos: carrera menor en altas simultáneas (puede pasarse 1 o 2 del tope), el límite de links se puede saltar con llamadas directas a la API del cliente (sin efecto con Premium), y la migración debe aplicarse antes de activar un plan real distinto de Premium. Sin probar en navegador con sesión real.

**MP-06 · alerta de límite (11 dic, hecha en código).** Al llegar al límite de links, crear, duplicar o reactivar abre una alerta modal que explica el motivo y ofrece los planes superiores con «Ver planes». Sin cambios en la base. Lint, tipos, `npm test` 149/149, pruebas SQL y build correctos. Sin probar en navegador con sesión real.

**MP-06 · alerta antes del formulario (11 dic).** Si el comercio ya no tiene cupo de links, `/dashboard/links/new` no muestra el formulario: lleva a la lista de links con la alerta del plan. La acción del servidor sigue aplicando el límite. Lint, tipos, 149 pruebas y build correctos.

**MP-07 · parte 1 (11 dic, hecha en código; migración sin aplicar).** B-27 (b), (c) y (e). (b) Límite de intentos compartido entre instancias: tabla `rate_limits` y función `lotus_rate_hit` (ventana fija, UPSERT atómico, solo service role), con llaves hasheadas (nunca IP ni correo en claro) y respaldo en memoria si la base falla; aplicado en login, registro, checkout, `/s/<token>` (ver y cancelar) y el aviso de Mercado Pago (solo con firma válida, con tope alto y 429 + `Retry-After`). Límites en `src/lib/security/limits.ts`. (c) Trigger en `payment_links` que aplica `profiles.max_active_links` (nulo = sin tope; la escribe solo el servidor junto con el plan simulado) con el error estable `plan_link_limit`; no afecta a service role. (e) `safeLog` y prueba estática: sin `console.*` en `src/` ni correos, tokens o cuerpos crudos en los registros. Migración `20261211184735_hardening.sql` (se renombra al aplicarla). Pendiente de MP-07: (a) CSP, (d) prueba de secretos, (f) textos legales.

Migración de MP-07 parte 1 aplicada a la base real el 11 dic con autorización del dueño (versión 20261211184735): tabla de contadores con RLS sin políticas, funciones solo para `service_role`, columna `max_active_links` no escribible por el cliente y trigger activo. Pendiente en Vercel: `LOTUS_RATE_LIMIT_PEPPER`.

**MP-07 · parte 2 (16 dic, hecha en código; sin desplegar).** B-27 (a) y (d). (a) CSP con nonce por petición en `src/proxy.ts` (política en `src/lib/security/csp.ts`): `script-src` sin `unsafe-inline` ni `unsafe-eval` en producción, `unsafe-inline` solo en estilos, orígenes de Mercado Pago, hCaptcha y Supabase. `LOTUS_CSP`: `report-only` (por defecto, no bloquea), `enforce` u `off`; reportes en `POST /api/csp-report` (solo directiva y host, con límite). Todas las páginas pasan a render por petición, incluida la landing (sin caché de CDN). (d) `npm run test:secrets` (después del build) revisa lo que se envía al navegador, y una prueba estática en `npm test` impide que un componente de cliente alcance código o variables de servidor. Comprobado en local con `enforce` y valores ficticios: todos los scripts de `/`, `/login` y `/register` llevan nonce, el hCaptcha de prueba se dibuja y la carga del SDK de Mercado Pago queda sin violaciones. Sin probar: el formulario de tarjeta completo (necesita la llave pública de prueba), el pago, el hCaptcha real y el dashboard. Antes de poner `enforce` en el despliegue hay que probar un pago de sandbox en modo `report-only` y revisar los logs. Pendiente de MP-07: (f) textos legales.

**Checkout solo con tarjeta de crédito (16 dic, hecha en código; sin desplegar).** B-18: el Card Payment Brick usa `paymentMethods.types.included: ['credit_card']` y `/p/<slug>` avisa antes del formulario «Por ahora solo aceptamos tarjeta de crédito.». Débito y PSE quedan fuera. Sin validación en el servidor: el token no dice el tipo de tarjeta sin consultas extra a Mercado Pago. Sin probar en navegador con la llave de prueba.
