---
title: Guardado de tarjetas con Wompi
tags:
  - lotus
  - pagos
  - seguridad
  - decision
revisado: 2026-12-04
---

# Guardado de tarjetas con Wompi

> [!success] Decisión del 4 de diciembre de 2026
> Lotus usa **Wompi en sandbox** (llaves de prueba, sin dinero real) en lugar de Mercado Pago. Wompi no trae planes de suscripción, así que Lotus guarda una fuente de pago por cliente y **cobra cada cuota por su cuenta**. Reemplaza el diseño de [[Suscripciones con Mercado Pago]], que queda como referencia histórica.

## Principio: Lotus nunca toca el número de la tarjeta

El número, el vencimiento y el CVV los captura y tokeniza Wompi. Lotus solo recibe y guarda identificadores. Eso evita cualquier bóveda de tarjetas propia (sin costo extra) y deja el alcance PCI en el mínimo posible.

## Flujo paso a paso

| # | Dónde | Qué pasa |
|---|---|---|
| 1 | Servidor de Lotus | Pide a Wompi los dos *acceptance tokens* (política de privacidad y tratamiento de datos personales) con la llave pública y los muestra al pagador para que los acepte. |
| 2 | Navegador del pagador | El **Widget de Wompi en modo tokenización** (`data-widget-operation="tokenize"`, alojado por Wompi) recibe la tarjeta y devuelve un **token de tarjeta**. El token es de un solo uso y vence pronto, así que se usa de inmediato. |
| 3 | Servidor de Lotus | `POST /v1/payment_sources` con la **llave privada**: `type: CARD`, el token, el correo del cliente y los dos acceptance tokens. Wompi responde con el **id de la fuente de pago** y estado `AVAILABLE`. |
| 4 | Base de datos | Se guardan solo: id de la fuente de pago, marca, últimos 4 dígitos, mes y año de vencimiento (los datos visibles vienen de la respuesta del token), estado y a quién pertenece. |
| 5 | Tarea programada | Cada día revisa qué cuotas vencen y, por cada una, crea `POST /v1/transactions` con `payment_source_id`, `amount_in_cents`, `currency: COP`, la firma de integridad y `recurrent: true` (credencial guardada, mejora la aprobación con Visa y Mastercard). |
| 6 | Webhook | `POST /api/webhooks/wompi` recibe el resultado, **verifica la firma del evento**, consulta la transacción y actualiza la cuota. La notificación solo avisa; el estado real se confirma contra la API. |

## Qué guardamos y qué no

| Guardamos | Nunca guardamos |
|---|---|
| Id de la fuente de pago de Wompi | Número completo de tarjeta |
| Marca (Visa, Mastercard…) | CVV, en ningún momento |
| Últimos 4 dígitos | Tokens de tarjeta de un solo uso, una vez creada la fuente |
| Mes y año de vencimiento | Llaves de Wompi en el código, en el navegador o en logs |

## Seguridad aplicada

- **Llaves privadas solo en variables de entorno del servidor** (nunca con prefijo `NEXT_PUBLIC_`). La llave pública sí puede ir al navegador. La plantilla `.env.example` lleva solo placeholders.
- Crear fuentes de pago y transacciones **solo desde el servidor**; la base nunca se escribe desde el cliente (coincide con B-03 de la spec).
- Tabla de fuentes de pago con **RLS** por comercio y escritura solo con la llave de servicio de Supabase, también del lado servidor.
- **Idempotencia**: la `reference` de cada cobro es única y determinista (por ejemplo `suscripcion + periodo`), de modo que un reintento de la tarea no cobra dos veces.
- Webhooks con firma verificada, registro de eventos recibidos y reproceso seguro. No registrar cuerpos de petición con tokens ni llaves.
- Tarea programada protegida con un secreto propio; no debe ser invocable públicamente.
- Cancelación: el pagador puede cancelar y Lotus anula la fuente de pago en Wompi (validar el endpoint de anulación para tarjetas en sandbox).

## Alcance PCI y costo

- Con el widget de tokenización alojado por Wompi, el número de tarjeta no pasa por servidores ni por código de Lotus. En principio el alcance queda en el nivel más bajo, el del cuestionario **SAQ A**. Wompi no lo declara en su documentación, así que hay que confirmarlo con Wompi o con el adquirente antes de producción.
- **No hay costo de bóveda**: el almacenamiento seguro lo da Wompi dentro de sus tarifas por transacción. Una tarjeta guardada no cobra mensualidad aparte.
- Si en vez del widget se armara un formulario propio que envíe la tarjeta a la API de Wompi, el alcance PCI subiría (la página de Lotus influiría en la seguridad del pago). Por eso se usa el widget.

## Pendiente de validar en sandbox

- Que el widget de tokenización devuelva marca, últimos 4 y vencimiento tal como se espera.
- Comportamiento de **3D Secure** al crear la fuente de pago y en cobros posteriores sin presencia del cliente.
- Qué hacer ante una tarjeta vencida, rechazada o con fondos insuficientes: reintentos, avisos y suspensión.
- Tarifa real de Wompi para el modelo de precios. La cifra conversada (4,49 % + $1.200) no está verificada.
- Mecanismo de la tarea programada en Vercel y su límite de duración frente al número de cuotas por día.
- Qué cuenta de Wompi recibe el dinero. Con una sola cuenta, el comercio no usa llaves propias; si algún día las usa, Lotus tendría que guardarlas cifradas.

Documentación oficial: [fuentes de pago y tokenización](https://docs.wompi.co/en/docs/colombia/fuentes-de-pago/). Relacionado: [[Hoja de ruta y decisiones]], [[Supabase y entornos]] y [[Producto y negocio]].
