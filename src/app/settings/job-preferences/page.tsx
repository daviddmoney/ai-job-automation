import { requireUser } from "@/lib/server-auth";
import WorkspaceShell from "@/app/workspace-shell";
import JobPreferencesForm from "./preferences-form";

export default async function JobPreferencesPage() {
 const user = await requireUser();
 return <WorkspaceShell user={user} active="settings.job-preferences" title="Job Preferences">
  <div className="settings-content">
   <a className="breadcrumb" href="/settings">← Settings</a>
   <h2>Job Preferences</h2>
   <p>Choose the job titles, industries, locations and work arrangements you want to see. These preferences stay private to your account.</p>
   <JobPreferencesForm section="jobs" />
  </div>
 </WorkspaceShell>;
}