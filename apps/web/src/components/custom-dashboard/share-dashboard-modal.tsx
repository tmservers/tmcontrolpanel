"use client";

import {
  addDashboardShare,
  removeDashboardShare,
  updateDashboardShare,
} from "@/actions/database/custom-dashboards";
import { ModalContent } from "@/components/modals/modal";
import { TmText } from "@/components/tm-text";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useDashboardShares,
  useShareCandidates,
} from "@/hooks/use-custom-dashboards";
import { queryKeys } from "@/lib/api-client/query";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import {
  IconChevronDown,
  IconPlus,
  IconUser,
  IconUsersGroup,
  IconX,
} from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";

type Target = { type: "user" | "group"; id: string; label: string };

const ROLE_ITEMS = (
  <>
    <SelectItem value="view">Can view</SelectItem>
    <SelectItem value="edit">Can edit</SelectItem>
  </>
);

export default function ShareDashboardModal({
  closeModal,
  dashboardId,
  dashboardName,
}: {
  closeModal?: () => void;
  dashboardId: string;
  dashboardName: string;
}) {
  const queryClient = useQueryClient();
  const shares = useDashboardShares(dashboardId);
  const candidates = useShareCandidates();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [target, setTarget] = useState<Target | null>(null);
  const [role, setRole] = useState<"view" | "edit">("view");
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.dashboardShares(dashboardId),
      }),
      queryClient.invalidateQueries({ queryKey: queryKeys.customDashboards() }),
    ]);

  // Targets already shared stay out of the picker
  const available = useMemo(() => {
    const sharedUsers = new Set(
      shares.data?.map((s) => s.user?.id).filter(Boolean),
    );
    const sharedGroups = new Set(
      shares.data?.map((s) => s.group?.id).filter(Boolean),
    );
    return {
      groups: (candidates.data?.groups ?? []).filter(
        (g) => !sharedGroups.has(g.id),
      ),
      users: (candidates.data?.users ?? []).filter(
        (u) => !sharedUsers.has(u.id),
      ),
    };
  }, [shares.data, candidates.data]);

  const noCandidates =
    !!candidates.data &&
    candidates.data.groups.length === 0 &&
    candidates.data.users.length === 0;

  const add = async () => {
    if (!target) return;
    setAdding(true);
    try {
      const { error } = await addDashboardShare(dashboardId, {
        type: target.type,
        targetId: target.id,
        canEdit: role === "edit",
      });
      if (error) throw new ServerError(error, "AddDashboardShareError");
      await refresh();
      setTarget(null);
      toast.success("Dashboard shared");
    } catch (error) {
      toast.error("Failed to share dashboard", {
        description: getErrorMessage(error),
      });
    } finally {
      setAdding(false);
    }
  };

  const changeRole = async (shareId: string, canEdit: boolean) => {
    setBusyId(shareId);
    try {
      const { error } = await updateDashboardShare(
        dashboardId,
        shareId,
        canEdit,
      );
      if (error) throw new ServerError(error, "UpdateDashboardShareError");
      await refresh();
    } catch (error) {
      toast.error("Failed to update access", {
        description: getErrorMessage(error),
      });
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (shareId: string) => {
    setBusyId(shareId);
    try {
      const { error } = await removeDashboardShare(dashboardId, shareId);
      if (error) throw new ServerError(error, "RemoveDashboardShareError");
      await refresh();
      toast.success("Access removed");
    } catch (error) {
      toast.error("Failed to remove access", {
        description: getErrorMessage(error),
      });
    } finally {
      setBusyId(null);
    }
  };

  const pick = (next: Target) => {
    setTarget(next);
    setPickerOpen(false);
  };

  return (
    <ModalContent className="sm:max-w-lg">
      <DialogHeader className="pr-6">
        <DialogTitle>Share dashboard</DialogTitle>
        <DialogDescription>
          Choose who can open &quot;{dashboardName}&quot;. People only see
          widgets for servers they have access to themselves.
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Add people or groups</span>
        {candidates.isPending ? (
          <Skeleton className="h-9" />
        ) : candidates.error ? (
          <p className="text-sm text-destructive">
            Could not load people to share with:{" "}
            {getErrorMessage(candidates.error)}
          </p>
        ) : noCandidates ? (
          <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
            Join or create a group to share dashboards.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={pickerOpen}
                  aria-label="Add people or groups"
                  className="min-w-0 flex-1 justify-between font-normal"
                >
                  {target ? (
                    <span className="flex min-w-0 items-center gap-2">
                      {target.type === "group" ? (
                        <IconUsersGroup />
                      ) : (
                        <IconUser />
                      )}
                      <TmText text={target.label} className="truncate" />
                    </span>
                  ) : (
                    <span className="text-muted-foreground">
                      Search people or groups
                    </span>
                  )}
                  <IconChevronDown className="opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className="w-(--radix-popover-trigger-width) p-0"
              >
                <Command>
                  <CommandInput placeholder="Search..." />
                  <CommandList>
                    <CommandEmpty>Nobody left to add.</CommandEmpty>
                    {available.groups.length > 0 && (
                      <CommandGroup heading="Groups">
                        {available.groups.map((g) => (
                          <CommandItem
                            key={g.id}
                            value={`group ${g.name} ${g.id}`}
                            onSelect={() =>
                              pick({ type: "group", id: g.id, label: g.name })
                            }
                          >
                            <IconUsersGroup />
                            <span className="truncate">{g.name}</span>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    )}
                    {available.users.length > 0 && (
                      <CommandGroup heading="People">
                        {available.users.map((u) => (
                          <CommandItem
                            key={u.id}
                            value={`user ${u.nickName} ${u.login} ${u.id}`}
                            onSelect={() =>
                              pick({
                                type: "user",
                                id: u.id,
                                label: u.nickName,
                              })
                            }
                          >
                            <IconUser />
                            <TmText text={u.nickName} className="truncate" />
                            <span className="ml-auto text-xs text-muted-foreground">
                              {u.login}
                            </span>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    )}
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
            <Select
              value={role}
              onValueChange={(v) => setRole(v as "view" | "edit")}
            >
              <SelectTrigger className="w-32" aria-label="Access level">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>{ROLE_ITEMS}</SelectContent>
            </Select>
            <Button onClick={add} disabled={!target || adding}>
              <IconPlus />
              {adding ? "Adding..." : "Add"}
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Shared with</span>
        {shares.isPending ? (
          <Skeleton className="h-12" />
        ) : shares.error ? (
          <p className="text-sm text-destructive">
            Could not load shares: {getErrorMessage(shares.error)}
          </p>
        ) : shares.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Not shared with anyone yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {shares.data.map((share) => {
              const name = share.group?.name ?? share.user?.nickName ?? "";
              const disabled = busyId === share.id;
              return (
                <li
                  key={share.id}
                  className="flex items-center gap-2 rounded-md border p-2"
                >
                  {share.group ? (
                    <IconUsersGroup className="size-4 shrink-0 text-muted-foreground" />
                  ) : (
                    <IconUser className="size-4 shrink-0 text-muted-foreground" />
                  )}
                  <div className="flex min-w-0 flex-1 flex-col">
                    {share.group ? (
                      <span className="truncate text-sm">{name}</span>
                    ) : (
                      <TmText text={name} className="truncate text-sm" />
                    )}
                    {share.user && (
                      <span className="truncate text-xs text-muted-foreground">
                        {share.user.login}
                      </span>
                    )}
                  </div>
                  <Select
                    value={share.canEdit ? "edit" : "view"}
                    onValueChange={(v) => changeRole(share.id, v === "edit")}
                    disabled={disabled}
                  >
                    <SelectTrigger
                      className="w-32"
                      aria-label={`Access for ${share.group?.name ?? share.user?.login ?? "share"}`}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>{ROLE_ITEMS}</SelectContent>
                  </Select>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Remove access"
                    disabled={disabled}
                    onClick={() => remove(share.id)}
                  >
                    <IconX />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex justify-end">
        <Button variant="outline" onClick={closeModal}>
          Done
        </Button>
      </div>
    </ModalContent>
  );
}
