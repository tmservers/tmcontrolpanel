import { withAudit } from "@/actions/database/server-only/audit-logs";
import { requirePermission, type Actor } from "@/lib/actor";
import { parseInput } from "@/lib/admin-inputs";
import { gbxService } from "@/lib/gbx-service";
import { getLogger } from "@/lib/logger";
import { getSavedUiModules } from "@/services/gbx/ui-modules";
import { Prisma } from "@tmcontrolpanel/db";
import {
  mergeUiModuleOverrides,
  serverPermissions,
  uiModulesApplyBodySchema,
  uiModulesResetBodySchema,
  type UiModuleOverride,
  type UiModulesApplyResult,
} from "@tmcontrolpanel/shared";
import "server-only";

async function storeLayout(
  tx: Prisma.TransactionClient,
  serverId: string,
  script: string,
  modules: UiModuleOverride[],
): Promise<void> {
  const where = { serverId_script: { serverId, script } };
  if (modules.length === 0) {
    await tx.serverUiModules.deleteMany({ where: { serverId, script } });
    return;
  }
  const value = modules as unknown as Prisma.InputJsonValue;
  await tx.serverUiModules.upsert({
    where,
    create: { serverId, script, modules: value },
    update: { modules: value },
  });
}

// The layout is saved either way; an offline server gets it when it connects
async function tryApply(
  serverId: string,
  run: () => Promise<UiModulesApplyResult>,
): Promise<UiModulesApplyResult> {
  try {
    return await run();
  } catch (error) {
    getLogger(serverId).warn(
      { err: error },
      "Could not apply the HUD layout in-game",
    );
    return { applied: false };
  }
}

export async function saveUiModulesAs(
  actor: Actor,
  serverId: string,
  input: unknown,
): Promise<UiModulesApplyResult> {
  requirePermission(actor, serverPermissions.moderator, serverId);
  const { script, modules } = parseInput(uiModulesApplyBodySchema, input);

  const saved = await getSavedUiModules(serverId, script);
  const merged = mergeUiModuleOverrides(saved, modules);
  await withAudit(
    (tx) => storeLayout(tx, serverId, script, merged),
    () => [
      actor.userId,
      serverId,
      "server.game.uimodules.edit",
      { script, modules } as unknown as Prisma.InputJsonValue,
    ],
  );

  return tryApply(serverId, () =>
    gbxService.applyUiModules(serverId, script, modules),
  );
}

// No ids resets the whole layout of the script
export async function resetUiModulesAs(
  actor: Actor,
  serverId: string,
  input: unknown,
): Promise<UiModulesApplyResult> {
  requirePermission(actor, serverPermissions.moderator, serverId);
  const { script, ids } = parseInput(uiModulesResetBodySchema, input);

  const saved = await getSavedUiModules(serverId, script);
  const remaining =
    ids.length === 0 ? [] : saved.filter((o) => !ids.includes(o.id));
  await withAudit(
    (tx) => storeLayout(tx, serverId, script, remaining),
    () => [
      actor.userId,
      serverId,
      "server.game.uimodules.reset",
      { script, ids },
    ],
  );

  return tryApply(serverId, () =>
    gbxService.resetUiModules(serverId, script, ids),
  );
}
