import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { GuideHeading } from "@/lib/guides/content";
import { cn } from "@/lib/utils";
import { IconChevronDown, IconListDetails } from "@tabler/icons-react";

function TocList({ headings }: { headings: GuideHeading[] }) {
  return (
    <ul className="flex flex-col gap-1.5 text-sm">
      {headings.map((h) => (
        <li key={h.id} className={cn(h.depth === 3 && "pl-3")}>
          <a
            href={`#${h.id}`}
            className="text-muted-foreground transition-colors hover:text-foreground"
          >
            {h.text}
          </a>
        </li>
      ))}
    </ul>
  );
}

// Sticky column on wide screens
export function GuideToc({ headings }: { headings: GuideHeading[] }) {
  if (headings.length < 2) return null;
  return (
    <aside className="sticky top-14 hidden h-[calc(100svh-3.5rem)] w-56 shrink-0 overflow-y-auto py-8 xl:block">
      <p className="mb-3 font-heading text-xs font-semibold tracking-wide text-foreground uppercase">
        On this page
      </p>
      <TocList headings={headings} />
    </aside>
  );
}

// Collapsible block above the content on narrow screens
export function GuideTocCollapsible({
  headings,
}: {
  headings: GuideHeading[];
}) {
  if (headings.length < 2) return null;
  return (
    <Collapsible className="mt-6 rounded-lg border xl:hidden">
      <CollapsibleTrigger className="group flex w-full items-center gap-2 px-4 py-3 text-sm font-medium">
        <IconListDetails className="size-4 text-muted-foreground" />
        On this page
        <IconChevronDown className="ml-auto size-4 transition-transform group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t px-4 py-3">
        <TocList headings={headings} />
      </CollapsibleContent>
    </Collapsible>
  );
}
