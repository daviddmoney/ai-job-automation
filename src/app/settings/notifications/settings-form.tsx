"use client";

import { useState, type FormEvent } from "react";

type Preferences = { emailJobAlerts: boolean; applicationUpdates: boolean };

export default function NotificationSettingsForm({ initial }: { initial: Preferences }) {
  const [preferences, setPreferences] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/settings/notifications", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(preferences)
      });
      const result = await response.json();
      setMessage(response.ok ? "Notification preferences saved." : result.message || "Unable to save preferences.");
    } catch {
      setMessage("Unable to reach the notification settings service.");
    } finally {
      setSaving(false);
    }
  }

  return <form className="settings-form" onSubmit={save}>
    <label className="settings-toggle">
      <input type="checkbox" checked={preferences.emailJobAlerts} onChange={event => setPreferences(value => ({ ...value, emailJobAlerts: event.target.checked }))} />
      <span><strong>Job opportunity emails</strong><small>Product updates about new opportunities matching your preferences.</small></span>
    </label>
    <label className="settings-toggle">
      <input type="checkbox" checked={preferences.applicationUpdates} onChange={event => setPreferences(value => ({ ...value, applicationUpdates: event.target.checked }))} />
      <span><strong>Application updates</strong><small>Non-security updates about activity in your application workspace.</small></span>
    </label>
    <button type="submit" disabled={saving}>{saving ? "Saving…" : "Save notification preferences"}</button>
    {message && <p role="status" aria-live="polite">{message}</p>}
  </form>;
}
