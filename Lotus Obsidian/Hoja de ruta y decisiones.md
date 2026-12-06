---
title: Hoja de ruta y decisiones
tags:
  - lotus
  - roadmap
revisado: 2026-12-06
---

# Hoja de ruta y decisiones

Los documentos del 24 de noviembre plantean Sprint 4 (estabilizar la demo), Sprint 5 (Supabase) y Sprint 6 (cobro COP en sandbox con Wompi como candidato, que es la opción vigente). El borrador del 27 de noviembre proponía Mercado Pago, hoy descartado. El borrador del 27 de noviembre recoge la elección de Mercado Pago para suscripciones y propone empezar por Supabase, seguir con planes y webhooks, luego saldos y transferencias, y retomar después el Sprint 4 original. Falta constancia de aprobación del equipo y que esos cambios pasen a la spec y al plan de sprints.

| Hito | Evidencia para cerrar |
|---|---|
| Alinear alcance | Aprobar o ajustar el borrador, incorporar S-01 a S-09 en la spec, resolver B-02 y fijar cuándo cerrar la demo. |
| Identidad y datos | Mismo comercio en dos navegadores, sesión comprobada, aislamiento con dos cuentas y anónimo, permisos de escritura verificados. |
| Plan y suscripción en test | Tres cuotas mensuales de ejemplo, enlace público, verificación de checkout, alta y primera cuota visible para el comercio correcto. |
| Saldo y operación interna | Cálculo conciliable, reversos, reintentos, permisos y registro de transferencia por un administrador. |
| Estabilizar demo | Validar QA-01 a QA-06, lint, TypeScript, build y recorrido móvil. La posición de este hito sigue abierta. |
| Pilotos | Reclutar 3–5 negocios para pruebas. Definir quién gestiona cuenta de proveedor, soporte y transferencias. Producción exige aprobación separada. |

## Decisiones confirmadas (4 de diciembre de 2026)

Daniel confirmó estas decisiones. Prevalecen sobre lo que digan los documentos del 24 y 27 de noviembre.

- **Next.js se queda.** No se migra el framework de la app.
- **Wompi sandbox, no Mercado Pago.** Decisión revisada el mismo día: la mañana eligió Mercado Pago y por la tarde se pasó a Wompi, que permite llaves de prueba sin esperar aprobación y cobra menos (cifra por validar). Wompi no tiene planes de suscripción: Lotus guarda la fuente de pago y cobra cada cuota. Ver [[Guardado de tarjetas con Wompi]].
- **Una sola cuenta receptora.** Por ahora todos los cobros entran a la cuenta de Daniel en Wompi, no a una cuenta empresarial de Lotus. Cambiarla antes de dinero real es una decisión pendiente.
- **21st.dev** se usa para el desarrollo de la interfaz (MCP configurado a nivel de usuario; falta autenticar).
- **Las cuentas nuevas empiezan vacías.** Sin movimientos ni datos sintéticos. Solo la cuenta demo conserva el seed determinista. Esto cierra la pregunta abierta sobre el dataset sintético.
- **Repositorio privado en GitHub** (`iamFear/lotus`, rama `main`) como fuente del código y de estas notas.

## Decisiones registradas en el borrador

- El producto se concentra en cobros recurrentes con tarjeta mediante un enlace explicativo y checkout alojado.
- El borrador proponía Mercado Pago (ya no vigente). Se conserva la idea de una cuenta receptora única con transferencias manuales registradas desde un panel interno.
- Los reversos descuentan el neto de la cuota, incluso si el comercio recibió el pago. El saldo puede compensarse con cuotas posteriores.

## Decisiones abiertas

- **Producto y desarrollo.** Confirmar el orden de entregas, los responsables y el entorno compartido. Acordar rangos y buckets de Bogotá. Dataset sintético: resuelto, las cuentas nuevas empiezan vacías.
- **Integración.** Validar checkout sin cuenta, eventos, estados, límites, referencias y desglose de comisiones con respuestas de prueba. Acordar el mecanismo de recuperación y reproceso de eventos.
- **Negocio.** Validar comisiones, tratamiento del IVA y fórmula visible de neto. Asignar responsable de la cuenta de proveedor y frecuencia operativa de transferencias.
- **Salida a producción.** Revisar el modelo de recaudo y transferencias, confirmar el alcance y obtener aprobación explícita antes de procesar fondos reales.

El backlog histórico incluye conciliación, más canales, QR o API comercial, USD/FX, DIAN y automatización de payouts. El borrador de suscripciones sitúa esas extensiones después del circuito de prueba. Consulta [[Estado actual]], [[Supabase y entornos]] y [[Suscripciones con Mercado Pago]].

## Actualización del 6 de diciembre

- **Links de suscripción con pasarela simulada (B-08 a B-15)** implementados como etapa B1.5, antes de B2. Ver [[Capa de pagos]] y el Sprint 5.5 de `docs/SPRINTS.md`.
- **Discrepancia por resolver:** el 4 dic se decidió Wompi sandbox; el encargo del 6 dic habla de Mercado Pago como pasarela final. La capa de pagos es agnóstica; Daniel debe confirmar cuál adaptador se escribe primero.
- **Tarifa:** el mock usa 4,49 % + $1.200 por cuota (modalidad de recaudo en cuenta de Lotus, ver [[Comisión por transacción]]). La modalidad de cuenta propia (1,5 % + $300) no está implementada.
- **Siguiente:** definir `SUPABASE_SERVICE_ROLE_KEY` (la migración ya está aplicada desde el 6 dic), prueba de punta a punta en el dominio desplegado, límite de tasa/captcha en el checkout público, tarea programada de cobros, webhook y adaptador real, QR.

