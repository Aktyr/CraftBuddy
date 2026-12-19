import AsyncStorage from "@react-native-async-storage/async-storage";
import type { BeerOffer, BeerOfferSummary } from "../offers";
import {
  loadCachedOfferSummaries,
  OFFER_SUMMARY_CACHE_TTL_MS,
  removeCachedOfferSummaries,
  saveCachedOfferSummaries,
} from "../offersCache";

jest.mock("@react-native-async-storage/async-storage", () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

function makeOffer(overrides: Partial<BeerOffer> = {}): BeerOffer {
  return {
    id: "offer-1",
    beer_id: "beer-a",
    price: 189,
    currency: "RUB",
    volume_ml: 500,
    url: null,
    in_stock: true,
    updated_at: "2026-12-18T10:00:00.000Z",
    stores: { id: "store-1", name: "Лавка" },
    ...overrides,
  };
}

const SUMMARY: BeerOfferSummary = {
  cheapest: makeOffer(),
  count: 2,
};

describe("кэш цен для отзывов", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it("сохраняет и читает минимальную цену по сорту", async () => {
    await saveCachedOfferSummaries({ "beer-a": SUMMARY }, 123);

    const cached = await loadCachedOfferSummaries(["beer-a", "beer-b"]);

    expect(cached["beer-a"]).toEqual({ fetchedAt: 123, summary: SUMMARY });
    expect(cached["beer-b"]).toBeUndefined();
    expect(OFFER_SUMMARY_CACHE_TTL_MS).toBe(5 * 60 * 1000);
  });

  it("пропускает битые и чужие записи", async () => {
    await AsyncStorage.setItem("craftbuddy-offer-summary-v1:beer-a", "{");
    await AsyncStorage.setItem(
      "craftbuddy-offer-summary-v1:beer-b",
      JSON.stringify({ fetchedAt: 1, summary: { cheapest: null, count: 2 } }),
    );
    await AsyncStorage.setItem(
      "craftbuddy-offer-summary-v1:beer-c",
      JSON.stringify({ fetchedAt: "вчера", summary: SUMMARY }),
    );

    const cached = await loadCachedOfferSummaries([
      "beer-a",
      "beer-b",
      "beer-c",
    ]);

    expect(cached).toEqual({});
  });

  it("удаляет цены сортов, у которых пропали предложения", async () => {
    await saveCachedOfferSummaries({ "beer-a": SUMMARY, "beer-b": SUMMARY });
    await removeCachedOfferSummaries(["beer-a", "beer-c"]);

    const cached = await loadCachedOfferSummaries(["beer-a", "beer-b"]);

    expect(cached["beer-a"]).toBeUndefined();
    expect(cached["beer-b"]).toBeDefined();
  });
});
