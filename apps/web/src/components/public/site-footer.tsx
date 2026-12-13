import { BrandMark } from "@/components/brand-mark";
import { DISCORD_URL, GITHUB_URL, SITE_NAME } from "@/lib/site";
import { routes } from "@/routes";
import { getGuideMetas } from "@/services/guides";
import { IconBrandDiscord, IconBrandGithub } from "@tabler/icons-react";
import Link from "next/link";

const linkClass = "hover:text-foreground";

// Shared footer of the public pages: landing, guides and privacy
export function SiteFooter() {
  const startGuides = getGuideMetas()
    .filter((g) => g.category === "getting-started")
    .slice(0, 5);

  return (
    <footer className="border-t">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 text-sm text-muted-foreground sm:grid-cols-2 sm:px-6 lg:grid-cols-[2fr_1fr_1fr]">
        <div className="flex flex-col gap-3">
          <Link href="/" className="flex items-center gap-2 text-foreground">
            <BrandMark className="size-7 shrink-0" />
            <span className="font-bold">{SITE_NAME}</span>
          </Link>
          <p className="max-w-sm">
            Open-source panel to host and manage Trackmania dedicated servers.
            MIT licensed · Not affiliated with Ubisoft Nadeo.
          </p>
        </div>

        <nav aria-label="Guides" className="flex flex-col gap-2">
          <Link
            href={routes.guides}
            className="font-medium text-foreground hover:underline"
          >
            Guides
          </Link>
          {startGuides.map((g) => (
            <Link key={g.slug} href={g.href} className={linkClass}>
              {g.title}
            </Link>
          ))}
        </nav>

        <nav aria-label="Project" className="flex flex-col gap-2">
          <span className="font-medium text-foreground">Project</span>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
            className={`flex items-center gap-1.5 ${linkClass}`}
          >
            <IconBrandGithub className="size-4" />
            GitHub
          </a>
          <a
            href={DISCORD_URL}
            target="_blank"
            rel="noreferrer"
            className={`flex items-center gap-1.5 ${linkClass}`}
          >
            <IconBrandDiscord className="size-4" />
            Discord
          </a>
          <Link href={routes.privacy} className={linkClass}>
            Privacy
          </Link>
        </nav>
      </div>
    </footer>
  );
}
