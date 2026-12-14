import WorkspaceShell from "@/app/workspace-shell";
import { getSecurityHistoryEvents, getSessionHistory } from "@/lib/session-management";
import { requireUser } from "@/lib/server-auth";
import SessionManager from "../session-manager";

export const dynamic = "force-dynamic";

export default async function SessionHistoryPage() {
  const user = await requireUser();
  const [history, securityEvents] = await Promise.all([
    getSessionHistory(user.id, user.sessionId, user.sessionVersion),
    getSecurityHistoryEvents(user.id)
  ]);
  return <WorkspaceShell user={user} active="settings.sessions" title="Login History">
    <div className="settings-content">
      <a className="breadcrumb" href="/settings">← Settings</a>
      <h2>Login History</h2>
      <p>Recorded sessions and account security events are listed separately. This is not a complete system-wide security log, and the history is private to you.</p>
      <SessionManager {...history} currentSessionId={user.sessionId} view="history" securityEvents={securityEvents} />
    </div>
  </WorkspaceShell>;
}
