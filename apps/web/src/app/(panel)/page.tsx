import Dashboard from "@/components/dashboard/dashboard";
import { PageHeader } from "@/components/shell/page-header";

export default function Page() {
  return (
    <div className="flex flex-col gap-6 p-4 lg:p-6">
      <PageHeader
        title="Dashboard"
        description="Your servers at a glance, with live player counts and recent activity."
      />
      <Dashboard />
    </div>
  );
}
