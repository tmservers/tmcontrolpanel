import type {
  ControllerPlugin,
  ControllerSettings,
  ControllerState,
  ControllerStatus,
  ControllerTarget,
  ControllerType,
} from "./definitions";
import { PYPLANET_APP } from "./pyplanet-app";
import { splitSections } from "./scripts";

// Turns the output of the scripts into what the panel shows

// The parts of `docker inspect` the panel reads
export interface ContainerInspect {
  Config: {
    Image: string;
    Env: string[] | null;
    Labels: Record<string, string> | null;
  };
  State: {
    Status: string;
    Running: boolean;
    Restarting: boolean;
    OOMKilled: boolean;
    ExitCode: number;
    StartedAt: string;
    FinishedAt: string;
    Health?: { Status: string } | null;
  };
  RestartCount: number;
  HostConfig: { RestartPolicy: { Name: string } };
  Mounts: { Destination: string }[] | null;
}

export function parseInspect(json: string | undefined): ContainerInspect {
  const [container] = JSON.parse(json ?? "[]") as ContainerInspect[];
  if (!container) throw new Error("Docker returned no container details");
  return container;
}

export function containerEnv(
  container: ContainerInspect,
): Record<string, string> {
  return Object.fromEntries(
    (container.Config.Env ?? []).map((entry) => {
      const split = entry.indexOf("=");
      return [entry.slice(0, split), entry.slice(split + 1)];
    }),
  );
}

