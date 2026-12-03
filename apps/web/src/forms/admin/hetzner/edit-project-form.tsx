"use client";
import { updateHetznerProject } from "@/actions/database/hetzner-projects";
import FormElement from "@/components/form/form-element";
import FormSkeleton from "@/components/skeletons/form";
import { Button } from "@/components/ui/button";
import { Form, FormLabel } from "@/components/ui/form";
import { IconButton } from "@/components/ui/hint";
import { useSearchUsers } from "@/hooks/use-search-users";
import { getErrorMessage, getList } from "@/lib/utils";
import type { HetznerProjectsWithUsers } from "@/services/database/hetzner-projects";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconDeviceFloppy, IconPlus, IconTrash } from "@tabler/icons-react";
import { HetznerProjectRole } from "@tmcontrolpanel/db";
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
  project: HetznerProjectsWithUsers;
  callback?: () => void;
}) {
  const { search, searchResults, searching, loading } = useSearchUsers({
    defaultUsers: project.hetznerProjectUsers.map((user) => user.userId),
  });

  const form = useForm<EditProjectSchemaType>({
    resolver: zodResolver(EditProjectSchema),
    defaultValues: {
      ...project,
      apiTokens: getList<string>(project.apiTokens),
      hetznerProjectUsers: project.hetznerProjectUsers.map((user) => ({
        userId: user.userId,
        role: user.role,
      })),
    },
  });

  async function onSubmit(values: EditProjectSchemaType) {
    try {
      const { error } = await updateHetznerProject(project.id, {
        ...values,
        apiTokens: getList<string>(values.apiTokens),
        hetznerProjectUsers: values.hetznerProjectUsers?.map((user) => ({
          userId: user.userId,
          role: user.role as HetznerProjectRole,
        })),
      });
      if (error) {
        throw new ServerError(error, "UpdateHetznerProjectError");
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
        <FormElement
          name="name"
          label="Project Name"
          placeholder="Enter project name"
          rootClassName="max-w-full"
          isRequired
        />

        {/* API Tokens */}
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

        {/* Users with roles */}
        <div className="flex flex-col gap-2">
          <FormLabel className="text-sm">Users</FormLabel>
          {form.watch("hetznerProjectUsers")?.map((_, index) => (
            <div key={index} className="flex gap-2">
              <div className="min-w-0 flex-1">
                <FormElement
                  name={`hetznerProjectUsers.${index}.userId`}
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
                name={`hetznerProjectUsers.${index}.role`}
                className="w-24 sm:w-30"
                placeholder="Select role"
                options={Object.values(HetznerProjectRole).map((role) => ({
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
                  const currentUsers = form.getValues("hetznerProjectUsers");
                  form.setValue(
                    "hetznerProjectUsers",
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
            const currentUsers = form.getValues("hetznerProjectUsers") || [];
            form.setValue("hetznerProjectUsers", [
              ...currentUsers,
              { userId: "", role: HetznerProjectRole.Moderator },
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
