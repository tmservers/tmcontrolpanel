import { EmbedView } from "@/components/status-page/embed-view";
import { getPublicStatus } from "@/services/public-status";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = { robots: { index: false } };

export default async function EmbedPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const status = await getPublicStatus(slug);
  if (!status) notFound();

  return <EmbedView slug={slug} initialData={status} />;
}
