import {
  cheapestOffer,
  formatOfferPrice,
  formatOfferUpdatedAt,
  groupOffersByBeer,
  isBeerOffer,
  offerLinkUrl,
  offerStoreName,
  sortOffersByPrice,
  summarizeOffersByBeer,
  type BeerOffer,
} from "../offers";

function makeOffer(overrides: Partial<BeerOffer> = {}): BeerOffer {
  return {
    id: "offer-1",
    beer_id: "beer-a",
    price: 199,
    currency: "RUB",
    volume_ml: 500,
    url: "https://example.test/offer-1",
    in_stock: true,
    updated_at: "2026-12-18T10:00:00.000Z",
    stores: {
      id: "store-1",
      name: "Лавка",
      type: "online",
      url: "https://example.test/store-1",
      city: "Москва",
    },
    ...overrides,
  };
}

describe("цены магазинов", () => {
  it("форматирует цену с символом валюты и дату обновления", () => {
    expect(formatOfferPrice({ price: 189, currency: "RUB" })).toBe("189 ₽");
    expect(formatOfferPrice({ price: 249.9, currency: "rub" })).toBe(
      "249,9 ₽",
    );
    expect(formatOfferPrice({ price: 15, currency: "GBP" })).toBe("15 GBP");
    expect(formatOfferUpdatedAt("2026-12-18T10:00:00.000Z")).toMatch(
      /\d{2}\.\d{2}\.\d{4}/,
    );
    expect(formatOfferUpdatedAt("not-a-date")).toBe("дата неизвестна");
  });

  it("сортирует только доступные предложения и выбирает самое дешёвое", () => {
    const offers = [
      makeOffer({ id: "expensive", price: 300 }),
      makeOffer({
        id: "out-of-stock",
        price: 10,
        in_stock: false,
      }),
      makeOffer({
        id: "cheap-b",
        price: 150,
        stores: { id: "store-2", name: "Ярмарка" },
      }),
      makeOffer({
        id: "cheap-a",
        price: 150,
        stores: { id: "store-3", name: "Авоська" },
      }),
    ];

    expect(sortOffersByPrice(offers).map((offer) => offer.id)).toEqual([
      "cheap-a",
      "cheap-b",
      "expensive",
    ]);
    expect(cheapestOffer(offers)?.id).toBe("cheap-a");
    expect(cheapestOffer([makeOffer({ in_stock: false })])).toBeNull();
    // Исходный массив не перемешивается.
    expect(offers[0].id).toBe("expensive");
  });

  it("группирует предложения по сорту и считает уникальные магазины", () => {
    const offers = [
      makeOffer({ id: "a-1", beer_id: "beer-a", price: 220 }),
      makeOffer({
        id: "a-2",
        beer_id: "beer-a",
        price: 180,
        stores: { id: "store-2", name: "Ярмарка" },
      }),
      makeOffer({
        id: "a-3",
        beer_id: "beer-a",
        price: 190,
        volume_ml: 330,
        stores: { id: "store-2", name: "Ярмарка" },
      }),
      makeOffer({
        id: "a-out",
        beer_id: "beer-a",
        price: 100,
        in_stock: false,
      }),
      makeOffer({
        id: "b-1",
        beer_id: "beer-b",
        price: 250,
        stores: { id: "store-2", name: "Ярмарка" },
      }),
    ];

    expect(Object.keys(groupOffersByBeer(offers))).toEqual([
      "beer-a",
      "beer-b",
    ]);
    const summaries = summarizeOffersByBeer(offers);
    expect(summaries["beer-a"].cheapest.id).toBe("a-2");
    // Два объёма в «Ярмарке» — это один магазин, а не два.
    expect(summaries["beer-a"].count).toBe(2);
    expect(summaries["beer-b"].cheapest.id).toBe("b-1");
    expect(summaries["beer-b"].count).toBe(1);
    expect(summaries["beer-c"]).toBeUndefined();
  });

  it("берёт ссылку предложения, затем магазина, и отсекает не http", () => {
    const offer = makeOffer();
    expect(offerLinkUrl(offer)).toBe("https://example.test/offer-1");
    expect(offerLinkUrl(makeOffer({ url: null }))).toBe(
      "https://example.test/store-1",
    );
    expect(offerLinkUrl(makeOffer({ url: "javascript:alert(1)" }))).toBe(
      "https://example.test/store-1",
    );
    expect(
      offerLinkUrl(
        makeOffer({
          url: null,
          stores: { id: "store-1", name: "Лавка", url: "ftp://x" },
        }),
      ),
    ).toBeNull();
    expect(offerStoreName(offer)).toBe("Лавка");
    expect(offerStoreName(makeOffer({ stores: null }))).toBe("Магазин");
  });

  it("проверяет структуру предложения из кэша", () => {
    expect(isBeerOffer(makeOffer())).toBe(true);
    expect(isBeerOffer(makeOffer({ stores: null }))).toBe(true);
    expect(isBeerOffer({ ...makeOffer(), price: "199" })).toBe(false);
    expect(isBeerOffer({ ...makeOffer(), price: Number.NaN })).toBe(false);
    expect(isBeerOffer({ ...makeOffer(), volume_ml: "500" })).toBe(false);
    expect(isBeerOffer(null)).toBe(false);
  });
});
