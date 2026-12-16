import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { findSecrets } from "./scan.mts";

// Cero secretos en el cliente (B-27 d). Correr DESPUÉS de `npm run build`: `npm run test:secrets`.
// Además de los patrones, busca los VALORES de las variables de servidor exportadas en la sesión que ejecuta la prueba
// (no se leen archivos .env). Si algo aparece, se informa el archivo y el nombre, nunca el valor.
const ROOT = new URL("../../", import.meta.url).pathname;
const SERVER_VARS = [
  "SUPABASE_SERVICE_ROLE_KEY", "MP_ACCESS_TOKEN", "MP_WEBHOOK_SECRET", "CRON_SECRET", "RESEND_API_KEY",
  "LOTUS_RATE_LIMIT_PEPPER", "LOTUS_ADMIN_USER_IDS", "MAIL_FROM", "MAIL_SANDBOX_REDIRECT",
];

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

test("lo que se envía al navegador no contiene secretos", (t) => {
  const assets = walk(path.join(ROOT, ".next/static"));
  assert.ok(assets.length > 0, "falta el build: corre `npm run build` antes");
  // Estáticos, public/ y lo que Next haya prerenderizado (HTML, payload RSC y cuerpos de rutas).
  const sent = [
    ...assets,
    ...walk(path.join(ROOT, "public")),
    ...walk(path.join(ROOT, ".next/server/app")).filter((f) => /\.(html|rsc|body)$/.test(f)),
  ];
  const env = SERVER_VARS.flatMap((name) => {
    const value = process.env[name]?.trim();
    return value && value.length >= 8 ? [{ name, value }] : [];
  });
  t.diagnostic(`${sent.length} archivos; valores comparados: ${env.map((e) => e.name).join(", ") || "ninguno (no hay variables exportadas)"}`);
  const hits = sent.flatMap((f) => findSecrets(fs.readFileSync(f, "utf8"), env).map((what) => `${path.relative(ROOT, f)}: ${what}`));
  assert.deepEqual(hits, []);
});

test("el detector reconoce cada tipo de secreto (no es un guardia vacío)", () => {
  // Muestras armadas en tiempo de ejecución para que el repositorio no contenga nada con forma de llave.
  const x = (n: number, c = "a") => c.repeat(n);
  const jwt = (role: string) => [{ alg: "HS256" }, { role }, "firma"].map((p) => Buffer.from(JSON.stringify(p)).toString("base64url")).join(".");
  const samples = [
    ["sb_", "secret_", x(20)].join(""),
    jwt("service_role"),
    ["APP_", "USR-", x(16, "1"), "-", x(6, "2"), "-", x(32), "-", x(9, "3")].join(""),
    ["TE", "ST-", x(16, "1"), "-", x(6, "2"), "-", x(32), "-", x(9, "3")].join(""),
    ["re", "_", x(8), "_", x(24)].join(""),
    ["wh", "sec_", x(24)].join(""),
  ];
  for (const [i, s] of samples.entries()) assert.equal(findSecrets(`var a="${s}";`, []).length, 1, `muestra ${i}`);
  assert.deepEqual(findSecrets(`x="valor-de-prueba-123"`, [{ name: "CRON_SECRET", value: "valor-de-prueba-123" }]), ["valor de CRON_SECRET"]);
  // Lo que sí puede viajar: llave publicable, JWT anon, llave pública de Mercado Pago y nombres parecidos.
  const ok = [`sb_publishable_${x(30)}`, jwt("anon"), "APP_USR-12345678-1234-1234-1234-123456789012", "pre_render_cache_key"].join(" ");
  assert.deepEqual(findSecrets(ok, []), []);
});
