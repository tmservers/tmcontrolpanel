import {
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
