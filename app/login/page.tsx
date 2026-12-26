"use client";

import { useState, type FormEvent } from "react";
import { Button, Field } from "@/components/ui";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const signIn = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (response.ok) return location.assign("/");
      setError((await response.json()).error || "Could not sign in.");
    } catch {
      setError("Could not connect. Check your internet connection.");
    }
    setBusy(false);
  };

  return (
    <main className="login">
      <form className="card" onSubmit={signIn}>
        <div className="mark">GE</div>
        <h1>Goyal Enterprises</h1>
        <p className="muted">Sign in to the inventory workspace.</p>
        <div className="stack">
          <Field label="Email" id="email" type="email" autoComplete="username" required value={email} onChange={setEmail} />
          <Field label="Password" id="password" type="password" autoComplete="current-password" required value={password} onChange={setPassword} />
          {error && <div className="notice" role="alert" style={{ margin: 0 }}>{error}</div>}
          <Button type="submit" className="primary" loading={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </Button>
        </div>
      </form>
    </main>
  );
}
