import { SITE_URL } from "@/lib/site";
import { getGuideMetas } from "@/services/guides";
import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const guides = getGuideMetas();
  const latest = guides
    .map((g) => g.updated)
    .sort()
    .at(-1);

  return [
    {
      url: `${SITE_URL}/`,
      changeFrequency: "monthly",
      priority: 1,
    },
    {
      url: `${SITE_URL}/guides`,
      lastModified: latest,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    ...guides.map((g) => ({
      url: `${SITE_URL}${g.href}`,
      lastModified: g.updated,
      changeFrequency: "monthly" as const,
      priority: g.category === "getting-started" ? 0.8 : 0.6,
    })),
    {
      url: `${SITE_URL}/privacy`,
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];
}
