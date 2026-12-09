# Lotus — Especificación de producto y desarrollo

**Versión 1.1 · 24 de noviembre de 2026 · MVP simulado y propuesta de beta conectada**

Plan de implementación y evidencia de cierre en [SPRINTS.md](SPRINTS.md).

## 1. Problema y objetivo

Lotus busca que negocios colombianos entiendan cuánto recibieron, cuánto enviaron y qué explica su neto. El MVP valida la experiencia de análisis con datos ficticios. La beta propuesta añade una cuenta persistente y un flujo de cobro de prueba para validar que un pago aparece correctamente en el tablero.

| Usuario | Trabajo que necesita resolver |
|---|---|
| Freelancer exportador | Compartir un enlace de cobro y entender cuánto recibiría en COP. |
| Hotel boutique o negocio turístico | Identificar pagos de reservas y consultar su flujo de ingresos y egresos. |
| Comercio electrónico | Verificar transacciones por canal y entender las deducciones que afectan su liquidación. |

El informe ejecutivo prioriza freelancers y hoteles boutique para la validación inicial. El modelo freemium de Starter, Grow y Scale describe la estrategia comercial. Precios, límites de planes y cargos automáticos quedan para una decisión posterior. Como meta propuesta de validación del MVP, al menos 4 de 5 participantes deben poder localizar el neto del último mes y explicar cómo se calcula sin ayuda del facilitador. Registrar resultado, confusiones y abandono por sesión.

## 2. Estado comprobado y etapas

| Etapa | Resultado esperado | Evidencia disponible al 24 de noviembre |
|---|---|---|
| A · MVP simulado | Landing, cuenta local y tablero individual con un año de transacciones ficticias. | Las cuatro rutas existen. Las funciones locales de registro, login, persistencia y logout pasaron una prueba aislada con dos cuentas. El gráfico de área no cuadra con ingresos. ESLint reporta dos errores en el dashboard. |
| B1 · Beta con Supabase | Autenticación y persistencia compartidas entre navegadores. Las cuentas reales empiezan **vacías** (sin datos sintéticos); solo la cuenta demo local conserva el seed. | En curso (6 dic 2026): proyecto `lotus` con dos migraciones versionadas en `supabase/migrations/`, registro, login y logout con Supabase Auth y hCaptcha, y dashboard leyendo de Postgres bajo RLS. La demo local se abre solo con un botón explícito. |
| B1.5 · Links de suscripción con pasarela simulada | El comercio crea links de cobro recurrente (valor, frecuencia, número de cobros), el suscriptor los abre en una página pública, acepta y queda suscrito con cobros de prueba, y el comercio gestiona links y suscriptores. | Implementado el 6 dic 2026 sobre una capa de pagos con proveedor `mock` (ningún dinero real, ninguna tarjeta). Verificado con pruebas unitarias, SQL en Postgres embebido y compilación; migración aplicada a la base real el 6 dic; falta la prueba autenticada de punta a punta (ver B-08 a B-15). |
| B2 · Beta de pagos de prueba | Un cobro COP en sandbox y su evento verificado aparecen en el dashboard del comercio correspondiente. | Proveedor por confirmar: Wompi en sandbox (decidido el 4 dic 2026) o Mercado Pago (encargo del 6 dic). La capa de pagos de B1.5 es agnóstica: integrar cualquiera es escribir un adaptador y su webhook. Wompi no tiene planes de suscripción: Lotus guarda la fuente de pago y cobra cada cuota. No hay adaptador real, endpoints de pago ni webhooks en el código. |
| C · Operación comercial | Cobros y liquidaciones reales con alcance, roles y requisitos aprobados. | Visión futura. Requiere un proyecto y una decisión de lanzamiento propios. |

En A se pueden consultar movimientos simulados. El checkout, los links/QR de cobro, la API comercial, el desglose fiscal, USD/FX, DIAN, los desembolsos, los roles y la facturación de planes quedan fuera de su entrega. B2 incorpora únicamente un circuito de prueba en COP. Cualquier piloto con fondos reales requiere aprobación separada y revisión especializada antes de comprometer alcance o fechas.

