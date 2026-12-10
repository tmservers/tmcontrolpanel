import { exportServerMatches } from "@/services/database/matches";
import slugid from "slugid";
import { expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ matches: [] as unknown[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/actions", () => ({}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({ matches: { findMany: async () => m.matches } }),
}));

it("exports every record, also when a bot without an account id played", async () => {
  const login = slugid.v4();
  const record = {
    createdAt: new Date(1000),
    time: 45_000,
    round: 1,
    points: 10,
    checkpoints: [20_000, 45_000],
  };
  m.matches = [
    {
      map: { name: "Map" },
      records: [
        { ...record, login, user: { nickName: "Player" } },
        { ...record, login: "*fakeplayer1*", user: null },
      ],
    },
  ];
  expect((await exportServerMatches("server")).split("\n")).toEqual([
    "Time,Track,PlayerID,PlayerName,Record,RoundNumber,Points,CP",
    `1000,Map,${slugid.decode(login)},Player,45000,1,10,20000 45000`,
    "1000,Map,*fakeplayer1*,,45000,1,10,20000 45000",
  ]);
});
