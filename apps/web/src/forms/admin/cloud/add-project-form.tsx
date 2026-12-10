"use client";
import { createCloudProject } from "@/actions/database/cloud-projects";
import FormElement from "@/components/form/form-element";
import FormSkeleton from "@/components/skeletons/form";
import { Button } from "@/components/ui/button";
import { Form, FormLabel } from "@/components/ui/form";
import { IconButton } from "@/components/ui/hint";
import { useSearchUsers } from "@/hooks/use-search-users";
import {
  isAwsProvider,
  PROJECT_PROVIDERS,
  PROVIDER_LABELS,
  regionsFor,
} from "@/lib/cloud/types";
import { getErrorMessage, getList } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconPlus, IconTrash } from "@tabler/icons-react";
import { CloudProjectRole } from "@tmcontrolpanel/db";
import { useSession } from "next-auth/react";
import { useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import { AddProjectSchema, AddProjectSchemaType } from "./add-project-schema";

export default function AddProjectForm({
  callback,
}: {
  callback?: () => void;
}) {
  const { data: session } = useSession();

  const { search, searchResults, searching, loading } = useSearchUsers({
    defaultUsers: session ? [session.user.id] : [],
  });

  const form = useForm<AddProjectSchemaType>({
    resolver: zodResolver(AddProjectSchema),
    defaultValues: {
      provider: "hetzner",
      region: "",
      cloudProjectUsers: [
        { userId: session?.user.id, role: CloudProjectRole.Admin },
      ],
    },
  });

  const { control } = form;
  const provider = form.watch("provider");
  const {
    fields: userFields,
    append,
    remove,
  } = useFieldArray({
    control,
    name: "cloudProjectUsers",
  });

  async function onSubmit(values: AddProjectSchemaType) {
    try {
      const { error } = await createCloudProject({
        name: values.name,
        provider: values.provider,
        ...(isAwsProvider(values.provider)
          ? {
              region: values.region,
              awsCredentials: {
                accessKeyId: values.accessKeyId ?? "",
                secretAccessKey: values.secretAccessKey ?? "",
              },
            }
          : values.provider === "hetzner"
            ? { apiTokens: getList<string>(values.apiTokens) }
            : {}),
        cloudProjectUsers:
          values.cloudProjectUsers?.map((user) => ({
            userId: user.userId,
            role: user.role as CloudProjectRole,
          })) || [],
      });
      if (error) {
        throw new ServerError(error, "CreateCloudProjectError");
      }
      toast.success("Project successfully created");
      if (callback) {
        callback();
      }
    } catch (error) {
      toast.error("Failed to create project", {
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
        <FormElement
          name="provider"
          label="Provider"
          type="select"
          options={PROJECT_PROVIDERS.map((value) => ({
            label: PROVIDER_LABELS[value],
            value,
          }))}
          rootClassName="max-w-full"
          isRequired
        />

        <FormElement
          name="name"
          label="Project Name"
          placeholder="Enter project name"
          rootClassName="max-w-full"
          isRequired
        />

        {provider === "custom" ? (
          <p className="text-xs text-muted-foreground">
            No cloud credentials needed. Register your machines on the project
            page.
          </p>
        ) : isAwsProvider(provider) ? (
          <>
            <FormElement
              name="region"
              label="Region"
              placeholder="Select region"
              type="select"
              options={regionsFor(provider).map((region) => ({
                label: region.label,
                value: region.id,
              }))}
              rootClassName="max-w-full"
              isRequired
            />
            <FormElement
              name="accessKeyId"
              label="Access key ID"
              placeholder="AKIA..."
              autoComplete="off"
              rootClassName="max-w-full"
              isRequired
            />
            <FormElement
              name="secretAccessKey"
              label="Secret access key"
              placeholder="Enter secret access key"
              type="password"
              autoComplete="off"
              rootClassName="max-w-full"
              isRequired
            />
            <p className="text-xs text-muted-foreground">
              Use the access key of an IAM user that is limited to{" "}
              {provider === "ec2" ? "EC2" : "Lightsail"}.
            </p>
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
          {userFields.map((field, index) => (
            <div key={field.id} className="flex gap-2">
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
                size={"icon"}
                onClick={() => remove(index)}
              >
                <IconTrash />
              </IconButton>
            </div>
          ))}

          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() =>
              append({ userId: "", role: CloudProjectRole.Moderator })
            }
          >
            <IconPlus />
            Add User
          </Button>
        </div>

        <Button
          type="submit"
          className="w-full mt-4"
          disabled={form.formState.isSubmitting}
        >
          <IconPlus />
          Add Project
        </Button>
      </form>
    </Form>
  );
}