### Fuentes y decisiones de la revisión

| Fuente | Uso en esta especificación |
|---|---|
| [Código de la app](../src/app/), [lógica local](../src/lib/demo.ts), [package.json](../package.json) y [lockfile](../package-lock.json) | Fuente del comportamiento implementado. Next.js 16.4.6, React 19.3.0, TypeScript, Tailwind 4.3.3 y Recharts 3.11.0 según el manifiesto y lockfile. |
| [Migraciones Supabase](../supabase/migrations/), [cliente](../src/lib/supabaseClient.ts) y [variables de entorno](../.env.example) | Punto de partida de B1, pendiente de integración y pruebas de políticas. |
| [Design system](DESIGN-SYSTEM.md) y [CSS global](../src/app/globals.css) | Para el MVP se conserva la UI blanca y morada implementada, con fondo lavanda. El prompt anterior y el informe describen una variante navy/emerald. |
| [Tech stack](TECH-STACK.md), [modelo de negocio](BUSINESS-MODEL.md) e [informe ejecutivo](../Lotus-Informe-Ejecutivo-para-equipo.pdf) | Contexto de arquitectura y negocio. Las menciones a Next.js 14, «auth real» y unas 1.800 operaciones son históricas. La prueba aislada generó 2.673 y 2.645 transacciones para dos cuentas, y el código no fija un conteo. Las tarifas y cifras del informe requieren validación aparte si se usan para decidir precios o contratar proveedores. |
| [README](../README.md) y [generador del informe](../scripts/generar_informe.py) | El README es el inicial de Next.js. El generador usa una ruta absoluta local y contiene el texto histórico del PDF. |

## 3. Requisitos del MVP simulado

