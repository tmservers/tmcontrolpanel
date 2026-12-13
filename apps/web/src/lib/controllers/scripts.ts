import type {
  ControllerPowerAction,
  ControllerType,
  PyplanetAdmin,
} from "./definitions";
import type { ControllerPlan } from "./plan";
import {
  PYPLANET_APP_CLIENT,
  PYPLANET_APP_INSTALL,
  PYPLANET_APP_SOURCE,
} from "./pyplanet-app";

// Bash for controller containers, piped into `bash -s` as root. Values from users only enter
// as single-quoted words, quoted heredocs or base64, never as shell syntax.

export const shellWord = (value: string) => `'${value.replace(/'/g, `'\\''`)}'`;

const base64 = (value: string) =>
  Buffer.from(value, "utf-8").toString("base64");

// A line of a Compose env file that keeps quotes, `$`, `#` and backslashes as they are
export function envLine(key: string, value: string): string {
  if (!/^[A-Z][A-Z0-9_]*$/.test(key) || /[\r\n\0]/.test(value)) {
    throw new Error("Configuration values can't contain line breaks");
  }
  return `${key}="${value.replace(/[\\"$]/g, "\\$&")}"`;
}

// Nothing may read the script itself from stdin, so the body runs as a function without stdin
const wrap = (body: string) => `set -Eeuo pipefail
umask 077
main() {
${body}
}
main </dev/null
`;

const STACKS_DIR = `STACKS="$([ -d /root/tmcontrolpanel-master ] && echo /root/tmcontrolpanel-master || echo /root/gocontrolpanel-master)/hetzner"`;

const VERSION_COMMANDS: Record<ControllerType, string> = {
  evosc: `file /controller/VERSION | tr -d '[:space:]'`,
  maniacontrol: `file /opt/TrackManiaControl/core/ManiaControl.php | sed -n "s/.*const VERSION *= *'\\([^']*\\)'.*/\\1/p"`,
  minicontrol: `file /minicontrol/package.json | sed -n 's/^  "version": *"\\([^"]*\\)".*/\\1/p'`,
  pyplanet: `file "/usr/local/lib/python$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$C" | sed -n 's/^PYTHON_VERSION=\\([0-9]*\\.[0-9]*\\).*/\\1/p')/site-packages/pyplanet/__init__.py" | sed -n "s/^__version__ *= *'\\([^']*\\)'.*/\\1/p"`,
};

// Reads files through `docker cp`, which also works while a container is stopped or crashing
const prelude = (container: string, type: ControllerType) => `
C=${shellWord(container)}
${STACKS_DIR}
docker inspect --type container "$C" >/dev/null 2>&1 || { echo "Container $C not found"; exit 1; }
label() { docker inspect -f "{{ index .Config.Labels \\"$1\\" }}" "$C"; }
file() { docker cp "$C:$1" - 2>/dev/null | tar -xO 2>/dev/null || true; }
version() { ${VERSION_COMMANDS[type]} || true; }
PROJECT="$(label com.docker.compose.project)"
SERVICE="$(label com.docker.compose.service)"
WORKDIR="$(label com.docker.compose.project.working_dir)"
ENV_FILE="$(label com.docker.compose.project.environment_file)"
IFS=',' read -ra FILES <<< "$(label com.docker.compose.project.config_files)"
# Stacks from older panels don't have the env file label
if [ -z "$ENV_FILE" ] && [ -n "$PROJECT" ] && [ -f "$STACKS/$PROJECT/.env" ]; then ENV_FILE="$STACKS/$PROJECT/.env"; fi
# Compose only labels an env file passed with --env-file; otherwise it reads the project's own .env
if [ -z "$ENV_FILE" ] && [ -n "$WORKDIR" ] && [ -f "$WORKDIR/.env" ]; then ENV_FILE="$WORKDIR/.env"; fi
COMPOSE=(docker compose -p "$PROJECT" --project-directory "$WORKDIR")
COMPOSE_OK=0
if [ -n "$PROJECT" ] && [ -n "$SERVICE" ] && [ "\${#FILES[@]}" -gt 0 ]; then
  COMPOSE_OK=1
  for f in "\${FILES[@]}"; do COMPOSE+=(-f "$f"); [ -f "$f" ] || COMPOSE_OK=0; done
  if [ -n "$ENV_FILE" ]; then COMPOSE+=(--env-file "$ENV_FILE"); [ -f "$ENV_FILE" ] || COMPOSE_OK=0; fi
fi
RUNNING="$(docker inspect -f '{{if or .State.Running .State.Restarting}}1{{else}}0{{end}}' "$C")"
`;

