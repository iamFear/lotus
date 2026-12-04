import { expect, mock, test } from 'claude-code/testing'

const MIN = 60_000
const T0 = 1_000_000_000

const band = (surface: 'terminal' | 'desktop') =>
  ({
    plugin: 'cache-caliente',
    surface,
    component: 'AbovePrompt',
    props: {
      hasSurvey: false,
      isCollapsed: false,
      isWorking: false,
      maxRows: 10,
      bodyColumns: 120,
      scroll: { offset: 0, bodyRows: 9 },
      view: {},
    },
  }) as const

test('cuenta regresiva real y keep-warm que renueva antes de expirar', async ($, on) => {
  const clock = mock.clock(on, { now: T0 })
  let expiresAt = T0 + 30 * MIN
  let forks = 0

  on('command.register', () => ({ value: { command: 'warm' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({
    value: {
      startedAt: T0,
      context: { window: 200_000 },
      rateLimits: [],
      promptCache: { isWarm: true, expiresAt, ttl: '1h', recacheTokens: 90_000 },
    },
  }))
  on('session.info', () => ({
    value: { transcriptPath: '/x', platform: 'linux', state: { status: 'idle' } },
  }))
  on('model.fork', async () => {
    forks += 1
    expiresAt = clock.now() + 60 * MIN
    return {
      value: {
        isAnswered: true,
        text: 'ok',
        usage: {
          input_tokens: 5,
          output_tokens: 2,
          cache_read_input_tokens: 90_000,
          cache_creation_input_tokens: 0,
        },
      },
    }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(1000)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect((await ui.find({ type: 'Text', text: /se enfría en 29:59/ }))?.text).toContain('Caché caliente')
    await ui.unmount()
  }

  const ui = await $.ui.mount(band('desktop'))
  await ui.press({ key: 'warm' })
  expect(await ui.find({ type: 'Text', text: /keep-warm: 0 renov/ })).toBeTruthy()

  // A 3 min de expirar envía un solo ping y la cuenta vuelve a ~60 min.
  await clock.advance(27 * MIN)
  expect(forks).toBe(1)
  await clock.advance(1000)
  expect(await ui.find({ type: 'Text', text: /keep-warm: 1 renov/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /se enfría en 59:/ })).toBeTruthy()

  await ui.press({ key: 'warm' })
  expect(await ui.find({ type: 'Text', text: /keep-warm/ })).toBeFalsy()
  await ui.unmount()
})

test('caché frío: lo dice y no inventa cuenta', async ($, on) => {
  mock.clock(on, { now: T0 })
  on('command.register', () => ({ value: { command: 'warm' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({
    value: {
      startedAt: T0,
      context: { window: 200_000 },
      rateLimits: [],
      promptCache: { isWarm: false, expiresAt: T0 - MIN, ttl: '1h', recacheTokens: 123_000 },
    },
  }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(band('terminal'))
  expect(await ui.find({ type: 'Text', text: /Caché frío.*123k/ })).toBeTruthy()
  await ui.unmount()
})
