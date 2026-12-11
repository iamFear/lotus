import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

// Prueba estática (MP-07, B-27 e): el código de src/ no registra datos personales. Es una búsqueda simple por líneas,
// pensada para cazar descuidos, no para demostrar ausencia total: la garantía fuerte es que `safeLog` filtra por
// construcción (ver security.test.mts) y que nadie llama a console.* directamente.
const SRC = new URL("../../src/", import.meta.url).pathname;
const SAFE_LOG_FILE = path.join(SRC, "lib/security/log.ts");

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

const CONSOLE = /\bconsole\.(log|warn|error|info|debug|trace)\b/;
// Llamadas a registrar (console.*, log(, safeLog() cuyos argumentos nombren datos personales o cuerpos crudos.
const LOG_CALL = /(\bconsole\.\w+|\bsafeLog|(?<![\w.])log)\(/;
const FORBIDDEN = /\b(email|payerEmail|payer_email|token|cardToken|manageToken|payer|payerId|phone|rawBody|payload|body|response|res\.text|res\.json)\b/;

const files = walk(SRC).filter((f) => f !== SAFE_LOG_FILE);

test("src/ no llama a console.* directamente: todo registro pasa por safeLog", () => {
  const hits: string[] = [];
  for (const f of files) {
    fs.readFileSync(f, "utf8").split("\n").forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      if (CONSOLE.test(line)) hits.push(`${path.relative(SRC, f)}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(hits, [], `usa safeLog (src/lib/security/log.ts):\n${hits.join("\n")}`);
});

test("src/: ninguna llamada de registro interpola o pasa correos, teléfonos, tokens, pagadores ni cuerpos crudos", () => {
  const hits: string[] = [];
  for (const f of files) {
    fs.readFileSync(f, "utf8").split("\n").forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      const code = line.replace(/\/\/.*$/, "").replace(/"[^"]*"|'[^']*'/g, '""'); // sin comentarios ni textos fijos
      const call = LOG_CALL.exec(code);
      if (!call) return;
      const args = code.slice(call.index);
      // Las plantillas con `${…}` se miran completas; los identificadores sueltos también.
      if (FORBIDDEN.test(args)) hits.push(`${path.relative(SRC, f)}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(hits, [], `registro con datos sensibles:\n${hits.join("\n")}`);
});

test("la propia prueba detecta lo que debe (no es un guardia vacío)", () => {
  const bad = ["console.warn(`x ${email}`)", "log(`pago de ${payer.name}`)", "safeLog('a', body)"];
  for (const l of bad) {
    const code = l.replace(/"[^"]*"|'[^']*'/g, '""');
    const call = LOG_CALL.exec(code);
    assert.ok(call && FORBIDDEN.test(code.slice(call.index)), l);
  }
  assert.ok(CONSOLE.test("console.error(1)"));
});
