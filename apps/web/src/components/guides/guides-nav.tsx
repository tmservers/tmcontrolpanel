"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { GuideCategory, GuideMeta } from "@/lib/guides/content";
import { cn } from "@/lib/utils";
import { IconMenu2 } from "@tabler/icons-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export type GuideGroup = { category: GuideCategory; guides: GuideMeta[] };

function GuideList({
  groups,
  onNavigate,
}: {
  groups: GuideGroup[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  return (
    <nav aria-label="All guides" className="flex flex-col gap-6 text-sm">
      {groups.map(({ category, guides }) => (
        <div key={category.id} className="flex flex-col gap-1">
          <span className="px-2 pb-1 font-heading text-xs font-semibold tracking-wide text-foreground uppercase">
            {category.title}
          </span>
          {guides.map((g) => {
            const active = pathname === g.href;
            return (
              <Link
                key={g.slug}
                href={g.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2 py-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                  active && "bg-muted font-medium text-foreground",
                )}
              >
                <span className="line-clamp-2">{g.title}</span>
                {g.experimental && (
                  <Badge variant="outline" className="ml-auto">
                    Beta
                  </Badge>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

export function GuidesSidebar({ groups }: { groups: GuideGroup[] }) {
  return (
    <aside className="sticky top-14 hidden h-[calc(100svh-3.5rem)] w-64 shrink-0 overflow-y-auto border-r py-8 pr-4 lg:block">
      <GuideList groups={groups} />
    </aside>
  );
}

export function GuidesMobileNav({ groups }: { groups: GuideGroup[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon-lg"
          className="lg:hidden"
          aria-label="Open guide menu"
        >
          <IconMenu2 />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-80 overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Guides</SheetTitle>
          <SheetDescription className="sr-only">
            Every guide, grouped by topic
          </SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-8">
          <GuideList groups={groups} onNavigate={() => setOpen(false)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
