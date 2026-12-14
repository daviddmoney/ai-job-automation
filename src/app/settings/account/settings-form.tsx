"use client";

import { useState, type FormEvent } from "react";

export default function AccountSettingsForm({
  initialName,
  email,
  emailVerified
}: {
  initialName: string;
  email: string;
  emailVerified: boolean;
}) {
  const [name, setName] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/settings/account", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name })
      });
      const result = await response.json();
      if (response.ok && result.account?.name) setName(result.account.name);
      setMessage(response.ok ? "Profile saved." : result.message || "Unable to save profile.");
    } catch {
      setMessage("Unable to reach the account service.");
    } finally {
      setSaving(false);
    }
  }

  return <form className="settings-form" onSubmit={save}>
    <label htmlFor="account-name">Display name</label>
    <input id="account-name" autoComplete="name" minLength={2} maxLength={80} required value={name} onChange={event => setName(event.target.value)} />
    <label htmlFor="account-email">Email address</label>
    <input id="account-email" type="email" value={email} readOnly />
    <p className="settings-note">{emailVerified ? "Email address verified" : "Email address not verified"}</p>
    <button type="submit" disabled={saving}>{saving ? "Saving…" : "Save profile"}</button>
    {message && <p role="status" aria-live="polite">{message}</p>}
  </form>;
}
