---
title: Operación local y fuentes
tags:
  - lotus
  - desarrollo
revisado: 2026-12-04
---

# Operación local y fuentes

Desde la raíz del repositorio, el plan de sprints indica Node.js 22 LTS. En la revisión del 4 de diciembre, Node 26.12.1 y npm 12.2.2 ejecutaron lint y TypeScript. La demo usa datos locales del navegador.

```bash
npm ci
npm run dev
```

Abrir [Lotus en local](http://localhost:3000). Credencial pública de prueba: `demo@lotus.co` / `lotus123`. Usar una segunda cuenta ficticia para probar separación y persistencia.

```bash
npm run lint
npx --no-install next typegen
npx --no-install tsc --noEmit --incremental false
npm run build
```

Para cambios de comportamiento, actualizar los IDs afectados en la spec, implementar y registrar resultados en el plan de sprints. Antes de editar código de Next.js, `AGENTS.md` indica consultar las guías incluidas en `node_modules/next/dist/docs/`.

## Fuentes del repositorio

Las rutas de la tabla se interpretan desde la raíz de Lotus, un nivel por encima de este vault.

| Fuente | Uso |
|---|---|
| `docs/SPEC.md` | Requisitos A-01 a A-08, B-01 a B-07, reglas de métricas y QA-01 a QA-06. |
| `docs/SPRINTS.md` | Plan del 24 de noviembre, evidencia histórica y definición de terminado. |
| `docs/superpowers/specs/2026-11-27-suscripciones-mercadopago-design.md` | Borrador más reciente. Decisiones, arquitectura propuesta, IDs S-01 a S-09 y pruebas de aceptación. |
| `Lotus-Propuesta-Suscripciones.pdf` y `scripts/generar_propuesta_suscripciones.py` | Propuesta para el equipo, ejemplo económico y decisiones comerciales por confirmar. |
| `Lotus-Informe-Ejecutivo-para-equipo.pdf` y `scripts/generar_informe.py` | Contexto histórico de mercado, segmentos y plan original. Sus cifras de mercado y tarifas no se verificaron en esta revisión. |
| `docs/BUSINESS-MODEL.md` | Hipótesis freemium, comisiones y objetivos comerciales. |
| `docs/DESIGN-SYSTEM.md`, `docs/TECH-STACK.md`, `CLAUDE.md` | Guías de trabajo y contexto. Las menciones de Next.js 14 y la variante navy/emerald corresponden a versiones históricas. |
| `package.json`, `package-lock.json`, `src/`, `supabase/migrations/` | Dependencias y comportamiento observado. El README actual conserva texto del inicio de Next.js. |

Volver a [[Inicio]] o revisar la evidencia resumida en [[Estado actual]].
