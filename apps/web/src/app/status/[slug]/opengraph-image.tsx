import { stripTmTags } from "@/lib/tmtags";
import { formatTime } from "@/lib/utils";
import { getPublicStatus } from "@/services/public-status";
import { ImageResponse } from "next/og";

export const revalidate = 30;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Server status";

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const status = await getPublicStatus(slug);

  if (!status) {
    return new ImageResponse(
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0b0b0f",
          color: "#fff",
          fontSize: 56,
        }}
      >
        Status page not found
      </div>,
      size,
    );
  }

  const rows = status.leaderboard?.rows.slice(0, 3) ?? [];
  const kind = status.leaderboard?.kind;

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        padding: 64,
        background: "#0b0b0f",
        color: "#fff",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <div
          style={{
            width: 28,
            height: 28,
            borderRadius: 14,
            background: status.online ? "#22c55e" : "#ef4444",
          }}
        />
        <div style={{ fontSize: 60, fontWeight: 700 }}>
          {stripTmTags(status.name).slice(0, 40)}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          fontSize: 34,
          color: "#a1a1aa",
          marginTop: 24,
        }}
      >
        {status.online
          ? `Online · ${status.playerCount}${status.maxPlayers ? ` / ${status.maxPlayers}` : ""} players`
          : "Offline"}
      </div>
      {status.online && status.map && (
        <div style={{ display: "flex", fontSize: 44, marginTop: 32 }}>
          {stripTmTags(status.map.name).slice(0, 48)}
        </div>
      )}
      {status.online && rows.length > 0 && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 10,
            marginTop: 40,
          }}
        >
          {rows.map((row, i) => (
            <div key={i} style={{ display: "flex", fontSize: 36 }}>
              <div
                style={{ width: 70, color: "#a1a1aa" }}
              >{`${row.rank}.`}</div>
              <div style={{ flex: 1 }}>
                {stripTmTags(row.name).slice(0, 28)}
              </div>
              <div>
                {kind === "points"
                  ? `${row.points} pts`
                  : row.bestTime > 0
                    ? formatTime(row.bestTime)
                    : "-"}
              </div>
            </div>
          ))}
        </div>
      )}
      <div
        style={{
          display: "flex",
          marginTop: "auto",
          fontSize: 26,
          color: "#71717a",
        }}
      >
        TMControlPanel
      </div>
    </div>,
    size,
  );
}
