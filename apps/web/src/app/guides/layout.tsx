import { GuidesMobileNav } from "@/components/guides/guides-nav";
import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";
import { groupByCategory } from "@/lib/guides/content";
import { getGuideMetas } from "@/services/guides";
import type { ReactNode } from "react";

export default function GuidesLayout({ children }: { children: ReactNode }) {
  const groups = groupByCategory(getGuideMetas());
  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <SiteHeader>
        <GuidesMobileNav groups={groups} />
      </SiteHeader>
      <div className="flex-1">{children}</div>
      <SiteFooter />
    </div>
  );
}
