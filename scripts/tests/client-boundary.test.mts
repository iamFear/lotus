import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

// Prueba estática (B-27 d): ningún módulo que llegue al navegador (un archivo "use client" y todo lo que importa como
// valor) toca código de servidor ni lee variables sin NEXT_PUBLIC_. No necesita build. Los módulos "use server" son la
// frontera: Next manda al navegador una referencia a la acción, no su código.
const SRC = new URL("../../src/", import.meta.url).pathname;
const IMPORT = /(?:^|\n)\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;
const SERVER_ONLY = new Set(["server-only", "next/headers", "next/server", "node:fs", "node:crypto", "fs", "crypto"]);

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

const directive = (code: string, d: string) =>
  new RegExp(`^(?:\\s|//[^\\n]*\\n|/\\*[\\s\\S]*?\\*/)*["']${d}["']`).test(code);

function resolve(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
  if (!base) return null;
  return [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]
    .find((p) => fs.existsSync(p) && fs.statSync(p).isFile()) ?? null;
}

function problems(entry: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const visit = (file: string, chain: string[]) => {
    if (seen.has(file) || !/\.(ts|tsx)$/.test(file)) return;
    seen.add(file);
    const code = fs.readFileSync(file, "utf8");
    if (directive(code, "use server")) return;
    const trail = [...chain, path.relative(SRC, file)];
    const via = trail.join(" -> ");
    for (const m of code.matchAll(/process\.env(?:\.(\w+)|\[)/g)) {
      const name = m[1];
      if (!name || !(name.startsWith("NEXT_PUBLIC_") || name === "NODE_ENV")) found.push(`${via}: process.env.${name ?? "[...]"}`);
    }
    for (const m of code.matchAll(IMPORT)) {
      const spec = m[1] ?? m[2];
      if (SERVER_ONLY.has(spec)) found.push(`${via}: importa ${spec}`);
      const target = resolve(file, spec);
      if (target) visit(target, trail);
    }
  };
  visit(entry, []);
  return found;
}

const clientFiles = walk(SRC).filter((f) => directive(fs.readFileSync(f, "utf8"), "use client"));

test('los archivos "use client" no importan módulos de servidor ni leen variables privadas', () => {
  assert.ok(clientFiles.length > 5, "no se encontraron archivos de cliente");
  assert.deepEqual(clientFiles.flatMap(problems), []);
});

test("la propia prueba detecta lo que debe (no es un guardia vacío)", () => {
  assert.ok(problems(path.join(SRC, "lib/supabase/admin.ts")).some((p) => p.includes("SUPABASE_SERVICE_ROLE_KEY")));
  assert.ok(problems(path.join(SRC, "lib/security/guard.ts")).some((p) => p.includes("server-only")));
});
