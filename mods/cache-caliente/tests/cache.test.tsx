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

test('al despertar, la banda indica que el caché venció con keep-warm apagado', async ($, on) => {
  let wallTime = T0
  on('clock.now', () => ({ value: wallTime }))
  let fireTick: (() => void) | undefined
  on('clock.every', () => new Promise(resolve => {
    fireTick = () => resolve({ value: undefined })
  }))
  const tickAt = (time: number) => {
    wallTime = time
    expect(fireTick).toBeDefined()
    const fire = fireTick
    fireTick = undefined
    fire?.()
  }
  on('command.register', () => ({ value: { command: 'warm' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({
    value: {
      startedAt: T0,
      context: { window: 200_000 },
      rateLimits: [],
      promptCache: { isWarm: true, expiresAt: T0 + 5 * MIN, ttl: '5m' },
    },
  }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(band('desktop'))
  const waitForStatus = async (text: RegExp) => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const status = await ui.find({ type: 'Text', text })
      if (status && fireTick) return status
      await new Promise(resolve => setTimeout(resolve, 5))
    }
  }
  expect(await ui.find({ type: 'Text', text: /se enfría en 5:00/ })).toBeTruthy()
  tickAt(T0 + 1000)
  expect(await waitForStatus(/se enfría en 4:59/)).toBeTruthy()

  // El reloj de pared avanzó durante el reposo. Solo se ejecuta un tick al despertar.
  tickAt(T0 + 6 * MIN)
  expect(await waitForStatus(/Caché frío/)).toBeTruthy()
  await ui.unmount()
})

test('si vence antes de la renovación, desactiva keep-warm y libera caffeinate', async ($, on) => {
  const clock = mock.clock(on, { now: T0 })
  const expiresAt = T0 + 1000
  let starts = 0
  let releases = 0
  let forks = 0
  on('command.register', () => ({ value: { command: 'warm' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({
    value: {
      startedAt: T0,
      context: { window: 200_000 },
      rateLimits: [],
      promptCache: { isWarm: true, expiresAt, ttl: '5m' },
    },
  }))
  on('session.info', () => ({
    value: { transcriptPath: '/x', platform: 'macos', state: { status: 'idle' } },
  }))
  on('process.spawn', async function* (_, e) {
    expect(e.argv).toEqual(['caffeinate', '-i', '-s'])
    starts += 1
    try {
      while (true) {
        yield { stream: 'stdout', text: 'caffeinate' }
        await new Promise(resolve => setTimeout(resolve, 10))
      }
    } finally {
      releases += 1
    }
    return { value: { code: 0, signal: null } }
  })
  on('model.fork', () => {
    forks += 1
    throw new Error('el caché vencido no debe generar un fork')
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(band('desktop'))
  await ui.press({ key: 'warm' })
  expect(await ui.find({ type: 'Text', text: /keep-warm: 0 renov/ })).toBeTruthy()
  expect(starts).toBe(1)

  // El primer tick ya cae en el vencimiento y perdió la ventana de renovación.
  await clock.advance(1000)
  expect(await ui.find({ type: 'Text', text: /keep-warm: .* renov/ })).toBeFalsy()
  expect(await ui.find({ type: 'Text', text: /Caché frío/ })).toBeTruthy()
  expect(releases).toBe(1)
  expect(forks).toBe(0)
  await ui.unmount()
})

test('/warm 0 y /warm of muestran el uso y preservan el estado', async ($, on) => {
  const clock = mock.clock(on, { now: T0 })
  let forks = 0
  on('command.register', () => ({ value: { command: 'warm' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({
    value: {
      startedAt: T0,
      context: { window: 200_000 },
      rateLimits: [],
      promptCache: { isWarm: true, expiresAt: T0 + 2 * MIN, ttl: '5m' },
    },
  }))
  on('session.info', () => ({
    value: { transcriptPath: '/x', platform: 'linux', state: { status: 'idle' } },
  }))
  on('model.fork', () => {
    forks += 1
    throw new Error('un comando inválido no debe generar un fork')
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(band('desktop'))
  for (const args of ['0', 'of']) {
    const result = await $.command.run({ command: 'warm', args })
    expect(result.text).toContain('Uso: /warm')
    expect(await ui.find({ type: 'Text', text: /keep-warm: .* renov/ })).toBeFalsy()
  }
  await clock.advance(MIN + 1000)
  expect(forks).toBe(0)

  await $.command.run({ command: 'warm', args: '1,5h' })
  const countdown = /keep-warm: 0 renov\., apaga en 1:30:00/
  expect(await ui.find({ type: 'Text', text: countdown })).toBeTruthy()
  for (const args of ['0', 'of']) {
    const result = await $.command.run({ command: 'warm', args })
    expect(result.text).toContain('Uso: /warm')
    expect(await ui.find({ type: 'Text', text: countdown })).toBeTruthy()
  }
  expect(forks).toBe(0)
  await ui.unmount()
})
