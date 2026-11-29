import { PageHeader } from "@/components/shell/page-header";
import { PaginationTable } from "@/components/table/pagination-table";
import { hasPermission } from "@/lib/auth";
import { routePermissions, routes } from "@/routes";
import { redirect } from "next/navigation";
import { createColumns } from "./columns";

export default async function AdminUsersPage() {
  const canView = await hasPermission(routePermissions.admin.users.view);
  if (!canView) {
    redirect(routes.dashboard);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Users"
        description="Everyone who has signed in to the panel, with their admin status and permissions."
      />
      <PaginationTable
        createColumns={createColumns}
        endpoint="/api/users"
        filter
      />
    </div>
  );
}
