# Diseño · Planes de suscripción con tarjeta vía Mercado Pago

**27 de noviembre de 2026 · Estado: HISTÓRICO.** El 4 de diciembre de 2026 se eligió Wompi en sandbox y Mercado Pago quedó descartado. Se conserva como referencia del modelo de producto (planes, link público, cuenta receptora única).

## 1. Intención

Lotus quiere ser "el Stripe colombiano". La funcionalidad principal pasa a ser: un comercio crea **su propio plan de cobro recurrente con tarjeta** en pocos pasos (ej. *3 pagos mensuales de $1.000.000 COP*), Lotus le genera un **link de pago** con una página que explica todo al pagador, y **Mercado Pago** ejecuta los cobros automáticos. El dashboard existente pasa a mostrar los cobros reales y el neto que Lotus le debe a cada comercio.

Por qué: hoy cobrar en cuotas o por suscripción con tarjeta en Colombia es engorroso para negocios pequeños, y los procesadores no explican cuánto recibe el comercio. Lotus resuelve ambas cosas: configurar es fácil y el neto se explica.

## 2. Objetivos, no-objetivos y anti-objetivos

**Objetivos (esta entrega, en modo de pruebas de Mercado Pago)**
- Un comercio autenticado crea, ve, pausa y archiva planes: concepto, descripción, monto por cuota en COP, número de cuotas (o indefinido) y frecuencia.
- Cada plan tiene un link público compartible (WhatsApp, correo).
- La página pública explica: quién cobra, qué, cuánto por cuota, cuántas cuotas, cada cuánto, total a pagar, cuándo es el primer cobro y cómo cancelar.
- El pagador se suscribe en el checkout alojado de Mercado Pago (Lotus nunca ve datos de tarjeta).
- Cada cuota cobrada queda registrada una sola vez por comercio, con bruto, comisión de Mercado Pago, comisión de Lotus y neto.
- El comercio ve sus suscriptores, el estado de cada suscripción y su saldo pendiente.
- Un administrador de Lotus ve los saldos por comercio y registra pagos manuales (transferencias hechas fuera de la plataforma).

**No-objetivos (por ahora)**
- Dinero real en producción.
- Pagos automáticos a comercios (dispersión por API).
- Formulario de tarjeta incrustado en Lotus (opción B, segunda versión).
- Calendario propio de cobros, cuotas de montos distintos, prorrateos, periodos de prueba gratis.
- USD/FX, DIAN/facturación, PSE/Nequi, API pública para desarrolladores, multi-usuario por comercio.

**Anti-objetivos (sería un fracaso aunque "funcione")**
- Que una cuota se registre dos veces o se atribuya al comercio equivocado.
- Que el pagador no entienda cuánto y cuántas veces se le cobrará antes de poner su tarjeta.
- Que el saldo de un comercio no se pueda reconstruir a partir de cobros y pagos registrados.
- Que un comercio pueda modificar desde el cliente sus cobros, saldos o pagos.

## 3. Restricciones

- **Flujo de fondos decidido: el dinero entra a la cuenta de Mercado Pago de Lotus** y Lotus le paga al comercio manualmente. Recaudar a nombre de terceros probablemente cae en la figura regulada de agregador/recaudador de pagos en Colombia. **Requisito de salida a producción:** revisión legal y aprobación explícita antes de procesar dinero real. Desarrollo y pruebas en modo test de Mercado Pago no están bloqueados.
- Mercado Pago Colombia ofrece suscripciones: `POST /preapproval_plan` con `auto_recurring` (`frequency`, `frequency_type` = `days`|`months`, `repetitions` opcional para planes finitos; sin `repetitions` el cobro continúa hasta cancelar). El pagador se suscribe en el `init_point` del plan; Mercado Pago gestiona cobros recurrentes y reintentos.
- Notificaciones de Mercado Pago (webhooks) relevantes: `subscription_preapproval` (suscripción), `subscription_preapproval_plan` (plan) y `subscription_authorized_payment` (cuota cobrada). Se validan con el header `x-signature` (HMAC-SHA256 con el secreto de la aplicación, usando `x-request-id` y el id del recurso). La notificación solo avisa; el estado real se consulta a la API.
- El split automático de Mercado Pago no aplica a suscripciones; como el dinero llega a Lotus, la comisión de Lotus se descuenta del saldo.
- Stack existente: Next.js 16.4 (App Router), React 19, TypeScript, Tailwind 4, Recharts, Supabase. Despliegue previsto en Vercel. Respetar `AGENTS.md` (leer docs de Next en `node_modules/next/dist/docs/` antes de escribir código).
- Requiere cuentas reales: la integración de Supabase Auth + Postgres (antes B1) es prerrequisito.
- Credenciales privilegiadas (`MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`) solo del lado servidor.
- Montos en COP enteros; fechas mostradas en `America/Bogota`; textos en es-CO.

