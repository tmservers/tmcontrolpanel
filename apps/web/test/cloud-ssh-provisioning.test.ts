import {
  isNodeLocalHost,
  isPrivateIpv4,
  parseCloudInitState,
  parseProvisionState,
  PROVISION_STATE_SCRIPT,
  startProvisioningScript,
} from "@/lib/cloud/ssh-provisioning";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("provisioning state", () => {
  it.each([
    [
      "STATE|exit|0\n---LOG---\nready\n",
      { state: "succeeded", exitCode: 0, log: "ready" },
    ],
    [
      "STATE|exit|1\n---LOG---\nfailed\n",
      { state: "failed", exitCode: 1, log: "failed" },
    ],
    [
      "STATE|running\n---LOG---\nwork",
      { state: "running", exitCode: null, log: "work" },
    ],
    [
      "STATE|interrupted\n---LOG---\nwork",
      { state: "failed", exitCode: null, log: "work" },
    ],
    ["STATE|none\n---LOG---", { state: "none", exitCode: null, log: "" }],
  ] as const)("parses %s", (output, expected) => {
    expect(parseProvisionState(output)).toEqual(expected);
  });

  it("defaults missing state lines to none and extracts the full log section", () => {
    expect(
      parseProvisionState("noise\n---LOG---\nfirst\n---LOG---\nsecond"),
    ).toEqual({
      state: "none",
      exitCode: null,
      log: "first\n---LOG---\nsecond",
    });
  });
});

describe("cloud-init state", () => {
  it("marks an error as failed and keeps its log", () => {
    expect(
      parseCloudInitState("STATE|error\n---LOG---\nsetup failed\n"),
    ).toEqual({ failed: true, log: "setup failed" });
  });

  it.each(["done", "running", ""])(
    'does not mark state "%s" failed',
    (state) => {
      expect(parseCloudInitState(`STATE|${state}\n---LOG---\nready`)).toEqual({
        failed: false,
        log: "ready",
      });
    },
  );
});

describe("isPrivateIpv4", () => {
  it.each([
    ["10.0.0.1", true],
    ["127.255.0.1", true],
    ["172.16.0.1", true],
    ["172.31.255.255", true],
    ["172.15.255.255", false],
    ["172.32.0.0", false],
    ["192.168.1.1", true],
    ["169.254.10.20", true],
    ["100.64.0.0", true],
    ["100.127.255.255", true],
    ["100.63.255.255", false],
    ["100.128.0.0", false],
    ["8.8.8.8", false],
  ])("classifies %s as private=%s", (ip, expected) => {
    expect(isPrivateIpv4(ip)).toBe(expected);
  });
});

describe("startProvisioningScript", () => {
  it("writes the script verbatim using a quoted heredoc and launches it detached", () => {
    const script = "#!/bin/bash\necho '$HOME'\nline with `ticks`\n";
    const command = startProvisioningScript(script);
    expect(command).toContain(
      "cat > /root/tmcp-init.sh <<'TMCP_INIT_SCRIPT_EOF'\n" +
        script +
        "\n" +
        "TMCP_INIT_SCRIPT_EOF",
    );
    expect(command).toContain("nohup setsid bash -c");
    expect(command).toContain(
      "DEBIAN_FRONTEND=noninteractive bash /root/tmcp-init.sh",
    );
  });

  it("rejects scripts containing the heredoc delimiter", () => {
    expect(() => startProvisioningScript("echo TMCP_INIT_SCRIPT_EOF")).toThrow(
      "heredoc delimiter",
    );
  });
});

describe("PROVISION_STATE_SCRIPT", () => {
  it("prints none and exits successfully when the state files are absent", async () => {
    if (process.platform !== "linux") return;
    if (
      [
        "/var/log/tmcp-init.exit",
        "/var/log/tmcp-init.log",
        "/root/.tmcp-init.pid",
      ].some(existsSync)
    )
      return;
    const output = execFileSync("bash", ["-s"], {
      input: PROVISION_STATE_SCRIPT,
      encoding: "utf8",
    });
    expect(output).toContain("STATE|none");
  });
});

describe("isNodeLocalHost", () => {
  it.each([
    ["localhost", true],
    ["HOST.DOCKER.INTERNAL", true],
    ["127.0.0.1", true],
    ["172.17.0.1", true],
    ["10.20.0.1", false],
    ["172.18.0.1", false],
    ["vps.example.com", false],
  ])("%s -> %s", (host, expected) => {
    expect(isNodeLocalHost(host)).toBe(expected);
  });
});
