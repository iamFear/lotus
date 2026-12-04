import assert from "node:assert/strict";
// @ts-expect-error TS5097: Node (strip-types) exige la extensión .ts en el import
import { normalizeColombianMobile as m, normalizeEmail as e, validatePassword as p, safeNextPath as n, parseRegister, normalizeCaptchaToken as ct } from "../../src/lib/auth/validation.ts";
assert.equal(m("300 123 4567"), "+573001234567");
assert.equal(m("+57 (300) 123-4567"), "+573001234567");
assert.equal(m("573001234567"), "+573001234567");
assert.equal(m("2001234567"), null); assert.equal(m("30012345"), null); assert.equal(m("abc"), null);
assert.equal(e(" A@B.co "), "a@b.co"); assert.equal(e("a@b"), null); assert.equal(e("a b@c.co"), null);
assert.ok(p("abc12")); assert.ok(p("soloLetras")); assert.equal(p("Lotus2026x"), null); assert.ok(p("a1".repeat(40)));
assert.equal(n("//evil.com"), "/dashboard"); assert.equal(n("https://evil.com"), "/dashboard"); assert.equal(n("/\\evil"), "/dashboard"); assert.equal(n("/dashboard"), "/dashboard");
const f = (o: Record<string,string>) => { const d = new FormData(); for (const k in o) d.set(k, o[k]); return parseRegister(d); };
const good = { firstName: "María José", lastName: "O'Brien-Pérez", email: "a@b.co", phone: "3001234567", businessName: "", password: "Lotus2026x" };
assert.equal(f(good).ok, true);
assert.equal(f({ ...good, firstName: "<script>" }).ok, false);
assert.equal(f({ ...good, firstName: "" }).ok, false);
assert.equal(f({ ...good, businessName: "x".repeat(121) }).ok, false);
for (const bad of ["/\t/evil.com", "/\n/evil.com", "/ /evil.com", "/a/..//evil.com", "/a/../\\evil.com", "/\\evil.com", "//evil.com", "https://evil.com", "javascript:alert(1)", "", null, undefined]) assert.equal(n(bad as string), "/dashboard", String(bad));
assert.equal(n("/dashboard?x=1"), "/dashboard?x=1");
// Un token real de hCaptcha supera los 2048 caracteres: no debe recortarse (error "invalid-input-response").
const tok = "P1_eyJ" + "a".repeat(3500);
assert.equal(ct(tok), tok);
assert.equal(ct(""), undefined); assert.equal(ct(null), undefined); assert.equal(ct("x".repeat(20000)), undefined);
console.log("validación OK");
