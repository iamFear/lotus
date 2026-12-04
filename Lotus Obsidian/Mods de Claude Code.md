---
title: Mods de Claude Code
tags:
  - lotus
  - herramientas
  - claude-code
revisado: 2026-12-04
---

# Mods de Claude Code

Dos mods de Claude Code que acompañan el trabajo en Lotus. No son parte del producto. El código está en `mods/` (copia) y en `~/.claude/dev-mods/` (la que se carga). Detalle técnico en `mods/README.md`.

| Mod | Muestra | Botón |
|---|---|---|
| **cache-caliente** | Cuánto falta para que el caché de prompt de la sesión se enfríe, o que ya está frío y cuántos tokens volvería a procesar el próximo mensaje | **Mantener caliente** o `/warm [horas\|off]`: renueva el caché poco antes de que expire, 3 h por defecto desde tu último mensaje |
| **contexto** | Porcentaje y tokens del contexto usados, con una barra | **Compactar**: lo mismo que `/compact`, solo entre turnos |

> [!info] Datos reales, no simulados
> Ambos leen las cifras que el propio Claude Code expone a los mods (`promptCache` y `context`, las de la status line). El keep-warm usa un fork mínimo de la conversación, que lee el caché y reinicia su TTL. Cada renovación cuesta una lectura de caché de toda la conversación.

> [!warning] Límites
> - Solo funciona con Claude Code abierto y el Mac despierto. En macOS el mod mantiene `caffeinate` mientras el keep-warm está activo, pero cerrar la tapa en batería lo duerme igual.
> - Ninguna API permite alargar el TTL más allá de 1 h ni evitar que la sesión se cierre o reinicie; solo se puede renovar el caché antes de que expire.

Reemplazan al mod combinado `cache-countdown` (2 dic 2026), que hacía ambas cosas en un solo mod y estimaba la expiración desde el uso de cada petición. Ahora la cuenta sale directamente de `promptCache.expiresAt`.

Volver a [[Inicio]].
