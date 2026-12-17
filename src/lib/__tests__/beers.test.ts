import { findBeerByBarcode, mapStyleToBeerType } from "../beers";

describe("каталог пива", () => {
  it("находит пиво по штрихкоду", () => {
    expect(findBeerByBarcode("4600000000017")?.name).toBe("Hazy IPA");
    expect(findBeerByBarcode("0000000000000")).toBeNull();
    expect(findBeerByBarcode("4600000000260")?.type).toBe("mead");
    expect(findBeerByBarcode("4600000000277")?.type).toBe("beer_drink");
  });

  it("сопоставляет стили каталога с типами пива", () => {
    expect(mapStyleToBeerType("ipa")).toBe("ipa");
    expect(mapStyleToBeerType(" STOUT ")).toBe("stout");
    expect(mapStyleToBeerType("wheat")).toBe("wheat");
    expect(mapStyleToBeerType("porter")).toBe("dark");
    expect(mapStyleToBeerType("pilsner")).toBe("light");
  });

  it("понимает новые категории и русские стили каталога", () => {
    expect(mapStyleToBeerType("mead")).toBe("mead");
    expect(mapStyleToBeerType("Медовуха")).toBe("mead");
    expect(mapStyleToBeerType("beer_drink")).toBe("beer_drink");
    expect(mapStyleToBeerType("Пивной напиток")).toBe("beer_drink");
    expect(mapStyleToBeerType("Медовое")).toBe("light");
    expect(
      mapStyleToBeerType(
        "Эль , Бельгийский / Французский Эль , Фландрский Красный Эль",
      ),
    ).toBe("dark");
    expect(mapStyleToBeerType("Красное , Фильтрованное")).toBe("dark");
    expect(mapStyleToBeerType("Пшеничное , Фильтрованное")).toBe("wheat");
    expect(mapStyleToBeerType("Светлое , Фильтрованное")).toBe("light");
  });

  it("возвращает undefined для пустого или неизвестного стиля", () => {
    expect(mapStyleToBeerType("")).toBeUndefined();
    expect(mapStyleToBeerType(null)).toBeUndefined();
    expect(mapStyleToBeerType("неизвестный стиль")).toBeUndefined();
  });
});
