import { BrandMark } from "@/components/brand-mark";
import { buttonVariants } from "@/components/ui/button";
import { GITHUB_URL, SITE_NAME } from "@/lib/site";
import { cn } from "@/lib/utils";
import { routes } from "@/routes";
import { IconBrandGithub } from "@tabler/icons-react";
import Link from "next/link";
import type { ReactNode } from "react";

// Header of the public pages; children go before the GitHub link (e.g. a mobile guide menu)
export function SiteHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2">
          <BrandMark className="size-8 shrink-0" />
          <span className="font-bold">{SITE_NAME}</span>
        </Link>
        <nav
          aria-label="Main"
          className="flex items-center gap-1 text-sm text-muted-foreground"
        >
          <Link
            href={routes.guides}
            className="rounded-md px-3 py-2 hover:text-foreground"
          >
            Guides
          </Link>
          {children}
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
            className="rounded-md p-2 hover:text-foreground"
            aria-label={`${SITE_NAME} on GitHub`}
          >
            <IconBrandGithub className="size-5" />
          </a>
          <Link
            href="/"
            className={cn(buttonVariants({ size: "lg" }), "ml-1 max-sm:hidden")}
          >
            Open panel
          </Link>
        </nav>
      </div>
    </header>
  );
}
