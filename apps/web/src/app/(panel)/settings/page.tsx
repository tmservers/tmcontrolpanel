import ConnectedApps from "@/components/settings/connected-apps";
import DeleteAccount from "@/components/settings/delete-account";
import { PageHeader } from "@/components/shell/page-header";

// Settings of the signed-in user, not of a server
export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        description="Manage your account and the apps connected to it."
      />
      <ConnectedApps />
      <DeleteAccount />
    </div>
  );
}
