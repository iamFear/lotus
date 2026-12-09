// Administradores de Lotus (B-17): lista de IDs de usuario en LOTUS_ADMIN_USER_IDS, solo en el servidor.
// Sin la variable nadie es administrador. Puro: se prueba con node --experimental-strip-types.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseAdminIds(raw: string | undefined | null): Set<string> {
  return new Set(
    (raw ?? "").split(",").map((s) => s.trim().toLowerCase()).filter((s) => UUID_RE.test(s)),
  );
}

export function isAdmin(userId: string | null | undefined, raw: string | undefined = process.env.LOTUS_ADMIN_USER_IDS): boolean {
  return !!userId && parseAdminIds(raw).has(userId.toLowerCase());
}

/** Con el proveedor `mock` no se exigen datos de liquidación (no hay dinero real); con cualquier otro sí. */
export function payoutAccountRequired(providerId: string): boolean {
  return providerId !== "mock";
}