| ID | Requisito | Criterio de aceptación | Situación |
|---|---|---|---|
| A-01 | Landing y alcance visible | Desde `/`, los CTA llegan a `/login` y `/register`. Landing, auth y dashboard identifican los datos como simulados y presentan los cobros e integraciones como futuros mientras estén pendientes. | Corregido el 8 dic (A-09): la landing marca «Disponible (beta)» y «Próximamente», los métodos de pago figuran como planeados y el login ya no muestra cifras de mercado sin fuente. |
| A-02 | Registro local | Dado un correo válido, una contraseña de al menos seis caracteres y los campos opcionales de nombre/negocio, el registro crea una cuenta y abre el dashboard. El correo se recorta y normaliza a minúsculas. Los blancos opcionales usan el prefijo del correo y «Mi negocio». Correo duplicado, correo inválido o contraseña corta muestran error y permiten corregir. | Implementado. Pendiente de volver a recorrer la UI y cubrir errores de almacenamiento. |
| A-03 | Login y cuenta demo | Una cuenta válida abre el dashboard. Un correo inexistente ofrece el registro con ese correo precargado. Una contraseña incorrecta no concede acceso. En un navegador limpio, un clic en Entrar con las credenciales públicas `demo@lotus.co` / `lotus123` abre la cuenta demo, y un segundo intento reutiliza cuenta y datos. Los intentos de otros correos no crean ni activan la sesión demo. | Login local probado en funciones. El aprovisionamiento actual se dispara para todos los intentos y depende de un import asíncrono y una espera fija. |
| A-04 | Sesión y cierre de sesión | Recargar conserva la sesión local. Abrir `/dashboard` sin sesión redirige a `/login` sin mostrar transacciones. Cerrar sesión lleva a `/` y volver al dashboard exige login. El control de cierre es visible en escritorio y móvil. Tras cambiar de cuenta, se muestran únicamente sus datos. | El dashboard comprueba la sesión en el cliente. Desde el 8 dic, en móvil se cierra sesión desde el menú de cuenta de la barra superior (A-09). |
| A-05 | Datos sintéticos por cuenta | Una cuenta nueva recibe movimientos para una ventana móvil de hasta 365 días, con generación reproducible al fijar el correo y la fecha base. Volver a entrar conserva los registros guardados mientras sigan al día; si el movimiento más reciente tiene más de 36 h, el dataset se regenera (mismo correo, misma secuencia) hasta la fecha actual para que Día y Semana no queden vacíos. Las fechas del seed siguen el calendario de `America/Bogota`. Ante almacenamiento indisponible o dañado, se informa el error sin dejar una sesión utilizable a medias ni mostrar movimientos de otra cuenta. | Persistencia local y separación por cuenta verificadas en funciones. Falta cubrir recuperación y fallos parciales en el flujo completo. |
| A-06 | Rangos y gráficos coherentes | Mes abre por defecto. Día, Semana, Mes y Año aplican la misma ventana a KPIs, gráficos y tabla. La suma del área iguala a Ingresos. Las barras muestran egresos y neto negativo cuando corresponda. Con un rango vacío, KPIs en cero y tabla en estado vacío. Ver reglas y casos de prueba abajo. | Corregido (4 dic): `src/lib/metrics.ts` aplica un único corte `ahora` con ventana móvil [inicio, fin), buckets en hora de Bogotá (2 h / día / mes) y el área suma solo las recibidas aprobadas del rango. La barra de Neto conserva el signo (rojo si es negativo). Probado en `scripts/tests/metrics.test.mts`. |
| A-07 | Búsqueda y paginación | La tabla busca por cliente, concepto, método, estado y monto sin distinguir mayúsculas. Ordena de más reciente a más antiguo y muestra hasta doce filas por página. Cambiar búsqueda o rango vuelve a la primera página. La búsqueda afecta únicamente la tabla. | Implementado. El reinicio de página ocurre en los manejadores (sin el efecto que rompía ESLint). |
| A-09 | Experiencia móvil de nivel profesional | A 360–430 px, todas las pantallas (landing, login, registro, dashboard, links, suscriptores, checkout `/p/<slug>` y autogestión `/s/<token>`) se usan sin zoom ni desplazamiento horizontal de la página, con la calidad de referencia de apps de pagos como Stripe o PayPal: (1) navegación autenticada con barra inferior fija de máximo 5 destinos, ícono y texto, que respeta el área segura (`env(safe-area-inset-bottom)`) y marca la página actual; cierre de sesión accesible desde la barra superior; (2) en móvil las listas de movimientos, links y suscriptores se muestran como filas o tarjetas legibles (nombre, detalle, monto y estado visibles sin desplazamiento lateral), y la tabla completa se conserva desde `md`; (3) controles táctiles de al menos 44 × 44 px y campos de texto de 16 px o más (iOS no hace zoom al enfocarlos), con teclado adecuado (`inputMode`, `autoComplete`, `enterKeyHint`) y mostrar/ocultar contraseña; (4) cifras en formato es-CO también en ejes y porcentajes («6,0 M», «88,1 %»), con dígitos tabulares; (5) íconos SVG coherentes, sin emojis como íconos; foco visible y respeto de `prefers-reduced-motion`; (6) estados de carga con esqueletos y estados vacíos con acción; (7) metadatos de viewport y `theme-color`; (8) la landing no presenta como disponibles funciones futuras (las marca «Próximamente», ver A-01). | Revisión móvil del 8 dic 2026: ver Sprint 5.6 en `SPRINTS.md`. |
| A-08 | Usabilidad y rendimiento | Flujos principales con teclado y a 360 px de ancho, foco visible, campos con nombre accesible, controles táctiles de al menos 44 px y contraste de texto normal de al menos 4,5:1. El desplazamiento horizontal queda dentro de la tabla. El objetivo de cambio de rango es un p95 inferior a 500 ms entre clic y actualización visible, con 3.000 registros y 20 cambios medidos en un navegador de escritorio. Registrar navegador, equipo y dataset. | Criterios por medir. Los campos de registro tienen placeholders, y varios controles carecen de una etiqueta asociada o nombre accesible. |

### Reglas de datos y métricas

