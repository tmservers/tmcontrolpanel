"use client";

import { PageHeader } from "@/components/shell/page-header";
import { DataTable } from "@/components/table/data-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { usePlayerSearch } from "@/hooks/use-player-search";
import { generatePath } from "@/lib/utils";
import { routes } from "@/routes";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { playerSearchColumns } from "./player-search-columns";

function Results({ query }: { query: string }) {
  const search = usePlayerSearch(query);

  if (query.length === 1) {
    return (
      <p className="text-muted-foreground" role="status">
        Type at least 2 characters
      </p>
    );
  }

  if (search.isPending) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <span className="sr-only">Loading players</span>
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (search.isError) {
    return (
      <Card className="py-4">
        <CardContent className="flex flex-col items-start gap-3">
          <p role="alert" className="text-destructive">
            Failed to load players: {search.error.message}
          </p>
          <Button variant="outline" onClick={() => search.refetch()}>
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  const players = search.data;
  const caption = query ? `Results for “${query}”` : "Recently seen players";

  return (
    <section
      className="flex flex-col gap-3"
      aria-busy={search.isPlaceholderData}
    >
      <h2 className="text-sm font-medium" role="status">
        {search.isPlaceholderData ? "Searching…" : caption}
      </h2>
      {players.length === 0 ? (
        !search.isPlaceholderData && (
          <Card className="py-4">
            <CardContent>
              <p className="text-muted-foreground">
                {query
                  ? "No players found on your servers."
                  : "No players seen on your servers yet."}
              </p>
            </CardContent>
          </Card>
        )
      ) : (
        <DataTable
          columns={playerSearchColumns}
          data={players}
          getRowId={(player) => player.login}
        />
      )}
    </section>
  );
}

export default function PlayerSearch() {
  const router = useRouter();
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  // Shares the cache entry with the results below
  const search = usePlayerSearch(query);

  useEffect(() => {
    const timeout = setTimeout(() => setQuery(input.trim()), 300);
    return () => clearTimeout(timeout);
  }, [input]);

  // Enter searches right away, or opens the only match
  function submit(event: FormEvent) {
    event.preventDefault();
    const typed = input.trim();
    if (typed !== query) return setQuery(typed);

    if (query.length < 2 || search.isPlaceholderData) return;
    if (search.data?.length === 1) {
      router.push(
        generatePath(routes.playerProfile, {
          login: encodeURIComponent(search.data[0].login),
        }),
      );
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Players"
        description="Find anyone seen on your servers and open their profile."
      />

      <form onSubmit={submit} role="search" className="flex flex-col gap-2">
        <Label htmlFor="player-search">Nickname or login</Label>
        <Input
          id="player-search"
          type="search"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={64}
          autoComplete="off"
          className="sm:max-w-md"
        />
      </form>

      <Results query={query} />
    </div>
  );
}
