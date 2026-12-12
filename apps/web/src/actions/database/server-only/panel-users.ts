import { type Actor, requirePermission } from "@/lib/actor";
import { parseInput, updateUserInput } from "@/lib/admin-inputs";
import { getClient } from "@/lib/dbclient";
import { getList, permissions as KNOWN_PERMISSIONS } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import type { Prisma } from "@tmcontrolpanel/db";
import type { ApiPanelUser } from "@tmcontrolpanel/shared/public-api";
import "server-only";
import { logAudit, withAudit } from "./audit-logs";

// Actor-based panel user reads and writes for the public API, with the same rules as
// Admin → Users plus two guards: no self-service admin changes, and a panel always keeps an admin

const userSelect = {
  id: true,
  login: true,
  nickName: true,
  admin: true,
  permissions: true,
  authenticated: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UsersSelect;

type UserRow = Prisma.UsersGetPayload<{ select: typeof userSelect }>;

// Explicit fields only: path, ubiUid, hotkeys and anything auth-related stay out
export function toApiPanelUser(row: UserRow): ApiPanelUser {
  return {
    id: row.id,
    login: row.login,
    nickName: row.nickName,
    admin: row.admin,
    permissions: getList<string>(row.permissions),
    authenticated: row.authenticated,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const notFound = () => new ServerError("User not found", "NotFound");
const lastAdmin = () =>
  new ServerError("The panel needs at least one admin", "LastAdmin");

export async function listPanelUsersAs(
  actor: Actor,
  options: { q?: string; page: number; pageSize: number },
): Promise<{ data: ApiPanelUser[]; total: number }> {
  requirePermission(actor, ["users:view"]);
  const db = getClient();
  const where: Prisma.UsersWhereInput = {
    authenticated: true,
    deletedAt: null,
    ...(options.q && {
      OR: [
        { login: { contains: options.q } },
        { nickName: { contains: options.q } },
      ],
    }),
  };
  const [total, rows] = await Promise.all([
    db.users.count({ where }),
    db.users.findMany({
      where,
      select: userSelect,
      skip: (options.page - 1) * options.pageSize,
      take: options.pageSize,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    }),
  ]);
  return { data: rows.map(toApiPanelUser), total };
}

export async function getPanelUserAs(
  actor: Actor,
  userId: string,
): Promise<ApiPanelUser> {
  requirePermission(actor, ["users:view"]);
  const row = await getClient().users.findFirst({
    where: { id: userId, deletedAt: null },
    select: userSelect,
  });
  if (!row) throw notFound();
  return toApiPanelUser(row);
}

export async function updatePanelUserAs(
  actor: Actor,
  userId: string,
  body: { admin?: boolean; permissions?: string[] },
): Promise<ApiPanelUser> {
  requirePermission(actor, ["users:edit"]);
  const target = await getClient().users.findFirst({
    where: { id: userId, deletedAt: null },
    select: userSelect,
  });
  if (!target) throw notFound();

  const current = getList<string>(target.permissions);
  const input = parseInput(updateUserInput, {
    admin: body.admin ?? target.admin,
    permissions: body.permissions ?? current,
  });
  const next = [...new Set(input.permissions)];

  const unknown = next.filter(
    (p) => !KNOWN_PERMISSIONS.includes(p) && !current.includes(p),
  );
  if (unknown.length > 0) {
    throw new ServerError(
      `Unknown permissions: ${unknown.join(", ")}`,
      "ValidationError",
    );
  }
  if (userId === actor.userId && input.admin !== target.admin) {
    throw new ServerError(
      "You cannot change your own admin status",
      "Unauthorized",
    );
  }
  if (!actor.claims.admin) {
    // Delegated user managers can't create admins or grant more than they hold
    if (userId === actor.userId || target.admin || input.admin) {
      throw new ServerError(
        "Only admins can edit admins, grant admin, or edit themselves",
        "Unauthorized",
      );
    }
    const own = new Set(actor.claims.permissions);
    const changed = [
      ...next.filter((p) => !current.includes(p)),
      ...current.filter((p) => !next.includes(p)),
    ];
    if (changed.some((p) => !own.has(p))) {
      throw new ServerError(
        "You can only grant or remove permissions you have yourself",
        "Unauthorized",
      );
    }
  }

  const updated = await withAudit(
    async (tx) => {
      // Checked in the transaction so two concurrent demotions cannot both pass
      if (target.admin && !input.admin) {
        const others = await tx.users.count({
          where: { admin: true, deletedAt: null, id: { not: userId } },
        });
        if (others === 0) throw lastAdmin();
      }
      return tx.users.update({
        where: { id: userId, deletedAt: null },
        data: { admin: input.admin, permissions: next },
        select: userSelect,
      });
    },
    () => [
      actor.userId,
      userId,
      "user.edit",
      { admin: input.admin, permissions: next },
    ],
  );
  return toApiPanelUser(updated);
}

export async function deletePanelUserAs(
  actor: Actor,
  userId: string,
): Promise<void> {
  requirePermission(actor, ["users:delete"]);
  if (userId === actor.userId) {
    await logAudit(
      actor.userId,
      userId,
      "user.delete",
      undefined,
      "Cannot delete your own account",
    );
    throw new ServerError(
      "Cannot delete your own account",
      "CannotDeleteOwnAccount",
    );
  }
  const target = await getClient().users.findFirst({
    where: { id: userId, deletedAt: null },
    select: { admin: true },
  });
  if (!target) throw notFound();
  if (target.admin && !actor.claims.admin) {
    throw new ServerError("Only admins can delete admins", "Unauthorized");
  }

  await withAudit(
    async (tx) => {
      if (target.admin) {
        const others = await tx.users.count({
          where: { admin: true, deletedAt: null, id: { not: userId } },
        });
        if (others === 0) throw lastAdmin();
      }
      return tx.users.update({
        where: { id: userId, deletedAt: null },
        data: {
          deletedAt: new Date(),
          authenticated: false,
          admin: false,
          permissions: [],
        },
        select: { id: true },
      });
    },
    () => [actor.userId, userId, "user.delete"],
  );
}
