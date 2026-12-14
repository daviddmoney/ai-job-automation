import WorkspaceShell from "@/app/workspace-shell";
import { requireUser } from "@/lib/server-auth";

const sections = [
  { href: "/settings/general", icon: "◉", title: "General", description: "Basic application and display preferences." },
  { href: "/settings/job-preferences", icon: "⌕", title: "Job Preferences", description: "Preferred titles, industries, locations and work arrangements." },
  { href: "/settings/job-languages", icon: "文", title: "Job Languages", description: "Job-posting and application language preferences." },
  { href: "/settings/account", icon: "◎", title: "Account", description: "Your profile and account information." },
  { href: "/settings/notifications", icon: "✉", title: "Email & Notifications", description: "Manage product and application notification preferences." },
  { href: "/settings/security", icon: "◇", title: "Security", description: "Password, two-factor authentication and security options." },
  { href: "/settings/sessions", icon: "▣", title: "Sessions & Devices", description: "Active sessions, login history and device management." }
];

export default async function SettingsPage() {
  const user = await requireUser();
  return <WorkspaceShell user={user} active="settings" title="Settings">
    <div className="settings-content">
      <p>Manage your career preferences, account, notifications and security in one place.</p>
      <div className="settings-grid">
        {sections.map(section => <a className="settings-card" href={section.href} key={section.href}>
          <span className="settings-card-icon" aria-hidden="true">{section.icon}</span>
          <span><strong>{section.title}</strong><small>{section.description}</small></span>
          <span aria-hidden="true">→</span>
        </a>)}
      </div>
    </div>
  </WorkspaceShell>;
}
