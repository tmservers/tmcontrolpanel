import { Badge } from "@/components/ui/badge";
import type { MetricsSummary } from "@/lib/metrics-summary";
import { formatCount, formatSize } from "./format";
import StatCard from "./stat-card";

const Detail = ({ children }: { children: React.ReactNode }) => (
  <p className="text-xs text-muted-foreground">{children}</p>
);

export function MetricsTotals({ summary }: { summary: MetricsSummary }) {
  const { totals, plugins } = summary;
  const pluginErrors = plugins.reduce(
    (total, p) => total + p.errors + p.timeouts + p.faults,
    0,
  );

  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
      <StatCard
        title="Servers connected / managed"
        value={`${formatCount(totals.serversConnected)} / ${formatCount(totals.serversManaged)}`}
      >
        <Detail>
          {formatCount(totals.connects)} connects,{" "}
          {formatCount(totals.disconnects)} disconnects
        </Detail>
      </StatCard>
      <StatCard
        title="Connection errors"
        value={formatCount(totals.connectionErrors)}
      />
      <StatCard
        title="Reconnect attempts"
        value={formatCount(totals.reconnectAttempts)}
      />
      <StatCard title="Leases owned" value={formatCount(totals.leasesOwned)}>
        <Detail>{formatCount(totals.leasesAcquired)} acquired</Detail>
      </StatCard>
      <StatCard title="Workers live" value={formatCount(totals.workersLive)}>
        {totals.workersDown > 0 && (
          <Badge variant="destructive">{totals.workersDown} down</Badge>
        )}
      </StatCard>
      <StatCard title="HTTP requests" value={formatCount(totals.httpRequests)}>
        <Detail>{formatCount(totals.httpServerErrors)} 5xx</Detail>
      </StatCard>
      <StatCard
        title="WebSocket connections"
        value={formatCount(totals.wsConnections)}
      >
        <Detail>{formatCount(totals.wsMessagesSent)} messages sent</Detail>
      </StatCard>
      <StatCard title="Plugin errors" value={formatCount(pluginErrors)}>
        <Detail>Errors, timeouts and faults</Detail>
      </StatCard>
    </div>
  );
}

export function EventArchive({
  archive,
}: {
  archive: NonNullable<MetricsSummary["archive"]>;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold">Event archive</h2>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard title="Spool size" value={formatSize(archive.spoolBytes)} />
        <StatCard title="Events" value={formatCount(archive.events)} />
        <StatCard
          title="Dropped events"
          value={
            <span
              className={
                archive.droppedEvents > 0 ? "text-destructive" : undefined
              }
            >
              {formatCount(archive.droppedEvents)}
            </span>
          }
        />
        <StatCard title="Uploaded" value={formatSize(archive.uploadedBytes)} />
      </div>
    </section>
  );
}

export function LeaseLosses({
  losses,
}: {
  losses: MetricsSummary["totals"]["leasesLost"];
}) {
  const entries = Object.entries(losses).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold">Lease losses by reason</h2>
      <div className="flex flex-wrap gap-2">
        {entries.map(([reason, count]) => (
          <Badge key={reason} variant="outline">
            {reason}: {formatCount(count)}
          </Badge>
        ))}
      </div>
    </section>
  );
}
