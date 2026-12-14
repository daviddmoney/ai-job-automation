"use client";
import { useEffect, useState, type FormEvent } from "react";

type Preferences = {
  preferredCountries: string[];
  preferredRegions: string[];
  preferredCities: string[];
  preferredWorkModes: string[];
  preferredJobTitles: string[];
  employmentTypes: string[];
  jobCategories: string[];
  interfaceLanguage: string;
  nativeLanguage: string | null;
  jobDescriptionLanguage: string;
  applicationLanguage: string;
  communicationLanguage: string;
  additionalLanguages: string[];
  worldwideSearch: boolean;
};

const empty: Preferences = {
  preferredCountries: [],
  preferredRegions: [],
  preferredCities: [],
  preferredWorkModes: [],
  preferredJobTitles: [],
  employmentTypes: [],
  jobCategories: [],
  interfaceLanguage: "en",
  nativeLanguage: "",
  jobDescriptionLanguage: "en",
  applicationLanguage: "en",
  communicationLanguage: "en",
  additionalLanguages: [],
  worldwideSearch: true
};
const split = (value: string) => value.split(",").map(item => item.trim()).filter(Boolean);
const field = { display: "grid", gap: 6, marginBottom: 14 } as const;
const input = { boxSizing: "border-box" as const, width: "100%", padding: 10, border: "1px solid #ccd3df", borderRadius: 8 };
const languageFields = [
  ["nativeLanguage", "Native language"],
  ["jobDescriptionLanguage", "Preferred job-posting language"],
  ["applicationLanguage", "Application language"],
  ["communicationLanguage", "Employer communication language"]
] as const;

export default function JobPreferencesForm({ section = "jobs" }: { section?: "jobs" | "languages" }) {
  const [data, setData] = useState<Preferences>(empty);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/preferences/jobs", { cache: "no-store" })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Unable to load saved preferences.");
        if (active && result.preferences) setData({ ...empty, ...result.preferences });
      })
      .catch(error => {
        if (active) setMessage(error instanceof Error ? error.message : "Unable to load saved preferences.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  function update<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    setData(previous => ({ ...previous, [key]: value }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    const payload = section === "jobs"
      ? {
          preferredCountries: data.preferredCountries,
          preferredRegions: data.preferredRegions,
          preferredCities: data.preferredCities,
          preferredWorkModes: data.preferredWorkModes,
          preferredJobTitles: data.preferredJobTitles,
          employmentTypes: data.employmentTypes,
          jobCategories: data.jobCategories,
          worldwideSearch: data.worldwideSearch
        }
      : {
          nativeLanguage: data.nativeLanguage?.trim() || null,
          jobDescriptionLanguage: data.jobDescriptionLanguage,
          applicationLanguage: data.applicationLanguage,
          communicationLanguage: data.communicationLanguage,
          additionalLanguages: data.additionalLanguages
        };

    try {
      const response = await fetch("/api/preferences/jobs", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const result = await response.json();
      setMessage(response.ok ? "Preferences saved successfully." : result.message || "Unable to save preferences.");
    } catch {
      setMessage("Unable to reach the server.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p>Loading your preferences…</p>;

  return <form className="form-card" onSubmit={save} style={{ background: "var(--panel)", border: "1px solid #e5e9f0", borderRadius: 14, padding: 22 }}>
    {section === "jobs" ? <>
      <label style={field}><strong>Preferred job titles</strong><input style={input} value={data.preferredJobTitles.join(", ")} onChange={event => update("preferredJobTitles", split(event.target.value))} placeholder="Financial Analyst, Project Manager"/></label>
      <label style={field}><strong>Industries</strong><input style={input} value={data.jobCategories.join(", ")} onChange={event => update("jobCategories", split(event.target.value))} placeholder="Accounting, Finance, Engineering"/></label>
      <label style={field}><strong>Preferred countries</strong><input style={input} value={data.preferredCountries.join(", ")} onChange={event => update("preferredCountries", split(event.target.value))} placeholder="Nigeria, United Kingdom, Canada"/></label>
      <label style={field}><strong>Preferred states / regions</strong><input style={input} value={data.preferredRegions.join(", ")} onChange={event => update("preferredRegions", split(event.target.value))} placeholder="Lagos, England, Ontario"/></label>
      <label style={field}><strong>Preferred cities</strong><input style={input} value={data.preferredCities.join(", ")} onChange={event => update("preferredCities", split(event.target.value))} placeholder="Lagos, London, Toronto"/></label>
      <fieldset style={{ border: 0, padding: 0, margin: "0 0 18px" }}>
        <legend style={{ fontWeight: 700, marginBottom: 8 }}>Work arrangements</legend>
        {["ONSITE", "HYBRID", "REMOTE", "FLEXIBLE"].map(mode => <label key={mode} style={{ display: "inline-flex", alignItems: "center", gap: 6, marginRight: 16, marginBottom: 8 }}>
          <input type="checkbox" checked={data.preferredWorkModes.includes(mode)} onChange={event => update("preferredWorkModes", event.target.checked ? [...data.preferredWorkModes, mode] : data.preferredWorkModes.filter(item => item !== mode))}/>{mode.toLowerCase()}
        </label>)}
      </fieldset>
      <label style={field}><strong>Employment types</strong><input style={input} value={data.employmentTypes.join(", ")} onChange={event => update("employmentTypes", split(event.target.value))} placeholder="Full-time, Contract, Internship"/></label>
      <label style={{ display: "flex", alignItems: "center", gap: 10, margin: "16px 0" }}><input type="checkbox" checked={data.worldwideSearch} onChange={event => update("worldwideSearch", event.target.checked)}/> Search worldwide, beyond my selected locations</label>
    </> : <>
      <p>Choose the languages used to match and prepare job postings. Existing preferences are retained when you update this section.</p>
      {languageFields.map(([key, label]) => <label key={key} style={field}><strong>{label}</strong><input style={input} value={data[key] ?? ""} onChange={event => update(key, event.target.value)} placeholder="Language code, e.g. en, fr, de, es"/></label>)}
      <label style={field}><strong>Additional languages</strong><input style={input} value={data.additionalLanguages.join(", ")} onChange={event => update("additionalLanguages", split(event.target.value))} placeholder="fr, de, es, ar, yo"/></label>
    </>}
    <button disabled={saving} type="submit">{saving ? "Saving…" : "Save preferences"}</button>
    {message && <p role="status" aria-live="polite" style={{ color: "#3657a7" }}>{message}</p>}
  </form>;
}