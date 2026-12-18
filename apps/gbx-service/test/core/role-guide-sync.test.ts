import { describe, expect, it } from "vitest";
import { STAFF_COMMANDS } from "../../src/core/chat/staff-commands";

type GuideEntry = { role: string; inGame?: string[] };

// The panel's role guide lists staff commands by hand; keep it in step with STAFF_COMMANDS
const guidePath = new URL("../../../web/src/lib/role-guide.ts", import.meta.url)
  .href;

describe("panel role guide", () => {
  it("lists every staff command under the role that can run it", async () => {
    const { SERVER_ROLE_GUIDE } = (await import(guidePath)) as {
      SERVER_ROLE_GUIDE: GuideEntry[];
    };
    const listed = new Map<string, string>();
    for (const entry of SERVER_ROLE_GUIDE) {
      for (const line of entry.inGame ?? []) {
        for (const [, name] of line.matchAll(/\/\/([a-z]+)/g))
          listed.set(name, entry.role);
      }
    }

    const expected = new Map(
      Object.entries(STAFF_COMMANDS).map(([name, info]) => [name, info.role]),
    );
    expect(listed).toEqual(expected);
  });
});
