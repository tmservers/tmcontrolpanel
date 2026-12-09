import {
  readFileBytesAs,
  uploadFilesAs,
} from "@/actions/filemanager/server-only/files";
import { type Actor, requirePermission } from "@/lib/actor";
import { getClient } from "@/lib/dbclient";
import { getErrorMessage } from "@/lib/utils";
import { listDirectoryAs } from "@/services/filemanager";
import { ServerError } from "@/types/responses";
import type { Prisma } from "@tmcontrolpanel/db";
import {
  serverPermissions,
  type SnapshotSection,
} from "@tmcontrolpanel/shared";
import "server-only";
import {
  applySnapshotData,
  captureSnapshotData,
  parseSnapshotData,
} from "../../database/server-only/snapshots";

const MAPS_ROOT = "/UserData/Maps";
const SCRIPTS_ROOT = "/UserData/Scripts";

const MEGABYTE = 1024 * 1024;
// One row per file; databases commonly refuse packets above 16 MB
const MAX_FILE_BYTES = 12 * MEGABYTE;
const MAX_SETUP_BYTES = 300 * MEGABYTE;
const MAX_FILES = 500;
const MAX_FOLDER_DEPTH = 8;
const UPLOAD_BATCH_FILES = 10;
const UPLOAD_BATCH_BYTES = 25 * MEGABYTE;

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
  const data = await captureSnapshotData(server.id).catch((error) => {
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
      data: data as unknown as Prisma.InputJsonValue,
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
  return applySnapshotData(actor, serverId, data, sections);
}
