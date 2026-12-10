import {
  readFileBytesAs,
  uploadFilesAs,
} from "@/actions/filemanager/server-only/files";
import { type Actor, requirePermission } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import { callEach } from "@/lib/gbx-batch";
import { getGbxClient } from "@/lib/gbx-service";
import { getErrorMessage } from "@/lib/utils";
import { readServerTheme } from "@/services/database/themes";
import { listDirectoryAs } from "@/services/filemanager";
import { ServerError } from "@/types/responses";
import type { Prisma } from "@tmcontrolpanel/db";
import {
  serverPermissions,
  type ServerSnapshotData,
  type SnapshotSection,
} from "@tmcontrolpanel/shared";
import "server-only";
import { z } from "zod";
import {
  applySnapshotData,
  captureSnapshotData,
  parseSnapshotData,
  readMapList,
} from "../../database/server-only/snapshots";
import { saveServerTheme } from "../../database/server-only/themes";

const MAPS_ROOT = "/UserData/Maps";
const SCRIPTS_ROOT = "/UserData/Scripts";

// The dedicated server image loads this file when it starts, relative to the Maps folder
const BOOT_SETTINGS = "MatchSettings/default.txt";
const MAP_CHANGE_TIMEOUT_MS = 60_000;

const MEGABYTE = 1024 * 1024;
// One row per file; databases commonly refuse packets above 16 MB
const MAX_FILE_BYTES = 12 * MEGABYTE;
const MAX_SETUP_BYTES = 300 * MEGABYTE;
const MAX_FILES = 500;
const MAX_FOLDER_DEPTH = 8;
const UPLOAD_BATCH_FILES = 10;
const UPLOAD_BATCH_BYTES = 25 * MEGABYTE;
const GUEST_PAGE_SIZE = 1000;

// Stored next to the snapshot; setups saved before these existed have neither
const setupExtrasSchema = z.object({
  // Null when the server used the panel's default
  theme: z.string().nullable().default(null),
  guests: z.array(z.string()).default([]),
});

async function readGuests(serverId: string): Promise<string[]> {
  const client = getGbxClient(serverId);
  const guests: string[] = [];
  for (let start = 0; ; start += GUEST_PAGE_SIZE) {
    const page = await client.call<{ Login: string }[]>(
      "GetGuestList",
      GUEST_PAGE_SIZE,
      start,
    );
    guests.push(...page.map((guest) => guest.Login));
    if (page.length < GUEST_PAGE_SIZE) return guests;
  }
}

// Only adds, so guests somebody added by hand stay. Returns what went wrong.
async function addMissingGuests(
  serverId: string,
  guests: string[],
): Promise<string[]> {
  if (guests.length === 0) return [];
  try {
    const present = new Set(await readGuests(serverId));
    const missing = guests.filter((login) => !present.has(login));
    const results = await callEach(
      getGbxClient(serverId),
      "AddGuest",
      missing.map((login) => [login]),
    );
    const failed = missing.filter((_, i) => results[i] === null);
    return failed.length > 0
      ? [`These guests could not be added: ${failed.join(", ")}`]
      : [];
  } catch (error) {
    return [`The guest list could not be loaded: ${getErrorMessage(error)}`];
  }
}

async function applyTheme(
  actor: Actor,
  serverId: string,
  preset: string | null,
): Promise<string[]> {
  if (!preset) return [];
  try {
    await saveServerTheme(actor.userId, serverId, { preset });
    return [];
  } catch (error) {
    return [`The plugin theme could not be set: ${getErrorMessage(error)}`];
  }
}

// Custom modes and the libraries they include; built-in scripts are not files on the server
async function listScriptFiles(
  actor: Actor,
  serverId: string,
): Promise<string[]> {
  const files: string[] = [];
  const walk = async (folder: string, depth: number) => {
    const entries = await listDirectoryAs(actor, serverId, folder);
    for (const entry of entries) {
      const path = `${folder}/${entry.name}`;
      if (!entry.isDir) files.push(path);
      else if (depth < MAX_FOLDER_DEPTH) await walk(path, depth + 1);
      if (files.length > MAX_FILES) return;
    }
  };
  // A server without custom scripts may not have the folder at all
  const root = await listDirectoryAs(actor, serverId, "/UserData");
  if (root.some((entry) => entry.isDir && entry.name === "Scripts")) {
    await walk(SCRIPTS_ROOT, 0);
  }
  return files;
}