## 4. Enfoques considerados

| Enfoque | Cómo funciona | Pros | Contras |
|---|---|---|---|
| **A · Plan de Mercado Pago + checkout alojado (elegido)** | Lotus crea un `preapproval_plan` por plan; la página pública de Lotus explica y redirige al `init_point` de Mercado Pago. | Más rápido de construir; Lotus nunca toca tarjetas; Mercado Pago hace recurrencia y reintentos. | El pagador sale de Lotus al pagar; flexibilidad limitada a lo que permite el plan de Mercado Pago. |
| B · Card Brick incrustado + `preapproval` sin plan | El formulario oficial de tarjeta vive en la página de Lotus; se crea la suscripción con el token. | Experiencia tipo Stripe sin salir de Lotus. | Más integración y casos de error. Queda como v2 sobre el mismo modelo de datos. |
| C · Recurrencia propia | Lotus guarda la tarjeta y cobra cada cuota con `/v1/payments` desde un job programado. | Control total (fechas, montos variables). | Lotus asume reintentos, duplicados y fallos. Solo si Mercado Pago no cubre un caso necesario. |

Decisión del usuario: **A**.

## 5. Decisiones tomadas

| Tema | Decisión | Origen |
|---|---|---|
| Funcionalidad principal | Planes de suscripción con tarjeta + link explicativo + cobro vía Mercado Pago | Usuario |
| Proveedor | Mercado Pago (reemplaza a Wompi en la spec) | Usuario |
| Cuenta receptora | Cuenta de Mercado Pago de Lotus | Usuario |
| Pago a comercios | Manual, registrado por un admin en un panel interno | Usuario |
| Integración | Enfoque A | Usuario |
| Moneda y frecuencia | Solo COP; frecuencia en meses o días | Propuesta de Claude (aceptada sin cambios) |
| Comisión Lotus | Configurable por comercio (`%` + fijo por cuota). Por defecto 2,99 % + $900 (plan Starter del modelo de negocio) | Propuesta de Claude |
| Comisión Mercado Pago | Se toma del detalle real del pago y se descuenta del neto del comercio | Propuesta de Claude |
| Impuestos | IVA 19 % sobre la comisión de Lotus, mostrado aparte; retenciones después | Usuario |
| Reembolsos y contracargos | Se descuenta el neto de la cuota del saldo (puede quedar negativo); Lotus conserva su comisión | Usuario |
| Orden | 1) Supabase Auth/datos · 2) planes, link y webhooks en test · 3) saldos y panel de pagos manuales · 4) arreglos pendientes del dashboard (Sprint 4 original) | Propuesta de Claude |

## 6. Diseño

### 6.1 Flujo

```
Comercio ──crea plan──▶ Lotus (server) ──POST /preapproval_plan──▶ Mercado Pago
                           │  guarda plan + mp_plan_id + init_point + slug
                           ▼
              Link público  lotus.co/p/<slug>
                           │
Pagador ──abre link──▶ Página explicativa Lotus ──"Suscribirme"──▶ init_point (checkout MP)
                                                                      │
Mercado Pago ──webhook subscription_preapproval──▶ /api/webhooks/mercadopago
             ──webhook subscription_authorized_payment (cada cuota)──▶ idem
                           │  valida firma · registra evento · consulta API · upsert idempotente
                           ▼
              subscriptions / charges  ──▶ dashboard del comercio · saldo
Admin Lotus ──registra transferencia──▶ payouts ──▶ saldo baja
```

### 6.2 Modelo de datos (Postgres/Supabase, nuevo o modificado)

