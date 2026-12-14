import WorkspaceShell from "@/app/workspace-shell";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const user = await requireUser();
  const [applications, savedJobs] = await Promise.all([
    prisma.application.groupBy({
      by: ["status"],
      where: { userId: user.id },
      _count: { _all: true }
    }),
    prisma.savedJob.count({ where: { userId: user.id } })
  ]);
  const totalApplications = applications.reduce((total, item) => total + item._count._all, 0);

  return <WorkspaceShell user={user} active="reports" title="Reports">
    <div className="settings-content">
      <p>These figures come from your private application and saved-job records.</p>
      <div className="report-grid">
        <article className="settings-card"><span><strong>{totalApplications}</strong><small>Tracked applications</small></span></article>
        <article className="settings-card"><span><strong>{savedJobs}</strong><small>Saved opportunities</small></span></article>
      </div>
      <section className="settings-panel">
        <h2>Applications by status</h2>
        {applications.length === 0
          ? <p>No applications are tracked yet.</p>
          : <ul>{applications.map(item => <li key={item.status}>{item.status.replace(/_/g, " ").toLowerCase()}: {item._count._all}</li>)}</ul>}
        <a href="/applications">Open application tracker →</a>
      </section>
    </div>
  </WorkspaceShell>;
}