// Saves a server's configuration with its map and script files, so the server isn't needed later
export async function captureMatchSetup(
  actor: Actor,
  projectId: string,
  name: string,
  server: { id: string; name: string },
): Promise<{ id: string; files: number; bytes: number }> {
  requirePermission(actor, serverPermissions.admin, server.id);
  const [data, theme, guests] = await Promise.all([
    captureSnapshotData(server.id),
    readServerTheme(server.id),
    readGuests(server.id),
  ]).catch((error) => {
    throw new ServerError(
      `Could not read the server's configuration: ${getErrorMessage(error)}`,
      "SnapshotCaptureError",
    );
  });
  if (data.maps.length === 0) {
    throw new ServerError(
      "The server has no maps in its map list",
      "MatchSetupEmpty",
    );
  }

  const extras: z.infer<typeof setupExtrasSchema> = {
    // A match server may not be in the group this theme comes from
    theme: theme.theme ?? (theme.inheritedFrom ? theme.inherited : null),
    guests,
  };

  const maps = data.maps.map(
    (map) => `${MAPS_ROOT}/${map.file.replace(/\\/g, "/")}`,
  );
  const paths = [
    ...new Set([...maps, ...(await listScriptFiles(actor, server.id))]),
  ];
  if (paths.length > MAX_FILES) {
    throw new ServerError(
      `A match setup holds at most ${MAX_FILES} maps and scripts`,
      "MatchSetupTooLarge",
    );
  }

  const db = getClient();
  const setup = await db.matchSetups.create({
    data: {
      projectId,
      name,
      sourceName: server.name.slice(0, 191),
      data: { ...data, ...extras } as unknown as Prisma.InputJsonValue,
      createdById: actor.userId,
    },
    select: { id: true },
  });
  let bytes = 0;
  try {
    for (const path of paths) {
      const file = await readFileBytesAs(actor, server.id, path).catch(
        (error) => {
          throw new ServerError(
            `Could not read ${path}: ${getErrorMessage(error)}`,
            "MatchSetupFileError",
          );
        },
      );
      bytes += file.length;
      if (file.length > MAX_FILE_BYTES || bytes > MAX_SETUP_BYTES) {
        throw new ServerError(
          `${path} makes the setup too large: a file can be ${MAX_FILE_BYTES / MEGABYTE} MB and a setup ${MAX_SETUP_BYTES / MEGABYTE} MB`,
          "MatchSetupTooLarge",
        );
      }
      await db.matchSetupFiles.create({
        data: {
          setupId: setup.id,
          path,
          size: file.length,
          data: new Uint8Array(file),
        },
        select: { id: true },
      });
    }
  } catch (error) {
    // An incomplete setup would only fail on match day
    await db.matchSetups.deleteMany({ where: { id: setup.id } });
    throw error;
  }
  return { id: setup.id, files: paths.length, bytes };
}

// Uploads a setup's files to a server and applies its configuration; returns what went wrong
export async function applyMatchSetup(
  actor: Actor,
  setupId: string,
  serverId: string,
  options: { serverName: string; includePlugins: boolean },
): Promise<string[]> {
  requirePermission(actor, serverPermissions.admin, serverId);
  const db = getClient();
  const setup = await db.matchSetups.findUnique({
    where: { id: setupId },
    select: {
      data: true,
      files: { select: { id: true, size: true }, orderBy: { path: "asc" } },
    },
  });
  if (!setup) {
    throw new ServerError("The match setup was deleted", "NotFound");
  }
  const data = parseSnapshotData(setup.data);
  data.server.Name = options.serverName;
  const extras = setupExtrasSchema.parse(setup.data);

  let batch: string[] = [];
  let batchBytes = 0;
  const flush = async () => {
    if (batch.length === 0) return;
    const rows = await db.matchSetupFiles.findMany({
      where: { id: { in: batch } },
    });
    const formData = new FormData();
    for (const row of rows) {
      const slash = row.path.lastIndexOf("/");
      formData.append(
        "files",
        new File([new Uint8Array(row.data)], row.path.slice(slash + 1)),
      );
      formData.append("paths[]", row.path.slice(0, slash));
    }
    await uploadFilesAs(actor, serverId, formData);
    batch = [];
    batchBytes = 0;
  };
  for (const file of setup.files) {
    if (
      batch.length >= UPLOAD_BATCH_FILES ||
      batchBytes + file.size > UPLOAD_BATCH_BYTES
    ) {
      await flush();
    }
    batch.push(file.id);
    batchBytes += file.size;
  }
  await flush();

  const sections: SnapshotSection[] = ["server", "maps", "game"];
  if (options.includePlugins) sections.push("plugins");
  // Before the plugins, so they start with it
  const warnings = await applyTheme(actor, serverId, extras.theme);
  warnings.push(
    ...(await applySnapshotData(actor, serverId, data, sections)),
    ...(await addMissingGuests(serverId, extras.guests)),
  );
  const problem = await findMapOrScriptProblem(serverId, data);
  if (problem) {
    // The caller tries again: a match must not start on the wrong maps or mode
    throw new ServerError(
      [problem, ...warnings].join("; "),
      "MatchSetupMismatch",
    );
  }
  await startOnFirstMap(serverId, data);
  warnings.push(...(await findSettingsProblem(serverId, data)));

  try {
    // Without this, a restarted server comes back with the maps and mode of the image
    await getGbxClient(serverId).call("SaveMatchSettings", BOOT_SETTINGS);
  } catch (error) {
    warnings.push(
      `The setup could not be saved on the server, so a restart loads other maps: ${getErrorMessage(error)}`,
    );
  }
  return warnings;
}

