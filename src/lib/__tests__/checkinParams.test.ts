import { Checkin } from "../../types";
import { buildRepeatCheckinParams } from "../checkinParams";
import { validateCheckinForm } from "../checkinValidation";

const SOURCE: Checkin = {
  id: "checkin-1",
  beerName: "Hazy IPA",
  brewery: "Craft Lab",
  volumeMl: 500,
  abv: 6.5,
  rating: 4,
  glassType: "pint",
  beerType: "ipa",
  tasteTags: ["Цитрус", "Хвойный"],
  timestamp: Date.parse("2026-12-18T10:00:00.000Z"),
  scannedBarcode: "4600000000017",
};

describe("параметры повтора чекина", () => {
  it("передаёт все поля, включая оценку и штрихкод", () => {
    const params = buildRepeatCheckinParams(SOURCE);

    expect(params).toMatchObject({
      scannedName: "Hazy IPA",
      scannedBrewery: "Craft Lab",
      scannedType: "ipa",
      scannedBarcode: "4600000000017",
      scannedAbv: "6.5",
      scannedVolume: "500",
      scannedTasteTags: JSON.stringify(["Цитрус", "Хвойный"]),
      scannedRating: "4",
    });
    expect(params.returnTo).toBeUndefined();
    expect(params._scanKey).toBeUndefined();
  });

  it("подставляет оценку, с которой форма повтора проходит валидацию", () => {
    const params = buildRepeatCheckinParams(SOURCE, {
      returnTo: "home",
      scanKey: "repeat-1",
    });

    expect(params.returnTo).toBe("home");
    expect(params._scanKey).toBe("repeat-1");
    const rating = Number.parseInt(params.scannedRating ?? "", 10);
    expect(
      validateCheckinForm({
        name: params.scannedName ?? "",
        volume: params.scannedVolume ?? "",
        abv: params.scannedAbv ?? "",
        rating,
      }).valid,
    ).toBe(true);
  });

  it("не передаёт отсутствующий штрихкод как строку", () => {
    const params = buildRepeatCheckinParams({
      ...SOURCE,
      scannedBarcode: undefined,
    });
    expect(params.scannedBarcode).toBeUndefined();
  });
});