- **Modelo de la demo.** `DemoUser` contiene `id`, `email`, `name`, `business`, `passHash` y `createdAt`. `Transaction` contiene `id`, `date` (ISO), `amount` (entero COP no negativo), `method`, `status`, `type`, `customer` y `description`. Métodos simulados: Tarjeta, PSE, Nequi, Bre-B y Link. Estados: aprobada, pendiente, fallida y reembolso. Direcciones: recibida y enviada. `lotus_users_v1`, `lotus_session_v1` y `lotus_tx_<id>_v1` identifican el almacenamiento local vigente.
- **Tiempo.** Regla propuesta para A-06: un único corte `ahora` por cálculo, con intervalos móviles de 24 h, 7, 30 y 365 días. Incluir el límite inicial y excluir el final. Conservar instantes en ISO y mostrar fechas y agrupar en `America/Bogota`. El área agrupa en bloques de dos horas para Día, por fecha para Semana/Mes y por mes calendario para Año. Cada movimiento del rango cae en un único bucket, incluidos los buckets parciales. Ordenar cronológicamente por identificador de fecha y usar etiquetas cortas para mostrar.
- **Universo de cálculo.** Sea `T` el conjunto de transacciones del rango, `R` sus recibidas aprobadas y `E` sus enviadas aprobadas. Las transacciones pendientes, fallidas y reembolsadas aparecen en la tabla y cuentan para el denominador de aprobación. En A los reembolsos no alteran el neto simulado.
- **Presentación.** Fechas y montos en formato `es-CO`. COP sin decimales y aprobación con un decimal. Calcular usando montos originales y formatear el resultado al mostrarlo.

| Métrica o componente | Definición |
|---|---|
| Ingresos | Suma de montos de `R`. |
| Enviado / costos | Suma de montos de `E`. |
| Neto simulado | Ingresos menos Enviado. Conserva su signo. |
| Conteo | Tamaño de `T`. El conteo mostrado junto a la tabla representa los resultados de búsqueda. |
| Ticket promedio | Ingresos dividido por el número de `R`, o cero si está vacío. |
| Aprobación | `100 × (tamaño de R + tamaño de E) / tamaño de T`, o cero si `T` está vacío. |
| Área | Suma de `R` por bucket. Su total coincide con Ingresos. |
| Donut por método | Montos y conteos de `R` y `E` agrupados por método, así que el total de montos es Ingresos más Enviado. Mostrar que incluye ambas direcciones. |
| Barras de flujo | Ingresos, Enviado y Neto con el mismo corte de tiempo. |

### Casos de aceptación reproducibles

| Caso | Datos y acción | Resultado esperado |
|---|---|---|
| QA-01 · Identidad local | Navegador limpio, demo en primer clic, login inválido, correo desconocido que enlaza a registro, duplicado con cambio de mayúsculas, dos cuentas, recarga y logout. | Se cumplen A-02 a A-05. El intento fallido no deja activa otra sesión. Sin sesión, el acceso directo al dashboard redirige. Revisar también en vista móvil. |
| QA-02 · Métricas | Dentro del rango: dos recibidas aprobadas PSE de 120.000 y 60.000 COP, una enviada aprobada Tarjeta de 40.000 COP y tres movimientos de 30.000, 20.000 y 10.000 COP en estado pendiente, fallida y reembolso respectivamente. | Ingresos 180.000, Enviado 40.000, Neto 140.000, Ticket 90.000, Aprobación 50,0 % y 6 transacciones. Área 180.000. Donut 220.000 en total. |
| QA-03 · Ventanas | Para cada rango, fijar reloj y añadir movimientos aprobados justo antes del inicio, en el inicio, justo antes del cierre y en el cierre. Incluir dos fechas consecutivas de la vista Mes, un cambio de año y un cruce de medianoche en Bogotá. | Solo entran los movimientos entre inicio inclusivo y fin exclusivo. Cada incluido se contabiliza una vez, los buckets quedan ordenados, y KPIs, gráficos y tabla coinciden. |
| QA-04 · Tabla y estados | Crear 13 filas coincidentes, ir a página 2, cambiar rango y búsqueda, probar búsqueda sin coincidencias. Usar también un rango sin datos y otro con Enviado superior a Ingresos. | Páginas de 12 y 1 fila, reinicio a página 1, búsqueda solo en tabla, ceros en rango vacío y Neto negativo en KPI y barras. |
| QA-05 · Degradación local | Simular error de lectura o escritura y recargar con una sesión sin usuario válido. Probar con una cuenta antigua que ya tiene dataset. | Aviso de error o salida a login según el caso, sin sesión nueva a medias. Los datos válidos anteriores se conservan. |
| QA-06 · Accesibilidad y velocidad | A 360 px recorrer registro, login, filtros, tabla y logout con teclado. Hacer la medición de rango de A-08. | Controles utilizables y evidencia del p95. Se puede cerrar sesión sin mostrar el sidebar de escritorio. |

