import { PageHeader } from "@/components/shell/page-header";
import { ServerWebhooks } from "@/components/webhooks/webhooks-panel";
import { hasPermission } from "@/lib/auth";
import { routePermissions, routes } from "@/routes";
import { redirect } from "next/navigation";

export default async function ServerWebhooksPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const canView = await hasPermission(routePermissions.servers.webhooks, id);
  if (!canView) {
    redirect(routes.dashboard);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Webhooks"
        description="Send server events to other services as HTTP requests."
      />
      <ServerWebhooks serverId={id} />
    </div>
  );
}
