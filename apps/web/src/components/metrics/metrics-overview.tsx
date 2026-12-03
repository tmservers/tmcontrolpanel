import { Badge } from "@/components/ui/badge";
import { Hint } from "@/components/ui/hint";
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
        hint="Servers with a live game connection out of all servers managed by the panel."
        value={`${formatCount(totals.serversConnected)} / ${formatCount(totals.serversManaged)}`}
      >
        <Detail>
          {formatCount(totals.connects)} connects,{" "}
          {formatCount(totals.disconnects)} disconnects
        </Detail>
      </StatCard>
      <StatCard
        title="Connection errors"
        hint="Failed attempts to connect to a dedicated server."
        value={formatCount(totals.connectionErrors)}
      />
      <StatCard
        title="Reconnect attempts"
        hint="Times a lost server connection was retried."
        value={formatCount(totals.reconnectAttempts)}
      />
      <StatCard
        title="Leases owned"
        hint="Servers whose connection is currently held by a worker. Only one worker holds each server."
        value={formatCount(totals.leasesOwned)}
      >
        <Detail>{formatCount(totals.leasesAcquired)} acquired</Detail>
      </StatCard>
      <StatCard
        title="Workers live"
        hint="GBX workers that are currently reporting in."
        value={formatCount(totals.workersLive)}
      >
        {totals.workersDown > 0 && (
          <Hint label="Workers that stopped reporting metrics" wrap>
            <Badge variant="destructive">{totals.workersDown} down</Badge>
          </Hint>
        )}
      </StatCard>
      <StatCard
        title="HTTP requests"
        hint="Requests handled by the GBX service. 5xx are server-side errors."
        value={formatCount(totals.httpRequests)}
      >
        <Detail>{formatCount(totals.httpServerErrors)} 5xx</Detail>
      </StatCard>
      <StatCard
        title="WebSocket connections"
        hint="Browser connections to the GBX service for live updates."
        value={formatCount(totals.wsConnections)}
      >
        <Detail>{formatCount(totals.wsMessagesSent)} messages sent</Detail>
      </StatCard>
      <StatCard
        title="Plugin errors"
        hint="Plugin runs that failed, timed out or crashed the sandbox."
        value={formatCount(pluginErrors)}
      >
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
        <StatCard
          title="Spool size"
          hint="Event spool on disk waiting to be uploaded, summed across nodes."
          value={formatSize(archive.spoolBytes)}
        />
        <StatCard
          title="Events"
          hint="Events written to the archive spool."
          value={formatCount(archive.events)}
        />
        <StatCard
          title="Dropped events"
          hint="Events dropped because the spool was full or unwritable."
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
        <StatCard
          title="Uploaded"
          hint="Compressed bytes uploaded to the archive bucket."
          value={formatSize(archive.uploadedBytes)}
        />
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
          <Hint
            key={reason}
            label="Times a server lease was lost for this reason"
            wrap
          >
            <Badge variant="outline">
              {reason}: {formatCount(count)}
            </Badge>
          </Hint>
        ))}
      </div>
    </section>
  );
}