// Two people changing one controller at once would leave it half configured
const LOCK = `
mkdir -p /run/lock
exec 9>"/run/lock/tmcp-controller.lock"
flock -n 9 || { echo "Another change to a controller on this machine is still running"; exit 1; }
`;

const PYPLANET_INTERRUPT = `
import os, signal
for pid in filter(str.isdigit, os.listdir("/proc")):
    try:
        with open("/proc/%s/cmdline" % pid, "rb") as f:
            if int(pid) != os.getpid() and b"manage.py" in f.read():
                os.kill(int(pid), signal.SIGINT)
    except OSError:
        pass`;

// PyPlanet ignores Docker's stop signal, so a plain stop waits 10 seconds and kills it. Both its
// processes do shut down on an interrupt. Docker starts the stop first, because otherwise its
// restart policy brings the container back.
const stopContainer = (type: ControllerType) => `
stop_container() {
  ${
    type === "pyplanet"
      ? `docker stop "$C" >/dev/null &
  local stopping=$!
  sleep 0.5
  docker exec "$C" python3 -c "$(base64 -d <<< ${base64(PYPLANET_INTERRUPT)})" >/dev/null 2>&1 || true
  wait "$stopping"`
      : `docker stop "$C" >/dev/null`
  }
}
`;

const MC_PLUGINS = "/opt/TrackManiaControl/plugins";

// Recreates the container with the current Compose files and keeps it stopped when it was.
// ManiaControl stores plugins that were installed in game inside the container, so they move along.
const recreate = (type: ControllerType) => `
recreate() {
  ${
    type === "maniacontrol"
      ? `local keep; keep="$(mktemp -d)"
  docker cp "$C:${MC_PLUGINS}/." "$keep" >/dev/null 2>&1 || true
  rm -rf "$keep/MCTeam"`
      : ""
  }
  # Explicit, because callers test this function and that turns off "set -e" inside it
  "\${COMPOSE[@]}" up --no-start --no-deps --pull never "$SERVICE" || return 1
  ${
    type === "maniacontrol"
      ? `if [ -n "$(ls -A "$keep")" ]; then chmod -R a+rX "$keep"; docker cp "$keep/." "$C:${MC_PLUGINS}/" >/dev/null; fi
  rm -rf "$keep"`
      : ""
  }
  if [ "$RUNNING" = 1 ]; then docker start "$C" >/dev/null; fi
}
`;

// Output sections start with a line "@@name"
export function splitSections(output: string): Record<string, string> {
  const sections: Record<string, string> = {};
  const marker = /^@@([a-z]+)\r?\n/gm;
  const found: { name: string; start: number; end: number }[] = [];
  for (let m = marker.exec(output); m; m = marker.exec(output)) {
    // Logs come last and may contain anything
    if (found.at(-1)?.name === "logs") break;
    found.push({ name: m[1], start: m.index, end: marker.lastIndex });
  }
  found.forEach(({ name, end }, i) => {
    sections[name] = output.slice(end, found[i + 1]?.start);
  });
  return sections;
}

export const statusScript = (container: string, type: ControllerType) =>
  wrap(`
if ! docker inspect --type container ${shellWord(container)} >/dev/null 2>&1; then
  # Docker being down must not look like a missing container
  docker version >/dev/null
  echo "@@missing"
  return 0
fi
${prelude(container, type)}
echo "@@now"; date -u +%s
echo "@@inspect"; docker inspect "$C"
echo "@@compose"; echo "$COMPOSE_OK"
echo "@@envkeys"; { [ -f "$ENV_FILE" ] && sed -n 's/^\\([A-Z][A-Z0-9_]*\\)=.*/\\1/p' "$ENV_FILE"; } || true
echo "@@managed"; [[ "$PROJECT" =~ ^stack-[0-9]$ ]] && [ -f "$STACKS/$PROJECT/restart.sh" ] && echo 1 || echo 0
echo "@@version"; echo "$(version)"
`);

export const logsScript = (container: string, lines: number) =>
  wrap(`
C=${shellWord(container)}
echo "@@inspect"; docker inspect "$C"
echo "@@logs"; docker logs --timestamps --tail ${Math.trunc(lines)} "$C" 2>&1 | tail -c 1000000
`);

export const powerScript = (
  container: string,
  type: ControllerType,
  action: ControllerPowerAction,
) =>
  wrap(`${LOCK}${stopContainer(type)}
C=${shellWord(container)}
${action === "start" ? "" : "stop_container"}
${action === "stop" ? "" : 'docker start "$C" >/dev/null'}
`);

