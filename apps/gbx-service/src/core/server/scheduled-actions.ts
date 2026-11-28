import {
  expandExportFilename,
  type ScheduledTaskAction,
} from "@tmcontrolpanel/shared";
import { AppError } from "../errors";
import type { GbxConnection } from "../gbx/connection";
import type { ServerCommands } from "./server-commands";

export interface ScheduledActionTarget {
  gbx: Pick<GbxConnection, "call">;
  commands: Pick<ServerCommands, "loadMatchSettings" | "sendChat">;
  connected: () => boolean;
}

// Performs one scheduled task on the dedicated server; returns details for the audit entry
export async function runScheduledAction(
  target: ScheduledActionTarget,
  action: ScheduledTaskAction,
  scheduledFor: Date,
): Promise<Record<string, unknown> | null> {
  if (!target.connected()) {
    throw new AppError("ServerNotConnected", "Server is not connected");
  }
  switch (action.type) {
    case "restartMap":
      await target.gbx.call("RestartMap");
      return null;
    case "loadMatchSettings":
      await target.commands.loadMatchSettings(action.params.filename);
      return { filename: action.params.filename };
    case "saveMatchSettings": {
      const filename = expandExportFilename(
        action.params.filename,
        scheduledFor,
      );
      await target.gbx.call("SaveMatchSettings", filename);
      return { filename };
    }
    case "chatMessage":
      await target.commands.sendChat(action.params.message);
      return null;
  }
}