## 4. Requisitos propuestos para la beta conectada

### B1 · Identidad y datos en Supabase

| ID | Requisito | Criterio de aceptación |
|---|---|---|
| B-01 | Sesión de Supabase con entornos explícitos | Alta, login, logout y recuperación de sesión usan Supabase Auth en beta, con comprobación antes de servir datos privados. La misma cuenta iniciada por separado en dos navegadores consulta el mismo perfil. Si un despliegue beta está mal configurado, presenta error de configuración. La demo local sigue disponible en su entorno y su identidad queda separada y solo se activa desde un botón explícito. El registro guarda nombre, apellido, correo, celular colombiano (+57 3XX XXX XXXX) y negocio opcional; la validación vive en el servidor y se repite como restricción en Postgres. La cuenta se confirma por correo antes de iniciar sesión. Los mensajes de error no revelan si un correo ya existe. |
| B-02 | Aprovisionamiento seguro y repetible | Crear el perfil como máximo una vez por usuario (trigger sobre `auth.users`). Las cuentas nuevas **no** reciben dataset sintético: empiezan vacías (decisión del 4 dic 2026). Repetir o ejecutar simultáneamente el alta conserva un único perfil. Las contraseñas, hashes y sesiones de `localStorage` no se trasladan. Los movimientos de sandbox se identifican por su fuente. |
| B-03 | Aislamiento de lectura y escritura | Verificar RLS y permisos con cuentas A y B y una sesión anónima. Cada cuenta ve solo su perfil y sus movimientos. Una cuenta de comercio no puede insertar, alterar ni borrar movimientos de pago. Las credenciales privilegiadas viven del lado servidor. El acceso a dashboard y a datos privados se comprueba también al solicitar los datos. |
| B-04 | Equivalencia del dashboard | El dashboard conserva las reglas de A-06 y A-07 al leer de Postgres (lectura paginada de 1.000 en 1.000 bajo RLS, `src/lib/transactions.ts`). Verificado el 4 dic con una cuenta de testing de 3.000 movimientos: KPIs de los cuatro rangos iguales a las agregaciones SQL. Una carga de 3.000 registros verifica que el conteo y las sumas incluyan todas las páginas aplicables. Cambiar de cuenta o cerrar sesión no deja datos de la sesión previa en pantalla. |

El esquema actual vincula `profiles.id` con `auth.users.id` y `transactions.user_id` con `profiles.id`. Las transacciones tienen `occurred_at`, `amount_cop`, `method`, `status`, `direction`, `customer` y `description`, e índice por usuario y fecha. Las políticas vigentes son de solo lectura para el cliente (`select` propio en `transactions`; `select` y `update` por columna en `profiles`); las escrituras de pago llegarán solo desde el servidor. Mantener tipos y restricciones equivalentes al traducir `date` a `occurred_at`, `amount` a `amount_cop` y `type` a `direction`. La identidad y la relación con el comercio se determinan por ID de usuario verificado, y el MVP mantiene un negocio por cuenta.

### B1.5 · Links de suscripción (pasarela simulada)

Se construye sobre una capa de pagos con interfaz de proveedor (`src/lib/payments/provider.ts`) y un proveedor `mock`. La pasarela real es **Mercado Pago en sandbox** (decisión del 8 dic): integrarla es implementar un adaptador de esa interfaz y su webhook (Sprint 6). **Lotus no procesa pagos reales ni guarda datos de tarjeta en esta etapa.** Los cobros de prueba se marcan `source = 'mock'` y se muestran como «prueba».

