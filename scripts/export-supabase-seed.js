const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(path.dirname(process.argv[1]), "..");
const BEERS_PATH = path.join(ROOT, "src", "data", "beers.json");
const REVIEWS_PATH = path.join(ROOT, "src", "data", "reviews.json");
const OUTPUT_PATH = path.join(ROOT, "supabase", "seed.generated.sql");

function stableUuid(namespace, value) {
  const hex = crypto
    .createHash("sha256")
    .update(`${namespace}:${value}`)
    .digest("hex")
    .slice(0, 32);
  const chars = hex.split("");
  chars[12] = "5";
  chars[16] = ((parseInt(chars[16], 16) & 0x3) | 0x8).toString(16);
  const normalized = chars.join("");
  return [
    normalized.slice(0, 8),
    normalized.slice(8, 12),
    normalized.slice(12, 16),
    normalized.slice(16, 20),
    normalized.slice(20),
  ].join("-");
}

function sqlText(value) {
  if (value == null) return "NULL";
  return `'${String(value).replace(/'/g, "''")}'`;
}

function sqlNumber(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? String(value)
    : "NULL";
}

function validateRows(beers, reviews) {
  if (!Array.isArray(beers) || !Array.isArray(reviews)) {
    throw new TypeError("Ожидались массивы beers и reviews.");
  }

  const barcodes = new Set();
  for (const beer of beers) {
    if (
      !beer ||
      typeof beer.id !== "string" ||
      typeof beer.name !== "string" ||
      typeof beer.barcode !== "string" ||
      !/^\d{8}$|^\d{12,13}$/.test(beer.barcode) ||
      typeof beer.abv !== "number" ||
      typeof beer.type !== "string" ||
      typeof beer.brewery !== "string"
    ) {
      throw new TypeError("Некорректная запись в beers.json.");
    }
    if (barcodes.has(beer.barcode)) {
      throw new Error(`Повторяется штрихкод ${beer.barcode}.`);
    }
    barcodes.add(beer.barcode);
  }

  const reviewIds = new Set();
  for (const review of reviews) {
    if (
      !review ||
      typeof review.id !== "string" ||
      typeof review.source !== "string" ||
      typeof review.author !== "string" ||
      typeof review.text !== "string" ||
      typeof review.sourceUrl !== "string" ||
      !review.sourceUrl
    ) {
      throw new TypeError("Некорректная запись в reviews.json.");
    }
    if (reviewIds.has(review.id)) {
      throw new Error(`Повторяется идентификатор отзыва ${review.id}.`);
    }
    reviewIds.add(review.id);
  }
}

function buildSeedSql(beers, reviews, { includeDemoBeers = true } = {}) {
  validateRows(beers, reviews);

  const beerRows = new Map();
  const barcodeRows = [];
  const reviewBeerIds = new Map();

  for (const beer of includeDemoBeers ? beers : []) {
    const id = stableUuid("craftbuddy-local-beer", beer.id);
    beerRows.set(id, {
      id,
      name: beer.name,
      brewery: beer.brewery,
      style: beer.type,
      abv: beer.abv,
      source: "src/data/beers.json",
    });
    barcodeRows.push({
      barcode: beer.barcode,
      beerId: id,
      volumeMl: null,
    });
  }

  for (const review of reviews) {
    if (
      typeof review.beerId !== "string" ||
      !review.beerId ||
      typeof review.beerName !== "string" ||
      !review.beerName.trim()
    ) {
      continue;
    }

    const beerId = stableUuid("craftbuddy-review-beer", review.beerId);
    reviewBeerIds.set(review.beerId, beerId);
    if (!beerRows.has(beerId)) {
      beerRows.set(beerId, {
        id: beerId,
        name: review.beerName.trim(),
        brewery: "",
        style: "",
        abv: null,
        source: review.source,
      });
    }
  }

  const statements = [
    "-- Generated from src/data/beers.json and src/data/reviews.json.",
    "-- Review product URLs can repeat; review IDs remain the unique keys.",
    "begin;",
    "",
  ];

  for (const beer of beerRows.values()) {
    statements.push(
      `insert into public.beers (id, name, brewery, style, abv, source) values (` +
        `${sqlText(beer.id)}::uuid, ${sqlText(beer.name)}, ${sqlText(beer.brewery)}, ` +
        `${sqlText(beer.style)}, ${sqlNumber(beer.abv)}, ${sqlText(beer.source)}) ` +
        "on conflict (id) do nothing;",
    );
  }

  for (const barcode of barcodeRows) {
    statements.push(
      `insert into public.beer_barcodes (barcode, beer_id, volume_ml) values (` +
        `${sqlText(barcode.barcode)}, ${sqlText(barcode.beerId)}::uuid, ` +
        `${sqlNumber(barcode.volumeMl)}) on conflict (barcode) do nothing;`,
    );
  }

  for (const review of reviews) {
    const beerId = reviewBeerIds.get(review.beerId) ?? null;
    const publishedAt =
      typeof review.publishedAt === "number" &&
      Number.isFinite(review.publishedAt)
        ? `to_timestamp(${review.publishedAt} / 1000.0)`
        : "NULL";

    statements.push(
      `insert into public.reviews ` +
        `(id, beer_id, source, author, rating, text, published_at, source_url) values (` +
        `${sqlText(review.id)}, ${beerId ? `${sqlText(beerId)}::uuid` : "NULL"}, ` +
        `${sqlText(review.source)}, ${sqlText(review.author)}, ` +
        `${sqlNumber(review.rating)}, ${sqlText(review.text)}, ${publishedAt}, ` +
        `${sqlText(review.sourceUrl)}) on conflict (id) do nothing;`,
    );
  }

  statements.push("", "commit;", "");
  return {
    sql: statements.join("\n"),
    beerCount: beerRows.size,
    barcodeCount: barcodeRows.length,
    reviewCount: reviews.length,
  };
}

function generate(argv = process.argv.slice(2)) {
  const allowedArgs = new Set(["--exclude-demo-beers"]);
  const unsupportedArgs = argv.filter((arg) => !allowedArgs.has(arg));
  if (unsupportedArgs.length > 0) {
    throw new Error(`Неизвестные параметры: ${unsupportedArgs.join(", ")}`);
  }

  const beers = JSON.parse(fs.readFileSync(BEERS_PATH, "utf8"));
  const reviews = JSON.parse(fs.readFileSync(REVIEWS_PATH, "utf8"));
  const includeDemoBeers = !argv.includes("--exclude-demo-beers");
  const result = buildSeedSql(beers, reviews, { includeDemoBeers });
  fs.writeFileSync(OUTPUT_PATH, result.sql, "utf8");
  return result;
}

if (require.main === module) {
  try {
    const result = generate();
    console.log(
      `Создан ${path.relative(ROOT, OUTPUT_PATH)}: ` +
        `${result.beerCount} пива, ${result.barcodeCount} штрихкодов, ` +
        `${result.reviewCount} отзывов.`,
    );
    if (process.argv.includes("--exclude-demo-beers")) {
      console.log("Демонстрационные записи из beers.json исключены.");
    }
    console.log("Проверьте данные и применяйте только к пустой/тестовой базе.");
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}

module.exports = { buildSeedSql, stableUuid };
