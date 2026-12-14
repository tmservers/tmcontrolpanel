import { getCategory } from "@/lib/guides/content";
import { SITE_NAME } from "@/lib/site";
import { getGuide, getGuideMetas } from "@/services/guides";
import { ImageResponse } from "next/og";

type Params = { params: Promise<{ category: string; slug: string }> };

// Plain route, not opengraph-image: dev pins file-based image URLs to localhost
export const dynamicParams = false;

export function generateStaticParams() {
  return getGuideMetas().map((g) => ({ category: g.category, slug: g.slug }));
}

export async function GET(_req: Request, { params }: Params) {
  const { category, slug } = await params;
  const guide = getGuide(category, slug);
  if (!guide) return new Response("Not found", { status: 404 });

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 72,
        background:
          "linear-gradient(135deg, #0b0b0f 0%, #111827 60%, #1e1b4b 100%)",
        color: "white",
      }}
    >
      <div style={{ display: "flex", fontSize: 30, color: "#a1a1aa" }}>
        {`${SITE_NAME} guides · ${getCategory(category)?.title ?? ""}`}
      </div>
      <div
        style={{
          display: "flex",
          fontSize: guide.title.length > 60 ? 60 : 72,
          fontWeight: 800,
          lineHeight: 1.1,
          letterSpacing: -1.5,
        }}
      >
        {guide.title}
      </div>
      <div
        style={{
          display: "flex",
          fontSize: 28,
          color: "#d4d4d8",
          lineHeight: 1.4,
        }}
      >
        {guide.description}
      </div>
    </div>,
    { width: 1200, height: 630 },
  );
}
