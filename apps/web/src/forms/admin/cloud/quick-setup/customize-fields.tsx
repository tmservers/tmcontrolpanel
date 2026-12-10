"use client";

import FormElement from "@/components/form/form-element";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { CloudLocation, CloudServerType } from "@/lib/cloud/types";
import { cn } from "@/lib/utils";
import type { HetznerSSHKey } from "@/types/api/hetzner/ssh-keys";
import { UserGroup } from "@/types/auth";
import { IconChevronRight } from "@tabler/icons-react";
import { useFormContext } from "react-hook-form";
import type { CloudServerSetupSchemaType } from "../setup-steps/cloud/cloud-server-setup-schema";
import { GroupField } from "./panel-target-fields";

export default function CustomizeFields({
  open,
  onOpenChange,
  onNameEdit,
  typeVersion,
  locations,
  serverTypes,
  sshKeys,
  groups,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNameEdit: () => void;
  typeVersion: number;
  locations: CloudLocation[];
  serverTypes: CloudServerType[];
  sshKeys?: HetznerSSHKey[];
  groups: UserGroup[];
}) {
  const form = useFormContext<CloudServerSetupSchemaType>();
  const location = form.watch("location");
  const typeId = form.watch("serverType");

  // The selected type stays listed until it has been swapped for one sold here
  const typeOptions = serverTypes
    .filter(
      (type) =>
        type.id === typeId || type.prices.some((p) => p.location === location),
    )
    .map((type) => ({
      value: type.id,
      label: `${type.name} · ${type.cores} vCPU · ${type.memoryGb} GB`,
    }));

  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <CollapsibleTrigger asChild>
        <Button type="button" variant="ghost" size="sm">
          <IconChevronRight
            className={cn("transition-transform", open && "rotate-90")}
          />
          Customize
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="grid items-start gap-4 pt-3 sm:grid-cols-2">
        <div onChange={onNameEdit}>
          <FormElement
            name="name"
            label="Server name"
            placeholder="Enter server name"
            rootClassName="max-w-full"
          />
        </div>
        <FormElement
          key={`type-${typeVersion}`}
          name="serverType"
          label="Server type"
          tooltip="The plan sets vCPUs, memory, disk and price."
          placeholder="Select server type"
          type="select"
          options={typeOptions}
          rootClassName="max-w-full"
        />
        <FormElement
          name="location"
          label="Location"
          tooltip="Where the server runs. Pick a location close to your players."
          placeholder="Select location"
          type="select"
          options={locations.map((l) => ({
            value: l.id,
            label: l.description,
          }))}
          rootClassName="max-w-full"
        />
        {sshKeys && (
          <FormElement
            name="sshKeyIds"
            label="SSH keys"
            tooltip="Keys from your Hetzner project that can log in to the server over SSH."
            placeholder="Select SSH keys"
            type="multi-select"
            options={sshKeys.map((key) => ({
              label: key.name,
              value: key.id.toString(),
            }))}
            rootClassName="max-w-full min-w-0"
          />
        )}
        <GroupField groups={groups} />
      </CollapsibleContent>
    </Collapsible>
  );
}
