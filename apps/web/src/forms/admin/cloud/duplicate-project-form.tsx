"use client";
import { duplicateCloudProject } from "@/actions/database/cloud-projects";
import FormElement from "@/components/form/form-element";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import {
  type DuplicateProjectInput,
  duplicateProjectInput,
} from "@/lib/admin-inputs";
import {
  AWS_PROVIDERS,
  isAwsProvider,
  PROVIDER_LABELS,
  regionsFor,
} from "@/lib/cloud/types";
import { getErrorMessage } from "@/lib/utils";
import type { ClientProject } from "@/services/database/cloud-projects";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconCopy } from "@tabler/icons-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

export default function DuplicateProjectForm({
  project,
  callback,
}: {
  project: ClientProject;
  callback?: () => void;
}) {
  const isAws = isAwsProvider(project.provider);

  const form = useForm<DuplicateProjectInput>({
    resolver: zodResolver(duplicateProjectInput),
    defaultValues: {
      name: `${project.name} (copy)`,
      ...(isAws && {
        provider: project.provider as DuplicateProjectInput["provider"],
        region: project.region as DuplicateProjectInput["region"],
      }),
    },
  });
  const provider = form.watch("provider");
  const region = form.watch("region");
  const sameMachines =
    project.provider !== "custom" &&
    (!isAws || (provider === project.provider && region === project.region));

  async function onSubmit(values: DuplicateProjectInput) {
    try {
      const { error } = await duplicateCloudProject(project.id, values);
      if (error) {
        throw new ServerError(error, "DuplicateCloudProjectError");
      }
      toast.success("Project successfully duplicated");
      callback?.();
    } catch (error) {
      toast.error("Failed to duplicate project", {
        description: getErrorMessage(error),
      });
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex flex-col gap-4"
      >
        <p className="text-sm text-muted-foreground">
          {project.provider === "custom"
            ? "Copies the members. Registered machines stay in the original project."
            : "Copies the stored key and the members."}
        </p>

        <FormElement
          name="name"
          label="Project Name"
          placeholder="Enter project name"
          rootClassName="max-w-full"
          isRequired
        />

        {isAws && provider && (
          <>
            <FormElement
              name="provider"
              label="Provider"
              type="select"
              options={AWS_PROVIDERS.map((value) => ({
                label: PROVIDER_LABELS[value],
                value,
              }))}
              rootClassName="max-w-full"
              isRequired
            />
            <FormElement
              name="region"
              label="Region"
              placeholder="Select region"
              type="select"
              options={regionsFor(provider).map((r) => ({
                label: r.label,
                value: r.id,
              }))}
              rootClassName="max-w-full"
              isRequired
            />
            {provider !== project.provider && (
              <p className="text-xs text-muted-foreground">
                The key&apos;s IAM user also needs the{" "}
                {provider === "ec2" ? "EC2" : "Lightsail"} policy.
              </p>
            )}
          </>
        )}

        {sameMachines && (
          <p className="text-xs text-muted-foreground">
            The copy lists the same machines, but the panel&apos;s SSH keys for
            them stay with the original. Manage and delete existing machines
            there.
          </p>
        )}

        <Button
          type="submit"
          className="w-full mt-4"
          disabled={form.formState.isSubmitting}
        >
          <IconCopy />
          Duplicate Project
        </Button>
      </form>
    </Form>
  );
}
