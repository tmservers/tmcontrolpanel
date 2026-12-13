import { DashboardShell } from "@/components/custom-dashboard/dashboard-shell";

export default function DashboardsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="p-4 lg:p-6 h-full">
      <DashboardShell>{children}</DashboardShell>
    </div>
  );
}
