import { StatusView } from "@/components/status-page/status-view";
import { requestOrigin } from "@/lib/request-origin";
import { stripTmTags } from "@/lib/tmtags";
import { getPublicStatus } from "@/services/public-status";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const status = await getPublicStatus(slug);
  if (!status)
    return { title: "Status page not found", robots: { index: false } };

  const name = stripTmTags(status.name);
  const description = status.online
    ? [
        "Online",
        `${status.playerCount}${status.maxPlayers ? `/${status.maxPlayers}` : ""} players`,
        status.map ? stripTmTags(status.map.name) : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "Offline";

  // Own share tags; the root layout's are for the marketing site and its domain
  const title = `${name} · Server status`;
  const url = `/status/${slug}`;
  const image = {
    // Versioned so Discord and friends refetch instead of reusing a stale card
    url: `${url}/og-image?v=${Date.parse(status.updatedAt)}`,
    width: 1200,
    height: 630,
    alt: "Server status",
  };
  return {
    metadataBase: new URL(requestOrigin(await headers())),
    title,
    description,
    robots: { index: false },
    openGraph: { title, description, url, type: "website", images: [image] },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

export default async function StatusPage({ params }: Props) {
  const { slug } = await params;
  const status = await getPublicStatus(slug);
  if (!status) notFound();

  return <StatusView slug={slug} initialData={status} />;
}
