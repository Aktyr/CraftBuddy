import AsyncStorage from "@react-native-async-storage/async-storage";
import { fetchReviews, getReviewDataNotice } from "../reviews";

jest.mock("@react-native-async-storage/async-storage", () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("../supabase", () => ({
  isSupabaseConfigured: false,
  fetchSupabaseReviews: jest.fn(),
}));

const REVIEW_CACHE_KEY = "craftbuddy-supabase-reviews-v1";

const CACHED_REVIEW = {
  id: "review-cached",
  beerId: "beer-a",
  beerName: "Leffe Blonde",
  source: "winestyle.ru",
  author: "Анна",
  rating: 5,
  text: "Отзыв из кэша.",
  publishedAt: Date.parse("2026-12-10T00:00:00.000Z"),
  sourceUrl: "https://example.test/review-cached",
};

describe("лента отзывов без Supabase", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it("показывает сохранённый кэш и сообщает, что Supabase не настроен", async () => {
    await AsyncStorage.setItem(
      REVIEW_CACHE_KEY,
      JSON.stringify({ fetchedAt: 0, reviews: [CACHED_REVIEW] }),
    );

    const reviews = await fetchReviews();

    expect(reviews).toHaveLength(1);
    expect(reviews[0].id).toBe("review-cached");
    expect(getReviewDataNotice()).toBe(
      "Supabase не настроен. Показан сохранённый кэш отзывов.",
    );
  });
});