export const updateScript = (container: string, type: ControllerType) =>
  wrap(`${LOCK}${prelude(container, type)}${stopContainer(type)}${recreate(type)}
[ "$COMPOSE_OK" = 1 ] || { echo "The Docker Compose files of this controller are gone"; exit 1; }
echo "@@from"; echo "$(version)"
echo "@@log"
"\${COMPOSE[@]}" pull "$SERVICE"
${
  type === "evosc"
    ? `
# EvoSC runs from a volume that hides the new image, so its code is copied over; configs, logs
# and own modules stay. The controller migrates its database when it starts.
CODE="$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/controller"}}{{if .Name}}{{.Name}}{{else}}{{.Source}}{{end}}{{end}}{{end}}' "$C")"
if [ -n "$CODE" ]; then
  docker stop "$C" >/dev/null
  docker run --rm -u 0 -v "$CODE:/tmcp" --entrypoint sh "$(docker inspect -f '{{.Config.Image}}' "$C")" -c '
    set -e
    rm -rf /tmcp/core /tmcp/vendor /tmcp/Migrations
    cp -a /controller/. /tmcp/'
fi`
    : ""
}
${
  type === "pyplanet"
    ? `# Compose would kill it; without a new image it keeps running
LATEST="$(docker image inspect -f '{{.Id}}' "$(docker inspect -f '{{.Config.Image}}' "$C")")"
if [ "$RUNNING" = 1 ] && [ "$LATEST" != "$(docker inspect -f '{{.Image}}' "$C")" ]; then stop_container; fi
if ! recreate; then
  if [ "$RUNNING" = 1 ]; then docker start "$C" >/dev/null; fi
  exit 1
fi`
    : "recreate"
}
echo "@@to"; echo "$(version)"
`);

// Changes keys of the stack's env file and recreates the controller; a failure restores the file
export const envScript = (
  container: string,
  type: ControllerType,
  values: Record<string, string>,
) =>
  wrap(`${LOCK}${prelude(container, type)}
${changeEnv(type, values)}`);

const changeEnv = (type: ControllerType, values: Record<string, string>) => {
  const keys = Object.keys(values);
  const lines = keys.map((key) => envLine(key, values[key]));
  return `${recreate(type)}
[ "$COMPOSE_OK" = 1 ] && [ -n "$ENV_FILE" ] || { echo "The Docker Compose files of this controller are gone"; exit 1; }
cp -p "$ENV_FILE" "$ENV_FILE.tmcp-bak"
grep -v -E '^(${keys.join("|")})=' "$ENV_FILE.tmcp-bak" > "$ENV_FILE" || true
cat >> "$ENV_FILE" <<'TMCP_ENV_EOF'
${lines.join("\n")}
TMCP_ENV_EOF
if ! recreate; then
  cat "$ENV_FILE.tmcp-bak" > "$ENV_FILE"
  rm -f "$ENV_FILE.tmcp-bak"
  recreate || true
  echo "The controller could not be recreated; its old settings were restored"
  exit 1
fi
rm -f "$ENV_FILE.tmcp-bak"
`;
};

// Runs code from the controller's own image in a throwaway container with its volumes, network
// and environment, so it works while the controller is stopped or keeps crashing
const helper = (
  container: string,
  type: ControllerType,
  interpreter: "php -r" | "python3 -c",
  code: string,
  payload: unknown,
) => {
  const [command, flag] = interpreter.split(" ");
  return `${prelude(container, type)}
HELPER_ENV="$(mktemp)"
trap 'rm -f "$HELPER_ENV"' EXIT
docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$C" | sed '/^$/d' > "$HELPER_ENV"
NETWORK="$(docker inspect -f '{{range $name, $_ := .NetworkSettings.Networks}}{{println $name}}{{end}}' "$C" | sed -n 1p)"
CODE="$(base64 -d <<< ${base64(code)})"
run_helper() {
  base64 -d <<< ${base64(JSON.stringify(payload))} | docker run --rm -i --pull never --volumes-from "$C" \\
    --network "\${NETWORK:-bridge}" --env-file "$HELPER_ENV" --entrypoint ${command} \\
    "$(docker inspect -f '{{.Image}}' "$C")" ${flag} "$CODE"
}
`;
};

const readHelper = (...args: Parameters<typeof helper>) =>
  wrap(`${helper(...args)}
echo "@@result"
run_helper`);

const writeHelper = (...args: Parameters<typeof helper>) =>
  wrap(`${LOCK}${helper(...args)}${stopContainer(args[1])}
run_helper
if [ "$RUNNING" = 1 ]; then stop_container; docker start "$C" >/dev/null; fi`);

