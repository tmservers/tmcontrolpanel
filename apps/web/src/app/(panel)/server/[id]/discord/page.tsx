import { ServerDiscord } from "@/components/discord/discord-panel";
import { PageHeader } from "@/components/shell/page-header";
import { hasPermission } from "@/lib/auth";
import config from "@/lib/config";
import { routePermissions, routes } from "@/routes";
import { redirect } from "next/navigation";

export default async function ServerDiscordPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const canView = await hasPermission(routePermissions.servers.discord, id);
  if (!canView || !config.DISCORD_BOT.URL) {
    redirect(routes.dashboard);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Discord"
        description="Discord servers that use the bot on this server, and the webhooks it manages."
      />
      <ServerDiscord serverId={id} />
    </div>
  );
}
