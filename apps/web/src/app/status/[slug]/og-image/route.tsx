import { stripTmTags } from "@/lib/tmtags";
import { formatTime } from "@/lib/utils";
import { getPublicStatus } from "@/services/public-status";
import type { PublicStatus } from "@tmcontrolpanel/shared";
import { ImageResponse } from "next/og";

export const revalidate = 30;

// Plain route, not opengraph-image: dev pins file-based image URLs to localhost
const size = { width: 1200, height: 630 };
const MUTED = "#a1a1aa";
const FAINT = "#71717a";
const MAX_THUMBNAIL_BYTES = 2_000_000;
const BG = "#0b0b0f";
// Text column on the left; the map art fills the right and fades in behind it
const COLUMN_WIDTH = 760;
const ART_WIDTH = 900;

// Long eased fade, skewed so it stays near-solid until the text column ends
function fadeStop(i: number): string {
  const t = i / 12;
  const e = t ** 1.4;
  const alpha = 1 - 0.95 * e * e * (3 - 2 * e);
  return `rgba(11,11,15,${alpha.toFixed(3)}) ${(54 + 46 * t).toFixed(1)}%`;
}
const FADE = `linear-gradient(to right, ${BG} 0%, ${Array.from({ length: 13 }, (_, i) => fadeStop(i)).join(", ")})`;

// Inline the map thumbnail so a slow or broken image host can't fail the whole card
async function loadThumbnail(url: string | null): Promise<string | null> {
  if (!url?.startsWith("https://")) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.byteLength > MAX_THUMBNAIL_BYTES) return null;
    // Sniff the format: Ubisoft's CDN serves thumbnails as application/octet-stream
    const type =
      bytes[0] === 0xff && bytes[1] === 0xd8
        ? "image/jpeg"
        : bytes.subarray(1, 4).toString() === "PNG"
          ? "image/png"
          : null;
    return type ? `data:${type};base64,${bytes.toString("base64")}` : null;
  } catch {
    return null;
  }
}

const clean = (text: string, max: number) => stripTmTags(text).slice(0, max);

type Row = { left: string; name: string; right: string };

// Live leaderboard while times are in, otherwise server records; only public sections are set
function pickTable(
  status: PublicStatus,
): { title: string; rows: Row[] } | null {
  const board = status.leaderboard;
  if (status.online && board && board.rows.length > 0) {
    return {
      title: board.isWarmUp ? "Warm-up" : "Live leaderboard",
      rows: board.rows.slice(0, 3).map((row) => ({
        left: `${row.rank}.`,
        name: clean(row.name, 26),
        right:
          board.kind === "points"
            ? `${row.points} pts`
            : row.bestTime > 0
              ? formatTime(row.bestTime)
              : "-",
      })),
    };
  }
  // Shown even when empty, so the card says there is no record yet
  if (status.records) {
    return {
      title: "Server records",
      rows: status.records.slice(0, 3).map((row) => ({
        left: `${row.rank}.`,
        name: clean(row.name, 26),
        right: formatTime(row.time),
      })),
    };
  }
  return null;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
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
          background: BG,
          color: "#fff",
          fontSize: 56,
        }}
      >
        Status page not found
      </div>,
      size,
    );
  }

  const map = status.online ? status.map : null;
  const thumbnail = await loadThumbnail(map?.thumbnailUrl ?? null);
  const table = pickTable(status);
  const teams = status.online ? status.leaderboard?.teams : null;
  const players = status.online
    ? `${status.playerCount}${status.maxPlayers ? ` / ${status.maxPlayers}` : ""} players`
    : null;

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        background: BG,
        color: "#fff",
      }}
    >
      {thumbnail && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumbnail}
          width={ART_WIDTH}
          height={size.height}
          style={{ position: "absolute", top: 0, right: 0, objectFit: "cover" }}
          alt=""
        />
      )}
      {/* Solid behind the text column, fading into the map art on the right */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: size.width,
          height: size.height,
          display: "flex",
          background: FADE,
        }}
      />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          width: COLUMN_WIDTH,
          padding: 56,
          position: "relative",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div
              style={{
                width: 24,
                height: 24,
                borderRadius: 12,
                background: status.online ? "#22c55e" : "#ef4444",
              }}
            />
            <div style={{ fontSize: 56 }}>{clean(status.name, 32)}</div>
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 30,
              color: MUTED,
              marginTop: 14,
            }}
          >
            {[
              status.online ? "Online" : "Offline",
              players,
              status.online && status.mode,
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
          {teams && teams.length > 0 && (
            <div style={{ display: "flex", fontSize: 30, marginTop: 10 }}>
              {teams
                .map((team) => `${clean(team.name, 16)} ${team.points}`)
                .join("  –  ")}
            </div>
          )}
          {map && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                marginTop: 28,
              }}
            >
              <div style={{ display: "flex", fontSize: 42 }}>
                {clean(map.name, 36)}
              </div>
              <div
                style={{
                  display: "flex",
                  fontSize: 26,
                  color: MUTED,
                  marginTop: 6,
                }}
              >
                {[
                  map.author ? `by ${clean(map.author, 24)}` : null,
                  map.authorTime ? `AT ${formatTime(map.authorTime)}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
          )}
        </div>
        {table && (
          <div
            style={{ display: "flex", flexDirection: "column", marginTop: 28 }}
          >
            <div
              style={{
                display: "flex",
                fontSize: 22,
                color: FAINT,
                textTransform: "uppercase",
                letterSpacing: 2,
                marginBottom: 8,
              }}
            >
              {table.title}
            </div>
            {table.rows.length === 0 && (
              <div style={{ display: "flex", fontSize: 28, color: MUTED }}>
                No records on this map yet
              </div>
            )}
            {table.rows.map((row, i) => (
              <div
                key={i}
                style={{ display: "flex", fontSize: 30, marginTop: 4 }}
              >
                {row.left && (
                  <div style={{ display: "flex", width: 56, color: MUTED }}>
                    {row.left}
                  </div>
                )}
                <div
                  style={{
                    display: "block",
                    flex: 1,
                    minWidth: 0,
                    overflow: "hidden",
                    whiteSpace: "nowrap",
                    textOverflow: "ellipsis",
                    paddingRight: 24,
                  }}
                >
                  {row.name}
                </div>
                <div style={{ display: "flex", flexShrink: 0, color: MUTED }}>
                  {row.right}
                </div>
              </div>
            ))}
          </div>
        )}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            marginTop: "auto",
            fontSize: 22,
            color: FAINT,
          }}
        >
          <div>TMControlPanel</div>
          <div>{`Updated ${new Date(status.updatedAt).toISOString().slice(11, 16)} UTC`}</div>
        </div>
      </div>
    </div>,
    size,
  );
}
