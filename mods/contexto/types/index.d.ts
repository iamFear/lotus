export type Ctx = { tokens?: number; window: number; percent?: number }
export type Compacting = { isRunning: boolean; before?: number; after?: number }

declare module 'claude-code' {
  interface PluginState {
    contexto: { ctx: Ctx | null; compacting: Compacting }
  }
}
