import { BEERS, findBeerByBarcode, inferBreweryFromName, mapStyleToBeerType } from "../beers";

describe("каталог пива", () => {
  it("находит пиво по штрихкоду", () => {
    expect(findBeerByBarcode("4600000000015")?.name).toBe("Hazy IPA");
    expect(findBeerByBarcode("0000000000000")).toBeNull();
    expect(findBeerByBarcode("4600000000268")?.type).toBe("mead");
    expect(findBeerByBarcode("4600000000275")?.type).toBe("beer_drink");
  });

  it("все демо-штрихкоды имеют корректную контрольную цифру EAN-13", () => {
    // Камера (ML Kit / Vision) отбрасывает EAN-13 с неверной контрольной
    // цифрой, поэтому печатный лист для защиты должен совпадать с каталогом.
    for (const beer of BEERS) {
      const digits = beer.barcode.split("").map(Number);
      const sum = digits
        .slice(0, 12)
        .reduce((acc, digit, index) => acc + digit * (index % 2 ? 3 : 1), 0);
      expect({ name: beer.name, check: digits[12] }).toEqual({
        name: beer.name,
        check: (10 - (sum % 10)) % 10,
      });
    }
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

  it("вытаскивает пивоварню из названия товара", () => {
    expect(
      inferBreweryFromName(
        'Jaws Brewery, "Atomnaya Prachechnaya" IPA, 0.5 л',
      ),
    ).toBe("Jaws Brewery");
    expect(inferBreweryFromName('"Хамовники" Венское, 0.5 л')).toBe(
      "Хамовники",
    );
    expect(inferBreweryFromName('"Синяя Борода" Дюббель, 0.75 л')).toBe(
      "Синяя Борода",
    );
    expect(inferBreweryFromName("Пиво светлое, 0.5 л")).toBeUndefined();
    expect(inferBreweryFromName("Leffe Blonde")).toBeUndefined();
    expect(inferBreweryFromName(null)).toBeUndefined();
  });
});
