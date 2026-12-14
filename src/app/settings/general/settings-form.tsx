"use client";

import { useEffect, useState, type FormEvent } from "react";

const languages = [
  ["en", "English"],
  ["ar", "Arabic"],
  ["de", "German"],
  ["es", "Spanish"],
  ["fr", "French"],
  ["ha", "Hausa"],
  ["hi", "Hindi"],
  ["pt", "Portuguese"],
  ["sw", "Swahili"],
  ["yo", "Yoruba"]
];

export default function GeneralSettingsForm() {
  const [language, setLanguage] = useState("en");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/preferences/jobs", { cache: "no-store" })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Unable to load preferences.");
        if (active) setLanguage(result.preferences?.interfaceLanguage || "en");
      })
      .catch(error => {
        if (active) setMessage(error instanceof Error ? error.message : "Unable to load preferences.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/preferences/jobs", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interfaceLanguage: language })
      });
      const result = await response.json();
      setMessage(response.ok ? "General preference saved." : result.message || "Unable to save preference.");
    } catch {
      setMessage("Unable to reach the settings service.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p>Loading your preferences…</p>;
  return <form className="settings-form" onSubmit={save}>
    <label htmlFor="interface-language">Preferred interface language</label>
    <select id="interface-language" value={language} onChange={event => setLanguage(event.target.value)}>
      {languages.map(([code, label]) => <option value={code} key={code}>{label}</option>)}
    </select>
    <button type="submit" disabled={saving}>{saving ? "Saving…" : "Save preference"}</button>
    {message && <p role="status" aria-live="polite">{message}</p>}
  </form>;
}
