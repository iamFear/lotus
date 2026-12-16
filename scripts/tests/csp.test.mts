import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCsp, cspHeaderName, cspMode, originOf, parseCspReports } from "../../src/lib/security/csp.ts";
import { formatSafeLog } from "../../src/lib/security/log.ts";

const build = (extra: Partial<Parameters<typeof buildCsp>[0]> = {}) =>
  buildCsp({ nonce: "abc123", mode: "enforce", supabaseUrl: "https://ejemplo.supabase.co/rest/v1", https: true, ...extra });
const directives = (csp: string) => new Map(csp.split("; ").map((d) => [d.split(" ")[0], d.split(" ").slice(1)]));

test("cspMode: solo reporta salvo que se pida enforce u off", () => {
  for (const v of [undefined, "", "report-only", "cualquiera"]) assert.equal(cspMode(v), "report-only", String(v));
  assert.equal(cspMode(" Enforce "), "enforce");
  assert.equal(cspMode("off"), "off");
  assert.equal(cspHeaderName("enforce"), "Content-Security-Policy");
  assert.equal(cspHeaderName("report-only"), "Content-Security-Policy-Report-Only");
});

test("producción: script-src con nonce y strict-dynamic, sin unsafe-inline ni unsafe-eval", () => {
  for (const mode of ["enforce", "report-only"] as const) {
    const script = directives(build({ mode })).get("script-src")!;
    assert.ok(script.includes("'nonce-abc123'") && script.includes("'strict-dynamic'"));
    assert.ok(!script.includes("'unsafe-inline'") && !script.includes("'unsafe-eval'"));
    assert.ok(!script.some((s) => s === "*" || s === "https:" || s === "data:"));
  }
});

test("desarrollo: eval solo ahí, y unsafe-inline nunca en scripts", () => {
  const script = directives(build({ dev: true })).get("script-src")!;
  assert.ok(script.includes("'unsafe-eval'") && !script.includes("'unsafe-inline'"));
});

test("orígenes esperados y directivas de cierre", () => {
  const d = directives(build());
  assert.ok(d.get("script-src")!.includes("https://sdk.mercadopago.com"));
  assert.ok(d.get("script-src")!.includes("https://*.hcaptcha.com"));
  assert.ok(d.get("connect-src")!.includes("https://ejemplo.supabase.co"), "solo el origen, sin ruta");
  assert.ok(d.get("connect-src")!.includes("https://api.mercadopago.com"));
  assert.ok(d.get("frame-src")!.includes("https://*.mercadopago.com"));
  assert.ok(d.get("img-src")!.includes("https://*.mercadolivre.com"), "huella antifraude");
  assert.ok(d.get("style-src")!.includes("'unsafe-inline'"));
  assert.ok(!d.get("style-src")!.some((s) => s.startsWith("'nonce-")), "un nonce anularía unsafe-inline");
  for (const name of ["frame-ancestors", "object-src"]) assert.deepEqual(d.get(name), ["'none'"]);
  for (const name of ["base-uri", "form-action", "default-src"]) assert.deepEqual(d.get(name), ["'self'"]);
  assert.deepEqual(d.get("report-uri"), ["/api/csp-report"]);
});

test("upgrade-insecure-requests solo al bloquear y por https; sin Supabase no se inventa un origen", () => {
  assert.ok(directives(build()).has("upgrade-insecure-requests"));
  assert.ok(!directives(build({ https: false })).has("upgrade-insecure-requests"));
  assert.ok(!directives(build({ mode: "report-only" })).has("upgrade-insecure-requests"));
  assert.ok(!build({ supabaseUrl: "" }).includes("supabase"));
  assert.equal(originOf("javascript:alert(1)"), null);
});

test("reportes: solo directiva y host; nunca ruta, query ni el token de /s/", () => {
  const legacy = parseCspReports({
    "csp-report": {
      "document-uri": "https://lotus.example/s/TOKEN-SECRETO",
      "violated-directive": "script-src-elem https://x",
      "blocked-uri": "https://malo.example/s/TOKEN-SECRETO?email=a@b.co",
    },
  });
  assert.deepEqual(legacy, [{ directive: "script-src-elem", origin: "malo.example" }]);
  const modern = parseCspReports([
    { type: "csp-violation", url: "https://lotus.example/s/TOKEN-SECRETO", body: { effectiveDirective: "style-src", blockedURL: "inline" } },
    { type: "deprecation", body: {} },
    { type: "csp-violation", body: { effectiveDirective: "img-src", blockedURL: "data:image/png;base64,AAAA" } },
    { type: "csp-violation", body: { effectiveDirective: "<script>", blockedURL: "x" } },
  ]);
  assert.deepEqual(modern, [{ directive: "style-src", origin: "inline" }, { directive: "img-src", origin: "otro" }]);
  const lines = [...legacy, ...modern].map((v) => formatSafeLog("csp", "violacion", { directiva: v.directive, origen: v.origin }));
  assert.ok(!lines.join("\n").includes("TOKEN"));
  assert.equal(lines[0], "[csp] violacion directiva=script-src-elem origen=malo.example");
});

test("reportes: basura y exceso no rompen", () => {
  for (const bad of [null, 1, "x", {}, [], [null]]) assert.deepEqual(parseCspReports(bad), []);
  const many = Array.from({ length: 50 }, () => ({ type: "csp-violation", body: { effectiveDirective: "img-src", blockedURL: "https://a.co" } }));
  assert.equal(parseCspReports(many).length, 5);
});
