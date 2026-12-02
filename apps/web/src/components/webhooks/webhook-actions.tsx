"use client";

import { testWebhook } from "@/actions/database/webhooks";
import Modal from "@/components/modals/modal";
import DeleteWebhookModal from "@/components/modals/webhooks/delete-webhook";
import DeliveryLogModal from "@/components/modals/webhooks/delivery-log";
import EditWebhookModal from "@/components/modals/webhooks/edit-webhook";
import RotateWebhookSecretModal from "@/components/modals/webhooks/rotate-webhook-secret";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/hint";
import { getErrorMessage } from "@/lib/utils";
import type { WebhookRow } from "@/services/database/webhooks";
import { ServerError } from "@/types/responses";
import { MoreHorizontal } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

type Dialog = "edit" | "log" | "rotate" | "delete";

export default function WebhookActions({
  webhook,
  refetch,
}: {
  webhook: WebhookRow;
  refetch: () => void;
}) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [isTesting, startTest] = useTransition();

  const dialogProps = (name: Dialog) => ({
    isOpen: dialog === name,
    setIsOpen: (open: React.SetStateAction<boolean>) => {
      const next = typeof open === "function" ? open(dialog === name) : open;
      setDialog(next ? name : null);
    },
  });

  const handleTest = () => {
    startTest(async () => {
      const id = toast.loading(`Sending a test to ${webhook.name}`);
      try {
        const { data, error } = await testWebhook(webhook.id);
        if (error) throw new ServerError(error, "TestWebhookError");
        const status = data.status ? `HTTP ${data.status}` : "No response";
        if (data.ok) {
          toast.success("Test delivered", {
            id,
            description: `${status} in ${data.durationMs} ms`,
          });
        } else {
          toast.error("Test delivery failed", {
            id,
            description: data.error ? `${status}: ${data.error}` : status,
          });
        }
        refetch();
      } catch (error) {
        toast.error("Failed to send test", {
          id,
          description: getErrorMessage(error),
        });
      }
    });
  };

  return (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            label="Actions"
            delay={600}
            variant="ghost"
            className="h-8 w-8 p-0"
          >
            <MoreHorizontal className="h-4 w-4" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setDialog("edit")}>
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem onClick={handleTest} disabled={isTesting}>
            Send test
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog("log")}>
            Delivery log
          </DropdownMenuItem>
          {webhook.type === "generic" && (
            <DropdownMenuItem onClick={() => setDialog("rotate")}>
              Rotate secret
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => setDialog("delete")}
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Modal {...dialogProps("edit")} closeOnBackdropClick={false}>
        <EditWebhookModal data={webhook} onSubmit={refetch} />
      </Modal>
      <Modal {...dialogProps("log")}>
        <DeliveryLogModal data={webhook} />
      </Modal>
      {webhook.type === "generic" && (
        <Modal {...dialogProps("rotate")} closeOnBackdropClick={false}>
          <RotateWebhookSecretModal data={webhook} onSubmit={refetch} />
        </Modal>
      )}
      <Modal {...dialogProps("delete")} closeOnBackdropClick={false}>
        <DeleteWebhookModal data={webhook} onSubmit={refetch} />
      </Modal>
    </div>
  );
}
