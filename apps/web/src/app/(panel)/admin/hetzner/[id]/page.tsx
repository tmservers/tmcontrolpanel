import ServerTypesPricing from "@/components/hetzner/pricing/server-types";
import { PageHeader } from "@/components/shell/page-header";
import { PaginationTable } from "@/components/table/pagination-table";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { hasPermission } from "@/lib/auth";
import { isCloudProviderKind, PROVIDER_LABELS } from "@/lib/cloud/types";
import { getClient } from "@/lib/dbclient";
import { routePermissions, routes } from "@/routes";
import { getHetznerLocations } from "@/services/hetzner/locations";
import { getHetznerPricing } from "@/services/hetzner/pricing";
import { getServerTypes } from "@/services/hetzner/server-types";
import { getRateLimit } from "@/services/hetzner/servers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createNetworkActions } from "./networks-actions";
import { createNetworksColumns } from "./networks-columns";
import { createServerActions } from "./servers-actions";
import { createServersColumns } from "./servers-columns";
import { createVolumeActions } from "./volumes-actions";
import { createVolumesColumns } from "./volumes-columns";

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [canView, canCreate] = await Promise.all([
    hasPermission(routePermissions.admin.hetzner.servers.view, id),
    hasPermission(routePermissions.admin.hetzner.servers.create, id),
  ]);
  if (!canView) {
    redirect(routes.dashboard);
  }

  const project = await getClient().hetznerProjects.findUnique({
    where: { id, deletedAt: null },
    select: { provider: true },
  });
  if (project && project.provider !== "hetzner") {
    const label = isCloudProviderKind(project.provider)
      ? PROVIDER_LABELS[project.provider]
      : project.provider;
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={`${label} Project`} />
        <Card>
          <CardHeader>
            <CardTitle>Server management is not available yet</CardTitle>
            <CardDescription>
              Managing servers for {label} is coming in a later update.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const [
    { data: rateLimit },
    { data: pricing },
    { data: serverTypes },
    { data: locations },
  ] = await Promise.all([
    getRateLimit(id),
    getHetznerPricing(id),
    getServerTypes(id),
    getHetznerLocations(id),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Hetzner Project"
        description="Servers, networks and volumes in this Hetzner Cloud project, with current pricing."
      />
      {rateLimit && (
        <div className="flex justify-end">
          <div className="flex flex-col gap-1">
            <h4 className="text-sm text-muted-foreground">
              Rate Limit: {rateLimit.limit - rateLimit.remaining} /{" "}
              {rateLimit.limit}
            </h4>
            <Progress
              value={
                ((rateLimit.limit - rateLimit.remaining) / rateLimit.limit) *
                100
              }
              className="w-32"
            />
          </div>
        </div>
      )}

      <Tabs defaultValue="servers" className="w-full">
        <TabsList className="w-full">
          <TabsTrigger value="servers">Servers</TabsTrigger>
          <TabsTrigger value="networks">Networks</TabsTrigger>
          <TabsTrigger value="volumes">Volumes</TabsTrigger>
          <TabsTrigger value="pricing">Pricing</TabsTrigger>
        </TabsList>

        <TabsContent value="servers" className="flex flex-col gap-2">
          <PaginationTable
            createColumns={createServersColumns}
            args={{ projectId: id }}
            endpoint={`/api/hetzner/${id}/servers`}
            actions={createServerActions}
            actionsArgs={{ id }}
            actionsAllowed={canCreate}
            sortingField="id"
            filter
          />
        </TabsContent>

        <TabsContent value="networks" className="flex flex-col gap-2">
          <PaginationTable
            createColumns={createNetworksColumns}
            args={{ projectId: id }}
            endpoint={`/api/hetzner/${id}/networks`}
            actions={createNetworkActions}
            actionsArgs={{ id }}
            actionsAllowed={canCreate}
            sortingField="id"
            filter
          />
        </TabsContent>

        <TabsContent value="volumes" className="flex flex-col gap-2">
          <PaginationTable
            createColumns={createVolumesColumns}
            args={{ projectId: id }}
            endpoint={`/api/hetzner/${id}/volumes`}
            actions={createVolumeActions}
            actionsArgs={{ id }}
            actionsAllowed={canCreate}
            sortingField="id"
            filter
          />
        </TabsContent>

        <TabsContent value="pricing" className="flex flex-col gap-4">
          <ServerTypesPricing
            serverTypes={serverTypes}
            currency={pricing.currency}
            locations={locations}
          />
        </TabsContent>
      </Tabs>

      <p className="text-sm text-muted-foreground">
        Important Notice: TMControlPanel is not the actual provider or host of
        your servers. It serves only as a convenience tool for managing
        deployments. You are fully responsible for any servers created through
        the panel. Please regularly check your{" "}
        <Link
          href="https://console.hetzner.com/projects"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          Hetzner Cloud Console
        </Link>{" "}
        to monitor server status, usage, and billing. TMControlPanel assumes no
        responsibility for active resources or charges incurred.
      </p>
    </div>
  );
}
