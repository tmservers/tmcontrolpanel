"use client";

import Modal from "@/components/modals/modal";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCloudProject, useMatchEvents } from "@/hooks/use-cloud-queries";
import { generatePath, getErrorMessage, hasPermissionSync } from "@/lib/utils";
import { routePermissions, routes } from "@/routes";
import { IconPlus } from "@tabler/icons-react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { useState } from "react";
import AddLoginModal from "./add-login-modal";
import EventsTab from "./events-tab";
import LoginsTab from "./logins-tab";
import PlanEventModal from "./plan-event-modal";
import SaveSetupModal from "./save-setup-modal";
import SetupsTab from "./setups-tab";

type Tab = "events" | "setups" | "logins";

export default function MatchEventsView({ projectId }: { projectId: string }) {
  const { data: session } = useSession();
  const { data: project } = useCloudProject(projectId);
  const { data, error, isLoading, refetch } = useMatchEvents(projectId);
  const [tab, setTab] = useState<Tab>("events");

  const canManage =
    !!project?.capabilities.create &&
    hasPermissionSync(
      session,
      routePermissions.admin.cloud.servers.create,
      projectId,
    );

  const action = {
    events: (
      <Modal closeOnBackdropClick={false}>
        <PlanEventModal
          data={{
            projectId,
            setups: data?.setups ?? [],
            loginCount: data?.logins.length ?? 0,
          }}
        />
        <Button disabled={!data}>
          <IconPlus />
          Plan event
        </Button>
      </Modal>
    ),
    setups: (
      <Modal closeOnBackdropClick={false}>
        <SaveSetupModal data={{ projectId }} />
        <Button>
          <IconPlus />
          Save setup
        </Button>
      </Modal>
    ),
    logins: (
      <Modal closeOnBackdropClick={false}>
        <AddLoginModal data={{ projectId }} />
        <Button>
          <IconPlus />
          Add login
        </Button>
      </Modal>
    ),
  }[tab];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Match events"
        description={
          <>
            {project && (
              <>
                <Link
                  href={generatePath(routes.admin.cloudProject, {
                    id: projectId,
                  })}
                  className="text-foreground underline underline-offset-4"
                >
                  {project.name}
                </Link>
                {" · "}
              </>
            )}
            A match server is created shortly before the start and deleted after
            the end.
          </>
        }
        actions={canManage && action}
      />

      {project && !project.capabilities.create && (
        <Card className="p-4 text-sm text-muted-foreground">
          Match events need a provider that can create machines.
        </Card>
      )}

      {data && !data.schedulerRunning && (
        <Card
          role="alert"
          className="border-destructive/50 p-4 text-sm text-destructive"
        >
          The scheduler is not running, so no match server is created or
          deleted. Check that the GBX service runs and that GBX_SERVICE_TOKEN is
          the same for both.
        </Card>
      )}

      {error && !data ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="text-sm text-destructive">
            Failed to load match events: {getErrorMessage(error)}
          </p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <Tabs
          value={tab}
          onValueChange={(value) => setTab(value as Tab)}
          className="w-full"
        >
          <TabsList className="w-full">
            <TabsTrigger value="events">Events</TabsTrigger>
            <TabsTrigger value="setups">Setups</TabsTrigger>
            <TabsTrigger value="logins">Server logins</TabsTrigger>
          </TabsList>

          {isLoading || !data ? (
            <div className="mt-2 flex flex-col gap-2" role="status">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : (
            <>
              <TabsContent value="events" className="flex flex-col gap-2">
                <EventsTab
                  projectId={projectId}
                  events={data.events}
                  setups={data.setups}
                  loginCount={data.logins.length}
                  canManage={canManage}
                />
              </TabsContent>
              <TabsContent value="setups">
                <SetupsTab
                  projectId={projectId}
                  setups={data.setups}
                  canManage={canManage}
                />
              </TabsContent>
              <TabsContent value="logins">
                <LoginsTab
                  projectId={projectId}
                  logins={data.logins}
                  canManage={canManage}
                />
              </TabsContent>
            </>
          )}
        </Tabs>
      )}
    </div>
  );
}