- `profiles` + `role` (`merchant` | `admin`), `lotus_fee_pct` (numérico), `lotus_fee_fixed_cop` (entero), datos para transferencia (banco, tipo y número de cuenta, titular) que el comercio llena.
- `plans`: `id`, `merchant_id`, `title`, `description`, `amount_cop`, `frequency`, `frequency_type`, `repetitions` (null = indefinido), `status` (`activo`|`pausado`|`archivado`), `public_slug` único, `mp_preapproval_plan_id` único, `mp_init_point`, timestamps. Monto, frecuencia y cuotas **no se editan** una vez creado (para cambiar, se crea otro plan); título y descripción sí.
- `subscriptions`: `id`, `plan_id`, `merchant_id`, `mp_preapproval_id` único, `payer_email`, `status` (refleja Mercado Pago: pendiente, autorizada, pausada, cancelada, finalizada), `charges_count`, `next_charge_at`, timestamps.
- `charges` (cada cuota): `id`, `subscription_id`, `merchant_id`, `mp_authorized_payment_id` único, `mp_payment_id`, `status` (`aprobada`, `rechazada`, `reembolsada`, `contracargo`, …), `gross_cop`, `mp_fee_cop`, `lotus_fee_cop`, `lotus_fee_iva_cop` (19 % sobre la comisión de Lotus), `net_cop` = bruto − comisión MP − comisión Lotus − IVA de la comisión Lotus, `charged_at`. La comisión de Lotus y su IVA se calculan y congelan al registrar la cuota. Las retenciones (renta, ICA, IVA) quedan fuera de esta entrega.
- `balance_adjustments`: `id`, `merchant_id`, `charge_id`, `type` (`reembolso` | `contracargo`), `amount_cop` (negativo = −`net_cop` de la cuota), `created_at`, `source_event_id`. Se crea una sola vez por cuota reversada. **Decisión del usuario:** un reembolso o contracargo descuenta el neto de esa cuota del saldo, aunque ya se haya pagado al comercio; el saldo puede quedar negativo y se compensa con cuotas futuras; Lotus conserva su comisión. Una cuota `aprobada` puede pasar a `reembolsada` o `contracargo`; ningún otro estado terminal retrocede.
- `payouts`: `id`, `merchant_id`, `amount_cop`, `method`, `bank_reference`, `paid_at`, `recorded_by` (admin), `note`.
- `webhook_events`: `id`, `topic`, `resource_id`, `x_request_id`, `received_at`, `processed_at`, `result`, `error`, payload. Sirve para idempotencia, reintentos y seguimiento.
- **Saldo del comercio** = Σ `net_cop` de cuotas que alguna vez fueron aprobadas + Σ `balance_adjustments.amount_cop` − Σ `payouts.amount_cop`. Se calcula, no se guarda editable, y puede ser negativo.
- RLS: el comercio lee solo sus filas de `plans`, `subscriptions`, `charges`, `payouts`; escribe solo `plans` (crear/editar campos permitidos) y sus datos de perfil. `charges`, `subscriptions`, `payouts`, `webhook_events` solo se escriben desde el servidor con service role. El admin accede vía rutas de servidor que verifican `role = admin`.
- El dashboard actual para cuentas reales lee `charges` (recibidas) y `payouts` (enviadas); la demo local con datos sintéticos se mantiene separada.

### 6.3 Pantallas

- **Dashboard › Planes**: lista con estado, suscriptores activos, cobrado; botón "Nuevo plan".
- **Nuevo plan** (formulario corto con vista previa en vivo de lo que verá el pagador):
  ```
  Concepto      [Mentoría trimestral        ]
  Monto/cuota   [$ 1.000.000]   Cuotas [3]  ☐ Sin fin
  Frecuencia    cada [1] [meses ▾]
  ─ Vista previa ─────────────────────────────
  3 cobros de $1.000.000 · uno cada mes
  Total $3.000.000 · Primer cobro al suscribirte
  Recibirás aprox. $2.9xx.xxx después de comisiones
  ```
- **Detalle de plan**: link copiable + botón compartir por WhatsApp, QR opcional (v2), suscriptores y sus cuotas.
- **Página pública `/p/<slug>`**: nombre del negocio, concepto, desglose del plan, total, fechas, aviso "pagas de forma segura en Mercado Pago", cómo cancelar, etiqueta visible **"Modo de pruebas"** mientras no sea producción. Botón "Suscribirme". Planes pausados/archivados muestran que no están disponibles.
- **Retorno** (`back_url`): página "¡Listo! Tu suscripción quedó registrada" que **no** confirma el pago por sí sola; el estado lo da el webhook.
- **Dashboard › Saldo**: bruto, comisiones (Mercado Pago y Lotus), neto, pagado, pendiente; historial de pagos recibidos.
- **Admin › Pagos a comercios**: lista de comercios con saldo pendiente y datos bancarios; registrar transferencia (monto ≤ saldo, referencia, fecha).

### 6.4 Procesamiento de webhooks

1. `POST /api/webhooks/mercadopago` valida `x-signature`; si falla → 401 y se registra.
2. Inserta en `webhook_events` (dedupe por `x_request_id` + `topic` + `resource_id`); responde 200 rápido.
3. Consulta el recurso en la API de Mercado Pago (la notificación no es fuente de verdad).
4. `subscription_preapproval` → upsert de `subscriptions` por `mp_preapproval_id`, ligada al plan por `preapproval_plan_id`.
5. `subscription_authorized_payment` → upsert de `charges` por `mp_authorized_payment_id`; obtener el pago asociado para la comisión real de Mercado Pago; calcular comisión Lotus y neto.
6. Eventos de recursos desconocidos o de otro ambiente no modifican datos; quedan registrados con su causa. Estados terminales no retroceden, salvo `aprobada` → `reembolsada`/`contracargo`, que además crea el ajuste de saldo (6.2).
7. Reprocesar un evento es seguro (idempotente).

