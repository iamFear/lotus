import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionPromptCache } from 'claude-code'

import type { Cache, Warm } from '../types'

// Mod 1 · cache-caliente
// Muestra cuánto le queda al caché de prompt de la sesión (dato real del engine:
// $.session.usage().promptCache.expiresAt) y, si lo activas, lo renueva poco
// antes de que expire con un fork mínimo de la conversación ($.model.fork), que
// lee el mismo prefijo cacheado y así reinicia su TTL.

const HOUR = 3_600_000
const MIN = 60_000
const DEFAULT_HOURS = 3
const MAX_HOURS = 12
const OFF: Warm = { isOn: false, until: 0, hours: DEFAULT_HOURS, pings: 0 }

const cache = atom({ plugin: 'cache-caliente', key: 'cache' } as const, null)
const warm = atom({ plugin: 'cache-caliente', key: 'warm' } as const, OFF)
const now = atom({ plugin: 'cache-caliente', key: 'now' } as const, 0)

const ttlMs = (c: Cache) => (c.ttl === '1h' ? HOUR : 5 * MIN)
// Margen antes de expirar para enviar el ping.
const marginFor = (c: Cache) => (c.ttl === '1h' ? 3 * MIN : 60_000)
const expiryOf = (c: Cache | null) => {
  if (c === null || c.expiresAt === undefined) return undefined
  return Math.max(c.expiresAt, c.renewedUntil ?? 0)
}

const fmtTokens = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n))
const fmtLeft = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

let isPinging = false
// caffeinate mientras el keep-warm está activo (solo macOS): sin él, si el Mac
// se duerme, los timers se paran y el caché expira igual.
let awake: AsyncGenerator<unknown, unknown> | undefined

async function fromEngine($: EngineInterface, pc: SessionPromptCache | undefined) {
  await update($, cache, prev => {
    if (pc === undefined) return prev
    const renewed = prev?.renewedUntil
    const keep = renewed !== undefined && renewed > (pc.expiresAt ?? 0) ? renewed : undefined
    return {
      expiresAt: pc.expiresAt,
      ttl: pc.ttl,
      recacheTokens: pc.recacheTokens,
      renewedUntil: keep,
    }
  })
}

async function stayAwake($: EngineInterface, isOn: boolean) {
  if (!isOn) {
    const a = awake
    awake = undefined
    await a?.return(undefined)
    return
  }
  if (awake !== undefined) return
  if ((await $.session.info()).platform !== 'macos') return
  const stream = $.process.spawn({ argv: ['caffeinate', '-i', '-s'] })
  awake = stream
  void (async () => {
    try {
      for await (const _ of stream) {
        // caffeinate no escribe nada; el bucle es la vida del proceso.
      }
    } catch {
      // no pudo arrancar: el keep-warm sigue, solo sin evitar el reposo
    } finally {
      if (awake === stream) awake = undefined
    }
  })()
}

async function setWarm($: EngineInterface, isOn: boolean, hours = DEFAULT_HOURS) {
  const t = await $.clock.now()
  const next: Warm = isOn ? { isOn: true, until: t + hours * HOUR, hours, pings: 0 } : OFF
  await update($, warm, () => next)
  await update($, now, () => t)
  await stayAwake($, isOn)
}

async function stop($: EngineInterface, why: string) {
  await setWarm($, false)
  $.ui.toast(`Keep-warm detenido: ${why}`)
}

// Una respuesta mínima sobre la conversación cacheada: renueva el TTL del prefijo.
async function ping($: EngineInterface) {
  isPinging = true
  try {
    const before = await read($, cache)
    const sentAt = await $.clock.now()
    const r = await $.model.fork({
      prompt:
        'Mensaje automático de un mod para mantener el caché de prompt. No hagas nada; responde solo "ok".',
    })
    if (!r.isAnswered) {
      await stop($, `el ping falló (${r.reason})`)
      return
    }
    if (r.usage.cache_read_input_tokens === 0) {
      await stop($, 'el caché ya se había enfriado')
      return
    }
    const { promptCache } = await $.session.usage()
    await fromEngine($, promptCache)
    const after = await read($, cache)
    if (before && after && (expiryOf(after) ?? 0) < sentAt + ttlMs(before) - 5_000) {
      // El engine no movió expiresAt por el fork: la lectura del API sí renovó el TTL.
      await update($, cache, c => (c ? { ...c, renewedUntil: sentAt + ttlMs(before) } : c))
    }
    await update($, warm, w => ({ ...w, pings: w.pings + 1 }))
  } finally {
    isPinging = false
  }
}

