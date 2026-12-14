"use client";

import { useActionState, useState } from "react";
import { credentialsSignIn, googleSignIn } from "./actions";
import OtpCountdown from "../otp-countdown";

export default function SignInForm({ googleEnabled }: { googleEnabled: boolean }) {
  const [signInState, signInAction, signInPending] = useActionState(credentialsSignIn, { error: "" });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [method, setMethod] = useState("TOTP");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [codeExpiresAt, setCodeExpiresAt] = useState<number | null>(null);
  async function sendCode() {
    setBusy(true); setMessage(""); setCodeExpiresAt(null);
    try {
      const response = await fetch("/api/auth/send-2fa-code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
      const data = await response.json();
      setMessage(data.message || (response.ok ? "A sign-in code has been sent to your verified email." : "Unable to send a sign-in code."));
      if (response.ok) setCodeExpiresAt(Date.now() + 5 * 60 * 1000);
    } catch { setMessage("Unable to reach the server."); }
    finally { setBusy(false); }
  }
  return <>
    <form action={signInAction} style={{ display: "grid", gap: 14, marginTop: 28 }}>
      <label style={{ display: "grid", gap: 6 }}>Email address<input name="email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} style={field}/></label>
      <label style={{ display: "grid", gap: 6 }}>Password<div className="password-field"><input className="password-field-input" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} style={field}/><button className="password-visibility-toggle" type="button" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} title={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(value => !value)}><PasswordVisibilityIcon visible={showPassword}/></button></div></label>
      <label style={{ display: "grid", gap: 6 }}>Second-factor method<select name="secondFactorMethod" value={method} onChange={e=>setMethod(e.target.value)} style={field}><option value="TOTP">Authenticator app</option><option value="EMAIL">Email code</option></select></label>
      <label style={{ display: "grid", gap: 6 }}>Authenticator code or one-time recovery code<input name="secondFactorCode" autoComplete="one-time-code" inputMode="text" maxLength={16} style={field} placeholder="6-digit code or 16-character recovery code"/></label>
      {method === "EMAIL" && <><button type="button" disabled={busy || !email || !password} onClick={sendCode} style={secondary}>{busy ? "Sending…" : "Send email sign-in code"}</button><OtpCountdown expiresAt={codeExpiresAt} label="Sign-in code expires in" expiredMessage="The sign-in code has expired. Request a new code."/></>}
      <button type="submit" disabled={signInPending} style={primary}>{signInPending ? "Signing in…" : "Sign in securely"}</button>
    </form>
    {googleEnabled && <form action={googleSignIn} style={{ marginTop: 12 }}><button type="submit" style={secondary}>Continue with Google</button></form>}
    {signInState.error && <p role="alert" style={{ lineHeight: 1.6 }}>{signInState.error}</p>}
    {message && <p role="status" style={{ lineHeight: 1.6 }}>{message}</p>}
  </>;
}
const field={width:"100%",padding:"12px 14px",border:"1px solid #d8deea",borderRadius:9,fontSize:15};
const primary={width:"100%",padding:"13px 16px",border:0,borderRadius:9,background:"#24458b",color:"white",fontWeight:700,fontSize:15,cursor:"pointer"};
const secondary={width:"100%",padding:"13px 16px",border:"1px solid #d8deea",borderRadius:9,background:"white",color:"#172033",fontWeight:700,fontSize:15,cursor:"pointer"};
function PasswordVisibilityIcon({visible}:{visible:boolean}){return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{visible&&<path d="m3 3 18 18"/>}</svg>}