// Forks keep the name in their image or Compose service. EvoSC# is another controller.
export function detectControllerType(
  image: string,
  service = "",
): ControllerType | null {
  for (const text of [image.toLowerCase(), service.toLowerCase()]) {
    if (/evosc-?(sharp|#)/.test(text)) return null;
    if (text.includes("pyplanet")) return "pyplanet";
    if (text.includes("evosc")) return "evosc";
    if (text.includes("minicontrol")) return "minicontrol";
    if (text.includes("maniacontrol")) return "maniacontrol";
  }
  return null;
}

const SETTLE_SECONDS = 15;
// Exit codes of a container that was told to stop: clean, SIGINT, SIGKILL and SIGTERM
const STOP_CODES = [0, 130, 137, 143];

export function controllerState(
  container: ContainerInspect,
  now: Date,
): ControllerState {
  const { State, HostConfig } = container;
  // Docker waits between restarts of a container that keeps exiting
  if (State.Restarting) return "crashed";
  if (State.Running) {
    const age = (now.getTime() - Date.parse(State.StartedAt)) / 1000;
    return State.Health?.Status === "starting" || age < SETTLE_SECONDS
      ? "starting"
      : "running";
  }
  // Docker restarts these itself, so one that is down was stopped by someone
  const autoRestart = ["always", "unless-stopped"].includes(
    HostConfig.RestartPolicy.Name,
  );
  return autoRestart || STOP_CODES.includes(State.ExitCode)
    ? "stopped"
    : "crashed";
}

// The env file variable that decides whether the panel can edit a controller's settings
const ADMIN_KEYS: Partial<Record<ControllerType, string>> = {
  maniacontrol: "MC_ADMINS",
  minicontrol: "MINI_ADMINS",
  pyplanet: "PY_ADMINS",
};

// Docker's zero time means "never"
const timestamp = (value: string) => (value.startsWith("0001-") ? null : value);

export function parseStatus(
  output: string,
  type: ControllerType,
): ControllerStatus {
  const sections = splitSections(output);
  if ("missing" in sections) {
    return {
      type,
      state: "missing",
      version: null,
      image: null,
      startedAt: null,
      finishedAt: null,
      exitCode: null,
      restarts: 0,
      capabilities: {
        settings: false,
        plugins: false,
        update: false,
        manage: false,
      },
    };
  }
  const container = parseInspect(sections.inspect);
  const compose = sections.compose?.trim() === "1";
  const envKeys = new Set(sections.envkeys?.split(/\s+/));
  const env = containerEnv(container);
  const mounts = (container.Mounts ?? []).map((mount) => mount.Destination);

  // EvoSC keeps its settings in files; the others read them from the env file of the stack
  const evoscFiles =
    mounts.includes("/controller") || mounts.includes("/controller/config");
  const settings =
    type === "evosc"
      ? evoscFiles
      : compose && envKeys.has(ADMIN_KEYS[type] ?? "");
  const plugins = {
    evosc: evoscFiles,
    maniacontrol: !!env.MYSQL_HOST,
    minicontrol: compose && envKeys.has("MINI_EXCLUDED_PLUGINS"),
    pyplanet: mounts.some((path) =>
      /^\/app\/server(\/settings)?\/?$/.test(path),
    ),
  }[type];

  return {
    type,
    state: controllerState(
      container,
      new Date(Number(sections.now?.trim()) * 1000),
    ),
    version: sections.version?.trim() || null,
    image: container.Config.Image,
    startedAt: timestamp(container.State.StartedAt),
    finishedAt: timestamp(container.State.FinishedAt),
    exitCode: container.State.ExitCode,
    restarts: container.RestartCount,
    capabilities: {
      settings,
      plugins,
      update: compose,
      manage: compose && sections.managed?.trim() === "1",
    },
  };
}

const SECRET_KEY = /(PASS|PASSWORD|PASSWD|PWD|SECRET|TOKEN)$/i;

// Values in a controller's environment that must never reach the browser
export function secretValues(env: Record<string, string>): string[] {
  const secrets = new Set<string>();
  for (const [key, value] of Object.entries(env)) {
    if (SECRET_KEY.test(key)) secrets.add(value);
    // Passwords in connection strings, as MiniControl's DATABASE
    const inUrl = value.match(/^[a-z][a-z0-9+.-]*:\/\/[^:/@\s]*:([^\s]+)@/i);
    if (inUrl) secrets.add(inUrl[1]);
  }
  return [...secrets];
}

export function redact(text: string, secrets: string[]): string {
  const forms = secrets
    .filter((secret) => secret.trim().length > 0)
    .flatMap((secret) => [
      secret,
      encodeURIComponent(secret),
      JSON.stringify(secret).slice(1, -1),
    ]);
  // Longest first, so a secret that contains another one is replaced as a whole
  return [...new Set(forms)]
    .sort((a, b) => b.length - a.length)
    .reduce((result, secret) => result.replaceAll(secret, "*****"), text);
}

// What a failed script may show. Only its last section, because earlier ones hold the environment
// of the container or stack, and that section without the secrets the output itself reveals.
export function failureText(output: string, secrets: string[]): string {
  const sections = splitSections(output);
  const last = Object.keys(sections).at(-1);
  if (!last) return redact(output, secrets).trim();
  if (last === "inspect" || last === "env") return "";
  let own: string[] = [];
  if (sections.inspect) {
    try {
      own = secretValues(containerEnv(parseInspect(sections.inspect)));
    } catch {
      return "";
    }
  }
  return redact(sections[last], [...secrets, ...own]).trim();
}

// Colours and cursor moves, plus control characters other than tabs and line breaks
const TERMINAL_CODES =
  /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|[\x00-\x08\x0b-\x1f\x7f]/g;

export function parseLogs(output: string): string {
  const sections = splitSections(output);
  const secrets = secretValues(containerEnv(parseInspect(sections.inspect)));
  return redact((sections.logs ?? "").replace(TERMINAL_CODES, ""), secrets);
}

const list = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

// The Compose file puts this in front of what the admin entered
const CONTACT_PREFIX = "MiniControl / ";

// Settings the running container got through its environment
export function settingsFromEnv(
  type: Exclude<ControllerType, "evosc" | "pyplanet">,
  env: Record<string, string>,
): { settings: ControllerSettings; hasSecret: boolean } {
  switch (type) {
    case "maniacontrol":
      return {
        settings: { type, admins: list(env.MASTERADMINS) },
        hasSecret: false,
      };
    case "minicontrol": {
      const contact = env.CONTACT_INFO ?? "";
      return {
        settings: {
          type,
          admins: list(env.ADMINS),
          contactInfo: contact.startsWith(CONTACT_PREFIX)
            ? contact.slice(CONTACT_PREFIX.length)
            : contact,
          identifier: env.IDENTIFIER ?? "",
          secret: "",
        },
        hasSecret: !!env.SECRET,
      };
    }
  }
}

export const pyplanetOwners = (env: Record<string, string>) =>
  list(env.PY_ADMINS);

export const excludedMiniControlPlugins = (env: Record<string, string>) =>
  list(env.EXCLUDED_PLUGINS);

// MiniControl loads every folder of core/plugins and userdata/plugins, except hidden ones
function miniControlPlugins(paths: string, excluded: string[]) {
  const ids = new Set<string>();
  for (const path of paths.split("\n")) {
    const match = path.trim().match(/^plugins\/(.+)\/index\.[jt]s$/);
    if (match && !match[1].includes(".") && !match[1].includes("node_modules"))
      ids.add(match[1]);
  }
  return [...ids]
    .sort()
    .map((id) => ({ id, name: id, enabled: !excluded.includes(id) }));
}

// Docker may print warnings before the JSON line of a helper container
export function parseResult<T>(output: string): T {
  const line = (splitSections(output).result ?? "").trim().split("\n").at(-1);
  return JSON.parse(line || "null") as T;
}

const DISPLAY_NAMES: Record<ControllerType, (id: string) => string> = {
  evosc: (id) => id,
  // MCTeam\CustomVotesPlugin -> CustomVotes
  maniacontrol: (id) =>
    (id.split("\\").at(-1) ?? id).replace(/Plugin$/, "") || id,
  minicontrol: (id) => id,
  // pyplanet.apps.contrib.local_records -> local_records
  pyplanet: (id) =>
    id === PYPLANET_APP
      ? "TMControlPanel admin changes"
      : id.replace(/^pyplanet\.apps\.contrib\./, ""),
};

// Sorted, because controllers list enabled plugins first and rows would move after every save
export function parsePlugins(
  output: string,
  type: ControllerType,
): ControllerPlugin[] {
  return readPlugins(output, type).sort((a, b) => a.name.localeCompare(b.name));
}

function readPlugins(output: string, type: ControllerType): ControllerPlugin[] {
  const sections = splitSections(output);
  if (type === "minicontrol") {
    const env = containerEnv(parseInspect(sections.inspect));
    return miniControlPlugins(
      sections.result ?? "",
      excludedMiniControlPlugins(env),
    );
  }
  const plugins =
    parseResult<(Omit<ControllerPlugin, "name"> & { name?: string })[]>(output);
  return plugins.map(({ id, name, enabled, requires }) => ({
    id,
    name: name ?? DISPLAY_NAMES[type](id),
    enabled,
    ...(requires?.length && { requires }),
  }));
}

export function parseTargets(output: string): ControllerTarget[] {
  const sections = splitSections(output);
  const managed = new Set(sections.stacks?.split(/\s+/).filter(Boolean));
  const stacks = new Map<string, ControllerTarget>();
  const controllers: ControllerTarget[] = [];

  const containers = (sections.containers ?? "")
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [name, image, state, project, service, ports] = line.split("|");
      return { name, image, state, project, service, ports: ports ?? "" };
    });

  for (const { image, project, service, ports } of containers) {
    const isDedicated =
      service === "dedicated" || /trackmania$/.test(repo(image));
    if (!project || !isDedicated) continue;
    const port = ports.match(/:(\d+)->5000\/tcp/)?.[1];
    stacks.set(project, {
      stack: project,
      controller: null,
      serverNumber: managed.has(project)
        ? Number(project.slice("stack-".length))
        : null,
      xmlrpcPort: port ? Number(port) : null,
    });
  }

  for (const { name, image, state, project, service } of containers) {
    const type = detectControllerType(repo(image), service);
    if (!type) continue;
    const controller = { type, container: name, running: state === "running" };
    const server = project ? stacks.get(project) : undefined;
    // A stack can hold more than one controller when it wasn't made by the panel
    if (server && !server.controller) server.controller = controller;
    else
      controllers.push({
        stack: project || null,
        controller,
        serverNumber: null,
        xmlrpcPort: server?.xmlrpcPort ?? null,
      });
  }
  return [...stacks.values(), ...controllers].sort((a, b) =>
    (a.stack ?? a.controller?.container ?? "").localeCompare(
      b.stack ?? b.controller?.container ?? "",
    ),
  );
}

// Image name without tag or digest
const repo = (image: string) =>
  image.replace(/@.*$/, "").replace(/:[^/:]+$/, "");
