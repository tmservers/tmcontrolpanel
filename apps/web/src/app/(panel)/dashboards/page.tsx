import {
  CreateDashboardButton,
  DashboardList,
} from "@/components/custom-dashboard/dashboard-list";
import { PageHeader } from "@/components/shell/page-header";

export default function DashboardsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Dashboards"
        description="Your own dashboards, built from widgets of any server you can access."
        actions={<CreateDashboardButton />}
      />
      <DashboardList />
    </div>
  );
}
