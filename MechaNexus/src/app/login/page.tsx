"use client";

import { useRef, useState, type FormEvent } from "react";
import { ArrowRight, CircleAlert, Eye, EyeOff, GraduationCap, KeyRound, LoaderCircle, LockKeyhole, Mail, ShieldCheck, X } from "lucide-react";
import { Brand, Campus } from "@/components/Brand";
import "./login.css";

export default function LoginPage() {
  const help = useRef<HTMLDialogElement>(null);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    setLoading(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
      });
      if (response.ok) {
        window.location.replace("/");
        return;
      }
      setError(response.status === 401
        ? "Incorrect email or password. Check both and try again."
        : "Sign-in is unavailable right now. Try again in a moment.");
    } catch {
      setError("Unable to connect. Check your connection and try again.");
    }
    setLoading(false);
  }

  return (
    <main className="login">
      <div className="scene">
        <Campus />
        <Brand />
        <div className="caption">
          <span>Faculty portal</span>
          <p>Daily Challenge Tracker</p>
        </div>
      </div>
      <div className="login-side">
        <form className="login-form" onSubmit={signIn}>
          <span className="login-icon"><GraduationCap size={32} /></span>
          <h1>Welcome back</h1>
          <p>Sign in to your MechaNexus workspace.</p>
          {error && <div role="alert"><CircleAlert size={18} />{error}</div>}
          <label htmlFor="email">College email</label>
          <div className="field">
            <Mail size={19} />
            <input id="email" name="email" type="email" autoComplete="username"
              required placeholder="you@college.edu" />
          </div>
          <div className="password-row">
            <label htmlFor="password">Password</label>
            <button type="button" className="link" onClick={() => help.current?.showModal()}>
              Forgot password?
            </button>
          </div>
          <div className="field">
            <LockKeyhole size={19} />
            <input id="password" name="password" type={visible ? "text" : "password"}
              required placeholder="Enter your password" autoComplete="current-password" />
            <button type="button" className="icon-button" aria-label={visible ? "Hide password" : "Show password"}
              onClick={() => setVisible(!visible)}>
              {visible ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </div>
          <button className="primary submit" disabled={loading}>
            {loading ? <><LoaderCircle className="spin" size={19} />Signing in…</> : <>Sign in<ArrowRight size={19} /></>}
          </button>
          <div className="staff-note"><ShieldCheck size={17} />Authorized staff only</div>
        </form>
      </div>
      <dialog ref={help} aria-labelledby="help-title">
        <button className="icon-button" aria-label="Close" onClick={() => help.current?.close()}><X size={20} /></button>
        <span className="login-icon"><KeyRound size={24} /></span>
        <h2 id="help-title">Forgot your password?</h2>
        <p>Contact your department administrator to reset your password. Include your college email so they can find your account.</p>
        <button className="primary" onClick={() => help.current?.close()}>Back to sign in</button>
      </dialog>
    </main>
  );
}
