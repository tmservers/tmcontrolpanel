import { restartStackScript } from "@/lib/cloud/stacks";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

let dir: string;
const script = (name: string, body: string) => {
  writeFileSync(path.join(dir, name), `#!/bin/bash\n${body}\n`);
  chmodSync(path.join(dir, name), 0o755);
};
const setContainer = (id: string) =>
  writeFileSync(path.join(dir, "container"), id);

// Runs the script like the panel does over SSH, with a fake docker; returns what it restarted
function run(): string {
  execFileSync("bash", ["-s"], {
    input: restartStackScript(dir, 1),
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
    stdio: ["pipe", "ignore", "ignore"],
  });
  const log = path.join(dir, "restarted");
  return existsSync(log) ? readFileSync(log, "utf8").trim() : "";
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "restart-stack-"));
  mkdirSync(path.join(dir, "stack-1"));
  script(
    "docker",
    `case "$1" in
  ps) [[ "$*" == *project=stack-1\\ * && "$*" == *service=dedicated* ]] && cat "${dir}/container" ;;
  restart) echo "$2" >> "${dir}/restarted" ;;
esac`,
  );
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("restartStackScript", () => {
  it("restarts a game server that restart.sh left running", () => {
    setContainer("old");
    // Reading stdin must not swallow the rest of the script
    script("stack-1/restart.sh", "cat > /dev/null");
    expect(run()).toBe("old");
  });

  it.each([
    ["was replaced for a new image", "old"],
    ["was stopped", ""],
  ])("doesn't restart it twice when it %s", (_case, before) => {
    setContainer(before);
    script("stack-1/restart.sh", `printf new > "${dir}/container"`);
    expect(run()).toBe("");
  });

  it("fails without touching the game server when restart.sh fails", () => {
    setContainer("old");
    script("stack-1/restart.sh", "exit 1");
    expect(run).toThrow();
    expect(existsSync(path.join(dir, "restarted"))).toBe(false);
  });
});
