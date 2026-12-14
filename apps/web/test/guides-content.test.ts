import {
  extractHeadings,
  guideFrontmatterSchema,
  parseGuideSource,
  slugify,
} from "@/lib/guides/content";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { loadGuides } = await import("@/services/guides");

describe("guide frontmatter", () => {
  it("parses the flat YAML subset", () => {
    const { data, body } = parseGuideSource(
      [
        "---",
        "title: How to set up a server   # comment",
        'description: "Quoted: with a colon"',
        "order: 3",
        "experimental: true",
        "related: [a, 'b', c]",
        "---",
        "Body #1",
      ].join("\n"),
    );
    expect(data).toEqual({
      title: "How to set up a server",
      description: "Quoted: with a colon",
      order: 3,
      experimental: true,
      related: ["a", "b", "c"],
    });
    expect(body).toBe("Body #1");
  });

  it("rejects a file without frontmatter", () => {
    expect(() => parseGuideSource("# Title")).toThrow(/frontmatter/);
  });

  it("extracts h2 and h3 headings outside code blocks", () => {
    const headings = extractHeadings(
      "## First `step`\ntext\n```bash\n## not a heading\n```\n### Sub step\n#### too deep",
    );
    expect(headings).toEqual([
      { depth: 2, text: "First step", id: "first-step" },
      { depth: 3, text: "Sub step", id: "sub-step" },
    ]);
  });

  it("slugifies like GitHub", () => {
    expect(slugify("Ports: 2350 & 5000 (TCP/UDP)")).toBe(
      "ports-2350-5000-tcpudp",
    );
  });
});

describe("guide content", () => {
  it("every guide in the repository is valid", () => {
    // Throws with the file name on invalid frontmatter, duplicates or broken related slugs
    const guides = loadGuides();
    expect(guides.length).toBeGreaterThan(0);
    for (const g of guides) {
      expect(guideFrontmatterSchema.safeParse(g).success).toBe(true);
      // No H1 outside code blocks: the page renders the title
      const prose = g.body.replace(/^(```|~~~)[\s\S]*?^\1/gm, "");
      expect(prose, g.slug).not.toMatch(/^# /m);
    }
  });

  it("internal guide links point at existing guides", () => {
    const guides = loadGuides();
    const hrefs = new Set(guides.map((g) => g.href));
    const broken: string[] = [];
    for (const g of guides) {
      for (const [, href] of g.body.matchAll(/\]\((\/guides\/[^)#\s]+)/g)) {
        if (!hrefs.has(href)) broken.push(`${g.slug} -> ${href}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it("fails on a related slug that doesn't exist", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "guides-"));
    fs.mkdirSync(path.join(dir, "managing"));
    fs.writeFileSync(
      path.join(dir, "managing", "maps.md"),
      [
        "---",
        "title: Maps",
        "description: A description that is long enough to pass the schema checks here.",
        "category: managing",
        "order: 1",
        "updated: 2026-12-13",
        "related: [missing]",
        "---",
        "Body",
      ].join("\n"),
    );
    expect(() => loadGuides(dir)).toThrow(/unknown related guide missing/);
  });
});
