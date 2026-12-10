"use client";

import {
  provisionCustomMachine,
  type CustomProvisionResult,
} from "@/actions/cloud/custom";
import { Button } from "@/components/ui/button";
import { TMServerFieldsForm } from "@/forms/admin/cloud/setup-steps/cloud/cloud-stack-form";
import type { TMServerSchemaType } from "@/forms/admin/cloud/setup-steps/tm-server/tm-server-schema";
import { queryKeys } from "@/lib/api-client/query";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { IconArrowNarrowLeft, IconDownload } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { toast } from "sonner";

export default function InstallStep({
  projectId,
  serverId,
  replaceServerId,
  onBack,
  onStarted,
}: {
  projectId: string;
  serverId: string;
  replaceServerId?: string;
  onBack: () => void;
  onStarted: (result: CustomProvisionResult) => void;
}) {
  const queryClient = useQueryClient();
  const { update } = useSession();

  async function onSubmit(values: TMServerSchemaType) {
    try {
      const { data, error } = await provisionCustomMachine(
        projectId,
        serverId,
        values,
      );
      if (error) {
        throw new ServerError(error, "ProvisionCustomMachineError");
      }
      // A cached "failed" result would stop the progress view from polling
      queryClient.removeQueries({
        queryKey: queryKeys.cloud.provisioning(projectId, serverId).slice(0, 5),
      });
      onStarted(data);
      // Picks up the new panel server in the session
      void update();
    } catch (error) {
      toast.error("Failed to start the installation", {
        description: getErrorMessage(error),
      });
    } finally {
      queryClient.invalidateQueries({
        queryKey: queryKeys.cloud.servers(projectId),
      });
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <TMServerFieldsForm
        onSubmit={onSubmit}
        icon={<IconDownload />}
        label="Install server"
        pendingLabel="Starting installation…"
        replaceServerId={replaceServerId}
      />
      <Button
        type="button"
        variant="ghost"
        className="self-start"
        onClick={onBack}
      >
        <IconArrowNarrowLeft />
        Back
      </Button>
    </div>
  );
}
