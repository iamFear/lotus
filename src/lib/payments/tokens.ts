import { createHash, randomBytes } from "node:crypto";

// Token con el que el pagador gestiona su suscripción (/s/<token>). 256 bits aleatorios: no se
// puede adivinar. En la base solo vive su hash SHA-256, así que una filtración de la tabla no
// entrega enlaces de gestión.

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function newManageToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashManageToken(token) };
}

export function hashManageToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isWellFormedToken(token: unknown): token is string {
  return typeof token === "string" && TOKEN_RE.test(token);
}
