import { GuidesIndex } from "@/components/guides/guides-index";
import { groupByCategory } from "@/lib/guides/content";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { getGuideMetas } from "@/services/guides";
import type { Metadata } from "next";

const title = "Trackmania server guides";
const description =
  "Step-by-step guides to host, set up and manage Trackmania dedicated servers: hosting, maps, plugins, tournaments and self-hosting TMControlPanel.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/guides" },
  openGraph: { title, description, url: "/guides", type: "website" },
  twitter: { card: "summary_large_image", title, description },
};

export default function GuidesPage() {
  const guides = getGuideMetas();
  const groups = groupByCategory(guides);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: title,
    description,
    url: `${SITE_URL}/guides`,
    isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL },
    hasPart: guides.map((g) => ({
      "@type": "TechArticle",
      headline: g.title,
      url: `${SITE_URL}${g.href}`,
    })),
  };

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-12 sm:px-6 sm:py-16">
      <script
        type="application/ld+json"
        // "<" escaped so the JSON can't close the script tag
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <div className="flex max-w-3xl flex-col gap-4">
        <h1 className="font-heading text-4xl font-extrabold tracking-tight sm:text-5xl">
          Trackmania server guides
        </h1>
        <p className="text-lg text-muted-foreground">
          How to host, set up and run Trackmania dedicated servers, from your
          first server to a league on match days. Written for {SITE_NAME}, but
          most of it applies to any Trackmania server.
        </p>
      </div>
      <GuidesIndex groups={groups} />
    </main>
  );
}