const EVOSC_COMMON = `
error_reporting(E_ERROR);
$in = json_decode(stream_get_contents(STDIN));
function fail($m) { fwrite(STDERR, $m . "\\n"); exit(1); }
function read_json($f) {
  $v = is_file($f) ? json_decode(file_get_contents($f)) : null;
  if (!is_object($v)) fail("EvoSC has no " . basename($f) . " yet. Start it once and try again.");
  return $v;
}
function write_json($f, $v) {
  $json = json_encode($v, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION);
  if ($json === false || file_put_contents("$f.tmp", $json) === false || !rename("$f.tmp", $f)) fail("Could not write " . basename($f));
}
function db() {
  $c = read_json("/controller/config/database.config.json");
  try {
    $db = new PDO("mysql:host={$c->host};dbname={$c->db};charset=utf8mb4", $c->user, $c->password, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 5]);
    $db->query("SELECT group_id FROM players LIMIT 1");
    return $db;
  } catch (PDOException $e) {
    fail("EvoSC's database isn't ready. Start EvoSC and try again in a minute.");
  }
}
`;

const EVOSC_READ_SETTINGS = `${EVOSC_COMMON}
$s = read_json("/controller/config/server.config.json");
echo json_encode([
  "admins" => db()->query("SELECT Login FROM players WHERE group_id = 1 ORDER BY Login")->fetchAll(PDO::FETCH_COLUMN),
  "mapCooldown" => (int) ($s->{"map-cooldown"} ?? 10),
  "afkTimeout" => (int) ($s->{"afk-timeout"} ?? 5),
  "announceJoins" => (bool) ($s->echoes->join ?? true),
  "announceLeaves" => (bool) ($s->echoes->leave ?? true),
]);`;

// Group 1 is EvoSC's Masteradmin group, group 3 its group for normal players
const EVOSC_WRITE_SETTINGS = `${EVOSC_COMMON}
$file = "/controller/config/server.config.json";
$s = read_json($file);
$db = db();
$db->beginTransaction();
$demote = $db->prepare("UPDATE players SET group_id = 3 WHERE group_id = 1 AND Login = ?");
foreach ($db->query("SELECT Login FROM players WHERE group_id = 1")->fetchAll(PDO::FETCH_COLUMN) as $login)
  if (!in_array($login, $in->admins, true)) $demote->execute([$login]);
$promote = $db->prepare("INSERT INTO players (Login, NickName, ubisoft_name, group_id) VALUES (?, ?, ?, 1) ON DUPLICATE KEY UPDATE group_id = 1");
foreach ($in->admins as $login) $promote->execute([$login, $login, $login]);
$s->{"map-cooldown"} = $in->mapCooldown;
$s->{"afk-timeout"} = $in->afkTimeout;
if (!is_object($s->echoes ?? null)) $s->echoes = new stdClass;
$s->echoes->join = $in->announceJoins;
$s->echoes->leave = $in->announceLeaves;
write_json($file, $s);
$db->commit();`;

// EvoSC copies every module's default config to /controller/config when it starts
const EVOSC_MODULES = `${EVOSC_COMMON}
$modules = [];
foreach (array_merge(glob("/controller/core/Modules/*/*.config.json"), glob("/controller/modules/*/*.config.json"), glob("/controller/modules/*/*/*.config.json")) as $default) {
  $id = basename($default, ".config.json");
  $active = "/controller/config/$id.config.json";
  $modules[$id] = [basename(dirname($default)), $active, read_json(is_file($active) ? $active : $default)];
}`;

const EVOSC_READ_MODULES = `${EVOSC_MODULES}
$out = [];
foreach ($modules as $id => [$name, , $config]) $out[] = ["id" => (string) $id, "name" => $name, "enabled" => (bool) ($config->enabled ?? true)];
echo json_encode($out);`;

const EVOSC_WRITE_MODULES = `${EVOSC_MODULES}
foreach ($modules as $id => [, $file, $config]) {
  $enabled = in_array((string) $id, $in, true);
  if ((bool) ($config->enabled ?? true) === $enabled) continue;
  $config->enabled = $enabled;
  write_json($file, $config);
}`;

const MANIACONTROL_COMMON = `
error_reporting(E_ERROR);
mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
$in = json_decode(stream_get_contents(STDIN));
try {
  $db = new mysqli(getenv("MYSQL_HOST"), getenv("MYSQL_USER"), getenv("MYSQL_PASSWORD"), getenv("MYSQL_DATABASE"), (int) (getenv("MYSQL_PORT") ?: 3306));
  $rows = $db->query("SELECT className, active FROM mc_plugins ORDER BY className")->fetch_all(MYSQLI_ASSOC);
} catch (mysqli_sql_exception $e) {
  fwrite(STDERR, "ManiaControl's database isn't ready. Start ManiaControl and try again in a minute.\\n");
  exit(1);
}`;

const MANIACONTROL_READ_PLUGINS = `${MANIACONTROL_COMMON}
echo json_encode(array_map(fn($r) => ["id" => $r["className"], "enabled" => (bool) $r["active"]], $rows));`;

