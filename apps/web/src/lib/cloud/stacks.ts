import { generateRandomString } from "@/lib/utils";

// Machines provisioned before the rename keep the old extract directory; new ones use the new one
export const STACK_DIR_SHELL =
  "$([ -d /root/tmcontrolpanel-master ] && echo /root/tmcontrolpanel-master || echo /root/gocontrolpanel-master)/hetzner";

// restart.sh only pulls images and runs "up -d", which leaves a running container alone. So the
// game server is restarted here, unless a new image already replaced its container.
export function restartStackScript(directory: string, n: number): string {
  return `set -e
game() { docker ps -q --filter label=com.docker.compose.project=stack-${n} --filter label=com.docker.compose.service=dedicated; }
before=$(game)
${directory}/stack-${n}/restart.sh </dev/null
after=$(game)
if [ -n "$after" ] && [ "$after" = "$before" ]; then docker restart "$after"; fi`;
}

// The provider firewall opens ports for stacks 0-9 only (see TRACKMANIA_PORTS)
export const MAX_STACK_NUMBER = 9;

// Pulling and running the dedicated server, MySQL and a controller OOMs below this
export const MIN_SERVER_MEMORY_GB = 2;

// Removes a stack's containers and data. The base Compose file doesn't know the controller, its
// database or their volumes, so those go by the project label.
export const deleteStackScript = (n: number) =>
  `set -eo pipefail
docker compose -p stack-${n} -f ${STACK_DIR_SHELL}/docker-compose.yml down -v --remove-orphans
docker volume ls -q --filter label=com.docker.compose.project=stack-${n} | xargs -r docker volume rm`;

const STACK_KEY = /^(\d+)\./;

export interface StackCredentials {
  superadmin_password: string;
  admin_password: string;
  user_password: string;
  filemanager_password: string;
}

export interface CloudStack {
  number: number;
  name: string;
  port: number;
  xmlrpcPort: number;
  fmPort: number;
  version: number;
  controller: string | null;
}

export function stackNumbers(tags: Record<string, string>): number[] {
  const numbers = new Set<number>();
  for (const key of Object.keys(tags)) {
    const match = key.match(STACK_KEY);
    if (match) numbers.add(parseInt(match[1], 10));
  }
  return [...numbers].sort((a, b) => a - b);
}

// Stack 0 comes from the launch script; added stacks continue after the highest one
export function nextStackNumber(tags: Record<string, string>): number {
  const numbers = stackNumbers(tags);
  return numbers.length > 0 ? Math.max(...numbers) + 1 : 1;
}

export function stackPorts(n: number) {
  return { port: 2350 + n, xmlrpc_port: 5000 + n, fm_port: 3300 + n };
}

export function generateStackCredentials(): StackCredentials {
  return {
    superadmin_password: generateRandomString(16),
    admin_password: generateRandomString(16),
    user_password: generateRandomString(16),
    filemanager_password: generateRandomString(16),
  };
}

// Tags the panel reads back to reach a stack; they hold credentials, so callers filter them for viewers
export function stackTags(
  n: number,
  credentials: StackCredentials,
  controllerType?: string,
): Record<string, string> {
  return {
    [`${n}.authorization.superadmin.password`]: credentials.superadmin_password,
    [`${n}.authorization.admin.password`]: credentials.admin_password,
    [`${n}.authorization.user.password`]: credentials.user_password,
    [`${n}.filemanager.password`]: credentials.filemanager_password,
    [`${n}.version`]: "1",
    ...(controllerType && { [`${n}.servercontroller.type`]: controllerType }),
  };
}

export function withoutStackTags(
  tags: Record<string, string>,
  n: number,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(tags).filter(([key]) => !key.startsWith(`${n}.`)),
  );
}

export function listStacks(
  machineName: string,
  tags: Record<string, string>,
): CloudStack[] {
  return stackNumbers(tags).map((n) => {
    const ports = stackPorts(n);
    return {
      number: n,
      name: n === 0 ? machineName : `${machineName} ${n + 1}`,
      port: ports.port,
      xmlrpcPort: ports.xmlrpc_port,
      fmPort: ports.fm_port,
      version: parseInt(tags[`${n}.version`] ?? "0", 10) || 0,
      controller: tags[`${n}.servercontroller.type`] ?? null,
    };
  });
}

// Each controller stack gets its own database container, reachable by service name only
export function localControllerDatabase() {
  return {
    type: "mysql",
    host: "mysql",
    port: 3306,
    name: "controller",
    user: generateRandomString(16),
    password: generateRandomString(16),
    root_password: generateRandomString(16),
    local: true,
  };
}

// Escapes `$` for the compose env file and drops whitespace pasted along with the login
export function dediCredentials(input: {
  dediLogin: string;
  dediPassword: string;
  roomPassword?: string;
}) {
  return {
    dedi_login: input.dediLogin.replace(/\s+/g, ""),
    dedi_password: input.dediPassword
      .replace(/\s+/g, "")
      .replace(/\$/g, "$$$$"),
    room_password: input.roomPassword?.replace(/\s+/g, ""),
  };
}
