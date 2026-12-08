"use client";
import { updateCloudProject } from "@/actions/database/cloud-projects";
import FormElement from "@/components/form/form-element";
import FormSkeleton from "@/components/skeletons/form";
import { Button } from "@/components/ui/button";
import { Form, FormLabel } from "@/components/ui/form";
import { IconButton } from "@/components/ui/hint";
import { useSearchUsers } from "@/hooks/use-search-users";
import {
  EC2_REGIONS,
  isAwsProvider,
  isCloudProviderKind,
  PROVIDER_LABELS,
} from "@/lib/cloud/types";
import { getErrorMessage, getList } from "@/lib/utils";
import type { ClientProject } from "@/services/database/cloud-projects";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconDeviceFloppy, IconPlus, IconTrash } from "@tabler/icons-react";
import { CloudProjectRole } from "@tmcontrolpanel/db";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import {
  EditProjectSchema,
  EditProjectSchemaType,
} from "./edit-project-schema";

export default function EditProjectForm({
  project,
  callback,
}: {
  project: ClientProject;
  callback?: () => void;
}) {
  const { search, searchResults, searching, loading } = useSearchUsers({
    defaultUsers: project.cloudProjectUsers.map((user) => user.userId),
  });

  // Lightsail and EC2 projects share the AWS key and region fields
  const isLightsail = isAwsProvider(project.provider);
  const isCustom = project.provider === "custom";
  const providerLabel = isCloudProviderKind(project.provider)
    ? PROVIDER_LABELS[project.provider]
    : project.provider;
  const regionLabel =
    EC2_REGIONS.find((region) => region.id === project.region)?.label ??
    project.region;

  const form = useForm<EditProjectSchemaType>({
    resolver: zodResolver(EditProjectSchema),
    defaultValues: {
      name: project.name,
      accessKeyId: "",
      secretAccessKey: "",
      apiTokens: getList<string>(project.apiTokens),
      cloudProjectUsers: project.cloudProjectUsers.map((user) => ({
        userId: user.userId,
        role: user.role,
      })),
    },
  });

  async function onSubmit(values: EditProjectSchemaType) {
    try {
      const accessKeyId = values.accessKeyId?.trim();
      const secretAccessKey = values.secretAccessKey?.trim();
      const { error } = await updateCloudProject(project.id, {
        name: values.name,
        ...(isLightsail
          ? accessKeyId &&
            secretAccessKey && {
              awsCredentials: { accessKeyId, secretAccessKey },
            }
          : !isCustom && { apiTokens: getList<string>(values.apiTokens) }),
        cloudProjectUsers: values.cloudProjectUsers?.map((user) => ({
          userId: user.userId,
          role: user.role as CloudProjectRole,
        })),
      });
      if (error) {
        throw new ServerError(error, "UpdateCloudProjectError");
      }
      toast.success("Project successfully updated");
      if (callback) {
        callback();
      }
    } catch (error) {
      toast.error("Failed to update project", {
        description: getErrorMessage(error),
      });
    }
  }

  if (loading) {
    return <FormSkeleton fields={4} />;
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex flex-col gap-4"
      >
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Provider</dt>
          <dd>{providerLabel}</dd>
          {isLightsail && (
            <>
              <dt className="text-muted-foreground">Region</dt>
              <dd>{regionLabel}</dd>
              <dt className="text-muted-foreground">Access key ID</dt>
              <dd className="break-all font-mono">
                {project.awsAccessKeyId ?? "Unavailable"}
              </dd>
            </>
          )}
        </dl>

        <FormElement
          name="name"
          label="Project Name"
          placeholder="Enter project name"
          rootClassName="max-w-full"
          isRequired
        />

        {isCustom ? null : isLightsail ? (
          <>
            <FormElement
              name="accessKeyId"
              label="New access key ID"
              description="Leave both fields empty to keep the current key."
              placeholder="AKIA..."
              autoComplete="off"
              rootClassName="max-w-full"
            />
            <FormElement
              name="secretAccessKey"
              label="New secret access key"
              placeholder="Enter secret access key"
              type="password"
              autoComplete="off"
              rootClassName="max-w-full"
            />
          </>
        ) : (
          /* API Tokens */
          <div className="flex flex-col gap-2">
            <FormLabel className="text-sm">API Tokens</FormLabel>
            {form.watch("apiTokens")?.map((_, index) => (
              <div key={index} className="flex gap-2">
                <div className="min-w-0 flex-1">
                  <FormElement
                    name={`apiTokens.${index}`}
                    className="w-full"
                    placeholder="Enter API token"
                    isRequired
                  />
                </div>
                <IconButton
                  label="Remove Token"
                  delay={600}
                  type="button"
                  variant="destructive"
                  size={"icon"}
                  onClick={() => {
                    const currentTokens = form.getValues("apiTokens");
                    form.setValue(
                      "apiTokens",
                      currentTokens?.filter((_, i) => i !== index),
                    );
                  }}
                >
                  <IconTrash />
                </IconButton>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const currentTokens = form.getValues("apiTokens") || [];
                form.setValue("apiTokens", [...currentTokens, ""]);
              }}
            >
              <IconPlus />
              Add Token
            </Button>
          </div>
        )}

        {/* Users with roles */}
        <div className="flex flex-col gap-2">
          <FormLabel className="text-sm">Users</FormLabel>
          {form.watch("cloudProjectUsers")?.map((_, index) => (
            <div key={index} className="flex gap-2">
              <div className="min-w-0 flex-1">
                <FormElement
                  name={`cloudProjectUsers.${index}.userId`}
                  className="w-full"
                  placeholder="Search user..."
                  onSearch={search}
                  options={searchResults.map((u) => ({
                    label: u.nickName,
                    value: u.id,
                  }))}
                  isLoading={searching}
                  type="search"
                />
              </div>
              <FormElement
                name={`cloudProjectUsers.${index}.role`}
                className="w-24 sm:w-30"
                placeholder="Select role"
                options={Object.values(CloudProjectRole).map((role) => ({
                  label: role,
                  value: role,
                }))}
                type="select"
              />
              <IconButton
                label="Remove User"
                delay={600}
                type="button"
                variant="destructive"
                size="icon"
                onClick={() => {
                  const currentUsers = form.getValues("cloudProjectUsers");
                  form.setValue(
                    "cloudProjectUsers",
                    currentUsers?.filter((_, i) => i !== index),
                  );
                }}
              >
                <IconTrash />
              </IconButton>
            </div>
          ))}
        </div>
        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={() => {
            const currentUsers = form.getValues("cloudProjectUsers") || [];
            form.setValue("cloudProjectUsers", [
              ...currentUsers,
              { userId: "", role: CloudProjectRole.Moderator },
            ]);
          }}
        >
          Add User
        </Button>

        <Button
          type="submit"
          className="w-full mt-4"
          disabled={form.formState.isSubmitting}
        >
          <IconDeviceFloppy />
          Save
        </Button>
      </form>
    </Form>
  );
}