| ID | Requisito | Criterio de aceptación |
|---|---|---|
| B-08 | Crear link de suscripción | Un comercio autenticado crea un link con título, descripción opcional, valor por cuota (COP entero entre $1.600 y $20.000.000; $1.600 es el mínimo por cuota de Mercado Pago en Colombia), frecuencia (semanal, quincenal, mensual, bimestral, trimestral, semestral, anual) y duración: número de cobros (1 a 120) o hasta que el suscriptor cancele. El servidor valida y Postgres repite las restricciones. El total comprometido (`valor × cobros`) se calcula en servidor y base. El link recibe un identificador público no secuencial. |
| B-09 | Vista previa del checkout | El formulario del comercio muestra en vivo cómo verá el suscriptor el link: valor, cadencia, número de cobros, duración, total a pagar, fecha de la primera y de la siguiente cuota, y, por cuota, la comisión estimada de la pasarela, la comisión de Lotus si el modelo de cobro activo es por cuota, y el neto estimado (todo etiquetado «estimado»). Las retenciones no se estiman: dependen del régimen del comercio y la cifra real llega con cada cobro. La vista previa usa el mismo componente y las mismas funciones puras que el checkout real. |
| B-10 | Gestión de links | El comercio lista sus links con estado, suscriptores activos y total cobrado; los pausa, reactiva, archiva, duplica y edita título y descripción. Valor, frecuencia y número de cobros son inmutables una vez creado el link (los suscriptores existentes conservan las condiciones aceptadas). Un link pausado o archivado rechaza altas nuevas. |
| B-11 | Checkout público del suscriptor | `/p/<slug>` muestra las condiciones y recoge nombre, correo, celular opcional y la aceptación explícita de las condiciones. No pide ni guarda datos de tarjeta. Entradas inválidas, link inexistente o inactivo y reintentos se manejan sin revelar datos de otros. En esta etapa el cobro lo simula el proveedor `mock`. |
| B-12 | Suscripción y cobros | Al alta se cobra la cuota 1 y se registran las demás con calendario anclado a la fecha de inicio en `America/Bogota` (fin de mes sin deriva: 31 ene → 28 feb → 31 mar). Cada cobro es idempotente por (proveedor, referencia); no puede haber dos cuotas aprobadas del mismo número; las cuotas se cobran en orden; un cobro rechazado admite reintentos. Un mismo correo no puede tener dos suscripciones vivas al mismo link. |
| B-13 | Autogestión del suscriptor | El suscriptor recibe un enlace privado `/s/<token>` (256 bits; solo se guarda el hash SHA-256) para ver su calendario y cancelar. Cancelar es idempotente y detiene los cobros futuros. La página no se indexa y no envía el enlace en el `Referer`. |
| B-14 | Panel de suscriptores y seguimiento | El comercio ve sus suscriptores con estado, cuotas pagadas, próximo cobro y valor cobrado, y puede cancelar o simular el siguiente cobro (solo con el proveedor `mock`). El resumen calcula ingreso mensual recurrente (MRR) por equivalente mensual. Los cobros aprobados aparecen en el dashboard como movimientos con fuente `mock`. |
| B-15 | Aislamiento y seguridad de los datos de pago | RLS: cada comercio solo ve sus links, suscriptores y cobros. El cliente no puede escribir suscripciones, cobros ni movimientos de pago: solo funciones SQL ejecutables por `service_role` (`lotus_start_subscription`, `lotus_apply_charge`, `lotus_cancel_subscription`) desde el servidor. El acceso anónimo solo lee la ficha pública de un link por `get_public_link`. La llave de servicio vive únicamente en variables de entorno del servidor. |

**Comisiones (decisión del 8 dic).** Todos los cobros entran a **una sola cuenta de Mercado Pago, la de Lotus** (modelo de fondos «recaudo central»). Lotus lleva el saldo de cada comercio y se lo liquida. En sandbox no se mueve dinero; operar así con dinero real exige resolver antes los términos de la pasarela sobre cobros por cuenta de terceros y la parte tributaria (etapa C). Por eso:

