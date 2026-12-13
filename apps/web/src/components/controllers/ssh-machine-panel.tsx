"use client";

import { disconnectServerMachine } from "@/actions/controllers";
import ConfirmModal from "@/components/modals/confirm-modal";
import { Button } from "@/components/ui/button";
import { Copy } from "@/components/ui/copy";
import ConnectMachineForm from "@/forms/controllers/connect-machine-form";
import { useControllerTargets } from "@/hooks/use-server-controller";
import { queryKeys } from "@/lib/api-client/query";
import {
  type ControllerMachine,
  type ControllerTarget,
  type ServerControllerInfo,
} from "@/lib/controllers/definitions";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { IconPlugConnectedX } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { TargetList } from "./controller-targets";

const BLOCK =
  "h-auto w-full max-w-full justify-between border bg-muted/40 py-2 text-left font-mono text-xs whitespace-normal break-all";

export default function SshMachinePanel({
  serverId,
  info,
  linking,
  onLink,
}: {
  serverId: string;
  info: ServerControllerInfo;
  linking: string | null;
  onLink: (target: ControllerTarget) => void;
}) {
  if (!info.machine) {
    return <ConnectMachineForm serverId={serverId} defaultHost={info.host} />;
  }
  return (
    <ConnectedMachine
      serverId={serverId}
      info={info}
      machine={info.machine}
      linking={linking}
      onLink={onLink}
    />
  );
}

function ConnectedMachine({
  serverId,
  info,
  machine,
  linking,
  onLink,
}: {
  serverId: string;
  info: ServerControllerInfo;
  machine: ControllerMachine;
  linking: string | null;
  onLink: (target: ControllerTarget) => void;
}) {
  const queryClient = useQueryClient();
  const targets = useControllerTargets(serverId, null, true);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);

  async function disconnect() {
    setIsDisconnecting(true);
    try {
      const { error } = await disconnectServerMachine(serverId);
      if (error) throw new ServerError(error, "DisconnectMachineError");
      await queryClient.invalidateQueries({
        queryKey: queryKeys.serverController.all(serverId),
      });
      toast.success("Machine disconnected");
    } catch (error) {
      toast.error("Failed to disconnect the machine", {
        description: getErrorMessage(error),
      });
    } finally {
      setIsDisconnecting(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 text-sm">
          {targets.isSuccess
            ? "Connected to"
            : targets.isError
              ? "Not connected to"
              : "Connecting to"}{" "}
          <span className="font-mono break-all">
            {machine.username}@{machine.host}:{machine.sshPort}
          </span>
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isDisconnecting}
          onClick={() => setIsConfirmOpen(true)}
        >
          <IconPlugConnectedX />
          Disconnect
        </Button>
      </div>

      <section aria-label="Trackmania servers on this machine">
        <h3 className="mb-2 text-sm font-medium">
          Trackmania servers on this machine
        </h3>
        <TargetList
          query={targets}
          isThisServer={(target) => target.xmlrpcPort === info.port}
          linking={linking}
          onLink={onLink}
          emptyText="No controller in Docker was found on this machine."
          errorExtra={<AuthorizeKey machine={machine} />}
        />
      </section>

      {isConfirmOpen && (
        <ConfirmModal
          isOpen
          onClose={() => setIsConfirmOpen(false)}
          onConfirm={disconnect}
          title="Disconnect machine"
          description="The panel forgets this machine. Its key stays in authorized_keys on the machine until you remove it."
          confirmText="Disconnect"
          cancelText="Cancel"
          variant="destructive"
        />
      )}
    </div>
  );
}

// Shown when the panel can't log in, e.g. no password was given to install the key
function AuthorizeKey({ machine }: { machine: ControllerMachine }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <h3 className="text-sm font-medium">Add the panel&apos;s key</h3>
      <p className="text-sm text-muted-foreground">
        If you gave no password, run this on the machine logged in as{" "}
        <span className="font-mono">{machine.username}</span> to let the panel
        in.
      </p>
      <Copy
        text={`(umask 077; mkdir -p ~/.ssh && echo '${machine.publicKey}' >> ~/.ssh/authorized_keys)`}
        aria-label="Copy command"
        className={BLOCK}
      />
    </div>
  );
}
