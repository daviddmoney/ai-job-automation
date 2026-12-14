import WorkspaceShell from "@/app/workspace-shell";
import { requireUser } from "@/lib/server-auth";
import TwoFactorSettingsForm from "./two-factor-settings-form";

export default async function TwoFactorSettingsPage() {
  const user = await requireUser();
  return <WorkspaceShell user={user} active="settings.security" title="Two-factor authentication">
    <TwoFactorSettingsForm />
  </WorkspaceShell>;
}
