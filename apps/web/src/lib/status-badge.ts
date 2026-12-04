import type { PublicStatus } from "@tmcontrolpanel/shared";
import { stripTmTags } from "tmtags";

const escapeXml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

export function renderStatusBadge(status: PublicStatus | null): string {
  const label = "trackmania";
  const value = status
    ? status.online
      ? `online · ${status.playerCount}${status.maxPlayers === null ? "" : `/${status.maxPlayers}`}`
      : "offline"
    : "not found";
  const color = status?.online ? "#3fb950" : "#6e7681";
  const labelWidth = Math.ceil(label.length * 6.5 + 10);
  const valueWidth = Math.ceil(value.length * 6.5 + 10);
  const width = labelWidth + valueWidth;
  const title = status
    ? `${stripTmTags(status.name)}: ${value}`
    : `Trackmania: ${value}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${escapeXml(title)}"><title>${escapeXml(title)}</title><linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient><clipPath id="r"><rect width="${width}" height="20" rx="3" fill="#fff"/></clipPath><g clip-path="url(#r)"><path fill="#555" d="M0 0h${labelWidth}v20H0z"/><path fill="${color}" d="M${labelWidth} 0h${valueWidth}v20H${labelWidth}z"/><path fill="url(#s)" d="M0 0h${width}v20H0z"/></g><g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,sans-serif" font-size="11"><text x="${labelWidth / 2}" y="15" fill="#010101" fill-opacity=".3">${escapeXml(label)}</text><text x="${labelWidth / 2}" y="14">${escapeXml(label)}</text><text x="${labelWidth + valueWidth / 2}" y="15" fill="#010101" fill-opacity=".3">${escapeXml(value)}</text><text x="${labelWidth + valueWidth / 2}" y="14">${escapeXml(value)}</text></g></svg>`;
}
