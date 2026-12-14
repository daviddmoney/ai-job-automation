import type { ReactNode } from "react";

type WorkspaceUser = { email: string; role: "USER" | "STAFF" };

const navigation = [
  { href: "/dashboard", icon: "⌂", label: "Dashboard", key: "dashboard" },
  { href: "/jobs", icon: "⌕", label: "Find Jobs", key: "jobs" },
  { href: "/saved-jobs", icon: "♡", label: "Saved Jobs", key: "saved" },
  { href: "/applications", icon: "▤", label: "Applications", key: "applications" },
  { href: "/settings/email#cv", icon: "▧", label: "CV / Resume", key: "cv" },
  { href: "/settings/email#gmail", icon: "✉", label: "Gmail Integration", key: "gmail" },
  { href: "/reports", icon: "▥", label: "Reports", key: "reports" }
];

export default function WorkspaceShell({
  user,
  active,
  title,
  children
}: {
  user: WorkspaceUser;
  active: string;
  title?: string;
  children: ReactNode;
}) {
  const isSettings = active.startsWith("settings");
  const initial = (user.email || "U").slice(0, 1).toUpperCase();

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="/dashboard" aria-label="AI Job Automation dashboard">
        <span className="brand-mark">A</span><span>AI Job Automation</span>
      </a>
      <div className="side-label">Workspace</div>
      <nav className="side-nav" aria-label="Workspace navigation">
        {navigation.map(item => <a
          href={item.href}
          className={active === item.key ? "active" : undefined}
          aria-current={active === item.key ? "page" : undefined}
          key={item.key}
        ><span className="nav-icon" aria-hidden="true">{item.icon}</span>{item.label}</a>)}
        {user.role === "STAFF" && <>
          <div className="side-label">Administration</div>
          <a href="/admin" className={active === "admin" ? "active" : undefined}>
            <span className="nav-icon" aria-hidden="true">⚙</span>Staff workspace
          </a>
        </>}
        <div className="side-label settings-side-label">Account</div>
        <a
          href="/settings"
          className={isSettings ? "active settings-nav-item" : "settings-nav-item"}
          aria-current={isSettings ? "page" : undefined}
        ><span className="nav-icon" aria-hidden="true">⚙</span>Settings</a>
      </nav>
      <div className="sidebar-bottom">
        Signed in as {user.email}<br />
        <span style={{ color: "var(--muted-2)" }}>Private to your account</span>
      </div>
    </aside>
    <main className="workspace">
      <header className="workspace-top">
        <div><p>YOUR CAREER WORKSPACE</p><h1>{title ?? (active === "dashboard" ? "Dashboard" : active.startsWith("settings") ? "Settings" : "Workspace")}</h1></div>
        <div className="avatar" aria-label="Signed-in account">{initial}</div>
      </header>
      {children}
    </main>
  </div>;
}
