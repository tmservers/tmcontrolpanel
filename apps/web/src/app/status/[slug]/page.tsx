import { StatusView } from "@/components/status-page/status-view";
import { stripTmTags } from "@/lib/tmtags";
import { getPublicStatus } from "@/services/public-status";
import type { Metadata } from "next";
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

  return {
    title: `${name} · Server status`,
    description,
    robots: { index: false },
  };
}

export default async function StatusPage({ params }: Props) {
  const { slug } = await params;
  const status = await getPublicStatus(slug);
  if (!status) notFound();

  return <StatusView slug={slug} initialData={status} />;
}
