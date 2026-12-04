import { expect, test } from 'claude-code/testing'

const band = (surface: 'terminal' | 'desktop', isWorking = false) =>
  ({
    plugin: 'contexto',
    surface,
    component: 'AbovePrompt',
    props: {
      hasSurvey: false,
      isCollapsed: false,
      isWorking,
      maxRows: 10,
      bodyColumns: 120,
      scroll: { offset: 0, bodyRows: 9 },
      view: {},
    },
  }) as const

test('muestra el contexto usado y compacta al pulsar', async ($, on) => {
  let tokens: number | undefined = 130_000
  let compactions = 0
  const toasts: string[] = []
  on('ui.toast', (_, e) => {
    toasts.push(String(e.text))
    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: { tokens, window: 200_000, percent: tokens === undefined ? undefined : 65 },
      rateLimits: [],
    },
  }))
  on('session.compact', () => {
    compactions += 1
    tokens = undefined
    return { messages: [{ role: 'user', text: 'resumen', toolUses: [] }], tokensBefore: 130_000, tokensAfter: 21_000 }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect(await ui.find({ type: 'Text', text: /Contexto 65 %/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /130k de 200k/ })).toBeTruthy()
    await ui.unmount()
  }

  // Con un turno en marcha no ofrece el botón.
  const busy = await $.ui.mount(band('desktop', true))
  expect(await busy.find({ type: 'Button', key: 'compact' })).toBeFalsy()
  await busy.unmount()

  const ui = await $.ui.mount(band('desktop'))
  await ui.press({ key: 'compact' })
  expect(compactions).toBe(1)
  expect(toasts.at(-1)).toBe('Conversación compactada: 130k → 21k tokens')
  expect(await ui.find({ type: 'Text', text: /compactado a 21k tokens/ })).toBeTruthy()
  await ui.unmount()
})
