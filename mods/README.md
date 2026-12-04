# Mods de Claude Code

Copia de dos mods de Claude Code que usa Daniel mientras trabaja en Lotus. No forman parte de la app (la carpeta está excluida de `tsc` y ESLint de Next). La copia que carga Claude Code está en `~/.claude/dev-mods/<sesión>/`.

| Mod | Qué muestra | Acción |
|---|---|---|
| `cache-caliente` | Cuenta regresiva hasta que el caché de prompt de la sesión se enfríe (TTL 5 min o 1 h), o “Caché frío” con los tokens que habría que volver a procesar | Botón **Mantener caliente** (tecla `w` con la banda enfocada) o `/warm [horas|off]`: renueva el caché poco antes de que expire durante 3 h (máx. 12) desde tu último mensaje. En macOS mantiene `caffeinate -i -s` activo mientras tanto |
| `contexto` | `Contexto 65 % ████████░░░░ 130k de 200k` | Botón **Compactar** (tecla `k`): lo mismo que `/compact`. Se oculta mientras corre un turno |

## De dónde salen los datos

- Caché: `$.session.usage().promptCache` (`expiresAt`, `ttl`, `recacheTokens`) y el evento `session.measure`. Son las mismas cifras de la status line, no una estimación del mod.
- Renovación: `$.model.fork` con un mensaje mínimo sobre la conversación cacheada. El API reinicia el TTL al leer el caché. Cada ping cuesta una lectura de caché de toda la conversación (~10 % del precio de entrada) más unos pocos tokens.
- Contexto: `$.session.usage().context` y `session.measure`. Compactar: `$.session.compact()`.

## Límites

- El keep-warm solo funciona mientras Claude Code siga abierto y el Mac despierto. `caffeinate` evita el reposo por inactividad, pero no el de cerrar la tapa en batería.
- Se detiene solo si un ping falla o encuentra el caché ya frío, o al pasar las horas pedidas sin mensajes tuyos.
- No hay API para alargar el TTL más allá de 1 h ni para evitar que la sesión se cierre o se reinicie; solo se puede renovar el caché.

## Probar

```bash
claude plugin validate mods/cache-caliente
claude plugin test mods/cache-caliente
claude plugin test mods/contexto
```
