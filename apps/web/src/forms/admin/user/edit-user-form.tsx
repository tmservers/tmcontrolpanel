"use client";
import { updateUser } from "@/actions/database/users";
import FormElement from "@/components/form/form-element";
import FormSkeleton from "@/components/skeletons/form";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { Hint } from "@/components/ui/hint";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import { getRolesMinimal } from "@/lib/api-client/database";
import { queryKeys, unwrap } from "@/lib/api-client/query";
import { getErrorMessage, getList, permissions } from "@/lib/utils";
import { ServerError } from "@/types/responses";
import { zodResolver } from "@hookform/resolvers/zod";
import { IconClipboardPlus, IconDeviceFloppy } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Users } from "@tmcontrolpanel/db";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { EditUserSchema, EditUserSchemaType } from "./edit-user-schema";

export default function EditUserForm({
  user,
  callback,
}: {
  user: Users;
  callback?: () => void;
}) {
  const rolesQuery = useQuery({
    queryKey: queryKeys.rolesMinimal,
    queryFn: () => unwrap(getRolesMinimal(), "GetRolesMinimalError"),
  });
  const roles = rolesQuery.data ?? [];
  const loading = rolesQuery.isPending;
  const error = rolesQuery.error
    ? "Failed to get roles: " + getErrorMessage(rolesQuery.error)
    : null;
  useQueryErrorToast(rolesQuery.error, "Failed to fetch roles");

  const form = useForm<EditUserSchemaType>({
    resolver: zodResolver(EditUserSchema),
    defaultValues: {
      admin: user.admin,
      permissions: getList<string>(user.permissions),
    },
  });

  async function onSubmit(values: EditUserSchemaType) {
    try {
      const { error } = await updateUser(user.id, {
        admin: values.admin,
        permissions: getList<string>(values.permissions),
      });
      if (error) {
        throw new ServerError(error, "UpdateUserError");
      }
      toast.success("User successfully updated");
      if (callback) {
        callback();
      }
    } catch (error) {
      toast.error("Failed to update user", {
        description: getErrorMessage(error),
      });
    }
  }

  const isAdmin = form.watch("admin");
  const selectedRole = roles.find((role) => role.id === form.watch("role"));

  function applyRolePreset() {
    if (!selectedRole) return;
    const rolePermissions = getList<string>(selectedRole.permissions);
    form.setValue("permissions", rolePermissions, { shouldDirty: true });
    toast.success(
      `Applied ${rolePermissions.length} permission${rolePermissions.length === 1 ? "" : "s"} from ${selectedRole.name}`,
    );
  }

  if (loading) {
    return <FormSkeleton fields={3} />;
  }

  if (error) {
    return <span>{error}</span>;
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex flex-col gap-6"
      >
        <FormElement
          name={"admin"}
          label="Admin access"
          description="Admins have every permission, so the settings below are ignored."
          placeholder="Make this user an admin"
          rootClassName="max-w-none"
          type="checkbox"
        />

        <FormElement
          name={"permissions"}
          label="Permissions"
          description="Select the permissions to assign to the user."
          rootClassName="max-w-none"
          className="w-full"
          type="multi-select"
          max={2}
          isDisabled={isAdmin}
          options={permissions.map((perm) => ({
            label: perm,
            value: perm,
          }))}
        />

        <div className="flex items-end gap-2">
          <FormElement
            name={"role"}
            label="Role preset"
            description="Replace the permissions with those of a role."
            placeholder="Select a role"
            rootClassName="max-w-none flex-1 min-w-0"
            className="w-full"
            type="select"
            isDisabled={isAdmin}
            options={roles.map((role) => ({
              label: role.name,
              value: role.id,
            }))}
          />

          <Hint
            label={
              isAdmin
                ? "Admins always have all permissions"
                : !selectedRole
                  ? "Select a role first"
                  : undefined
            }
            wrap
          >
            <Button
              type="button"
              variant="outline"
              disabled={isAdmin || !selectedRole}
              onClick={applyRolePreset}
            >
              <IconClipboardPlus />
              Apply
            </Button>
          </Hint>
        </div>

        <Button
          type="submit"
          className="w-full"
          disabled={form.formState.isSubmitting}
        >
          <IconDeviceFloppy />
          Save
        </Button>
      </form>
    </Form>
  );
}
