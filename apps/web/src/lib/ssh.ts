import { ServerError } from "@/types/responses";
import { createHash, generateKeyPairSync } from "crypto";
import "server-only";
import { Client } from "ssh2";
import sshpk from "sshpk";
import { getClient } from "./dbclient";

export function generateSSHKeyPair() {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "pkcs1", format: "pem" },
    privateKeyEncoding: { type: "pkcs1", format: "pem" },
  });

  // Convert public key to OpenSSH format (ssh-rsa AAAAB3...)
  const pubKeySSH = sshpk.parseKey(publicKey, "pem").toString("ssh");

  return {
    publicKey: pubKeySSH,
    privateKey,
  };
}

export function hostKeyFingerprint(key: Buffer): string {
  return `SHA256:${createHash("sha256").update(key).digest("base64").replace(/=+$/, "")}`;
}

// The host key a provisioned server must present. Providers don't publish host keys, so the
// first connection pins it (trust on first use) and every later one must match.
// Hetzner machines pin on hetzner_servers, every other provider on cloud_servers.
export type HostKeyPin = { hostKeyFingerprint: string | null } & (
  | { hetznerId: number }
  | { cloudServerId: string }
);

async function savePin(pin: HostKeyPin, fingerprint: string): Promise<void> {
  const db = getClient();
  if ("cloudServerId" in pin) {
    await db.cloudServers.updateMany({
      where: { id: pin.cloudServerId, hostKeyFingerprint: null },
      data: { hostKeyFingerprint: fingerprint },
    });
  } else {
    await db.hetznerServers.updateMany({
      where: { hetznerId: pin.hetznerId, hostKeyFingerprint: null },
      data: { hostKeyFingerprint: fingerprint },
    });
  }
}

export function connectToSSHServer(
  host: string,
  port: number,
  username: string,
  // A password is only used once, to install the panel's key on a registered machine
  auth: string | Buffer | { password: string },
  pin: HostKeyPin,
): Promise<Client> {
  const credentials =
    typeof auth === "object" && "password" in auth
      ? { password: auth.password, tryKeyboard: false }
      : { privateKey: auth };
  let presented: string | null = null;
  return new Promise<Client>((resolve, reject) => {
    const conn = new Client();
    conn
      .on("ready", () => resolve(conn))
      .on("error", (err: Error) =>
        reject(
          presented && pin.hostKeyFingerprint
            ? new ServerError(
                `The server's SSH host key changed (expected ${pin.hostKeyFingerprint}, got ${presented}). If it was rebuilt, clear the stored fingerprint.`,
                "SSHHostKeyMismatch",
              )
            : err,
        ),
      )
      .connect({
        host,
        port,
        username,
        ...credentials,
        readyTimeout: 20_000,
        hostVerifier: (key: Buffer) => {
          presented = hostKeyFingerprint(key);
          return (
            !pin.hostKeyFingerprint || presented === pin.hostKeyFingerprint
          );
        },
      });
  }).then(async (conn) => {
    if (!pin.hostKeyFingerprint && presented) {
      await savePin(pin, presented);
    }
    return conn;
  });
}

export function executeSSHScript(
  conn: Client,
  script: string,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    conn.exec("bash -s 2>&1", (err, stream) => {
      if (err) return reject(err);

      let stdout = "";
      let stderr = "";

      stream
        .on("close", (code: number) => {
          if (code === 0) resolve({ stdout, stderr });
          // The script's stderr is merged into stdout, so stderr alone is usually empty
          else
            reject(
              new Error(
                (stderr || stdout).trim().slice(-2000) ||
                  `Command exited with code ${code}`,
              ),
            );
        })
        .on("data", (data: Buffer) => {
          stdout += data.toString();
        });

      stream.stderr.on("data", (data: Buffer) => {
        stderr += data.toString();
      });

      stream.end(script);
    });
  });
}

// Like executeSSHScript, but always returns the combined output and exit code, even on failure
export function runSSHScript(
  conn: Client,
  script: string,
  args: string[] = [],
): Promise<{ output: string; code: number | null }> {
  // Arguments are fixed by the caller, but quote them anyway
  const quoted = args.map((arg) => `'${arg.replace(/'/g, `'\\''`)}'`).join(" ");
  return new Promise((resolve, reject) => {
    conn.exec(`bash -s -- ${quoted} 2>&1`, (err, stream) => {
      if (err) return reject(err);

      let output = "";
      stream
        .on("close", (code: number | null) => resolve({ output, code }))
        .on("data", (data: Buffer) => {
          output += data.toString();
        });
      stream.stderr.on("data", (data: Buffer) => {
        output += data.toString();
      });

      stream.end(script);
    });
  });
}
