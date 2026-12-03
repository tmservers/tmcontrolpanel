"use client";

import { deleteOwnAccount } from "@/actions/database/account";
import Modal, { ModalContent } from "@/components/modals/modal";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAccountDeletionImpact } from "@/hooks/use-account-deletion-impact";
import { ACCOUNT_DELETE_CONFIRMATION } from "@/lib/account";
import { getErrorMessage } from "@/lib/utils";
import { signOut } from "next-auth/react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";

export default function DeleteAccount() {
  const [isOpen, setIsOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [isPending, startTransition] = useTransition();
  const impact = useAccountDeletionImpact(isOpen);
  const data = impact.data;
  const hasManaged =
    !!data && (data.servers.length > 0 || data.projects.length > 0);
  // isFetching: never confirm against the list from a previous opening
  const blocked =
    !data ||
    impact.isFetching ||
    data.lastAdmin ||
    (hasManaged && !acknowledged);

  const handleDelete = () => {
    startTransition(async () => {
      try {
        const { error } = await deleteOwnAccount(confirmation);
        if (error) throw new Error(error);
        await signOut({ callbackUrl: "/" });
      } catch (error) {
        toast.error("Failed to delete account", {
          description: getErrorMessage(error),
        });
      }
    });
  };

  return (
    <section
      aria-labelledby="delete-account-title"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id="delete-account-title" className="text-lg font-semibold">
          Delete account
        </h2>
        <p className="text-sm text-muted-foreground">
          Permanently remove your account and personal data.
        </p>
      </div>
      <Card className="flex flex-col gap-3 p-4">
        <p className="text-sm text-muted-foreground">
          Deleting your account removes your access, roles and group
          memberships, notifications, API keys you created, Codriver requests,
          chat messages and player sessions, and your Trackmania Events link.
          Results and bans stay because others rely on them. Things you created
          on servers, such as webhooks, snapshots and plugins, keep working. If
          you join a server or sign in again, new data is recorded and a fresh
          account is created.
        </p>
        <p className="text-sm">
          See the{" "}
          <Link className="underline" href="/privacy">
            privacy policy
          </Link>{" "}
          for details.
        </p>
        <div>
          <Button variant="destructive" onClick={() => setIsOpen(true)}>
            Delete account
          </Button>
        </div>
      </Card>
      <Modal
        isOpen={isOpen}
        setIsOpen={setIsOpen}
        closeOnBackdropClick={!isPending}
      >
        <ModalContent
          aria-describedby="delete-account-description"
          showCloseButton={!isPending}
          onEscapeKeyDown={(event) => {
            if (isPending) event.preventDefault();
          }}
          onOpenAutoFocus={() => {
            setConfirmation("");
            setAcknowledged(false);
          }}
        >
          <DialogHeader>
            <DialogTitle>Delete account</DialogTitle>
            <DialogDescription id="delete-account-description">
              This action cannot be undone. Type {ACCOUNT_DELETE_CONFIRMATION}{" "}
              to confirm.
            </DialogDescription>
          </DialogHeader>
          {impact.isPending && (
            <p className="text-sm text-muted-foreground">
              Checking what you still manage…
            </p>
          )}
          {impact.isError && (
            <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
              Could not check what you still manage, so deletion is disabled.
              Close this dialog and try again.
            </div>
          )}
          {data?.lastAdmin && (
            <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
              You are the only panel admin. Make someone else a panel admin
              before deleting your account.
            </div>
          )}
          {hasManaged && (
            <div className="flex flex-col gap-2 rounded-md border bg-muted/50 p-3 text-sm">
              <p className="font-medium">
                You still manage servers or projects
              </p>
              <p className="text-muted-foreground">
                Items marked &quot;only you&quot; keep running and are not
                deleted, but once your account is gone only panel admins can
                manage them. Consider handing them over first.
              </p>
              <ul className="flex flex-col gap-1">
                {data.servers.map((server) => (
                  <li key={`server-${server.id}`}>
                    <span className="font-medium">{server.name}</span>
                    {server.groupName && (
                      <span className="text-muted-foreground">
                        {" "}
                        (via group {server.groupName})
                      </span>
                    )}
                    {" - "}
                    {server.otherAdmins === 0
                      ? "only you"
                      : "other admins keep managing it"}
                  </li>
                ))}
                {data.projects.map((project) => (
                  <li key={`project-${project.id}`}>
                    <span className="font-medium">{project.name}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      (Hetzner project)
                    </span>
                    {" - "}
                    {project.otherAdmins === 0
                      ? "only you"
                      : "other admins keep managing it"}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!!data?.apiKeys && (
            <p className="text-sm text-muted-foreground">
              {data.apiKeys} API {data.apiKeys === 1 ? "key" : "keys"} you
              created will be deleted and stop working.
            </p>
          )}
          {hasManaged && (
            <div className="flex items-start gap-2">
              <Checkbox
                id="delete-account-acknowledge"
                checked={acknowledged}
                onCheckedChange={(value) => setAcknowledged(value === true)}
                disabled={isPending}
              />
              <Label
                htmlFor="delete-account-acknowledge"
                className="leading-snug"
              >
                I understand these servers and projects stay, and I lose access
                to them
              </Label>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="delete-account-confirmation">Confirmation</Label>
            <Input
              id="delete-account-confirmation"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="off"
              disabled={isPending}
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsOpen(false)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={
                isPending ||
                blocked ||
                confirmation !== ACCOUNT_DELETE_CONFIRMATION
              }
            >
              {isPending ? "Deleting…" : "Delete account"}
            </Button>
          </DialogFooter>
        </ModalContent>
      </Modal>
    </section>
  );
}
