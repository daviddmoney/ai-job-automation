import WorkspaceShell from "@/app/workspace-shell";
import { getSessionOverview } from "@/lib/session-management";
import { requireUser } from "@/lib/server-auth";
import SessionManager from "./session-manager";

export const dynamic = "force-dynamic";

export default async function ActiveSessionsPage() {
  const user = await requireUser();
  const overview = await getSessionOverview(user.id, user.sessionId, user.sessionVersion);
  return <WorkspaceShell user={user} active="settings.sessions" title="Sessions & Devices">
    <div className="settings-content">
      <a className="breadcrumb" href="/settings">← Settings</a>
      <h2>Active Sessions</h2>
      <p>Review the sign-ins that can currently access your account. Ending a session invalidates its Auth.js login token.</p>
      <SessionManager {...overview} currentSessionId={user.sessionId} view="active" />
    </div>
  </WorkspaceShell>;
}