const MANIACONTROL_WRITE_PLUGINS = `${MANIACONTROL_COMMON}
$set = $db->prepare("UPDATE mc_plugins SET active = ? WHERE className = ?");
foreach ($rows as $row) {
  $active = in_array($row["className"], $in, true) ? 1 : 0;
  if ($active !== (int) $row["active"]) $set->execute([$active, $row["className"]]);
}`;

// On startup ManiaControl turns master admins that left its config into super admins (level 3), so
// they lose their rights before it restarts
const MANIACONTROL_DEMOTE = `${MANIACONTROL_COMMON}
$demote = $db->prepare("UPDATE mc_players SET authLevel = 0 WHERE login = ?");
foreach ($db->query("SELECT login FROM mc_players WHERE authLevel = 4")->fetch_all(MYSQLI_ASSOC) as $row)
  if (!in_array($row["login"], $in, true)) $demote->execute([$row["login"]]);`;

export const maniacontrolWriteAdminsScript = (
  container: string,
  admins: string[],
) =>
  wrap(`${LOCK}${helper(container, "maniacontrol", "php -r", MANIACONTROL_DEMOTE, admins)}
run_helper
${changeEnv("maniacontrol", { MC_ADMINS: admins.join(",") })}`);

// Apps are lines of a list in settings/apps.py. Turning one on or off comments its line in or out,
// which keeps the owner's own apps, order and comments.
const PYPLANET_COMMON = `
import ast, io, json, os, re, sys
PATH = "/app/server/settings/apps.py"
LINE = re.compile(r"""^(\\s*)(#\\s*)?(['"])([A-Za-z_][\\w.]*\\.[\\w.]+)\\3\\s*,?(\\s*\\#.*)?$""")
def fail(message):
    sys.stderr.write(message + "\\n")
    sys.exit(1)
def load(source):
    scope = {}
    exec(compile(source, PATH, "exec"), scope)
    return list(scope["APPS"]["default"])
def available():
    import pyplanet
    root = os.path.join(os.path.dirname(pyplanet.__file__), "apps", "contrib")
    return ["pyplanet.apps.contrib." + n for n in sorted(os.listdir(root)) if os.path.isfile(os.path.join(root, n, "__init__.py"))]
# Label and dependencies of an app, read from its source so that nothing of it runs
def describe(app):
    module, cls = app, None
    label = app.split(".")[-1]
    if not label.islower():
        module, cls = app.rsplit(".", 1)
        label = module.split(".")[-2] if "." in module else module
    base = module.replace(".", "/")
    for root in ["/app", "/app/server"] + [p for p in sys.path if p]:
        for path in (os.path.join(root, base, "__init__.py"), os.path.join(root, base + ".py")):
            if not os.path.isfile(path):
                continue
            needs = []
            try:
                with io.open(path, encoding="utf-8") as f:
                    nodes = ast.parse(f.read()).body
                for node in nodes:
                    if not isinstance(node, ast.ClassDef) or cls not in (None, node.name):
                        continue
                    for item in node.body:
                        if not isinstance(item, ast.Assign):
                            continue
                        names = [t.id for t in item.targets if isinstance(t, ast.Name)]
                        if "app_dependencies" in names:
                            needs = [str(v) for v in ast.literal_eval(item.value) or []]
                        elif "label" in names:
                            label = ast.literal_eval(item.value) or label
            except Exception:
                pass
            return label, [n for n in needs if not n.startswith("core.")]
    return label, []
wanted = json.loads(sys.stdin.read())
try:
    with io.open(PATH, encoding="utf-8") as f:
        source = f.read()
    enabled = load(source)
except Exception:
    fail("PyPlanet has no readable settings/apps.py")
lines = source.split("\\n")
listed = [m.group(4) for m in map(LINE.match, lines) if m]
`;

const PYPLANET_READ_APPS = `${PYPLANET_COMMON}
ids = enabled + [a for a in listed + available() if a not in enabled]
found = {a: describe(a) for a in dict.fromkeys(ids)}
by_label = {found[a][0]: a for a in reversed(list(found))}
print(json.dumps([{"id": a, "enabled": a in enabled, "requires": [by_label[n] for n in needs if n in by_label]} for a, (_, needs) in found.items()]))`;

