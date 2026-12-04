import ConnectedApps from "@/components/settings/connected-apps";
import DeleteAccount from "@/components/settings/delete-account";
import KeyboardShortcuts from "@/components/settings/keyboard-shortcuts";
import { PageHeader } from "@/components/shell/page-header";

// Settings of the signed-in user, not of a server
export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        description="Manage your account, connected apps and keyboard shortcuts."
      />
      <ConnectedApps />
      <KeyboardShortcuts />
      <DeleteAccount />
    </div>
  );
}
