// Detector de secretos para lo que se envía al navegador (B-27 d). Devuelve el TIPO hallado, nunca el valor.
const PATTERNS: [string, RegExp][] = [
  ["llave secreta de Supabase", /sb_secret_[A-Za-z0-9_-]{16,}/],
  ["access token de Mercado Pago", /(?:APP_USR|TEST)-\d{8,}-\d{6}-[a-f0-9]{32}-\d+/],
  ["llave de Resend", /(?<![A-Za-z0-9_$])re_[A-Za-z0-9]{6,}_[A-Za-z0-9]{16,}/],
  ["secreto de webhook (whsec)", /whsec_[A-Za-z0-9+/=_-]{16,}/],
];
const JWT = /eyJ[A-Za-z0-9_-]+\.(eyJ[A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+/g;

export function findSecrets(text: string, env: { name: string; value: string }[]): string[] {
  const hits = PATTERNS.filter(([, re]) => re.test(text)).map(([what]) => what);
  for (const [, payload] of text.matchAll(JWT)) {
    try {
      if (JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).role === "service_role") {
        hits.push("JWT service_role");
        break;
      }
    } catch {
      // no era un JWT
    }
  }
  for (const { name, value } of env) if (text.includes(value)) hits.push(`valor de ${name}`);
  return hits;
}