const PYPLANET_WRITE_APPS = `${PYPLANET_COMMON}
known = set(enabled) | set(listed) | set(available())
if any(a not in known for a in wanted):
    fail("Unknown PyPlanet app")
# PyPlanet doesn't start when an app misses one that it depends on
found = [describe(a) for a in wanted]
for label, needs in found:
    missing = [n for n in needs if n not in [other for other, _ in found]]
    if missing:
        fail("PyPlanet can't start with %s on and %s off" % (label, ", ".join(missing)))
out, seen, last = [], set(), None
for line in lines:
    m = LINE.match(line)
    if m:
        app, on = m.group(4), m.group(4) in wanted and m.group(4) not in seen
        seen.add(app)
        out.append("%s%s'%s',%s" % (m.group(1), "" if on else "# ", app, m.group(5) or ""))
        last = len(out)
    else:
        out.append(line)
missing = [a for a in wanted if a not in seen]
if missing:
    if last is None:
        fail("settings/apps.py has a layout the panel can't edit")
    indent = LINE.match(out[last - 1]).group(1)
    out[last:last] = ["%s'%s'," % (indent, a) for a in missing]
result = "\\n".join(out)
try:
    ok = sorted(load(result)) == sorted(set(wanted))
except Exception:
    ok = False
if not ok:
    fail("settings/apps.py has a layout the panel can't edit")
if result != source:
    with io.open(PATH + ".tmp", "w", encoding="utf-8") as f:
        f.write(result)
    os.rename(PATH + ".tmp", PATH)`;

const PYPLANET_ADMINS_COMMON = `
import json, os, sys
import pymysql
payload = json.loads(sys.stdin.read())
owners = [login.strip() for login in os.environ.get("PY_ADMINS", "").split(",") if login.strip()]
try:
    db = pymysql.connect(host=os.environ["DB_HOST"], user=os.environ["DB_USER"], password=os.environ["DB_PASSWORD"], db=os.environ["DB_NAME"], charset="utf8mb4", connect_timeout=5)
    cursor = db.cursor()
    cursor.execute("SELECT login, nickname, level FROM player WHERE level > 0 ORDER BY level DESC, nickname")
    rows = cursor.fetchall()
except (KeyError, pymysql.MySQLError):
    sys.stderr.write("PyPlanet's database isn't ready. Start PyPlanet and try again in a minute.\\n")
    sys.exit(1)
`;

// PyPlanet makes owners master admin when they join, so they count as one before that too
const PYPLANET_READ_ADMINS = `${PYPLANET_ADMINS_COMMON}
admins = [{"login": login, "level": 3 if login in owners else level} for login, _, level in rows]
known = {login for login, _, _ in rows}
admins += [{"login": login, "level": 3} for login in dict.fromkeys(owners) if login not in known]
print(json.dumps({"admins": admins, "owners": owners, "names": {login: name for login, name, _ in rows}}))`;

const PYPLANET_WRITE_ADMINS = `${PYPLANET_ADMINS_COMMON}${PYPLANET_APP_INSTALL}
wanted = {admin["login"]: admin["level"] for admin in payload["admins"]}
for login, _, level in rows:
    if login not in wanted:
        cursor.execute("UPDATE player SET level = 0 WHERE login = %s", (login,))
for login, level in wanted.items():
    cursor.execute("SELECT id FROM player WHERE login = %s", (login,))
    if cursor.fetchone():
        cursor.execute("UPDATE player SET level = %s WHERE login = %s", (level, login))
    else:
        cursor.execute("INSERT INTO player (login, nickname, level, total_playtime, total_donations, created_at, updated_at) VALUES (%s, %s, %s, 0, 0, NOW(), NOW())", (login, login, level))
db.commit()
# Without the app the next change just needs a restart again
try:
    install_app(payload["app"])
except Exception:
    pass`;

const pyplanetClient = (input: string) =>
  `base64 -d <<< ${shellWord(base64(input))} | docker exec -i "$C" python3 -c "$(base64 -d <<< ${base64(PYPLANET_APP_CLIENT)})"`;

export const pyplanetReadAdminsScript = (container: string) =>
  wrap(`${helper(container, "pyplanet", "python3 -c", PYPLANET_READ_ADMINS, null)}
echo "@@live"; if ${pyplanetClient("")} >/dev/null 2>&1; then echo 1; else echo 0; fi
echo "@@result"
run_helper`);

// Changes the admins through the panel's own app in PyPlanet, so nothing restarts
export const pyplanetLiveAdminsScript = (
  container: string,
  admins: PyplanetAdmin[],
) =>
  wrap(`${LOCK}
C=${shellWord(container)}
${pyplanetClient(JSON.stringify(Object.fromEntries(admins.map((a) => [a.login, a.level]))))}`);

