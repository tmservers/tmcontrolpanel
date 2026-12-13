import "server-only";

import {
  extractHeadings,
  GUIDE_CATEGORIES,
  guideFrontmatterSchema,
  guideHref,
  parseGuideSource,
  type Guide,
  type GuideMeta,
} from "@/lib/guides/content";
import fs from "node:fs";
import path from "node:path";
import { cache } from "react";

export const GUIDES_DIR = path.join(process.cwd(), "content", "guides");

// Reads and validates every guide once per process; throws on a broken file so builds fail
export const loadGuides = cache((dir: string = GUIDES_DIR): Guide[] => {
  const guides: Guide[] = [];
  const seen = new Set<string>();

  for (const { id } of GUIDE_CATEGORIES) {
    const folder = path.join(dir, id);
    if (!fs.existsSync(folder)) continue;

    for (const file of fs.readdirSync(folder).sort()) {
      if (!file.endsWith(".md")) continue;
      const slug = file.slice(0, -3);
      const where = `${id}/${file}`;
      const { data, body } = parseGuideSource(
        fs.readFileSync(path.join(folder, file), "utf8"),
      );
      const parsed = guideFrontmatterSchema.safeParse(data);
      if (!parsed.success) {
        throw new Error(`Invalid guide ${where}: ${parsed.error.message}`);
      }
      if (parsed.data.category !== id) {
        throw new Error(`Guide ${where} has category ${parsed.data.category}`);
      }
      if (seen.has(slug)) throw new Error(`Duplicate guide slug ${slug}`);
      seen.add(slug);

      guides.push({
        ...parsed.data,
        slug,
        href: guideHref(id, slug),
        body,
        headings: extractHeadings(body),
      });
    }
  }

  for (const g of guides) {
    for (const r of g.related ?? []) {
      if (!seen.has(r)) {
        throw new Error(`Guide ${g.slug} links unknown related guide ${r}`);
      }
    }
  }

  const categoryOrder = GUIDE_CATEGORIES.map((c) => c.id as string);
  return guides.sort(
    (a, b) =>
      categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category) ||
      a.order - b.order ||
      a.title.localeCompare(b.title),
  );
});

export function toMeta({
  body: _body,
  headings: _h,
  ...meta
}: Guide): GuideMeta {
  return meta;
}

export function getGuideMetas(): GuideMeta[] {
  return loadGuides().map(toMeta);
}

export function getGuide(category: string, slug: string): Guide | undefined {
  return loadGuides().find((g) => g.category === category && g.slug === slug);
}
