"use client";

import { DataTable } from "@/components/table/data-table";
import { DataTableColumnHeader } from "@/components/table/data-table-column-header";
import { Card } from "@/components/ui/card";
import { useCloudServerTypes } from "@/hooks/use-cloud-queries";
import { useQueryErrorToast } from "@/hooks/use-query-error-toast";
import type { CloudServerType } from "@/lib/cloud/types";
import { getErrorMessage } from "@/lib/utils";
import { ColumnDef } from "@tanstack/react-table";

const NO_TYPES: CloudServerType[] = [];

function formatTraffic(gb: number | null): string {
  if (gb === null) return "-";
  return gb >= 1024 ? `${Number((gb / 1024).toFixed(1))} TB` : `${gb} GB`;
}

const sortableColumn = (
  title: string,
): Pick<ColumnDef<CloudServerType>, "header"> => ({
  header: ({ column }) => (
    <DataTableColumnHeader column={column} title={title} />
  ),
});

const columns: ColumnDef<CloudServerType>[] = [
  { accessorKey: "name", ...sortableColumn("Name") },
  { accessorKey: "cores", ...sortableColumn("vCPU") },
  { accessorKey: "memoryGb", ...sortableColumn("RAM (GB)") },
  { accessorKey: "diskGb", ...sortableColumn("Disk (GB)") },
  {
    accessorKey: "includedTrafficGb",
    ...sortableColumn("Included transfer"),
    cell: ({ row }) => formatTraffic(row.original.includedTrafficGb),
  },
  {
    id: "monthly",
    accessorFn: (type) => type.prices[0]?.monthly,
    ...sortableColumn("Monthly price"),
    cell: ({ row }) => {
      const price = row.original.prices[0];
      if (!price) return "-";
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: price.currency,
      }).format(price.monthly);
    },
  },
];

export default function CloudPricing({ projectId }: { projectId: string }) {
  const { data, error, isLoading } = useCloudServerTypes(projectId);
  useQueryErrorToast(error, "Failed to fetch pricing");

  if (error && !data) {
    return (
      <Card role="alert" className="p-4 text-sm text-destructive">
        Failed to load pricing: {getErrorMessage(error)}
      </Card>
    );
  }

  return (
    <>
      <DataTable
        columns={columns}
        data={data ?? NO_TYPES}
        isLoading={isLoading}
        getRowId={(type) => type.id}
      />
      <p className="text-sm text-muted-foreground">
        Prices exclude tax. Traffic over the included allowance is billed by the
        provider.
      </p>
    </>
  );
}