// PyPlanet writes whole cached players back, levels included, so it is stopped first. Owners are
// promoted again on every join; `owners` is the new list, or null when it stays the same.
export const pyplanetWriteAdminsScript = (
  container: string,
  admins: PyplanetAdmin[],
  owners: string[] | null,
) =>
  wrap(`${LOCK}${helper(container, "pyplanet", "python3 -c", PYPLANET_WRITE_ADMINS, { admins, app: PYPLANET_APP_SOURCE })}${stopContainer("pyplanet")}${recreate("pyplanet")}
start_again() { if [ "$RUNNING" = 1 ]; then docker start "$C" >/dev/null; fi; }
${
  owners
    ? `[ "$COMPOSE_OK" = 1 ] && [ -n "$ENV_FILE" ] || { echo "The Docker Compose files of this controller are gone"; exit 1; }
"\${COMPOSE[@]}" config -q`
    : ""
}
if [ "$RUNNING" = 1 ]; then stop_container; fi
if ! run_helper; then start_again; exit 1; fi
${
  owners
    ? `cp -p "$ENV_FILE" "$ENV_FILE.tmcp-bak"
grep -v '^PY_ADMINS=' "$ENV_FILE.tmcp-bak" > "$ENV_FILE" || true
cat >> "$ENV_FILE" <<'TMCP_ENV_EOF'
${envLine("PY_ADMINS", owners.join(","))}
TMCP_ENV_EOF
if ! recreate; then
  cat "$ENV_FILE.tmcp-bak" > "$ENV_FILE"
  rm -f "$ENV_FILE.tmcp-bak"
  recreate || start_again
  echo "The admins were saved, but the old owner list is still active. Owners you removed get their rights back when they join."
  exit 1
fi
rm -f "$ENV_FILE.tmcp-bak"`
    : "start_again"
}`);

export const evoscReadSettingsScript = (container: string) =>
  readHelper(container, "evosc", "php -r", EVOSC_READ_SETTINGS, null);

export const evoscWriteSettingsScript = (
  container: string,
  settings: {
    admins: string[];
    mapCooldown: number;
    afkTimeout: number;
    announceJoins: boolean;
    announceLeaves: boolean;
  },
) => writeHelper(container, "evosc", "php -r", EVOSC_WRITE_SETTINGS, settings);

// Prints JSON, except for MiniControl: that lists plugin files, one path per line
export function readPluginsScript(
  container: string,
  type: ControllerType,
): string {
  switch (type) {
    case "evosc":
      return readHelper(container, type, "php -r", EVOSC_READ_MODULES, null);
    case "maniacontrol":
      return readHelper(
        container,
        type,
        "php -r",
        MANIACONTROL_READ_PLUGINS,
        null,
      );
    case "pyplanet":
      return readHelper(container, type, "python3 -c", PYPLANET_READ_APPS, []);
    case "minicontrol":
      return wrap(`
C=${shellWord(container)}
echo "@@inspect"; docker inspect "$C"
echo "@@result"
for dir in core/plugins userdata/plugins; do
  docker cp "$C:/minicontrol/$dir" - 2>/dev/null | tar -t 2>/dev/null || true
done`);
  }
}

export function writePluginsScript(
  container: string,
  type: Exclude<ControllerType, "minicontrol">,
  enabled: string[],
): string {
  switch (type) {
    case "evosc":
      return writeHelper(
        container,
        type,
        "php -r",
        EVOSC_WRITE_MODULES,
        enabled,
      );
    case "maniacontrol":
      return writeHelper(
        container,
        type,
        "php -r",
        MANIACONTROL_WRITE_PLUGINS,
        enabled,
      );
    case "pyplanet":
      return writeHelper(
        container,
        type,
        "python3 -c",
        PYPLANET_WRITE_APPS,
        enabled,
      );
  }
}

// Containers with what is needed to recognise a controller, and the stacks this panel set up
export const TARGETS_SCRIPT = wrap(`
${STACKS_DIR}
echo "@@containers"
docker ps -a --format '{{.Names}}|{{.Image}}|{{.State}}|{{.Label "com.docker.compose.project"}}|{{.Label "com.docker.compose.service"}}|{{.Ports}}'
echo "@@stacks"
for f in "$STACKS"/stack-[0-9]/restart.sh; do [ -f "$f" ] && basename "$(dirname "$f")"; done
return 0
`);

export const stackFactsScript = (serverNumber: number) =>
  wrap(`
${STACKS_DIR}
DIR="$STACKS/stack-${Math.trunc(serverNumber)}"
[ -f "$DIR/restart.sh" ] && [ -f "$DIR/.env" ] || { echo "The panel didn't set up this Trackmania server"; exit 1; }
echo "@@dir"; echo "$DIR"
echo "@@files"; grep -oE -- '-f [^ ]+' "$DIR/restart.sh"
echo "@@env"; grep -E '^DB_[A-Z_]+=' "$DIR/.env" || true
echo "@@services"
docker ps -a --filter "label=com.docker.compose.project=stack-${Math.trunc(serverNumber)}" --format '{{.Label "com.docker.compose.service"}}|{{.Names}}'
`);