## 7. Requisitos nuevos (se integran en SPEC.md con IDs `S-xx`)

| ID | Requisito |
|---|---|
| S-01 | Crear plan con validación (monto > 0 entero COP dentro de los límites de Mercado Pago, cuotas ≥ 1 o indefinido, frecuencia válida); crea el plan en Mercado Pago y guarda su id e `init_point`. Si Mercado Pago falla, no queda un plan a medias visible como activo. |
| S-02 | Link público con página explicativa (contenido de 6.3) accesible sin sesión; planes no activos no permiten suscribirse. |
| S-03 | Suscripción vía checkout alojado; Lotus nunca recibe datos de tarjeta. |
| S-04 | Webhooks verificados, idempotentes, con consulta a la API y registro de procesamiento (6.4). |
| S-05 | Registro de cuotas con bruto, comisión MP, comisión Lotus y neto; cada cuota una sola vez y al comercio correcto. |
| S-06 | Vista del comercio: planes, suscriptores, cuotas, saldo. Aislamiento entre comercios verificado. |
| S-07 | Panel admin: saldos y registro de pagos manuales; el saldo nunca queda negativo por un pago registrado. |
| S-08 | Pausar/archivar plan: deja de aceptar nuevas suscripciones; las existentes siguen su curso en Mercado Pago (cancelar suscripciones existentes queda fuera de esta entrega). |
| S-09 | Requisito de producción: revisión legal del modelo de recaudo y aprobación explícita antes de usar credenciales productivas. |

## 8. Pruebas de aceptación clave

- Plan de 3 cuotas mensuales de $1.000.000 en test: página pública muestra "3 cobros de $1.000.000 · total $3.000.000"; suscripción con tarjeta de prueba de Mercado Pago aparece en el dashboard del comercio correcto.
- Cuota aprobada → una sola fila en `charges`, saldo = neto. Webhook repetido o concurrente → sin duplicados. Firma inválida → 401 sin cambios. Recurso de otro comercio/ambiente → sin cambios.
- Cuenta B no ve planes, suscriptores ni saldo de A; un comercio no puede insertar `charges` ni `payouts` desde el cliente.
- Admin registra transferencia → saldo baja; transferencia mayor al saldo → rechazada.
- Cuota de $1.000.000 aprobada, ya pagada al comercio, luego reembolsada → un único ajuste de −neto; saldo negativo; la siguiente cuota aprobada lo compensa. Evento de reembolso repetido → sin ajuste duplicado.
- Vista previa "Recibirás aprox." y pantalla de Saldo muestran comisión Lotus e IVA por separado.

## 9. Decisiones tras la revisión (decisión de Claude, corregible)

- **Datos de cuentas reales.** Las cuentas de Supabase **no** reciben datos sintéticos. La tabla `transactions` y el aprovisionamiento sintético de B-02 se retiran del esquema real; los datos sintéticos quedan solo en la demo local. En el dashboard de cuentas reales: *Ingresos* = bruto de cuotas aprobadas, *Comisiones* = MP + Lotus, *Neto* = Ingresos − Comisiones, *Enviado* = pagos manuales recibidos por el comercio. El donut por método se reemplaza por "cobrado por plan"; el estado de cuotas se muestra en la tabla. Se mantienen las reglas de rangos y buckets de A-06.
- **Pausar/archivar se aplica también en Mercado Pago.** Al pausar o archivar, Lotus actualiza el estado del `preapproval_plan` en Mercado Pago para que el `init_point` guardado deje de aceptar suscripciones. Si aun así llega una suscripción para un plan no activo, se registra, se marca para revisión del admin y no se cancela automáticamente.
- **Pago sin cuenta de Mercado Pago.** La documentación de Colombia menciona pagar sin cuenta, pero no está claro si aplica al `init_point` de un plan. Primera tarea de la integración: verificarlo en test. Si el checkout del plan exige iniciar sesión en Mercado Pago, se pasa a crear la suscripción sin plan (`POST /preapproval` con `payer_email`) desde la página de Lotus, manteniendo el mismo modelo de datos.

## 10. Lo que queda a criterio del builder

- Estructura de carpetas y rutas internas, componentes, librería de validación, uso del SDK oficial de Mercado Pago o fetch directo (verificar versión y docs actuales).
- Formato de `public_slug`, diseño de la página pública dentro del design system blanco/morado.
- Cómo simular cobros recurrentes en test (Mercado Pago no cobra la segunda cuota en minutos): herramienta interna o script que reproduzca webhooks firmados contra el entorno local.
- Migraciones de Supabase versionadas y seeds de prueba.
- Detalle exacto de campos de Mercado Pago (`fee_details`, relación `authorized_payment` → `payment`): verificar contra la documentación de Colombia y respuestas reales de test antes de fijar el contrato.
