import { DashboardView } from "@/components/custom-dashboard/dashboard-view";

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ dashboardId: string }>;
}) {
  const { dashboardId } = await params;
  return <DashboardView dashboardId={dashboardId} />;
}
