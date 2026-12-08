// Runs the setup script on an own VPS in the background, so it survives the SSH session and a
// panel restart; its log, pid and exit code stay on the host for the status view.

const SCRIPT = "/root/tmcp-init.sh";
const LOG = "/var/log/tmcp-init.log";
const EXIT = "/var/log/tmcp-init.exit";
const PID = "/root/.tmcp-init.pid";
const HEREDOC = "TMCP_INIT_SCRIPT_EOF";

export type ProvisionState = "none" | "running" | "succeeded" | "failed";

export interface ProvisionProgress {
  state: ProvisionState;
  exitCode: number | null;
  log: string;
}

export function startProvisioningScript(script: string): string {
  if (script.includes(HEREDOC)) {
    throw new Error("The setup script contains the heredoc delimiter");
  }
  return `set -e
umask 077
cat > ${SCRIPT} <<'${HEREDOC}'
${script}
${HEREDOC}
rm -f ${EXIT}
: > ${LOG}
nohup setsid bash -c 'echo $$ > ${PID}; DEBIAN_FRONTEND=noninteractive bash ${SCRIPT} > ${LOG} 2>&1; echo $? > ${EXIT}' >/dev/null 2>&1 < /dev/null &
echo started`;
}

// Image pull progress lines drown out everything useful
export const PROVISION_STATE_SCRIPT = `if [ -f ${EXIT} ]; then
  echo "STATE|exit|$(cat ${EXIT})"
elif [ -f ${LOG} ]; then
  if [ -f ${PID} ] && kill -0 "$(cat ${PID})" 2>/dev/null; then echo "STATE|running"; else echo "STATE|interrupted"; fi
else
  echo "STATE|none"
fi
echo "---LOG---"
grep -v -E 'Downloading|Extracting|Waiting|Verifying|Pulling fs layer|Download complete|Pull complete' ${LOG} 2>/dev/null | tail -c 6000
exit 0`;

export function parseProvisionState(output: string): ProvisionProgress {
  const [head, ...rest] = output.split("---LOG---");
  const log = rest.join("---LOG---").replace(/^\n/, "").trimEnd();
  const line = head
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.startsWith("STATE|"));
  const [, kind, code] = (line ?? "").split("|");
  if (kind === "exit") {
    const exitCode = Number.parseInt(code ?? "", 10);
    const ok = exitCode === 0;
    return {
      state: ok ? "succeeded" : "failed",
      exitCode: Number.isNaN(exitCode) ? null : exitCode,
      log,
    };
  }
  if (kind === "running") return { state: "running", exitCode: null, log };
  // A reboot or kill mid-run leaves a log without an exit code
  if (kind === "interrupted") return { state: "failed", exitCode: null, log };
  return { state: "none", exitCode: null, log };
}
