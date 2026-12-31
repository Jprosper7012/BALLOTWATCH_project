"use client";

import { useState, type FormEvent } from "react";

export default function Login() {
  const [challenge, setChallenge] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const body = challenge
      ? { code: form.get("code") }
      : { email: form.get("email"), password: form.get("password") };
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) {
        setError(data?.error ?? "Sign-in failed. Please try again.");
        setChallenge(false);
        return;
      }
      if (challenge) window.location.replace(new URL("/", window.location.origin).href);
      else setChallenge(true);
    } catch {
      setError("Unable to connect. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-screen flex items-center justify-center px-4 py-8">
      <form onSubmit={submit} className="card auth-card p-7 sm:p-9 space-y-4 w-full max-w-[420px]">
        <div className="shell-brand-mark w-11 h-11 rounded-[13px] grid place-items-center">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M4 5h16v14H4z"/><path d="m8 12 3 3 5-6"/></svg>
        </div>
        <div><h1 className="text-[26px] font-semibold tracking-tight">BallotWatch sign in</h1>
        <p className="text-sm text-[var(--muted)] mt-2">Access your authorised election monitoring workspace.</p></div>
        {challenge ? (
          <label className="field-label">Authenticator or recovery code
            <input className="input mt-1" name="code" required autoComplete="one-time-code" autoFocus />
          </label>
        ) : (
          <>
            <label className="field-label">Email
              <input className="input mt-1" name="email" type="email" required autoComplete="username" />
            </label>
            <label className="field-label">Password
              <input className="input mt-1" name="password" type="password" required autoComplete="current-password" />
            </label>
          </>
        )}
        {error && <p role="alert" className="text-sm text-[var(--red)]">{error}</p>}
        <button className="btn btn-primary w-full !py-3" disabled={busy}>{challenge ? "Verify code" : "Sign in"}</button>
        {challenge && <button type="button" className="btn" onClick={() => { setChallenge(false); setError(""); }}>Start again</button>}
      </form>
    </main>
  );
}