- **Comisión de la pasarela (estimada).** Mercado Pago la descuenta en la cuenta de Lotus y Lotus la traslada al comercio, sin margen. La cuenta de Lotus recibe el dinero el mismo día, así que todos los cobros, en todos los planes, pagan la tarifa del mismo día: 3,29 % más $800 COP por cobro e IVA 19 % sobre la comisión. El plazo de retiro (T+X) no cambia la comisión: solo define cuándo puede retirar el comercio (mismo día en Premium y Pro; 14 días en Gratis). Además Mercado Pago aplica retenciones (en la fuente e ICA según la ciudad) que llegan desglosadas con cada cobro. Aritmética entera con un único redondeo al peso (mitades hacia arriba) en `src/lib/payments/fees.ts`. La cifra real llega con cada cobro.
- **Cómo gana Lotus.** Hay dos modelos de cobro en `src/lib/payments/billing.ts`, y uno solo activo:
  - **Planes Gratis, Premium y Pro (activo):** Gratis $0 (3 links, 25 suscriptores, $2.000.000 cobrados al mes, retiro a 14 días), Premium $29.900/mes (links ilimitados, 300 suscriptores, $15.000.000, retiro el mismo día, a 7 o a 14 días) y Pro $79.900/mes (suscriptores ilimitados, $60.000.000, hasta 5 usuarios). A medida por encima. Lotus no descuenta nada de cada cuota. Detalle en `docs/BUSINESS-MODEL.md`.
  - **Comisión por cuota (alterno, guardado):** 1,5 % + $300 COP por cuota aprobada, con la misma aritmética. Se activa cambiando el modelo activo.
- **Beta en sandbox:** Lotus es gratis y todos los comercios tienen los límites de Premium. Los planes se muestran solo para medir intención de compra.
- La tarifa anterior de recaudo central (4,49 % + $1.200 todo incluido) queda retirada.

**Contrato del adaptador de pagos.** Un proveedor implementa `PaymentProvider` (`startSubscription`, `chargeInstallment`, `cancelSubscription`) y devuelve referencias propias. Se registra en `src/lib/payments/index.ts` y se selecciona con `PAYMENT_PROVIDER`. El webhook (`/api/webhooks/<proveedor>`) debe validar autenticidad y llamar a `lotus_apply_charge`, que ya es idempotente. Ver la nota «Capa de pagos» en la bóveda.

### B2 · Cobro COP en sandbox

| ID | Requisito | Criterio de aceptación |
|---|---|---|
| B-05 | Crear cobro de prueba | Un comercio autenticado crea un cobro con concepto, monto válido y referencia única asociada a su identidad. El pagador abre un checkout alojado del proveedor de pruebas desde un enlace compartible. La interfaz identifica el ambiente sandbox y no recoge datos sensibles de pago en formularios de Lotus. |
| B-06 | Confirmar pago con eventos del proveedor | El servidor valida autenticidad, ambiente, referencia, monto y moneda contra el cobro registrado. Un evento válido actualiza el estado y su proyección en transacciones sin duplicar. Un evento falsificado, desconocido o que revierta de forma inválida un estado terminal no cambia el cobro. Repeticiones concurrentes y fallos parciales son recuperables. La redirección del navegador no confirma por sí sola el pago. |
| B-07 | Seguimiento y conciliación de prueba | Probar pago aprobado y fallido, evento duplicado y evento inválido. Para el aprobado, el comercio ve una sola fila con su referencia, método, monto y estado. Una cuenta distinta no ve esa fila. Las incidencias pueden investigarse con referencia y estado del procesamiento sin exponer secretos en los registros. |

### B2 · Mercado Pago (Sprint 6)

