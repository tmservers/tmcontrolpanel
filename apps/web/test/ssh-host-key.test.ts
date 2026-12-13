import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Server, utils } from "ssh2";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const updateMany = vi.hoisted(() => vi.fn());
const save = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/dbclient", () => ({
  getClient: () => ({ cloudServers: { updateMany } }),
}));

import {
  connectToSSHServer,
  hostKeyFingerprint,
  installKeyScript,
} from "@/lib/ssh";

const pem = () =>
  generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs1", format: "pem" },
    publicKeyEncoding: { type: "pkcs1", format: "pem" },
  }).privateKey;

const clientKey = pem();
let server: Server;
let port: number;

beforeAll(async () => {
  server = new Server({ hostKeys: [pem()] }, (client) => {
    client.on("authentication", (ctx) => ctx.accept());
    client.on("error", () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(() => server.close());

describe("SSH host key pinning", () => {
  it("pins the key on first use, then requires it", async () => {
    const first = await connectToSSHServer(
      "127.0.0.1",
      port,
      "root",
      clientKey,
      {
        cloudServerId: "cloud-1",
        hostKeyFingerprint: null,
      },
    );
    first.end();
    const pinned = updateMany.mock.calls[0][0].data.hostKeyFingerprint;
    expect(pinned).toMatch(/^SHA256:/);

    const again = await connectToSSHServer(
      "127.0.0.1",
      port,
      "root",
      clientKey,
      {
        cloudServerId: "cloud-1",
        hostKeyFingerprint: pinned,
      },
    );
    again.end();
  });

  it("refuses a different host key", async () => {
    await expect(
      connectToSSHServer("127.0.0.1", port, "root", clientKey, {
        cloudServerId: "cloud-1",
        hostKeyFingerprint: "SHA256:somethingelse",
      }),
    ).rejects.toThrow(/host key changed/);
  });

  it("reports a refused login, not a changed key, when the pin matches", async () => {
    const hostKey = pem();
    const strict = new Server({ hostKeys: [hostKey] }, (client) => {
      client.on("authentication", (ctx) => ctx.reject());
      client.on("error", () => {});
    });
    await new Promise<void>((resolve) =>
      strict.listen(0, "127.0.0.1", resolve),
    );
    const parsed = utils.parseKey(hostKey);
    if (parsed instanceof Error) throw parsed;
    try {
      const error = await connectToSSHServer(
        "127.0.0.1",
        (strict.address() as AddressInfo).port,
        "root",
        clientKey,
        {
          cloudServerId: "cloud-1",
          hostKeyFingerprint: hostKeyFingerprint(parsed.getPublicSSH()),
        },
      ).catch((err: Error) => err);
      expect(String(error)).toMatch(/authentication methods failed/);
      expect(String(error)).not.toMatch(/host key/);
    } finally {
      strict.close();
    }
  });

  it("saves the first fingerprint through a custom pin callback", async () => {
    const conn = await connectToSSHServer(
      "127.0.0.1",
      port,
      "root",
      clientKey,
      {
        hostKeyFingerprint: null,
        save,
      },
    );
    conn.end();
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0][0]).toMatch(/^SHA256:/);
  });
});

it("adds the key once, without breaking a last key that has no newline", () => {
  const home = mkdtempSync(join(tmpdir(), "tmcp-key-"));
  const file = join(home, ".ssh/authorized_keys");
  mkdirSync(join(home, ".ssh"));
  writeFileSync(file, "ssh-ed25519 AAAAold me@home");
  try {
    for (let i = 0; i < 2; i++) {
      execFileSync("bash", ["-s"], {
        input: installKeyScript("ssh-rsa AAAAnew"),
        env: { ...process.env, HOME: home },
      });
    }
    expect(readFileSync(file, "utf-8")).toBe(
      "ssh-ed25519 AAAAold me@home\nssh-rsa AAAAnew\n",
    );
  } finally {
    rmSync(home, { recursive: true });
  }
});
