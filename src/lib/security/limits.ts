// Límites de intentos (MP-07, B-27 b), todos en un solo lugar. Ventana fija: `limit` intentos por `windowSeconds`.
//
// Criterio: frenar la fuerza bruta y las pruebas masivas de tarjetas SIN molestar a una persona real ni a un
// grupo detrás de la misma IP (oficina, red móvil con IP compartida). Por eso el límite por IP es más holgado que
// el límite por correo, token o link (que identifican a UN objetivo). Todos se pueden ajustar sin tocar la lógica.
//
// Mercado Pago (webhook) es la excepción: llega desde pocas IPs y en ráfagas legítimas; su límite es muy alto y solo
// protege contra un bucle desbocado, no contra uso normal.

export interface RateRule { limit: number; windowSeconds: number }

const MIN = 60;
const HOUR = 3600;

export const LIMITS = {
  /** Inicio de sesión. Supabase Auth ya limita por su cuenta; esto corta antes y no depende de él. */
  login: {
    ip: { limit: 30, windowSeconds: 10 * MIN },   // 3 por minuto sostenido: sobra para una oficina entera
    email: { limit: 8, windowSeconds: 10 * MIN }, // por cuenta objetivo: frena adivinar contraseñas
  },
  /** Registro: cada intento válido envía un correo de confirmación, así que es más estricto. */
  register: {
    ip: { limit: 10, windowSeconds: HOUR },
    email: { limit: 3, windowSeconds: HOUR },
  },
  /** Alta de suscripción en /p/<slug>: lo que cobra tarjetas. Un pagador real intenta 1-3 veces. */
  checkout: {
    ip: { limit: 15, windowSeconds: 10 * MIN },    // prueba de tarjetas desde una IP
    link: { limit: 300, windowSeconds: 10 * MIN }, // un link viral puede recibir muchos pagadores legítimos
  },
  /** Ver /s/<token> (cada carga consulta la base y reintenta cancelaciones pendientes). */
  manageView: {
    ip: { limit: 90, windowSeconds: 5 * MIN },
    token: { limit: 40, windowSeconds: 5 * MIN },
  },
  /** Cancelar desde /s/<token>: acción rara y sensible. */
  manageCancel: {
    ip: { limit: 15, windowSeconds: 10 * MIN },
    token: { limit: 6, windowSeconds: 10 * MIN },
  },
  /** Avisos de Mercado Pago YA con firma válida: ráfagas legítimas son normales, el tope solo corta un bucle. */
  webhook: {
    ip: { limit: 1200, windowSeconds: MIN },
  },
  /** Reportes de violaciones de CSP: sin autenticación, solo se registran. */
  cspReport: {
    ip: { limit: 60, windowSeconds: 5 * MIN },
  },
} as const satisfies Record<string, Record<string, RateRule>>;

export const RATE_LIMIT_MESSAGE = "Demasiados intentos. Intenta de nuevo en unos minutos.";
