import LiveDashboard from "@/components/live/live-dashboard";
import ServerUnavailable from "@/components/servers/server-unavailable";
import { PageHeader } from "@/components/shell/page-header";
import { getChatHistory, getServerPlayerInfo } from "@/services/gbx/advanced";

export default async function LivePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [{ data: serverPlayerInfo, error }, { data: chatHistory }] =
    await Promise.all([getServerPlayerInfo(id), getChatHistory(id)]);
  if (error) {
    return <ServerUnavailable error={error} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Live"
        description="Follow the current match as it happens: rankings, players and chat."
      />
      <LiveDashboard
        serverId={id}
        serverPlayerInfo={serverPlayerInfo}
        chatHistory={(chatHistory ?? []).reverse()}
      />
    </div>
  );
}
