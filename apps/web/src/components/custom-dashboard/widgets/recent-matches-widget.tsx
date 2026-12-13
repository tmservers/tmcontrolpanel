"use client";

import Modal from "@/components/modals/modal";
import MatchDetailsModal from "@/components/modals/records/match-details";
import { Badge } from "@/components/ui/badge";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import { useRecentMatches } from "@/hooks/use-recent-matches";
import { parseTmTags } from "@/lib/tmtags";
import { generatePath } from "@/lib/utils";
import { routes } from "@/routes";
import type { MatchesWithMapAndRecords } from "@/services/database/matches";
import Link from "next/link";
import { useState } from "react";
import type { WidgetProps } from "./types";
import { WidgetSkeleton } from "./widget-skeleton";

export default function RecentMatchesWidget({ serverId }: WidgetProps) {
  const { data, loading, error } = useRecentMatches(serverId);
  const [selected, setSelected] = useState<MatchesWithMapAndRecords>();
  useQueryErrorToast(error, "Error fetching matches");

  if (loading && data.length === 0) {
    return <WidgetSkeleton label="Loading matches" />;
  }

  return (
    <div className="flex flex-col gap-1">
      {data.length === 0 ? (
        <p className="p-2 text-sm text-muted-foreground">
          No recorded matches yet.
        </p>
      ) : (
        <ul className="flex flex-col divide-y">
          {data.map((match) => (
            <li key={match.id}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                onClick={() => setSelected(match)}
              >
                <span className="flex min-w-0 flex-col">
                  <span
                    className="truncate text-sm font-medium"
                    dangerouslySetInnerHTML={{
                      __html: parseTmTags(match.map.name),
                    }}
                  />
                  <span className="text-xs text-muted-foreground">
                    {match.createdAt.toLocaleDateString()}{" "}
                    {match.createdAt.toLocaleTimeString()}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <Badge variant="secondary">{match.mode}</Badge>
                  <Badge variant="outline">{match._count.records}</Badge>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Link
        href={generatePath(routes.servers.records, { id: serverId })}
        className="px-2 text-xs text-muted-foreground underline"
      >
        All records
      </Link>
      <Modal
        isOpen={!!selected}
        setIsOpen={(open) => !open && setSelected(undefined)}
      >
        <MatchDetailsModal data={selected} />
      </Modal>
    </div>
  );
}
