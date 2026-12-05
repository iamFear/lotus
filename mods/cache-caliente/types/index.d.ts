export type Cache = {
  /** Cuándo expira el caché según el engine, en ms de $.clock.now(). */
  expiresAt?: number
  ttl: '5m' | '1h'
  /** Tokens que se vuelven a procesar si se enfría. */
  recacheTokens?: number
  /** Expiración renovada por un ping propio, si el engine no la movió. */
  renewedUntil?: number
}
export type Warm = {
  isOn: boolean
  /** Hasta cuándo se mantiene caliente sin mensajes tuyos. */
  until: number
  hours: number
  pings: number
}

declare module 'claude-code' {
  interface PluginState {
    'cache-caliente': { cache: Cache | null; warm: Warm; now: number }
  }
}
