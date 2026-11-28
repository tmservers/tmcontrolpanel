import AdminMetrics from "@/components/metrics/admin-metrics";
import { hasPermission } from "@/lib/auth";
import { routePermissions, routes } from "@/routes";
import { redirect } from "next/navigation";

export default async function AdminMetricsPage() {
  if (!(await hasPermission(routePermissions.admin.metrics.view))) {
    redirect(routes.dashboard);
  }

  return <AdminMetrics />;
}
