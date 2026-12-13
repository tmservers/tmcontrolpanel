import { SITE_URL } from "@/lib/site";
import type { MetadataRoute } from "next";

// Only the landing, guides and privacy pages are public, the panel itself sits behind sign in
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/login", "/guides", "/privacy"],
      disallow: ["/api/", "/admin/", "/server/"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
