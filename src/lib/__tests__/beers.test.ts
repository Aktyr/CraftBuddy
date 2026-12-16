import { findBeerByBarcode, mapStyleToBeerType } from "../beers";

describe("каталог пива", () => {
  it("находит пиво по штрихкоду", () => {
    expect(findBeerByBarcode("4600000000017")?.name).toBe("Hazy IPA");
    expect(findBeerByBarcode("0000000000000")).toBeNull();
  });

  it("сопоставляет стили каталога с типами пива", () => {
    expect(mapStyleToBeerType("ipa")).toBe("ipa");
    expect(mapStyleToBeerType(" STOUT ")).toBe("stout");
    expect(mapStyleToBeerType("wheat")).toBe("wheat");
    expect(mapStyleToBeerType("porter")).toBe("dark");
    expect(mapStyleToBeerType("pilsner")).toBe("light");
  });

  it("возвращает undefined для пустого или неизвестного стиля", () => {
    expect(mapStyleToBeerType("")).toBeUndefined();
    expect(mapStyleToBeerType(null)).toBeUndefined();
    expect(mapStyleToBeerType("неизвестный стиль")).toBeUndefined();
  });
});
