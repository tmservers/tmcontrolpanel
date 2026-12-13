import { GuideMarkdown } from "@/components/guides/guide-markdown";
import { GuideToc, GuideTocCollapsible } from "@/components/guides/guide-toc";
import { GuidesSidebar } from "@/components/guides/guides-nav";
import { Badge } from "@/components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { getCategory, groupByCategory } from "@/lib/guides/content";
import { GITHUB_URL, SITE_NAME, SITE_URL } from "@/lib/site";
import { cn } from "@/lib/utils";
import { routes } from "@/routes";
import { getGuide, getGuideMetas } from "@/services/guides";
import {
  IconArrowLeft,
  IconArrowRight,
  IconBrandGithub,
} from "@tabler/icons-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

type Props = { params: Promise<{ category: string; slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return getGuideMetas().map((g) => ({ category: g.category, slug: g.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category, slug } = await params;
  const guide = getGuide(category, slug);
  if (!guide) return { title: "Guide not found", robots: { index: false } };

  const { title, description, href, keywords, updated } = guide;
  return {
    title,
    description,
    keywords,
    alternates: { canonical: href },
    openGraph: {
      title,
      description,
      url: href,
      type: "article",
      modifiedTime: updated,
      siteName: SITE_NAME,
      images: [{ url: `${href}/og-image`, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`${href}/og-image`],
    },
  };
}

const dateFormat = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export default async function GuidePage({ params }: Props) {
  const { category: categoryId, slug } = await params;
  const guide = getGuide(categoryId, slug);
  const category = getCategory(categoryId);
  if (!guide || !category) notFound();

  const all = getGuideMetas();
  const index = all.findIndex((g) => g.slug === guide.slug);
  const prev = all[index - 1];
  const next = all[index + 1];
  const related = (guide.related ?? [])
    .map((r) => all.find((g) => g.slug === r))
    .filter((g) => g !== undefined);

  const url = `${SITE_URL}${guide.href}`;
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "TechArticle",
      headline: guide.title,
      description: guide.description,
      url,
      dateModified: guide.updated,
      image: `${SITE_URL}${guide.href}/og-image`,
      keywords: guide.keywords?.join(", "),
      articleSection: category.title,
      author: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
      publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { name: "Guides", item: `${SITE_URL}/guides` },
        { name: category.title, item: `${SITE_URL}/guides#${category.id}` },
        { name: guide.title, item: url },
      ].map((crumb, i) => ({ "@type": "ListItem", position: i + 1, ...crumb })),
    },
  ];

  return (
    <div className="mx-auto flex max-w-7xl gap-10 px-4 sm:px-6">
      <script
        type="application/ld+json"
        // "<" escaped so the JSON can't close the script tag
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <GuidesSidebar groups={groupByCategory(all)} />

      <main className="min-w-0 flex-1 py-8 sm:py-10">
        <article className="mx-auto max-w-3xl">
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink asChild>
                  <Link href={routes.guides}>Guides</Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbLink asChild>
                  <Link href={`${routes.guides}#${category.id}`}>
                    {category.title}
                  </Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator className="max-sm:hidden" />
              <BreadcrumbItem className="max-sm:hidden">
                <BreadcrumbPage className="line-clamp-1">
                  {guide.title}
                </BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>

          <header className="mt-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{category.title}</Badge>
              {guide.experimental && (
                <Badge variant="outline">Experimental</Badge>
              )}
            </div>
            <h1 className="font-heading text-3xl font-extrabold tracking-tight sm:text-4xl">
              {guide.title}
            </h1>
            <p className="text-lg text-muted-foreground">{guide.description}</p>
            <p className="text-sm text-muted-foreground">
              Last updated{" "}
              <time dateTime={guide.updated}>
                {dateFormat.format(new Date(guide.updated))}
              </time>
            </p>
          </header>

          <GuideTocCollapsible headings={guide.headings} />
          <Separator className="my-8" />

          <GuideMarkdown>{guide.body}</GuideMarkdown>

          {related.length > 0 && (
            <section aria-labelledby="next-steps" className="mt-14">
              <h2
                id="next-steps"
                className="font-heading text-xl font-bold tracking-tight"
              >
                Next steps
              </h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {related.map((g) => (
                  <Link key={g.slug} href={g.href} className="group">
                    <Card className="h-full py-(--card-spacing) transition-colors group-hover:ring-primary/50 group-hover:bg-muted/40">
                      <CardHeader>
                        <CardTitle className="font-heading text-base">
                          {g.title}
                        </CardTitle>
                        <CardDescription className="line-clamp-2">
                          {g.description}
                        </CardDescription>
                      </CardHeader>
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <Separator className="my-10" />

          <nav
            aria-label="Previous and next guide"
            className="flex flex-col gap-3 sm:flex-row sm:justify-between"
          >
            {prev ? (
              <Link
                href={prev.href}
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "h-auto max-w-full justify-start py-2 whitespace-normal",
                )}
              >
                <IconArrowLeft />
                <span className="flex flex-col items-start text-left">
                  <span className="text-muted-foreground">Previous</span>
                  {prev.title}
                </span>
              </Link>
            ) : (
              <span />
            )}
            {next && (
              <Link
                href={next.href}
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "h-auto max-w-full justify-end py-2 whitespace-normal",
                )}
              >
                <span className="flex flex-col items-end text-right">
                  <span className="text-muted-foreground">Next</span>
                  {next.title}
                </span>
                <IconArrowRight />
              </Link>
            )}
          </nav>

          <a
            href={`${GITHUB_URL}/edit/master/apps/web/content/guides/${guide.category}/${guide.slug}.md`}
            target="_blank"
            rel="noreferrer"
            className="mt-8 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <IconBrandGithub className="size-4" />
            Edit this guide on GitHub
          </a>
        </article>
      </main>

      <GuideToc headings={guide.headings} />
    </div>
  );
}
