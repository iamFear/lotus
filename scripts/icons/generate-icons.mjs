// Genera los íconos de la marca Lotus (◈ blanco sobre cuadro morado #7C3AED).
//
// Regenerar todo (desde la raíz del repo):
//   node scripts/icons/generate-icons.mjs
//
// Salida:
//   src/app/icon.svg                      favicon vectorial (copia de scripts/icons/lotus-mark.svg)
//   src/app/favicon.ico                   16, 32 y 48 px (contenedor ICO con PNG, escrito aquí a mano)
//   src/app/apple-icon.png                180x180, sin transparencia
//   public/icons/icon-192.png / icon-512.png
//   public/icons/icon-maskable-512.png    símbolo dentro de la zona segura del 80 %
//
// Usa `sharp` (ya instalado como dependencia de Next). No añade dependencias.
import sharp from "sharp";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PURPLE = "#7C3AED";
const markSvg = readFileSync(join(root, "scripts/icons/lotus-mark.svg"), "utf8");

// Símbolo (paths blancos) extraído de la fuente, para recomponer variantes.
const symbol = [...markSvg.matchAll(/<path[\s\S]*?\/>/g)].map((m) => m[0]).join("\n");

// Variante a sangre completa (sin esquinas redondeadas ni transparencia),
// con el símbolo escalado alrededor del centro (scale < 1 = más margen).
const fullBleed = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="${PURPLE}"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${symbol}</g>
</svg>`;

const png = (svg, size) =>
  sharp(Buffer.from(svg), { density: 384 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

// ICO con imágenes PNG embebidas (válido desde Vista).
function buildIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const dir = [];
  for (const { size, data } of images) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt16LE(1, 4); // planos
    e.writeUInt16LE(32, 6); // bits por píxel
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    dir.push(e);
  }
  return Buffer.concat([header, ...dir, ...images.map((i) => i.data)]);
}

mkdirSync(join(root, "public/icons"), { recursive: true });

writeFileSync(join(root, "src/app/icon.svg"), markSvg);

const ico = [];
for (const size of [16, 32, 48]) ico.push({ size, data: await png(markSvg, size) });
writeFileSync(join(root, "src/app/favicon.ico"), buildIco(ico));

writeFileSync(join(root, "src/app/apple-icon.png"), await sharp(await png(fullBleed(0.86), 180)).flatten({ background: PURPLE }).png().toBuffer());
writeFileSync(join(root, "public/icons/icon-192.png"), await png(markSvg, 192));
writeFileSync(join(root, "public/icons/icon-512.png"), await png(markSvg, 512));
writeFileSync(join(root, "public/icons/icon-maskable-512.png"), await png(fullBleed(0.8), 512));

// Vistas de revisión (no se versionan): 16 y 32 px ampliadas.
if (process.argv[2]) {
  const out = process.argv[2];
  for (const s of [16, 32]) {
    await sharp(await png(markSvg, s)).resize(s * 16, s * 16, { kernel: "nearest" }).png().toFile(join(out, `preview-${s}.png`));
  }
}
console.log("Íconos de Lotus generados.");
