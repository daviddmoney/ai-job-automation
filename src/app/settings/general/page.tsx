import WorkspaceShell from "@/app/workspace-shell";
import { requireUser } from "@/lib/server-auth";
import GeneralSettingsForm from "./settings-form";

export default async function GeneralSettingsPage() {
  const user = await requireUser();
  return <WorkspaceShell user={user} active="settings.general" title="General Settings">
    <div className="settings-content">
      <a className="breadcrumb" href="/settings">← Settings</a>
      <h2>General</h2>
      <p>Choose your preferred interface language. Language-dependent content and translations retain their original posting text for review.</p>
      <GeneralSettingsForm />
    </div>
  </WorkspaceShell>;
}
