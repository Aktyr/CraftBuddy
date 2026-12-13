const test = require("node:test");
const assert = require("node:assert/strict");
const { buildSeedSql, stableUuid } = require("./export-supabase-seed");

test("stableUuid is repeatable and returns a version 5 UUID", () => {
  const first = stableUuid("beer", "legacy-1");
  assert.equal(first, stableUuid("beer", "legacy-1"));
  assert.match(first, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("seed SQL preserves repeated product URLs and links mapped beers", () => {
  const { sql, beerCount, reviewCount } = buildSeedSql(
    [
      {
        id: "demo-1",
        barcode: "12345678",
        name: "Test Beer",
        abv: 5,
        type: "ipa",
        brewery: "Brewery",
      },
    ],
    [
      {
        id: "review-1",
        beerId: "old-beer-1",
        beerName: "Imported Beer",
        source: "example.test",
        author: "O'Brien",
        rating: 4.5,
        text: "Good",
        publishedAt: 1000,
        sourceUrl: "https://example.test/beer",
      },
      {
        id: "review-2",
        beerId: "old-beer-1",
        beerName: "Imported Beer",
        source: "example.test",
        author: "Reviewer",
        rating: null,
        text: "Also good",
        publishedAt: null,
        sourceUrl: "https://example.test/beer",
      },
    ],
  );

  assert.equal(beerCount, 2);
  assert.equal(reviewCount, 2);
  assert.equal((sql.match(/insert into public\.reviews/g) ?? []).length, 2);
  assert.match(sql, /O''Brien/);
  assert.equal((sql.match(/to_timestamp\(1000 \/ 1000\.0\)/g) ?? []).length, 1);
  assert.equal((sql.match(/, NULL, 'https:\/\/example\.test\/beer'\)/g) ?? []).length, 1);
});

test("seed SQL rejects duplicate barcodes and review IDs", () => {
  const beer = {
    id: "demo",
    barcode: "12345678",
    name: "Test",
    abv: 5,
    type: "ipa",
    brewery: "Brewery",
  };
  assert.throws(
    () => buildSeedSql([beer, { ...beer, id: "demo-2" }], []),
    /Повторяется штрихкод/,
  );
  const review = {
    id: "same",
    source: "test",
    author: "",
    text: "",
    sourceUrl: "https://example.test",
  };
  assert.throws(() => buildSeedSql([], [review, review]), /Повторяется идентификатор/);
});

test("seed SQL can exclude demo beers and their barcodes", () => {
  const { sql, beerCount, barcodeCount } = buildSeedSql(
    [
      {
        id: "demo-1",
        barcode: "12345678",
        name: "Demo Beer",
        abv: 5,
        type: "ipa",
        brewery: "Demo Brewery",
      },
    ],
    [],
    { includeDemoBeers: false },
  );

  assert.equal(beerCount, 0);
  assert.equal(barcodeCount, 0);
  assert.doesNotMatch(sql, /Demo Beer/);
});
