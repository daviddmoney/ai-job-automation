import WorkspaceShell from "@/app/workspace-shell";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server-auth";
import NotificationSettingsForm from "./settings-form";

export default async function NotificationSettingsPage() {
  const user = await requireUser();
  const preferences = await prisma.userSettings.findUnique({
    where: { userId: user.id },
    select: { emailJobAlerts: true, applicationUpdates: true }
  });
  return <WorkspaceShell user={user} active="settings.notifications" title="Email & Notifications">
    <div className="settings-content">
      <a className="breadcrumb" href="/settings">← Settings</a>
      <h2>Email and application notifications</h2>
      <p>Choose which non-security product updates you want to receive. Critical account, verification and security messages are not disabled by these preferences.</p>
      <NotificationSettingsForm initial={{
        emailJobAlerts: preferences?.emailJobAlerts ?? true,
        applicationUpdates: preferences?.applicationUpdates ?? true
      }} />
    </div>
  </WorkspaceShell>;
}
