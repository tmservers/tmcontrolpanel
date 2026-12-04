"use server";

import { doServerActionWithAuth } from "@/lib/actions";
import { getClient } from "@/lib/dbclient";
import {
  HotkeySettings,
  hotkeySettingsSchema,
  normalizeBinding,
} from "@/lib/hotkeys";
import { ServerResponse } from "@/types/responses";

// Saves the signed-in user's own shortcut overrides
export async function saveHotkeySettings(
  input: HotkeySettings,
): Promise<ServerResponse<HotkeySettings>> {
  return doServerActionWithAuth([], async (session) => {
    const parsed = hotkeySettingsSchema.parse(input);
    const bindings: HotkeySettings["bindings"] = {};
    for (const [id, binding] of Object.entries(parsed.bindings)) {
      if (binding === undefined) continue;
      // "mod" stays symbolic so it follows the platform of each browser
      bindings[id as keyof typeof bindings] =
        binding === null
          ? null
          : /(^|\s|\+)mod\+/i.test(binding)
            ? binding.trim().toLowerCase().replace(/\s+/g, " ")
            : normalizeBinding(binding, false);
    }
    const settings: HotkeySettings = { enabled: parsed.enabled, bindings };

    await getClient().users.update({
      where: { id: session.user.id },
      data: { hotkeys: settings },
    });
    return settings;
  });
}
