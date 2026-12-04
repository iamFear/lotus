import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionContextUsage } from 'claude-code'

import type { Compacting, Ctx } from '../types'

// Mod 2 · contexto
// Muestra cuánto del contexto de la sesión está usado (dato real del engine:
// $.session.usage().context, los mismos números de la status line) y un botón
// que compacta la conversación con $.session.compact(), lo mismo que /compact.

const IDLE: Compacting = { isRunning: false }
const BAR = 12

const ctx = atom({ plugin: 'contexto', key: 'ctx' } as const, null)
const compacting = atom({ plugin: 'contexto', key: 'compacting' } as const, IDLE)

const fmtTokens = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n))

async function fromEngine($: EngineInterface, c: SessionContextUsage) {
  const next: Ctx = { tokens: c.tokens, window: c.window, percent: c.percent }
  await update($, ctx, () => next)
}

async function compactNow($: EngineInterface) {
  const state = await read($, compacting)
  if (state.isRunning) return
  const before = (await read($, ctx))?.tokens
  await update($, compacting, () => ({ isRunning: true, before }))
  $.ui.toast('Compactando la conversación…')
  try {
    const r = await $.session.compact()
    if (r.skip !== undefined) {
      $.ui.toast(`No se compactó: ${String(r.skip)}`)
      await update($, compacting, () => IDLE)
    } else {
      const b = r.tokensBefore ?? before
      const a = r.tokensAfter
      await update($, compacting, () => ({ isRunning: false, before: b, after: a }))
      $.ui.toast(
        `Conversación compactada${b !== undefined ? `: ${fmtTokens(b)}` : ''}${a !== undefined ? ` → ${fmtTokens(a)} tokens` : ''}`,
      )
    }
  } catch {
    await update($, compacting, () => IDLE)
    $.ui.toast('No se puede compactar mientras Claude está respondiendo')
  }
  await fromEngine($, (await $.session.usage()).context)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await fromEngine($, (await $.session.usage()).context)
    return started
  })

  on('session.measure', async ($, e, next) => {
    const result = await next(e)
    if (e.changed.includes('context')) {
      await fromEngine($, e.context)
      // Ya hay una medida nueva: se olvida el resultado de la última compactación.
      if (e.context.tokens !== undefined) {
        await update($, compacting, s => (s.isRunning ? s : IDLE))
      }
    }
    return result
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    const c = await read($, ctx)
    const k = await read($, compacting)

    let status
    if (k.isRunning) {
      status = <Text color="warning">Contexto: compactando… </Text>
    } else if (c === null || c.tokens === undefined) {
      const done =
        k.after !== undefined
          ? `compactado a ${fmtTokens(k.after)} tokens; `
          : k.before !== undefined
            ? 'compactado; '
            : ''
      status = <Text dimColor>Contexto: {done}se mide con la próxima respuesta </Text>
    } else {
      const pct = c.percent ?? Math.round((c.tokens / c.window) * 100)
      const color = pct >= 80 ? 'error' : pct >= 60 ? 'warning' : 'success'
      const filled = Math.min(BAR, Math.round((pct / 100) * BAR))
      status = (
        <Text>
          <Text color={color}>Contexto {pct} % </Text>
          <Text color={color}>{'█'.repeat(filled)}</Text>
          <Text dimColor>{'░'.repeat(BAR - filled)}</Text>
          <Text dimColor>
            {' '}
            {fmtTokens(c.tokens)} de {fmtTokens(c.window)}{' '}
          </Text>
        </Text>
      )
    }

    return (
      <Box flexDirection="row" gap={1} alignItems="center">
        {status}
        {e.props.isWorking || k.isRunning ? (
          <Text dimColor>(compactar cuando termine el turno)</Text>
        ) : (
          <Button key="compact" hotkey="k" label="Compactar" onPress={() => compactNow($)} />
        )}
      </Box>
    )
  })
}