async function tick($: EngineInterface) {
  const t = await $.clock.now()
  const w = await read($, warm)
  const c = await read($, cache)
  const exp = expiryOf(c)

  if (w.isOn && t > w.until) {
    await stop($, `pasaron ${w.hours} h sin mensajes tuyos`)
    return
  }
  if (w.isOn && c && exp !== undefined && !isPinging && exp - t < marginFor(c)) {
    const isBusy = (await $.session.info()).state?.status === 'busy'
    // Un turno o un ping en marcha aún puede renovar el caché.
    if (!isBusy && !isPinging) {
      const currentCache = await read($, cache)
      const currentWarm = await read($, warm)
      const currentTime = await $.clock.now()
      const currentExpiry = expiryOf(currentCache)
      if (currentWarm.isOn && currentCache && currentExpiry !== undefined && !isPinging) {
        if (currentTime >= currentExpiry) {
          await stop($, 'el caché ya se había enfriado')
          return
        }
        if (currentExpiry - currentTime < marginFor(currentCache)) await ping($)
      }
    }
  }
  // Redibuja mientras hay una cuenta y una vez más al cruzar el vencimiento.
  if (w.isOn || (exp !== undefined && (t < exp || (await read($, now)) < exp))) {
    await update($, now, previous => Math.max(previous, t))
  }
}

const parseHours = (args: string): number | 'off' | 'invalid' | undefined => {
  const a = args.trim().toLowerCase()
  if (a === '') return undefined
  if (a === 'off' || a === 'stop' || a === 'no') return 'off'
  const n = Number(a.replace(',', '.').replace(/h$/, ''))
  if (!Number.isFinite(n) || n <= 0) return 'invalid'
  return Math.min(n, MAX_HOURS)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({
      name: 'warm',
      description: 'Mantiene caliente el caché de esta sesión: /warm [horas|off]',
    })
    const { promptCache } = await $.session.usage()
    await fromEngine($, promptCache)
    const w = await read($, warm)
    if (w.isOn) await stayAwake($, true) // tras una recarga del mod
    await update($, now, () => 0)
    $.clock.every(1000, () => {
      void tick($)
    })
    return started
  })

  on('session.measure', async ($, e, next) => {
    const result = await next(e)
    if (e.changed.includes('promptCache')) await fromEngine($, e.promptCache)
    return result
  })

  // Un mensaje tuyo reinicia la ventana del keep-warm.
  on('prompt.submit', async ($, e, next) => {
    try {
      const t = await $.clock.now()
      await update($, warm, w => (w.isOn ? { ...w, until: t + w.hours * HOUR } : w))
    } catch {
      // nunca bloquear tu mensaje por el mod
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.end', async ($, e, next) => {
    await stayAwake($, false)
    return next(e)
  })

  on('command.run', { command: 'warm' }, async ($, e) => {
    const arg = parseHours(e.args)
    if (arg === 'invalid') return { text: 'Uso: /warm [horas|off]. Indica un número de horas mayor que cero.' }
    const w = await read($, warm)
    if (arg === 'off' || (arg === undefined && w.isOn)) {
      await setWarm($, false)
      return { text: 'Keep-warm detenido.' }
    }
    const hours = arg ?? DEFAULT_HOURS
    await setWarm($, true, hours)
    return {
      text: `Keep-warm activado por ${hours} h desde tu último mensaje: renovaré el caché poco antes de que expire. Cada renovación es una lectura de caché de toda la conversación (cuesta ~10 % del precio normal de entrada).`,
    }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    const c = await read($, cache)
    const w = await read($, warm)
    const t = (await read($, now)) || (await $.clock.now())
    const exp = expiryOf(c)

    const toggle = (
      <Button
        key="warm"
        hotkey="w"
        variant={w.isOn ? 'secondary' : 'primary'}
        label={w.isOn ? 'Detener keep-warm' : 'Mantener caliente'}
        onPress={() => setWarm($, !w.isOn)}
      />
    )

    let status
    if (c === null || exp === undefined) {
      status = <Text dimColor>Caché: se mide con la primera respuesta </Text>
    } else if (exp - t <= 0) {
      const re = c.recacheTokens !== undefined ? ` ~${fmtTokens(c.recacheTokens)} tokens` : ' todo el contexto'
      status = <Text color="error">Caché frío: el próximo mensaje vuelve a procesar{re} </Text>
    } else {
      const left = exp - t
      const color = left < 2 * MIN ? 'error' : left < 10 * MIN ? 'warning' : 'success'
      status = (
        <Text color={color}>
          Caché caliente: se enfría en {fmtLeft(left)} <Text dimColor>(TTL {c.ttl === '1h' ? '1 h' : '5 min'}) </Text>
        </Text>
      )
    }

    return (
      <Box flexDirection="row" gap={1} alignItems="center">
        {status}
        {w.isOn ? (
          <Text color="suggestion">
            · keep-warm: {w.pings} renov., apaga en {fmtLeft(w.until - t)}{' '}
          </Text>
        ) : null}
        {toggle}
      </Box>
    )
  })
}
