import WorkspaceShell from "@/app/workspace-shell";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server-auth";

export default async function SecuritySettingsPage() {
  const user = await requireUser();
  const security = await prisma.user.findUnique({
    where: { id: user.id },
    select: { twoFactorEnabled: true, twoFactorMethod: true }
  });

  return <WorkspaceShell user={user} active="settings.security" title="Security">
    <div className="settings-content">
      <a className="breadcrumb" href="/settings">← Settings</a>
      <h2>Account security</h2>
      <p>Manage your password, second-factor sign-in and active devices.</p>
      <div className="settings-grid">
        <a className="settings-card" href="/forgot-password">
          <span className="settings-card-icon" aria-hidden="true">⌑</span>
          <span><strong>Password</strong><small>Request a secure password-reset link for your verified email.</small></span><span aria-hidden="true">→</span>
        </a>
        <a className="settings-card" href="/security/2fa">
          <span className="settings-card-icon" aria-hidden="true">◇</span>
          <span><strong>Two-Factor Authentication</strong><small>{security?.twoFactorEnabled ? `Enabled (${security.twoFactorMethod ?? "configured"})` : "Add a second sign-in check to your account."}</small></span><span aria-hidden="true">→</span>
        </a>
        <a className="settings-card" href="/settings/sessions">
          <span className="settings-card-icon" aria-hidden="true">▣</span>
          <span><strong>Sessions & Devices</strong><small>Review sign-ins and terminate sessions you do not recognise.</small></span><span aria-hidden="true">→</span>
        </a>
      </div>
      <p className="settings-note">Account and security emails remain enabled regardless of notification preferences.</p>
    </div>
  </WorkspaceShell>;
}
