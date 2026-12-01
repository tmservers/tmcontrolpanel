"use client";

import { Card } from "@/components/ui/card";
import { useModeScript } from "@/hooks/use-mode-script";
import useWebSocket from "@/hooks/use-websocket";
import { queryKeys } from "@/lib/api-client/query";
import { parseTmTags } from "@/lib/tmtags";
import type { ModeScript } from "@/services/gbx/game";
import { useQueryClient } from "@tanstack/react-query";
import { wsPaths } from "@tmcontrolpanel/shared";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import ModeScriptSettingsForm from "./mode-script-settings-form";

// Script settings that follow the running mode: a map start can load a different script
export default function ModeScriptSettingsCard({
  serverId,
  initial,
}: {
  serverId: string;
  initial: ModeScript;
}) {
  const queryClient = useQueryClient();
  const { data } = useModeScript(serverId, initial);
  const { info, settings } = data;
  const modeKey = `${info.Name}@${info.Version}`;

  useWebSocket({
    path: wsPaths.map(serverId),
    onMessage: (type) => {
      if (type === "startMap") {
        queryClient.invalidateQueries({
          queryKey: queryKeys.modeScript(serverId),
        });
      }
    },
  });

  const previousKey = useRef(modeKey);
  useEffect(() => {
    if (previousKey.current === modeKey) return;
    previousKey.current = modeKey;
    toast.info(`Mode changed to ${info.Name}`, {
      description: "Script settings now show the new mode's options.",
    });
  }, [modeKey, info.Name]);

  return (
    <Card className="p-6">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2 min-[960px]:w-1/2">
          <div className="flex flex-col">
            <h2 className="text-lg font-bold">Mode Script Settings </h2>
            <p className="text-base text-muted-foreground font-medium truncate">
              ({info.Name})
            </p>
          </div>
          <p
            className="text-base"
            dangerouslySetInnerHTML={{
              __html: parseTmTags(info.Description),
            }}
          />
        </div>

        {/* A new mode remounts the form, as its fields and defaults come from the script */}
        <ModeScriptSettingsForm
          key={modeKey}
          serverId={serverId}
          modeScriptSettings={settings}
          modeScriptInfo={info}
        />
      </div>
    </Card>
  );
}