const toSlashes = (path: string) => path.replace(/\\/g, "/");

// Reads back what the server really has, instead of trusting that every change was applied
async function findMapOrScriptProblem(
  serverId: string,
  data: ServerSnapshotData,
): Promise<string | null> {
  const script = await getGbxClient(serverId).call<{ CurrentValue: string }>(
    "GetScriptName",
  );
  if (toSlashes(script.CurrentValue) !== toSlashes(data.game.script)) {
    return `The server runs ${script.CurrentValue} instead of ${data.game.script}`;
  }
  const listed = (await readMapList(serverId)).map((map) => map.uid);
  const wanted = data.maps.map((map) => map.uid);
  const missing = wanted.filter((uid) => !listed.includes(uid)).length;
  if (missing > 0) return `${missing} maps of the setup are not on the server`;
  if (listed.length > wanted.length) {
    return `${listed.length - wanted.length} maps on the server are not in the setup`;
  }
  if (listed.join() !== wanted.join()) return "The maps are in another order";
  return null;
}

// The server keeps playing its old map after the list changes, even one that is no longer listed
async function startOnFirstMap(
  serverId: string,
  data: ServerSnapshotData,
): Promise<void> {
  const client = getGbxClient(serverId);
  const first = data.maps[0].uid;
  const playing = async () =>
    (
      await client
        .call<{ UId: string }>("GetCurrentMapInfo")
        // Not available while the server changes maps
        .catch(() => null)
    )?.UId;
  if ((await playing()) === first) return;
  await client.call("JumpToMapIndex", 0);
  const deadline = Date.now() + MAP_CHANGE_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    if ((await playing()) === first) return;
  }
  throw new ServerError(
    `The server did not switch to ${data.maps[0].name}`,
    "MatchSetupMismatch",
  );
}

async function findSettingsProblem(
  serverId: string,
  data: ServerSnapshotData,
): Promise<string[]> {
  const current = await getGbxClient(serverId).call<Record<string, unknown>>(
    "GetModeScriptSettings",
  );
  const same = (a: unknown, b: unknown) =>
    typeof a === "number" && typeof b === "number"
      ? // The server stores 32-bit floats
        Math.abs(a - b) < 0.001
      : a === b;
  const different = Object.entries(data.game.settings)
    .filter(([key, value]) => value !== null && key in current)
    .filter(([key, value]) => !same(current[key], value))
    .map(([key]) => key);
  return different.length > 0
    ? [`The server changed these mode settings: ${different.join(", ")}`]
    : [];
}

// A restarted server loads the saved maps and mode itself, but takes its name and other options
// from the image and starts with an empty guest list. Returns what is still wrong, without interrupting a match.
export async function restoreAfterRestart(
  actor: Actor,
  setupId: string,
  serverId: string,
  serverName: string,
): Promise<string[]> {
  requirePermission(actor, serverPermissions.admin, serverId);
  const setup = await getClient().matchSetups.findUnique({
    where: { id: setupId },
    select: { data: true },
  });
  if (!setup) throw new ServerError("The match setup was deleted", "NotFound");
  const data = parseSnapshotData(setup.data);
  data.server.Name = serverName;
  const problem = await findMapOrScriptProblem(serverId, data);
  return [
    ...(problem ? [problem] : []),
    ...(await applySnapshotData(actor, serverId, data, ["server"])),
    ...(await addMissingGuests(
      serverId,
      setupExtrasSchema.parse(setup.data).guests,
    )),
  ];
}
