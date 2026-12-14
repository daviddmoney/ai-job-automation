import WorkspaceShell from "@/app/workspace-shell";
import { getSessionHistory } from "@/lib/session-management";
import { requireUser } from "@/lib/server-auth";
import SessionManager from "../session-manager";

export const dynamic = "force-dynamic";

export default async function DeviceManagementPage() {
  const user = await requireUser();
  const history = await getSessionHistory(user.id, user.sessionId, user.sessionVersion);
  return <WorkspaceShell user={user} active="settings.sessions" title="Device Management">
    <div className="settings-content">
      <a className="breadcrumb" href="/settings">← Settings</a>
      <h2>Device Management</h2>
      <p>Each sign-in has its own independently revocable session. Device labels are best-effort browser metadata, not a hardware identity check.</p>
      <SessionManager {...history} currentSessionId={user.sessionId} view="devices" />
    </div>
  </WorkspaceShell>;
}
