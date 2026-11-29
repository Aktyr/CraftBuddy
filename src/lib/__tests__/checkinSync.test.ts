import { mergeCheckins, RemoteCheckin } from "../checkinSync";

function makeCheckin(
  overrides: Partial<RemoteCheckin> = {},
): RemoteCheckin {
  return {
    id: "c1",
    beerName: "Test IPA",
    volumeMl: 500,
    abv: 6,
    rating: 4,
    glassType: "pint",
    beerType: "ipa",
    tasteTags: ["Цитрус"],
    timestamp: 1000,
    ...overrides,
  };
}

describe("mergeCheckins", () => {
  it("добавляет серверный чекин, которого нет локально", () => {
    const local = [makeCheckin({ id: "local" })];
    const remote: RemoteCheckin[] = [
      makeCheckin({ id: "remote", timestamp: 2000 }),
    ];

    const merged = mergeCheckins(local, remote);
    expect(merged.map((c) => c.id)).toEqual(["local", "remote"]);
  });

  it("серверная версия побеждает локальную", () => {
    const local = [makeCheckin({ id: "c1", rating: 1 })];
    const remote: RemoteCheckin[] = [
      makeCheckin({ id: "c1", rating: 5, deletedAt: null }),
    ];

    expect(mergeCheckins(local, remote)[0].rating).toBe(5);
  });

  it("tombstone удаляет чекин и с локальной стороны", () => {
    const local = [makeCheckin({ id: "c1" })];
    const remote: RemoteCheckin[] = [
      makeCheckin({ id: "c1", deletedAt: 3000 }),
    ];

    expect(mergeCheckins(local, remote)).toEqual([]);
  });

  it("сортирует результат по времени употребления", () => {
    const local = [
      makeCheckin({ id: "late", timestamp: 5000 }),
      makeCheckin({ id: "early", timestamp: 1000 }),
    ];

    expect(mergeCheckins(local, []).map((c) => c.id)).toEqual([
      "early",
      "late",
    ]);
  });

  it("не мутирует входные массивы", () => {
    const local = [makeCheckin({ id: "c1" })];
    const remote: RemoteCheckin[] = [makeCheckin({ id: "c2", timestamp: 2 })];

    mergeCheckins(local, remote);
    expect(local).toHaveLength(1);
    expect(remote).toHaveLength(1);
  });

  it("не оставляет служебное поле deletedAt в чекине", () => {
    const merged = mergeCheckins(
      [],
      [makeCheckin({ id: "c1", deletedAt: null })],
    );
    expect(merged[0]).not.toHaveProperty("deletedAt");
  });
});
