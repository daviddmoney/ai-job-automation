"use client";

import { signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ManagedSession, SecurityHistoryEvent } from "@/lib/session-management";

type View = "active" | "history" | "devices";

export default function SessionManager({
  view,
  sessions,
  currentSessionId,
  activeCount,
  devicesSeen,
  totalCount,
  securityEvents = []
}: {
  view: View;
  sessions: ManagedSession[];
  currentSessionId: string;
  activeCount: number;
  devicesSeen: number;
  totalCount: number;
  securityEvents?: SecurityHistoryEvent[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function terminate(session: ManagedSession) {
    const prompt = session.current
      ? "Sign out this device now?"
      : `Sign out ${session.deviceName} (${session.browser})?`;
    if (!window.confirm(prompt)) return;

    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/settings/sessions/${encodeURIComponent(session.id)}`, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json" }
      });
      const result = await response.json();
      if (!response.ok) {
        setMessage(result.message || "Unable to end this session.");
        return;
      }

      if (session.current) {
        await signOut({ redirectTo: "/signin" });
        return;
      }
      setMessage(result.message || "Session signed out.");
      router.refresh();
    } catch {
      setMessage("Unable to reach the session service.");
    } finally {
      setBusy(false);
    }
  }

  async function terminateOthers() {
    if (!window.confirm("Sign out all other active devices? This device will stay signed in.")) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/settings/sessions/revoke-others", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json" }
      });
      const result = await response.json();
      if (!response.ok) {
        setMessage(result.message || "Unable to sign out other devices.");
        return;
      }
      setMessage(result.message);
      router.refresh();
    } catch {
      setMessage("Unable to reach the session service.");
    } finally {
      setBusy(false);
    }
  }

  const tabs: Array<{ href: string; label: string; key: View }> = [
    { href: "/settings/sessions", label: "Active Sessions", key: "active" },
    { href: "/settings/sessions/history", label: "Login History", key: "history" },
    { href: "/settings/sessions/devices", label: "Devices", key: "devices" }
  ];

  return <section className="session-management">
    <nav className="settings-tabs" aria-label="Session management">
      {tabs.map(tab => <a key={tab.key} href={tab.href} className={view === tab.key ? "active" : undefined} aria-current={view === tab.key ? "page" : undefined}>{tab.label}</a>)}
    </nav>
    <div className="session-stats" aria-label="Session summary">
      <article><strong>{activeCount}</strong><span>Active sessions</span></article>
      <article><strong>{devicesSeen}</strong><span>Approximate device profiles</span></article>
      <article><strong>{totalCount}</strong><span>Sessions recorded</span></article>
    </div>
    {view === "active" && <div className="session-actions">
      <p>Signing out other devices preserves this current session.</p>
      <button type="button" className="button button-danger" disabled={busy || activeCount < 2} onClick={terminateOthers}>Sign out other sessions</button>
    </div>}
    {message && <p className="session-message" role="status" aria-live="polite">{message}</p>}
    <div className="session-list">
      {sessions.length === 0
        ? <p className="settings-empty">{view === "active" ? "No active sessions were found." : "No sign-in history is available yet."}</p>
        : sessions.map(session => <article className="session-card" key={session.id}>
          <div className="session-card-heading">
            <div>
              <h3>{session.deviceName}{session.current && <span className="session-current">Current session</span>}</h3>
              <p>{session.browser} · {session.operatingSystem} · Last active {session.lastActiveLabel}</p>
            </div>
            <span className={`session-status session-status-${session.status.toLowerCase()}`}>{session.status}</span>
          </div>
          <dl className="session-details">
            <div><dt>Login time</dt><dd>{session.loginTimeLabel}</dd></div>
            <div><dt>Location</dt><dd>{session.location || "Unavailable"}</dd></div>
            <div><dt>Session expiry</dt><dd>{new Date(session.expiresAt).toISOString().replace("T", " ").slice(0, 16)} UTC</dd></div>
            {session.revocationReason && <div><dt>Ended</dt><dd>{session.revocationReason.replace(/_/g, " ").toLowerCase()}</dd></div>}
          </dl>
          {session.status === "Active" && <button type="button" className="button button-secondary" disabled={busy} onClick={() => terminate(session)}>
            {session.current ? "Sign out this device" : "Terminate session"}
          </button>}
        </article>)}
    </div>
    {view === "history" && <section className="session-security-events" aria-label="Recorded security events">
      <h3>Recorded security events</h3>
      <p className="settings-note">Separate from session records, this includes failed sign-in attempts linked to your account and security actions recorded by the app. Attempts for unknown accounts and system-wide events are not shown here.</p>
      {securityEvents.length === 0
        ? <p className="settings-empty">No recorded security events are available yet.</p>
        : <div className="session-list">
          {securityEvents.map(event => <article className="session-card" key={event.id}>
            <div className="session-card-heading">
              <div>
                <h3>{event.label}</h3>
                {event.context && <p>{event.context}</p>}
                {(event.deviceName || event.browser || event.operatingSystem) && <p>{[event.deviceName, event.browser, event.operatingSystem].filter(Boolean).join(" · ")}</p>}
              </div>
              <time dateTime={event.occurredAt}>{new Date(event.occurredAt).toISOString().replace("T", " ").slice(0, 16)} UTC</time>
            </div>
          </article>)}
        </div>}
    </section>}
    {totalCount > sessions.length && <p className="settings-note">Showing the most recent {sessions.length} of {totalCount} recorded sessions.</p>}
    <p className="settings-note">Device and browser details are inferred from request metadata and cannot reliably identify a unique physical device. Location is not collected, so it is shown as Unavailable.</p>
  </section>;
}
