// Origin the caller used, honouring proxy headers, so self-hosted panels link to themselves
export function requestOrigin(headers: Headers, fallbackUrl?: string): string {
  const first = (value: string | null) => value?.split(",")[0].trim();
  const fallback = fallbackUrl ? new URL(fallbackUrl) : undefined;
  const host =
    first(headers.get("x-forwarded-host")) ??
    first(headers.get("host")) ??
    fallback?.host ??
    "localhost:3000";
  const proto =
    first(headers.get("x-forwarded-proto")) ??
    fallback?.protocol.slice(0, -1) ??
    (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
