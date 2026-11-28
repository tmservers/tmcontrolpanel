"use client";

import { ModalContent } from "@/components/modals/modal";
import { DataTable } from "@/components/table/data-table";
import { Button } from "@/components/ui/button";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { deliveryColumns } from "@/components/webhooks/delivery-columns";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import { useWebhookDeliveries } from "@/hooks/use-webhooks";
import { cn, getErrorMessage } from "@/lib/utils";
import type { WebhookRow } from "@/services/database/webhooks";
import { IconRefresh } from "@tabler/icons-react";
import { DefaultModalProps } from "../default-props";

export default function DeliveryLogModal({
  data: webhook,
}: DefaultModalProps<WebhookRow>) {
  const query = useWebhookDeliveries(webhook?.id ?? "");
  useQueryErrorToast(query.error, "Failed to fetch deliveries");

  if (!webhook) return null;

  return (
    <ModalContent className="sm:max-w-6xl">
      <DialogHeader className="pr-6">
        <DialogTitle>Delivery log of {webhook.name}</DialogTitle>
      </DialogHeader>
      {query.error && (
        <span>Failed to load deliveries: {getErrorMessage(query.error)}</span>
      )}
      <div className="min-w-0">
        <DataTable
          columns={deliveryColumns}
          data={query.data ?? []}
          isLoading={query.isPending}
          getRowId={(delivery) => delivery.id}
          actions={
            <Button
              variant="outline"
              onClick={() => query.refetch()}
              disabled={query.isFetching}
            >
              <IconRefresh className={cn(query.isFetching && "animate-spin")} />
              Refresh
            </Button>
          }
          pagination
        />
      </div>
    </ModalContent>
  );
}
