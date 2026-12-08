"use client";

import { Button } from "@/components/ui/button";
import { Copy } from "@/components/ui/copy";
import { Skeleton } from "@/components/ui/skeleton";
import { useCustomMachineAccess } from "@/hooks/use-cloud-queries";
import { getErrorMessage } from "@/lib/utils";
import { IconPlugConnected } from "@tabler/icons-react";

const BLOCK =
  "h-auto w-full max-w-full justify-between border bg-muted/40 py-2 text-left font-mono text-xs whitespace-normal break-all";

export default function AccessStep({
  projectId,
  serverId,
  onCheck,
}: {
  projectId: string;
  serverId: string;
  onCheck: () => void;
}) {
  const { data, error, isLoading } = useCustomMachineAccess(
    projectId,
    serverId,
  );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Failed to load the SSH key: {getErrorMessage(error)}
        </p>
      )}
      {isLoading && <Skeleton className="h-24 w-full" />}
      {data && (
        <>
          <p className="text-sm">
            Give the panel root access to{" "}
            <span className="font-mono break-all">
              {data.host}:{data.sshPort}
            </span>{" "}
            by adding its public key.
          </p>
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-medium">Public key</h3>
            <Copy
              text={data.publicKey}
              aria-label="Copy public key"
              className={BLOCK}
            />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-medium">
              Or run this on the machine as root
            </h3>
            <Copy
              text={`mkdir -p /root/.ssh && echo '${data.publicKey}' >> /root/.ssh/authorized_keys`}
              aria-label="Copy command"
              className={BLOCK}
            />
          </div>
        </>
      )}

      <Button
        type="button"
        className="sm:self-end"
        disabled={!data}
        onClick={onCheck}
      >
        <IconPlugConnected />
        Check access
      </Button>
    </div>
  );
}
