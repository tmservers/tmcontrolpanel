"use client";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { IconSearch } from "@tabler/icons-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { GuideGroup } from "./guides-nav";

// Category overview with a client-side filter on title, description and keywords
export function GuidesIndex({ groups }: { groups: GuideGroup[] }) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return groups;
    return groups
      .map((group) => ({
        ...group,
        guides: group.guides.filter((g) => {
          const text = [g.title, g.description, ...(g.keywords ?? [])]
            .join(" ")
            .toLowerCase();
          return words.every((w) => text.includes(w));
        }),
      }))
      .filter((group) => group.guides.length > 0);
  }, [groups, query]);

  return (
    <div className="flex flex-col gap-12">
      <InputGroup className="h-10 max-w-xl">
        <InputGroupAddon>
          <IconSearch />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search guides, e.g. hetzner, maps, plugins"
          aria-label="Search guides"
        />
      </InputGroup>

      {filtered.length === 0 && (
        <p className="text-muted-foreground">
          No guide matches &ldquo;{query}&rdquo;.
        </p>
      )}

      {filtered.map(({ category, guides }) => (
        <section
          key={category.id}
          id={category.id}
          className="flex scroll-mt-20 flex-col gap-4"
        >
          <div className="flex flex-col gap-1">
            <h2 className="font-heading text-2xl font-bold tracking-tight">
              {category.title}
            </h2>
            <p className="text-muted-foreground">{category.description}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {guides.map((g) => (
              <Link key={g.slug} href={g.href} className="group">
                <Card className="h-full py-(--card-spacing) transition-colors group-hover:ring-primary/50 group-hover:bg-muted/40">
                  <CardHeader>
                    <CardTitle className="flex items-start gap-2 font-heading text-base">
                      {g.title}
                      {g.experimental && (
                        <Badge variant="outline">Experimental</Badge>
                      )}
                    </CardTitle>
                    <CardDescription className="line-clamp-3">
                      {g.description}
                    </CardDescription>
                  </CardHeader>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
