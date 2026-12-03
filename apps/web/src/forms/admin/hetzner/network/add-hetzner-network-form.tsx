"use client";

import { createHetznerNetwork } from "@/actions/hetzner/networks";
import FormElement from "@/components/form/form-element";
import FormSkeleton from "@/components/skeletons/form";
import { Button } from "@/components/ui/button";
import { Form, FormLabel, FormMessage } from "@/components/ui/form";
import { IconButton, InfoHint } from "@/components/ui/hint";
import { useHetznerLocations } from "@/hooks/use-hetzner-queries";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import { getErrorMessage } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconPlus, IconTrash } from "@tabler/icons-react";
import { useMemo } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import {
  AddHetznerNetworkSchema,
  AddHetznerNetworkSchemaType,
} from "./add-hetzner-network-schema";

export default function AddHetznerNetworkForm({
  projectId,
  callback,
}: {
  projectId: string;
  callback: () => void;
}) {
  const form = useForm<AddHetznerNetworkSchemaType>({
    resolver: zodResolver(AddHetznerNetworkSchema),
  });

  const locationsQuery = useHetznerLocations(projectId);
  // One entry per network zone
  const locations = useMemo(
    () =>
      Array.from(
        new Map(
          (locationsQuery.data ?? []).map((loc) => [loc.network_zone, loc]),
        ),
      )
        .sort((a, b) => a[1].network_zone.localeCompare(b[1].network_zone))
        .map(([, loc]) => loc),
    [locationsQuery.data],
  );
  const loading = locationsQuery.isPending;
  const error = locationsQuery.error
    ? "Failed to get locations: " + getErrorMessage(locationsQuery.error)
    : null;
  useQueryErrorToast(locationsQuery.error, "Failed to fetch locations");

  const { control } = form;
  const {
    fields: subnets,
    append,
    remove,
  } = useFieldArray({
    control,
    name: "subnets",
  });

  async function onSubmit(values: AddHetznerNetworkSchemaType) {
    try {
      const { error } = await createHetznerNetwork(projectId, values);
      if (error) {
        throw new ServerError(error, "CreateHetznerNetworkError");
      }

      toast.success("Hetzner network successfully created");
      if (callback) {
        callback();
      }
    } catch (err) {
      toast.error("Failed to create Hetzner network", {
        description: getErrorMessage(err),
      });
    }
  }

  if (loading) {
    return <FormSkeleton fields={5} />;
  }

  if (error) {
    return <span>{error}</span>;
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex flex-col gap-4"
      >
        <FormElement
          name="name"
          label="Network Name"
          placeholder="Enter network name"
          isRequired
        />

        <FormElement
          name="ipRange"
          tooltip="Private range in CIDR notation. Subnets must fall inside it."
          label="IP Range"
          placeholder="Enter IP range (e.g., 10.0.0.0/16)"
          isRequired
        />

        <div className="flex flex-col gap-2">
          <FormLabel data-error={!!form.formState.errors.subnets}>
            Subnets{" "}
            <span
              data-error={!!form.formState.errors.subnets}
              className="text-xs text-muted-foreground data-[error=true]:text-destructive"
            >
              (Required)
            </span>
            <InfoHint
              text="Each subnet has a type, an IP range inside the network range, and a network zone. Cloud subnets are for Hetzner Cloud servers (Server is the older name for the same type). Servers must be in a location within the zone."
              label="About subnets"
            />
          </FormLabel>
          {subnets.map((field, index) => (
            <div key={field.id} className="flex flex-col sm:flex-row gap-2">
              <div className="flex gap-2">
                <FormElement
                  name={`subnets.${index}.type`}
                  placeholder="Select subnet type"
                  type="select"
                  options={[
                    { value: "cloud", label: "Cloud" },
                    { value: "server", label: "Server" },
                  ]}
                  isRequired
                />

                <FormElement
                  name={`subnets.${index}.ipRange`}
                  placeholder="Enter subnet IP range (e.g., 10.0.0.0/16)"
                  className="max-w-32"
                />
              </div>

              <div className="flex gap-2">
                <FormElement
                  name={`subnets.${index}.networkZone`}
                  placeholder="Select network zone"
                  className="max-w-24"
                  type="select"
                  options={locations.map((loc) => ({
                    value: loc.network_zone,
                    label: loc.network_zone,
                  }))}
                  isRequired
                />

                <IconButton
                  label="Remove Subnet"
                  delay={600}
                  type="button"
                  variant="destructive"
                  size={"icon"}
                  onClick={() => remove(index)}
                >
                  <IconTrash />
                </IconButton>
              </div>
            </div>
          ))}

          <Button
            type="button"
            variant="outline"
            onClick={() =>
              append({
                type: "cloud",
                networkZone:
                  locations.length > 0
                    ? locations.find((loc) => loc.network_zone === "eu-central")
                        ?.network_zone || locations[0].network_zone
                    : "",
              })
            }
          >
            <IconPlus />
            Add Subnet
          </Button>

          {form.formState.errors.subnets && (
            <FormMessage className="text-destructive text-xs">
              {form.formState.errors.subnets.message}
            </FormMessage>
          )}
        </div>

        <Button
          type="submit"
          className="w-full mt-4"
          disabled={form.formState.isSubmitting}
        >
          <IconPlus />
          Add Network
        </Button>
      </form>
    </Form>
  );
}
