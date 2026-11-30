import { describe, expect, it } from "vitest";
import { ChatLogRecorder } from "../../src/core/chat/chat-log-recorder";
import { runtimeOps } from "../../src/core/cluster/ops";
import type { ChatLogEntry, ChatLogRepository } from "../../src/core/ports";
import { FakeClock, flush } from "../fakes/clock";
import { createHarness, player } from "../fakes/harness";
import { silentLogger } from "../fakes/logger";

class MemoryChatLogRepository implements ChatLogRepository {
  appends: { serverId: string; entries: ChatLogEntry[] }[] = [];
  prunes: { serverId: string; before: Date }[] = [];
  appendError: Error | null = null;

  async append(serverId: string, entries: ChatLogEntry[]): Promise<void> {
    if (this.appendError) {
      const error = this.appendError;
      this.appendError = null;
      throw error;
    }
    this.appends.push({ serverId, entries: structuredClone(entries) });
  }

  async prune(serverId: string, before: Date): Promise<number> {
    this.prunes.push({ serverId, before });
    return 0;
  }
}

function setup() {
  const clock = new FakeClock();
  const repo = new MemoryChatLogRepository();
  const recorder = new ChatLogRecorder({
    serverId: "s1",
    repo,
    clock,
    log: silentLogger,
  });
  return { clock, repo, recorder };
}

describe("ChatLogRecorder", () => {
  it("does not store messages while disabled by default", async () => {
    const { clock, repo, recorder } = setup();
    recorder.record("alice", "Alice", "hello");
    await clock.advance(2_000);
    expect(repo.appends).toEqual([]);
  });

  it("batches enabled messages after two seconds with trimmed text and clock time", async () => {
    const { clock, repo, recorder } = setup();
    recorder.configure({ enabled: true, retentionDays: 30 });
    recorder.record("alice", "Alice", "  hello there  ");
    recorder.record("bob", "Bobby", " another ");
    await clock.advance(1_999);
    expect(repo.appends).toEqual([]);
    await clock.advance(1);
    expect(repo.appends).toEqual([
      {
        serverId: "s1",
        entries: [
          {
            login: "alice",
            nickName: "Alice",
            message: "hello there",
            createdAt: new Date(1_000_000),
          },
          {
            login: "bob",
            nickName: "Bobby",
            message: "another",
            createdAt: new Date(1_000_000),
          },
        ],
      },
    ]);
  });

  it("skips commands and whitespace-only messages", async () => {
    const { clock, repo, recorder } = setup();
    recorder.configure({ enabled: true, retentionDays: 30 });
    recorder.record("a", "A", "/password secret");
    recorder.record("a", "A", "  \t ");
    await clock.advance(2_000);
    expect(repo.appends).toEqual([]);
  });

  it("truncates long messages to one thousand characters", async () => {
    const { clock, repo, recorder } = setup();
    recorder.configure({ enabled: true, retentionDays: 30 });
    recorder.record("a", "A", "x".repeat(1_005));
    await clock.advance(2_000);
    expect(repo.appends[0]?.entries[0]?.message).toBe("x".repeat(1_000));
  });

  it("flushes immediately at one hundred messages and limits batches to one hundred", async () => {
    const { repo, recorder } = setup();
    recorder.configure({ enabled: true, retentionDays: 30 });
    for (let i = 0; i < 199; i++) recorder.record(`p${i}`, `P${i}`, "hello");
    await flush();
    expect(repo.appends.map(({ entries }) => entries.length)).toEqual([
      100, 99,
    ]);
  });

  it("keeps messages after append failure and retries on the next scheduled flush", async () => {
    const { clock, repo, recorder } = setup();
    recorder.configure({ enabled: true, retentionDays: 30 });
    repo.appendError = new Error("offline");
    recorder.record("a", "A", "hello");
    await clock.advance(2_000);
    expect(repo.appends).toEqual([]);
    await clock.advance(2_000);
    expect(repo.appends).toHaveLength(1);
    expect(repo.appends[0]?.entries[0]?.message).toBe("hello");
  });

  it("flushes on stop and ignores later records", async () => {
    const { clock, repo, recorder } = setup();
    recorder.configure({ enabled: true, retentionDays: 30 });
    recorder.record("a", "A", "hello");
    await recorder.stop();
    recorder.record("b", "B", "later");
    await clock.advance(2_000);
    expect(repo.appends).toHaveLength(1);
    expect(repo.appends[0]?.entries.map(({ message }) => message)).toEqual([
      "hello",
    ]);
  });

  it("prunes using at least one day of retention and repeats hourly while disabled", async () => {
    const { clock, repo, recorder } = setup();
    recorder.configure({ enabled: false, retentionDays: 0 });
    await flush();
    expect(repo.prunes).toEqual([
      { serverId: "s1", before: new Date(1_000_000 - 24 * 60 * 60_000) },
    ]);
    await clock.advance(60 * 60_000);
    expect(repo.prunes).toHaveLength(2);
    expect(repo.prunes[1]?.before).toEqual(
      new Date(clock.now() - 24 * 60 * 60_000),
    );
  });
});

describe("ServerRuntime chat log", () => {
  async function setupRuntime() {
    const repo = new MemoryChatLogRepository();
    const h = await createHarness({
      players: [player("p1")],
      server: { chatLog: { enabled: true, retentionDays: 30 } },
      chatLog: repo,
    });
    const stored = async () => {
      await h.clock.advance(2_000);
      await flush();
      return repo.appends.flatMap((a) => a.entries);
    };
    return { h, stored };
  }

  it("skips the server's own chat echo", async () => {
    const { h, stored } = await setupRuntime();
    await h.callback("ManiaPlanet.PlayerChat", [
      0,
      "server-login",
      "$z[$D00Admin$z] Admin: hi",
      false,
      0,
    ]);
    await h.chat("p1", "gg");
    expect((await stored()).map((e) => [e.login, e.message])).toEqual([
      ["p1", "gg"],
    ]);
  });

  it("stores panel messages under their sender", async () => {
    const { h, stored } = await setupRuntime();
    await runtimeOps.chat(h.runtime, {
      message: "$z[$D00Admin$z] Admin: hi",
      author: {
        login: "admin",
        nickName: "$z[$D00Admin$z] Admin",
        message: "hi",
      },
    });
    expect(h.session.calls).toContainEqual(
      expect.objectContaining({ method: "ChatSendServerMessage" }),
    );
    expect(await stored()).toMatchObject([
      { login: "admin", nickName: "$z[$D00Admin$z] Admin", message: "hi" },
    ]);
  });

  it("stores panel whispers with their recipient", async () => {
    const { h, stored } = await setupRuntime();
    await runtimeOps.chat(h.runtime, {
      message: "$z[$D00Admin$z] Admin: psst",
      login: "p1",
      author: {
        login: "admin",
        nickName: "$z[$D00Admin$z] Admin",
        message: "psst",
      },
    });
    expect(h.session.calls).toContainEqual(
      expect.objectContaining({ method: "ChatSendServerMessageToLogin" }),
    );
    expect(await stored()).toMatchObject([
      { login: "admin", message: "psst", recipient: "p1" },
    ]);
  });
});
