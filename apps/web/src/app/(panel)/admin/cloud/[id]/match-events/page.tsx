import MatchEventsView from "@/components/cloud/match-events/match-events-view";
import { hasPermission } from "@/lib/auth";
import { routePermissions, routes } from "@/routes";
import { redirect } from "next/navigation";

export default async function MatchEventsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (!(await hasPermission(routePermissions.admin.cloud.servers.view, id))) {
    redirect(routes.dashboard);
  }

  return <MatchEventsView projectId={id} />;
}
