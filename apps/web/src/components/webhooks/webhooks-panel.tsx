"use client";

import Modal from "@/components/modals/modal";
import CreateWebhookModal from "@/components/modals/webhooks/create-webhook";
import { DataTable } from "@/components/table/data-table";
import { Button } from "@/components/ui/button";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import { useGroupWebhooks, useServerWebhooks } from "@/hooks/use-webhooks";
import type { ApiKeyTarget } from "@/lib/api-keys/authenticate";
import { getErrorMessage } from "@/lib/utils";
import { routes } from "@/routes";
import type { WebhookRow } from "@/services/database/webhooks";
import { IconPlus } from "@tabler/icons-react";
import Link from "next/link";
import { useMemo } from "react";
import { createWebhookColumns } from "./webhook-columns";

function WebhookTable({
  webhooks,
  isLoading,
  refetch,
  manage,
  actions,
}: {
  webhooks: WebhookRow[];
  isLoading: boolean;
  refetch: () => void;
  manage: boolean;
  actions?: React.ReactNode;
}) {
  const columns = useMemo(
    () => createWebhookColumns(refetch, { canManage: manage }),
    [refetch, manage],
  );
  return (
    <DataTable
      columns={columns}
      data={webhooks}
      isLoading={isLoading}
      actions={actions}
      getRowId={(webhook) => webhook.id}
      pagination
    />
  );
}

function CreateButton({
  target,
  onCreated,
}: {
  target: ApiKeyTarget;
  onCreated: () => void;
}) {
  return (
    <Modal closeOnBackdropClick={false}>
      <CreateWebhookModal data={target} onSubmit={onCreated} />
      <Button collapse="sm">
        <IconPlus />
        Create webhook
      </Button>
    </Modal>
  );
}

// A server's own webhooks, which its admins manage, and group webhooks that also fire for it
export function ServerWebhooks({ serverId }: { serverId: string }) {
  const query = useServerWebhooks(serverId);
  useQueryErrorToast(query.error, "Failed to fetch webhooks");
  const refetch = query.refetch as () => void;
  const target: ApiKeyTarget = { type: "server", serverId };

  // A failed refetch keeps the table, so an open dialog is not lost
  if (query.error && !query.data) {
    return <span>Failed to load webhooks: {getErrorMessage(query.error)}</span>;
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Webhooks</h2>
        <WebhookTable
          webhooks={query.data?.own ?? []}
          isLoading={query.isPending}
          refetch={refetch}
          manage
          actions={<CreateButton target={target} onCreated={refetch} />}
        />
      </div>

      {(query.data?.viaGroups.length ?? 0) > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Group webhooks</h2>
          <p className="text-sm text-muted-foreground">
            These also fire for this server. They belong to a group it is in and
            are managed by the group&apos;s admins in{" "}
            <Link href={routes.admin.groups} className="underline">
              Groups
            </Link>
            .
          </p>
          <WebhookTable
            webhooks={query.data?.viaGroups ?? []}
            isLoading={false}
            refetch={refetch}
            manage={false}
          />
        </div>
      )}
    </div>
  );
}

// The webhooks of one group; every admin of the group manages all of them
export function GroupWebhooks({ groupId }: { groupId: string }) {
  const query = useGroupWebhooks(groupId);
  useQueryErrorToast(query.error, "Failed to fetch webhooks");
  const refetch = query.refetch as () => void;

  if (query.error && !query.data) {
    return <span>Failed to load webhooks: {getErrorMessage(query.error)}</span>;
  }

  return (
    <WebhookTable
      webhooks={query.data ?? []}
      isLoading={query.isPending}
      refetch={refetch}
      manage
      actions={
        <CreateButton target={{ type: "group", groupId }} onCreated={refetch} />
      }
    />
  );
}
