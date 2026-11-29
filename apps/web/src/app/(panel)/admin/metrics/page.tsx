import AdminMetrics from "@/components/metrics/admin-metrics";
import { PageHeader } from "@/components/shell/page-header";
import { hasPermission } from "@/lib/auth";
import { routePermissions, routes } from "@/routes";
import { redirect } from "next/navigation";

export default async function AdminMetricsPage() {
  if (!(await hasPermission(routePermissions.admin.metrics.view))) {
    redirect(routes.dashboard);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Metrics"
        description="Health of the GBX service: workers, server leases and recorded events."
      />
      <AdminMetrics />
    </div>
  );
}