const heredoc = (path: string, content: string) => {
  if (/^TMCP_FILE_EOF$/m.test(content))
    throw new Error("The file contains the heredoc delimiter");
  return `cat > "${path}" <<'TMCP_FILE_EOF'\n${content.trimEnd()}\nTMCP_FILE_EOF`;
};

// Applies a ControllerPlan. Images are pulled and the files checked before the old controller
// stops, and everything is put back when that fails. The game server itself is never recreated.
export function applyPlanScript(
  serverNumber: number,
  dir: string,
  plan: ControllerPlan,
  type: ControllerType | null,
  pyplanetSettings: string,
): string {
  // Paths come from the machine's own restart.sh and end up in scripts there
  for (const path of [dir, ...plan.files]) {
    if (!/^\/[A-Za-z0-9_./-]+$/.test(path))
      throw new Error("Unexpected path in the stack's scripts");
  }
  const { database } = plan;
  const keys = Object.keys(plan.env);
  const files = plan.files.map((file) => `-f ${file}`).join(" ");
  const pull = [type, database?.service].filter(Boolean).join(" ");
  return wrap(`${LOCK}
DIR=${shellWord(dir)}
COMPOSE=(docker compose -p stack-${Math.trunc(serverNumber)} --env-file "$DIR/.env" ${files})
for f in .env restart.sh down.sh controller.yml; do
  rm -f "$DIR/$f.tmcp-bak"
  [ ! -f "$DIR/$f" ] || cp -p "$DIR/$f" "$DIR/$f.tmcp-bak"
done
restore() {
  for f in .env restart.sh down.sh controller.yml; do
    if [ -f "$DIR/$f.tmcp-bak" ]; then mv "$DIR/$f.tmcp-bak" "$DIR/$f"; else rm -f "$DIR/$f"; fi
  done
  echo "Nothing was changed"
  exit 1
}
${
  keys.length
    ? `grep -v -E '^(${keys.join("|")})=' "$DIR/.env.tmcp-bak" > "$DIR/.env" || true
cat >> "$DIR/.env" <<'TMCP_ENV_EOF'
${keys.map((key) => envLine(key, plan.env[key])).join("\n")}
TMCP_ENV_EOF`
    : ""
}
${plan.overlay ? heredoc("$DIR/controller.yml", plan.overlay) : `rm -f "$DIR/controller.yml"`}
${
  type === "pyplanet"
    ? `${heredoc("$DIR/pyplanet-base.py", pyplanetSettings)}
chmod 644 "$DIR/pyplanet-base.py"`
    : ""
}
"\${COMPOSE[@]}" config -q || restore
${pull ? `"\${COMPOSE[@]}" pull ${pull} || restore` : ""}
sed -i -E 's#(-f [^ ]+ +)+#${files} #' "$DIR/restart.sh" "$DIR/down.sh"
${stopContainer("pyplanet")}
${plan.remove
  .map((container) =>
    container.endsWith("-pyplanet-1")
      ? `C=${shellWord(container)}; stop_container; docker rm "$C" >/dev/null`
      : `docker stop ${shellWord(container)} >/dev/null; docker rm ${shellWord(container)} >/dev/null`,
  )
  .join("\n")}
${
  database
    ? `
"\${COMPOSE[@]}" up -d --no-deps ${database.service}
DB="$("\${COMPOSE[@]}" ps -q ${database.service})"
export MYSQL_PWD=${shellWord(database.rootPassword)}
CLIENT="$(docker exec "$DB" sh -c 'command -v mysql || command -v mariadb')"
# Over TCP, because the first start runs a temporary server that only listens on its socket
for i in $(seq 1 90); do
  docker exec -e MYSQL_PWD "$DB" "$CLIENT" -h127.0.0.1 -uroot -e 'SELECT 1' >/dev/null 2>&1 && break
  [ "$i" -lt 90 ] || { echo "The database didn't start in time"; exit 1; }
  sleep 2
done
docker exec -i -e MYSQL_PWD "$DB" "$CLIENT" -h127.0.0.1 -uroot <<'TMCP_SQL_EOF'
CREATE DATABASE IF NOT EXISTS \`${database.name}\`;
GRANT ALL PRIVILEGES ON \`${database.name}\`.* TO '${database.user}'@'%';
TMCP_SQL_EOF`
    : ""
}
${type ? `"\${COMPOSE[@]}" up -d --no-deps --force-recreate ${type}` : ""}
rm -f "$DIR"/{.env,restart.sh,down.sh,controller.yml}.tmcp-bak
`);
}
