---
title: Reglas para agentes
tags:
  - lotus
  - herramientas
  - claude-code
revisado: 2026-12-08
---

# Reglas para agentes

Cómo reparte Claude Code el trabajo en Lotus. La regla vinculante está en `CLAUDE.md` (sección «Delegación de agentes»); esta nota la resume. Son las mismas reglas que en Astodev, adoptadas el 8 dic 2026.

| Tipo de tarea | Quién la hace | Qué hace el modelo principal |
|---|---|---|
| Leer o extraer mucha información repetitiva (paneles, correos, páginas, muchos archivos, pasar datos a CSV) | Subagente **Haiku** | Define el esquema de salida y la ruta, lanza el subagente, revisa una muestra y saca conclusiones |
| Programar (código, estilos, migraciones, scripts, pruebas, bugs) | Subagente **Sonnet**, esfuerzo medio | Define qué cambiar según la spec y el criterio de terminado, lanza el subagente, revisa el diff, verifica en navegador y actualiza `docs/SPRINTS.md` y el vault |

> [!warning] Límites de los subagentes
> - Haiku solo lee: no envía, borra, archiva ni cambia nada, y no copia secretos.
> - Sonnet corre lint, TypeScript, pruebas y build, pero no hace commit ni push, no aplica migraciones a la base real ni toca paneles externos, salvo que Daniel lo pida.

Volver a [[Inicio]].
