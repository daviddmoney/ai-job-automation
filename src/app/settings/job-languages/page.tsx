import WorkspaceShell from "@/app/workspace-shell";
import { requireUser } from "@/lib/server-auth";
import JobPreferencesForm from "../job-preferences/preferences-form";

export default async function JobLanguagesPage() {
  const user = await requireUser();
  return <WorkspaceShell user={user} active="settings.job-languages" title="Job Languages">
    <div className="settings-content">
      <a className="breadcrumb" href="/settings">← Settings</a>
      <h2>Job Languages</h2>
      <p>Set the languages used when matching job postings and preparing application materials.</p>
      <JobPreferencesForm section="languages" />
    </div>
  </WorkspaceShell>;
}
