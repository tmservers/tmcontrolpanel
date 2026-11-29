import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import AdvancedActionsForm from "@/forms/server/advanced/advanced-actions-form";
import ScriptGeneratorForm from "@/forms/server/advanced/script-generator-form";
import { hasPermission } from "@/lib/auth";
import { routePermissions, routes } from "@/routes";
import { getJoinLink } from "@/services/gbx/advanced";
import { redirect } from "next/navigation";

export default async function ServerAdvancedPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const canView = await hasPermission(routePermissions.servers.advanced, id);

  if (!canView) {
    redirect(routes.dashboard);
  }

  const { data: joinLink } = await getJoinLink(id);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Advanced"
        description="Server actions that need care, and a generator for mode script settings."
      />
      <Tabs defaultValue="advanced-actions" className="w-full">
        <TabsList className="w-full">
          <TabsTrigger value="advanced-actions">Advanced Actions</TabsTrigger>
          <TabsTrigger value="script-generator">Script Generator</TabsTrigger>
        </TabsList>

        <TabsContent value="advanced-actions" className="flex flex-col gap-6">
          <Card className="p-6">
            <AdvancedActionsForm serverId={id} joinLink={joinLink} />
          </Card>
        </TabsContent>

        <TabsContent value="script-generator" className="flex flex-col gap-6">
          <Card className="p-6">
            <ScriptGeneratorForm serverId={id} />
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
