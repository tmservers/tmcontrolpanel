export type PreflightStatus = "ok" | "warn" | "fail";

export interface PreflightCheck {
  id: string;
  label: string;
  status: PreflightStatus;
  detail: string;
}

export const MIN_PREFLIGHT_MEMORY_MB = 1900;

const EXPECTED_IDS = [
  "root",
  "arch",
  "os",
  "systemd",
  "memory",
  "disk",
  "internet",
  "ports",
  "docker",
  "firewall",
] as const;

const LABELS: Record<string, string> = {
  root: "Root access",
  arch: "CPU architecture",
  os: "Operating system",
  systemd: "systemd",
  memory: "Memory",
  disk: "Disk space",
  internet: "Internet access",
  ports: "Free ports",
  docker: "Docker",
  firewall: "Firewall",
  script: "Preflight script",
};

export const PREFLIGHT_SCRIPT = `
emit() { printf 'PREFLIGHT|%s|%s|%s\\n' "$1" "$2" "$(printf '%s' "$3" | tr '\\n|' '  ')"; }

if [ "$(id -u 2>/dev/null)" = 0 ]; then emit root ok "running as root"; else emit root fail "must run as root"; fi

machine=$(uname -m 2>/dev/null || true)
if [ "$machine" = x86_64 ]; then emit arch ok "$machine"; else emit arch fail "unsupported architecture: \${machine:-unknown} (requires x86_64)"; fi

os_id= os_like= pretty=
if [ -r /etc/os-release ]; then
  . /etc/os-release
  os_id=\${ID:-}; os_like=\${ID_LIKE:-}; pretty=\${PRETTY_NAME:-$os_id}
fi
case " $os_id $os_like " in
  *debian*|*ubuntu*)
    if command -v apt-get >/dev/null 2>&1; then emit os ok "\${pretty:-Debian-based Linux}"; else emit os fail "\${pretty:-Debian-based Linux}; apt-get not found"; fi ;;
  *) emit os fail "unsupported operating system: \${pretty:-unknown}" ;;
esac

if [ -d /run/systemd/system ]; then emit systemd ok "systemd is running"; else emit systemd fail "systemd is not running"; fi

mem_kb=$(awk '/^MemTotal:/ {print $2; exit}' /proc/meminfo 2>/dev/null)
mem_mb=$((\${mem_kb:-0} / 1024))
if [ "$mem_mb" -ge ${MIN_PREFLIGHT_MEMORY_MB} ]; then emit memory ok "$mem_mb MiB"; else emit memory fail "$mem_mb MiB (requires ${MIN_PREFLIGHT_MEMORY_MB} MiB)"; fi

disk_kb=$(df -Pk / 2>/dev/null | awk 'NR==2 {print $4}')
disk_gb=$((\${disk_kb:-0} / 1048576))
if [ "\${disk_kb:-0}" -ge 10485760 ]; then emit disk ok "$disk_gb GiB available";
elif [ "\${disk_kb:-0}" -ge 5242880 ]; then emit disk warn "$disk_gb GiB available (10 GiB recommended)";
else emit disk fail "$disk_gb GiB available (5 GiB minimum)"; fi

if command -v curl >/dev/null 2>&1; then
  if curl -fsS -m 10 -o /dev/null https://github.com >/dev/null 2>&1; then emit internet ok "GitHub is reachable"; else emit internet fail "cannot reach GitHub"; fi
elif command -v wget >/dev/null 2>&1; then
  if wget -q -T 10 -O /dev/null https://github.com >/dev/null 2>&1; then emit internet ok "GitHub is reachable"; else emit internet fail "cannot reach GitHub"; fi
else emit internet fail "neither curl nor wget is installed"; fi

if ! command -v ss >/dev/null 2>&1; then emit ports warn "cannot check ports";
else
  busy=
  for port in 2350 5000 3300; do
    if ss -ltnH 2>/dev/null | awk -v p="$port" '{a=$4; sub(/^.*:/,"",a); if (a==p) found=1} END {exit !found}'; then busy="\${busy} TCP $port"; fi
  done
  if ss -lunH 2>/dev/null | awk -v p=2350 '{a=$4; sub(/^.*:/,"",a); if (a==p) found=1} END {exit !found}'; then busy="\${busy} UDP 2350"; fi
  if [ -n "$busy" ]; then emit ports fail "in use:$busy"; else emit ports ok "required ports are free"; fi
fi

if command -v docker >/dev/null 2>&1; then
  docker_version=$(docker --version 2>/dev/null | sed 's/^Docker version / /; s/,.*//; s/^ *//')
  emit docker warn "Docker \${docker_version:-already installed} already installed; existing containers keep running"
else emit docker ok "not installed, will be installed"; fi

if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -qi '^Status: active'; then
  emit firewall warn "ufw is active; open 2350-2359 tcp/udp, 5000-5009 tcp, 3300-3309 tcp"
else emit firewall ok "ufw is not active"; fi

exit 0
`;

export function parsePreflight(output: string): PreflightCheck[] {
  const checks: PreflightCheck[] = [];
  for (const line of output.split(/\r?\n/)) {
    if (!line.startsWith("PREFLIGHT|")) continue;
    const [, id = "", rawStatus = "", ...detailParts] = line.split("|");
    const status: PreflightStatus =
      rawStatus === "ok" || rawStatus === "warn" ? rawStatus : "fail";
    checks.push({
      id,
      label: LABELS[id] ?? id,
      status,
      detail: detailParts.join("|").trim(),
    });
  }

  if (checks.length === 0) {
    return [
      {
        id: "script",
        label: LABELS.script,
        status: "fail",
        detail: output.slice(-300).trim() || "No output",
      },
    ];
  }

  const present = new Set(checks.map(({ id }) => id));
  for (const id of EXPECTED_IDS) {
    if (!present.has(id)) {
      checks.push({
        id,
        label: LABELS[id],
        status: "fail",
        detail: "Check did not run",
      });
    }
  }
  return checks;
}

export function preflightPassed(checks: PreflightCheck[]): boolean {
  return checks.every(({ status }) => status !== "fail");
}
