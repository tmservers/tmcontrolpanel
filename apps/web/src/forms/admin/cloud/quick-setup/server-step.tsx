"use client";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useCloudLocations,
  useCloudProject,
  useCloudServerTypes,
} from "@/hooks/use-cloud-queries";
import { useHetznerSshKeys } from "@/hooks/use-hetzner-queries";
import { getErrorMessage } from "@/lib/utils";
import { IconArrowNarrowLeft } from "@tabler/icons-react";
import type { LaunchedCloudServer } from "../setup-steps/cloud/cloud-launch-step";
import ServerForm from "./server-form";

export default function ServerStep({
  projectId,
  onBack,
  onLaunched,
}: {
  projectId: string;
  onBack: () => void;
  onLaunched: (server: LaunchedCloudServer) => void;
}) {
  const projectQuery = useCloudProject(projectId);
  const locationsQuery = useCloudLocations(projectId);
  const serverTypesQuery = useCloudServerTypes(projectId);
  const provider = projectQuery.data?.provider;
  const isHetzner = provider === "hetzner";
  // An empty id keeps the query off for other providers
  const sshKeysQuery = useHetznerSshKeys(isHetzner ? projectId : "");

  if (
    provider &&
    locationsQuery.data &&
    serverTypesQuery.data &&
    (!isHetzner || sshKeysQuery.data)
  ) {
    return (
      <ServerForm
        projectId={projectId}
        provider={provider}
        locations={locationsQuery.data}
        serverTypes={serverTypesQuery.data}
        sshKeys={isHetzner ? sshKeysQuery.data : undefined}
        onBack={onBack}
        onLaunched={onLaunched}
      />
    );
  }

  const queries = [
    projectQuery,
    locationsQuery,
    serverTypesQuery,
    sshKeysQuery,
  ];
  const failed = queries.filter((q) => q.isError);
  const retrying = failed.some((q) => q.isFetching);

  return (
    <div className="flex flex-col gap-4">
      {failed.length > 0 ? (
        <p role="alert" className="text-sm text-destructive">
          Failed to load server options: {getErrorMessage(failed[0].error)}
        </p>
      ) : (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Loading server options</span>
          <Skeleton className="h-7 w-full" />
          <Skeleton className="h-7 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}

      <div className="flex justify-between gap-2">
        <Button type="button" variant="outline" onClick={onBack}>
          <IconArrowNarrowLeft />
          Back
        </Button>
        {failed.length > 0 && (
          <Button
            type="button"
            className="ml-auto"
            disabled={retrying}
            onClick={() => failed.forEach((q) => q.refetch())}
          >
            Try again
          </Button>
        )}
      </div>
    </div>
  );
}
