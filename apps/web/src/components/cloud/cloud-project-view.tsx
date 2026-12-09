"use client";

import Modal from "@/components/modals/modal";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCloudProject } from "@/hooks/use-cloud-queries";
import { EC2_REGIONS, PROVIDER_LABELS } from "@/lib/cloud/types";
import { generatePath, getErrorMessage, hasPermissionSync } from "@/lib/utils";
import { routePermissions, routes } from "@/routes";
import { IconCalendarEvent, IconPlus } from "@tabler/icons-react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import CloudPricing from "./cloud-pricing";
import CloudServers from "./cloud-servers";
import CreateCloudServerModal from "./create-cloud-server";
import CustomMachineModal from "./custom/custom-machine-modal";

export default function CloudProjectView({ projectId }: { projectId: string }) {
  const { data: project, error } = useCloudProject(projectId);
  const { data: session } = useSession();
  const canCreate = hasPermissionSync(
    session,
    routePermissions.admin.cloud.servers.create,
    projectId,
  );

  const canProvision = project?.capabilities.create;
  const ownMachines = project?.capabilities.create === false;
  const region = project?.region;
  const regionLabel = EC2_REGIONS.find((r) => r.id === region)?.label;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={project?.name ?? "Cloud Project"}
        description={
          project &&
          [
            PROVIDER_LABELS[project.provider],
            regionLabel ? `${regionLabel}, ${region}` : region,
          ]
            .filter(Boolean)
            .join(" · ")
        }
        actions={
          project && (
            <div className="flex flex-wrap gap-2">
              {canProvision && (
                <Button variant="outline" asChild>
                  <Link
                    href={generatePath(routes.admin.cloudMatchEvents, {
                      id: projectId,
                    })}
                  >
                    <IconCalendarEvent />
                    Match events
                  </Link>
                </Button>
              )}
              {canCreate && (
                <Modal closeOnBackdropClick={false}>
                  {ownMachines ? (
                    <CustomMachineModal data={{ projectId }} />
                  ) : (
                    <CreateCloudServerModal data={{ projectId }} />
                  )}
                  <Button>
                    <IconPlus />
                    {ownMachines ? "Register machine" : "Create server"}
                  </Button>
                </Modal>
              )}
            </div>
          )
        }
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Failed to load project: {getErrorMessage(error)}
        </p>
      )}

      <Tabs defaultValue="servers" className="w-full">
        <TabsList className="w-full">
          <TabsTrigger value="servers">Servers</TabsTrigger>
          {canProvision && <TabsTrigger value="pricing">Pricing</TabsTrigger>}
        </TabsList>

        <TabsContent value="servers" className="flex flex-col gap-2">
          <CloudServers projectId={projectId} />
        </TabsContent>

        {canProvision && (
          <TabsContent value="pricing" className="flex flex-col gap-2">
            <CloudPricing projectId={projectId} />
          </TabsContent>
        )}
      </Tabs>

      <p className="text-sm text-muted-foreground">
        {ownMachines
          ? "Important Notice: these are your own machines. TMControlPanel only manages the Trackmania servers it installs on them. Updates, firewall, backups and costs stay your responsibility."
          : "Important Notice: TMControlPanel is not the actual provider or host of your servers. It serves only as a convenience tool for managing deployments. You are fully responsible for any servers created through the panel. Please regularly check your provider's console to monitor server status, usage, and billing. TMControlPanel assumes no responsibility for active resources or charges incurred."}
      </p>
    </div>
  );
}
