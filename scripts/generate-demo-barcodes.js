// Генерирует печатный лист демо-штрихкодов из локального каталога.
// Запуск: node scripts/generate-demo-barcodes.js
// Результат: docs/demo-barcodes.html (A4, 2 страницы, по 3 карточки в ряд).
// Коды должны иметь корректную контрольную цифру EAN-13: камера отбрасывает
// штрихкоды с неверной контрольной цифрой, а неверный код не найдёт сорт.

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const BEERS_PATH = path.join(ROOT, "src", "data", "beers.json");
const OUTPUT_PATH = path.join(ROOT, "docs", "demo-barcodes.html");

const L_CODES = [
  "0001101", "0011001", "0010011", "0111101", "0100011",
  "0110001", "0101111", "0111011", "0110111", "0001011",
];
const G_CODES = [
  "0100111", "0110011", "0011011", "0100001", "0011101",
  "0111001", "0000101", "0010001", "0001001", "0010111",
];
const R_CODES = [
  "1110010", "1100110", "1101100", "1000010", "1011100",
  "1001110", "1010000", "1000100", "1001000", "1110100",
];
const PARITY = [
  "LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG",
  "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL",
];

const TYPE_LABELS = {
  light: "Светлое",
  dark: "Тёмное",
  ipa: "IPA",
  wheat: "Пшеничное",
  stout: "Стаут",
  mead: "Медовуха",
  beer_drink: "Пивной напиток",
};

function ean13CheckDigit(first12) {
  const sum = first12
    .split("")
    .reduce((acc, ch, index) => acc + Number(ch) * (index % 2 ? 3 : 1), 0);
  return String((10 - (sum % 10)) % 10);
}

/** Возвращает 95 модулей EAN-13: guard-паттерны и полосы. */
function encodeEan13(code) {
  if (!/^\d{13}$/.test(code)) {
    throw new Error(`Ожидался 13-значный EAN-13, получено: ${code}`);
  }
  const expected = ean13CheckDigit(code.slice(0, 12));
  if (code[12] !== expected) {
    throw new Error(
      `Неверная контрольная цифра ${code}: ожидалась ${expected}. ` +
        "Исправьте barcode в src/data/beers.json и синхронизируйте beer_barcodes.",
    );
  }

  const firstDigit = Number(code[0]);
  const parity = PARITY[firstDigit];
  let bits = "101";
  for (let i = 1; i <= 6; i++) {
    const digit = Number(code[i]);
    bits += parity[i - 1] === "L" ? L_CODES[digit] : G_CODES[digit];
  }
  bits += "01010";
  for (let i = 7; i <= 12; i++) {
    bits += R_CODES[Number(code[i])];
  }
  bits += "101";
  if (bits.length !== 95) {
    throw new Error(`Внутренняя ошибка: ${bits.length} модулей вместо 95`);
  }
  return bits;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** SVG 117×60 модулей: тихая зона 11 модулей слева/справа и полосы высотой 56. */
function renderBarcodeSvg(code) {
  const bits = encodeEan13(code);
  const rects = [];
  let start = -1;
  for (let i = 0; i <= bits.length; i++) {
    if (bits[i] === "1" && start === -1) {
      start = i;
    } else if (bits[i] !== "1" && start !== -1) {
      rects.push(
        `<rect x="${start + 11}" y="0" width="${i - start}" height="56"/>`,
      );
      start = -1;
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 117 60" ` +
    `role="img" aria-label="Штрихкод ${code}" shape-rendering="crispEdges">` +
    `<rect width="117" height="60" fill="#ffffff"/>` +
    `<g fill="#000000">${rects.join("")}</g>` +
    `</svg>`
  );
}

function formatEan13(code) {
  return `${code[0]} ${code.slice(1, 7)} ${code.slice(7)}`;
}

function renderCard(beer) {
  const type = TYPE_LABELS[beer.type] ?? beer.type;
  const meta = [beer.brewery, type, `${beer.abv}%`]
    .filter(Boolean)
    .map(escapeHtml)
    .join(" · ");
  return `    <article class="card">
      <div class="barcode">${renderBarcodeSvg(beer.barcode)}</div>
      <div class="digits">${formatEan13(beer.barcode)}</div>
      <div class="name">${escapeHtml(beer.name)}</div>
      <div class="meta">${meta}</div>
    </article>`;
}

function renderPage(beers, pageNumber, totalPages) {
  return `  <section class="page">
${beers.map(renderCard).join("\n")}
    <footer class="page-footer">CraftBuddy · демо-штрихкоды · стр. ${pageNumber} из ${totalPages}</footer>
  </section>`;
}

function buildHtml(beers) {
  const perPage = 15;
  const pages = [];
  for (let i = 0; i < beers.length; i += perPage) {
    pages.push(beers.slice(i, i + perPage));
  }
  if (pages.length === 0) throw new Error("Каталог пуст");
  if (pages.length > 2) {
    throw new Error("Скрипт рассчитан максимум на 30 сортов (2 страницы)");
  }
  const total = pages.length;
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>CraftBuddy — демо-штрихкоды для сканирования</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: "Segoe UI", Arial, sans-serif;
    color: #111;
    background: #e5e7eb;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .page {
    position: relative;
    width: 210mm;
    height: 297mm;
    padding: 8mm;
    margin: 6mm auto;
    background: #fff;
    box-shadow: 0 2px 8px rgba(0, 0, 0, .25);
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-auto-rows: 50mm;
    gap: 3mm 4mm;
    align-content: start;
  }
  .card {
    border: .3mm dashed #9ca3af;
    border-radius: 2mm;
    padding: 2.5mm 2mm 1.5mm;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    overflow: hidden;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .barcode {
    width: 54mm;
    line-height: 0;
  }
  .barcode svg {
    display: block;
    width: 54mm;
    height: 27.7mm;
  }
  .digits {
    margin-top: .8mm;
    font-family: "Consolas", "Courier New", monospace;
    font-size: 8.5pt;
    letter-spacing: .06em;
    white-space: nowrap;
  }
  .name {
    margin-top: 1.5mm;
    font-size: 10.5pt;
    font-weight: 700;
    line-height: 1.15;
    text-align: center;
  }
  .meta {
    margin-top: .6mm;
    font-size: 7.5pt;
    color: #374151;
    line-height: 1.2;
    text-align: center;
  }
  .page-footer {
    position: absolute;
    left: 8mm;
    right: 8mm;
    bottom: 3.5mm;
    font-size: 7.5pt;
    color: #6b7280;
    text-align: center;
  }
  @page { size: A4; margin: 0; }
  @media print {
    body { background: #fff; }
    .page {
      margin: 0;
      box-shadow: none;
      page-break-after: always;
      break-after: page;
    }
    .page:last-child { page-break-after: auto; break-after: auto; }
  }
</style>
</head>
<body>
${pages.map((page, index) => renderPage(page, index + 1, total)).join("\n")}
</body>
</html>
`;
}

function main() {
  const beers = JSON.parse(fs.readFileSync(BEERS_PATH, "utf8"));
  if (!Array.isArray(beers)) throw new TypeError("beers.json должен быть массивом");
  const html = buildHtml(beers);
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, html, "utf8");
  console.log(`Готово: ${OUTPUT_PATH} (${beers.length} штрихкодов)`);
}

if (require.main === module) {
  main();
}

module.exports = { encodeEan13, ean13CheckDigit, buildHtml };
