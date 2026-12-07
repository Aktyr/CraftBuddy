import { calculateAge, isAdult, parseBirthday } from "../age";

describe("parseBirthday", () => {
  it("разбирает дату VK формата DD.MM.YYYY", () => {
    expect(parseBirthday("31.12.1990")).toEqual({
      day: 31,
      month: 12,
      year: 1990,
    });
  });

  it("без года возвращает null", () => {
    expect(parseBirthday("31.12")).toBeNull();
    expect(parseBirthday("")).toBeNull();
    expect(parseBirthday(null)).toBeNull();
  });

  it("отвергает несуществующие дни", () => {
    expect(parseBirthday("31.02.2000")).toBeNull();
    expect(parseBirthday("00.01.2000")).toBeNull();
    expect(parseBirthday("01.13.2000")).toBeNull();
  });

  it("отвергает мусор и нереалистичный год", () => {
    expect(parseBirthday("not-a-date")).toBeNull();
    expect(parseBirthday("01.01.1800")).toBeNull();
  });
});

describe("calculateAge", () => {
  it("считает полные годы до дня рождения", () => {
    const birthday = { day: 7, month: 12, year: 2000 };
    expect(calculateAge(birthday, new Date(2026, 11, 6))).toBe(25);
  });

  it("в день рождения возраст уже полный", () => {
    const birthday = { day: 7, month: 12, year: 2000 };
    expect(calculateAge(birthday, new Date(2026, 11, 7))).toBe(26);
  });
});

describe("isAdult", () => {
  const today = new Date(2026, 11, 7);

  it("пропускает того, кому сегодня исполнилось 18", () => {
    expect(isAdult("07.12.2008", today)).toBe(true);
  });

  it("не пускает за день до 18-летия", () => {
    expect(isAdult("08.12.2008", today)).toBe(false);
  });

  it("без даты рождения считает несовершеннолетним", () => {
    expect(isAdult("", today)).toBe(false);
    expect(isAdult("07.12", today)).toBe(false);
  });
});
