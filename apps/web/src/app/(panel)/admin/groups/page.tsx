import { PageHeader } from "@/components/shell/page-header";
import { PaginationTable } from "@/components/table/pagination-table";
import { hasPermission } from "@/lib/auth";
import { routePermissions, routes } from "@/routes";
import { redirect } from "next/navigation";
import { createActions } from "./actions";
import { createColumns } from "./columns";

export default async function AdminGroupsPage() {
  const canView = await hasPermission(routePermissions.admin.groups.view);
  if (!canView) {
    redirect(routes.dashboard);
  }

  const canCreate = await hasPermission(routePermissions.admin.groups.create);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Groups"
        description="Bundle servers together and choose which users can manage them."
      />
      <PaginationTable
        createColumns={createColumns}
        endpoint="/api/groups"
        actions={createActions}
        actionsAllowed={canCreate}
        filter
      />
    </div>
  );
}