| ID | Requisito | Criterio de aceptación |
|---|---|---|
| B-16 | Saldo y datos de liquidación del comercio | El comercio registra en Ajustes los datos para recibir su dinero (titular, tipo y número de documento, banco, tipo y número de cuenta); se guardan en el servidor y en pantalla solo se ven los últimos 4 dígitos de la cuenta. Ve su saldo por liquidar = cobros aprobados − comisión de la pasarela − retenciones − comisión de Lotus − liquidaciones registradas, cuadrado al peso con sus cobros. El saldo se separa en **disponible** y **en camino** según el plazo de retiro de su plan (mismo día en Premium, Pro y A medida; 14 días en Gratis, contados desde la aprobación de cada cobro), no según la liberación de Mercado Pago. Las retenciones (en la fuente e ICA) se guardan por cobro; con el proveedor `mock` valen $0 y con Mercado Pago llegan con cada cobro. Ve su historial de liquidaciones (fecha, monto, referencia). Un link solo se activa si el comercio registró sus datos de liquidación; con el proveedor `mock` la regla no aplica, para no romper la demo. Los datos bancarios completos nunca llegan al navegador. |
| B-17 | Liquidación por el administrador | Solo los administradores de Lotus (lista de IDs en una variable de entorno del servidor) ven `/admin/liquidaciones`; cualquier otro usuario recibe 404. El panel lista comercios con saldo disponible y permite «Marcar como transferido» con monto y referencia. Registrar una liquidación es idempotente (repetir la misma no la duplica), no supera el saldo disponible del comercio y queda con referencia, fecha y autor. En la beta las transferencias son simuladas. Un comercio no ve saldos, datos ni liquidaciones de otro. |
| B-23 | Plan de Lotus para el comercio | El comercio ve su plan, su uso (links activos, suscriptores activos y monto cobrado del mes) y su plazo de retiro. Al llegar al límite de links o suscriptores no puede crear links ni recibir altas nuevas, con aviso al 80 % y al 100 %; al pasar el tope de monto tiene un mes de gracia. Los cobros a suscriptores existentes nunca se detienen. El plazo de retiro es el mismo día en Premium, Pro y A medida, y 14 días en Gratis; no cambia la comisión. El plan se descuenta del saldo por liquidar o se paga con una suscripción de Mercado Pago. *Pendiente: después de la beta.* |

**Contrato a registrar antes de construir B2.** Confirmar proveedor y métodos soportados en sandbox. Documentar formato del monto, identificadores de cobro y evento, validación oficial de autenticidad, correspondencia de estados y tratamiento de reintentos. Ruta prevista para Wompi: `POST /api/webhooks/wompi`, con verificación de `signature.checksum` (SHA-256 de las propiedades indicadas + `timestamp` + secreto de eventos) en tiempo constante. Diseño del guardado de tarjetas en la nota «Guardado de tarjetas con Wompi» de la bóveda.

## 5. Cambios dirigidos por especificación

1. **Definir.** Antes de implementar, actualizar los requisitos afectados, sus criterios observables y la etapa de entrega. Mantener los IDs. Registrar los cambios de alcance o fórmulas y su razón.
2. **Implementar.** Vincular cada tarea con al menos un requisito. Mantener regresiones reproducibles para fórmulas, rangos, aislamiento y los escenarios que motivan un cambio.
3. **Aceptar.** Ejecutar los criterios del requisito y registrar comando, caso, resultado y entorno en el sprint. Cambiar el estado con evidencia. Un criterio bloqueado queda abierto con su causa y el siguiente paso.

### Decisiones pendientes del equipo

| Decisión | Momento |
|---|---|
| Confirmar los rangos móviles, la zona horaria de Bogotá y la regla de buckets de A-06. | Al iniciar Sprint 4. Son las reglas propuestas en esta revisión. |
| Definir quién gestiona el entorno Supabase, el dominio y el acceso de prueba. | Antes de integrar B1 en un entorno compartido. |
| ~~Confirmar proveedor y rieles sandbox~~ (8 dic: Mercado Pago, una sola cuenta de Lotus que recauda y liquida). Priorizar enlace compartible por WhatsApp como primer flujo y revisar API pública después de validar la beta. | Al preparar Sprint 6. El orden del primer vertical es una propuesta. |
| Confirmar si procede USD/FX, conciliación, DIAN o payouts, con responsables y alcance. | Después de demostrar B2 y antes de comprometer una entrega posterior. |
