import { CONTROLLER_TYPES, type ControllerType } from "./definitions";
import { splitSections } from "./scripts";

// Works out how a stack set up by the panel changes when a controller is added, switched or
// removed. The stack's own Compose files stay as they are; a controller.yml on top of them turns
// services off and adds new ones, so the game server's container and data are never touched.

export interface StackFacts {
  // Folder with the stack's .env, restart.sh and down.sh
  dir: string;
  // Compose files that restart.sh uses
  files: string[];
  // Only the DB_* values
  env: Record<string, string>;
  services: { service: string; container: string }[];
}

// Compose files as shipped in apps/web/hetzner
export interface StackTemplates {
  controllers: Record<ControllerType, string>;
  mysql: string;
}

export interface NextController {
  type: ControllerType;
  // Controller settings for the env file
  env: Record<string, string>;
}

export interface DatabaseCredentials {
  user: string;
  password: string;
  root_password: string;
}

export interface ControllerPlan {
  files: string[];
  overlay: string | null;
  env: Record<string, string>;
  // Containers of services that are no longer used; their volumes stay
  remove: string[];
  // Local database that must exist before the controller starts
  database: {
    service: string;
    name: string;
    user: string;
    rootPassword: string;
  } | null;
}

const DATABASES = ["mysql", "mariadb", "postgres"] as const;

export const overlayPath = (dir: string) => `${dir}/controller.yml`;

// Reads a value as written by the setup scripts (bare) or by envLine (double quoted)
function envValue(raw: string): string {
  return raw.startsWith('"') && raw.endsWith('"') && raw.length > 1
    ? raw.slice(1, -1).replace(/\\(.)/g, "$1")
    : raw;
}

export function parseStackFacts(output: string): StackFacts {
  const sections = splitSections(output);
  const lines = (name: string) =>
    (sections[name] ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  return {
    dir: lines("dir")[0],
    files: lines("files").map((line) => line.replace(/^-f /, "")),
    env: Object.fromEntries(
      lines("env").map((line) => {
        const split = line.indexOf("=");
        return [line.slice(0, split), envValue(line.slice(split + 1))];
      }),
    ),
    services: lines("services").map((line) => {
      const [service, container] = line.split("|");
      return { service, container };
    }),
  };
}

// One service or the volumes out of a shipped Compose file, where the service is the last one
function serviceBlock(yaml: string, service: string): string {
  const start = yaml.indexOf(`\n  ${service}:\n`);
  const end = yaml.indexOf("\nvolumes:");
  if (start < 0 || end < start)
    throw new Error(`No ${service} service in its Compose file`);
  return yaml.slice(start + 1, end).trimEnd();
}

const volumeNames = (yaml: string) =>
  yaml
    .slice(yaml.indexOf("\nvolumes:") + "\nvolumes:".length)
    .split("\n")
    .map((line) => line.trim().replace(/:$/, ""))
    .filter(Boolean);

const dbNameKey = (type: ControllerType) => `DB_NAME_${type.toUpperCase()}`;

function assertPlainName(value: string, what: string) {
  if (!/^[A-Za-z0-9_.-]{1,64}$/.test(value)) {
    throw new Error(`The stack's ${what} has characters the panel can't use`);
  }
}

export function planController(
  facts: StackFacts,
  next: NextController | null,
  templates: StackTemplates,
  fresh: DatabaseCredentials,
): ControllerPlan {
  const overlayFile = overlayPath(facts.dir);
  const base = facts.files.filter((file) => file !== overlayFile);
  if (!base.length) throw new Error("The stack has no Compose files");
  const baseType = CONTROLLER_TYPES.find((type) =>
    base.some((file) => file.endsWith(`/${type}/docker-compose.yml`)),
  );
  const baseDb = DATABASES.find((db) =>
    base.some((file) => file.endsWith(`/docker-compose.${db}.yml`)),
  );

  // Every controller keeps its own database, so switching back finds the old data
  const names: Partial<Record<ControllerType, string>> = {};
  for (const type of CONTROLLER_TYPES) {
    const name = facts.env[dbNameKey(type)];
    if (name) names[type] = name;
  }
  if (!Object.keys(names).length && baseType && facts.env.DB_NAME) {
    names[baseType] = facts.env.DB_NAME;
  }
  const env: Record<string, string> = Object.fromEntries(
    Object.entries(names).map(([type, name]) => [
      dbNameKey(type as ControllerType),
      name,
    ]),
  );

  let database: ControllerPlan["database"] = null;
  let dbService: string | null = null;
  if (next) {
    const local =
      ["mysql", "mariadb"].includes(facts.env.DB_HOST) &&
      !!facts.env.DB_ROOT_PASSWORD;
    // A database on another machine or PostgreSQL only fits the controller it was made for
    const keepsOwn = !local && next.type === baseType && !!facts.env.DB_HOST;
    if (keepsOwn) {
      dbService = baseDb && facts.env.DB_HOST === baseDb ? baseDb : null;
    } else {
      const credentials = local
        ? {
            user: facts.env.DB_USER,
            password: facts.env.DB_PASSWORD,
            root_password: facts.env.DB_ROOT_PASSWORD,
          }
        : fresh;
      dbService = local ? facts.env.DB_HOST : "mysql";
      const name =
        names[next.type] ??
        (Object.keys(names).length ? `controller_${next.type}` : "controller");
      assertPlainName(name, "database name");
      assertPlainName(credentials.user, "database user");
      database = {
        service: dbService,
        name,
        user: credentials.user,
        rootPassword: credentials.root_password,
      };
      Object.assign(env, {
        DB_TYPE: dbService,
        DB_HOST: dbService,
        DB_PORT: "3306",
        DB_NAME: name,
        DB_USER: credentials.user,
        DB_PASSWORD: credentials.password,
        DB_ROOT_PASSWORD: credentials.root_password,
        [dbNameKey(next.type)]: name,
      });
    }
    Object.assign(env, next.env);
  }

  const services: string[] = [];
  const volumes: string[] = [];
  const disable = (service: string) =>
    services.push(`  ${service}:\n    profiles: ["disabled"]`);
  const add = (yaml: string, service: string) => {
    services.push(serviceBlock(yaml, service));
    volumes.push(
      ...volumeNames(yaml).filter((volume) => volume !== "user-data"),
    );
  };

  if (baseType && baseType !== next?.type) disable(baseType);
  if (next && baseType !== next.type) {
    add(
      templates.controllers[next.type]
        .replace("./base.py:", `${facts.dir}/pyplanet-base.py:`)
        // Stacks without a controller call the game's data volume "userdata"
        .replaceAll(
          "- user-data:",
          `- ${baseType ? "user-data" : "userdata"}:`,
        ),
      next.type,
    );
  }
  if (baseDb && baseDb !== dbService) disable(baseDb);
  if (dbService && baseDb !== dbService) add(templates.mysql, dbService);

  const overlay = services.length
    ? `# Written by TMControlPanel; changes are overwritten
services:
${services.join("\n\n")}
${volumes.length ? `\nvolumes:\n${volumes.map((volume) => `  ${volume}:`).join("\n")}\n` : ""}`
    : null;

  const used = new Set<string | null | undefined>([next?.type, dbService]);
  return {
    files: overlay ? [...base, overlayFile] : base,
    overlay,
    env,
    remove: facts.services
      .filter(
        ({ service }) =>
          ([...CONTROLLER_TYPES, ...DATABASES] as string[]).includes(service) &&
          !used.has(service),
      )
      .map(({ container }) => container),
    database,
  };
}
