import { gmailStatus } from "@/lib/gmail";
import { requireUser } from "@/lib/server-auth";
import WorkspaceShell from "@/app/workspace-shell";
import EmailSettings from "./email-settings";
export const dynamic="force-dynamic";
export default async function EmailSettingsPage({searchParams}:{searchParams:Promise<{error?:string;connected?:string}>}){
 const user=await requireUser();
 const [status,params]=await Promise.all([gmailStatus(user.id),searchParams]);
 const errors:Record<string,string>={oauth_not_configured:"Gmail OAuth is not configured by the site administrator.",google_consent_denied:"Google access was not granted.",oauth_state_invalid:"The Gmail connection request expired or could not be validated.",gmail_connection_failed:"Gmail could not be connected. Please try again."};
 return <WorkspaceShell user={user} active="gmail" title="CV / Resume and Gmail"><EmailSettings connected={status.connected} email={status.email} cv={status.cv?{id:status.cv.id,fileName:status.cv.fileName,sizeBytes:status.cv.sizeBytes}:null} error={params.error?errors[params.error]||"Gmail connection failed.":params.connected?"Gmail connected successfully.":null}/></WorkspaceShell>;
}
