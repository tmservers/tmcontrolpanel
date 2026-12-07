"use client";

import { DataTable } from "@/components/table/data-table";
import { Card } from "@/components/ui/card";
import { useCloudServers } from "@/hooks/use-cloud-queries";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import type { CloudServer } from "@/lib/cloud/types";
import { getErrorMessage } from "@/lib/utils";
import { useMemo } from "react";
import { createCloudServerColumns } from "./cloud-servers-columns";

const NO_SERVERS: CloudServer[] = [];

export default function CloudServers({ projectId }: { projectId: string }) {
  const { data, error, isLoading } = useCloudServers(projectId);
  useQueryErrorToast(error, "Failed to fetch servers");

  const columns = useMemo(
    () => createCloudServerColumns(projectId),
    [projectId],
  );

  if (error && !data) {
    return (
      <Card role="alert" className="p-4 text-sm text-destructive">
        Failed to load servers: {getErrorMessage(error)}
      </Card>
    );
  }

  if (data?.length === 0) {
    return (
      <Card className="p-4 text-sm text-muted-foreground">
        No servers yet. Creating servers for this provider is coming in a later
        update.
      </Card>
    );
  }

  return (
    <DataTable
      columns={columns}
      data={data ?? NO_SERVERS}
      isLoading={isLoading}
      getRowId={(server) => server.id}
      filter
    />
  );
}
