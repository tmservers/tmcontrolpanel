"use server";
import { doServerActionWithAuth } from "@/lib/actions";
import { actorFromSession } from "@/lib/actor";
import { assertResourceId } from "@/lib/resource-id";
import { ServerError, ServerResponse } from "@/types/responses";
import {
  snapshotSectionsSchema,
  snapshotSelectionSchema,
  type SnapshotSection,
  type SnapshotSectionResult,
  type SnapshotSelection,
} from "@tmcontrolpanel/shared";
import { z } from "zod";
import {
  cloneSnapshotAs,
  createSnapshotAs,
  deleteSnapshotAs,
  restoreSnapshotAs,
} from "./server-only/snapshots";

const admin = (serverId: string) => [
  `servers:${serverId}:admin`,
  `group:servers:${serverId}:admin`,
];

const nameSchema = z.string().trim().min(1, "Name is required").max(100);

function parseSections(sections: unknown): SnapshotSection[] {
  const result = snapshotSectionsSchema.safeParse(sections);
  if (!result.success)
    throw new ServerError("Choose at least one section", "ValidationError");
  return result.data;
}

function parseSelection(selection: unknown): SnapshotSelection {
  const result = snapshotSelectionSchema.safeParse(selection ?? {});
  if (!result.success)
    throw new ServerError(
      "The selected changes are not valid",
      "ValidationError",
    );
  return result.data;
}

export async function createServerSnapshot(
  serverId: string,
  name: string,
): Promise<ServerResponse<{ id: string }>> {
  assertResourceId(serverId);
  return doServerActionWithAuth(admin(serverId), (session) => {
    const parsed = nameSchema.safeParse(name);
    if (!parsed.success)
      throw new ServerError(
        "Enter a name of at most 100 characters",
        "ValidationError",
      );
    return createSnapshotAs(actorFromSession(session), serverId, parsed.data);
  });
}

export async function restoreServerSnapshot(
  serverId: string,
  snapshotId: string,
  sections: SnapshotSection[],
): Promise<ServerResponse<{ warnings: string[] }>> {
  assertResourceId(serverId);
  assertResourceId(snapshotId);
  return doServerActionWithAuth(admin(serverId), (session) =>
    restoreSnapshotAs(
      actorFromSession(session),
      serverId,
      snapshotId,
      parseSections(sections),
    ),
  );
}

export async function cloneServerSnapshot(
  serverId: string,
  snapshotId: string,
  targetServerId: string,
  sections: SnapshotSection[],
  selection: SnapshotSelection = {},
): Promise<
  ServerResponse<{ warnings: string[]; results: SnapshotSectionResult[] }>
> {
  assertResourceId(serverId);
  assertResourceId(snapshotId);
  assertResourceId(targetServerId);
  // The target's admin role is checked inside cloneSnapshotAs
  return doServerActionWithAuth(admin(serverId), (session) =>
    cloneSnapshotAs(
      actorFromSession(session),
      serverId,
      snapshotId,
      targetServerId,
      parseSections(sections),
      parseSelection(selection),
    ),
  );
}

export async function deleteServerSnapshot(
  serverId: string,
  snapshotId: string,
): Promise<ServerResponse> {
  assertResourceId(serverId);
  assertResourceId(snapshotId);
  return doServerActionWithAuth(admin(serverId), (session) =>
    deleteSnapshotAs(actorFromSession(session), serverId, snapshotId),
  );
}
