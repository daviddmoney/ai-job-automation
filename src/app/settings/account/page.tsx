import WorkspaceShell from "@/app/workspace-shell";
import { requireUser } from "@/lib/server-auth";
import AccountSettingsForm from "./settings-form";

export default async function AccountSettingsPage() {
  const user = await requireUser();
  return <WorkspaceShell user={user} active="settings.account" title="Account">
    <div className="settings-content">
      <a className="breadcrumb" href="/settings">← Settings</a>
      <h2>Account information</h2>
      <p>Review your profile and the account details used by the workspace.</p>
      <AccountSettingsForm initialName={user.name ?? ""} email={user.email} emailVerified={Boolean(user.emailVerified)} />
    </div>
  </WorkspaceShell>;
}
