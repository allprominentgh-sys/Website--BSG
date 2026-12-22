
"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/supabase-browser";

function getSafeNextPath(): string {
  const params = new URLSearchParams(window.location.search);
  const next = params.get("next");

  if (
    !next ||
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.startsWith("/auth/callback")
  ) {
    return "/dashboard";
  }

  return next;
}

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [otpLoading, setOtpLoading] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [socialLoading, setSocialLoading] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setError("");
    setLoading(true);

    try {
      const supabase = supabaseBrowser();
      const cleanEmail = email.trim().toLowerCase();

      const { data, error: signInError } =
        await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

      if (signInError) {
        if (
          signInError.code === "email_not_confirmed" ||
          signInError.message
            .toLowerCase()
            .includes("email not confirmed")
        ) {
          router.push(
            `/verify-email?email=${encodeURIComponent(cleanEmail)}`
          );
          return;
        }

        setError(
          "Unable to sign in. Please check your email and password and try again."
        );
        return;
      }

      if (!data.user || !data.session) {
        setError(
          "Your login could not be completed. Please try again."
        );
        return;
      }

      router.replace(getSafeNextPath());
      router.refresh();
    } catch (err) {
      console.error("Login error:", err);
      setError("Unable to sign in. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleEmailOtp() {
    setError("");
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail) {
      setError("Enter your email address first.");
      return;
    }

    setOtpLoading(true);
    try {
      const supabase = supabaseBrowser();
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: { shouldCreateUser: false },
      });

      if (otpError) {
        setError(otpError.message);
        return;
      }

      router.push(
        `/verify-email?email=${encodeURIComponent(cleanEmail)}&type=email&next=${encodeURIComponent(getSafeNextPath())}`
      );
    } catch (err) {
      console.error("Email OTP request failed:", err);
      setError("We could not send your sign-in code. Please try again.");
    } finally {
      setOtpLoading(false);
    }
  }

  async function handleSocialLogin(
    provider: "google" | "apple"
  ) {
    setError("");
    setSocialLoading(provider);

    try {
      const supabase = supabaseBrowser();

      const nextPath = getSafeNextPath();

      const callbackUrl = new URL(
        "/auth/callback",
        window.location.origin
      );

      callbackUrl.searchParams.set("next", nextPath);

      const { error: oauthError } =
        await supabase.auth.signInWithOAuth({
          provider,
          options: {
            redirectTo: callbackUrl.toString(),
          },
        });

      if (oauthError) {
        console.error(
          `${provider} login error:`,
          oauthError
        );

        setError(
          `${
            provider === "google" ? "Google" : "Apple"
          } sign-in is currently unavailable. Please try again.`
        );

        setSocialLoading("");
      }
    } catch (err) {
      console.error("Social login error:", err);

      setError(
        "Unable to start social sign-in. Please try again."
      );

      setSocialLoading("");
    }
  }

  return (
    <main className="bsg-login-scene">
      <div className="bsg-login-glow bsg-login-glow-one" aria-hidden="true" />
      <div className="bsg-login-glow bsg-login-glow-two" aria-hidden="true" />
      <div className="bsg-login-orbit bsg-login-orbit-left" aria-hidden="true">
        <div className="bsg-login-orbit-card"><span>▥</span><strong>Discover</strong><small>Products across Ghana</small></div>
        <div className="bsg-login-orbit-card"><span>↗</span><strong>Grow</strong><small>Reach more customers</small></div>
        <div className="bsg-login-orbit-card"><span>◇</span><strong>Connect</strong><small>Buy • Sell • Connect</small></div>
      </div>

      <section className="bsg-login-panel" aria-labelledby="bsg-login-title">
        <Link href="/" className="bsg-login-brand" aria-label="BEST SALES GHANA home">
          <span className="bsg-login-logo">BSG</span>
          <span><strong>BEST SALES GHANA</strong><small>ALL PROMINENT GHANA LIMITED</small></span>
        </Link>

        <div className="bsg-login-heading">
          <p className="bsg-login-eyebrow">YOUR MARKETPLACE, YOUR WAY</p>
          <h1 id="bsg-login-title">Welcome back</h1>
          <p>Sign in to buy, sell, advertise and connect.</p>
        </div>

        <form onSubmit={handleSubmit} className="bsg-login-form">
          <label htmlFor="email">Email address</label>
          <input id="email" name="email" type="email" autoComplete="email" required value={email}
            onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />

          <div className="bsg-login-password-label">
            <label htmlFor="password">Password</label>
            <Link href="/forgot-password">Forgot password?</Link>
          </div>
          <div className="bsg-login-password">
            <input id="password" name="password" type={showPassword ? "text" : "password"}
              autoComplete="current-password" required value={password}
              onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" />
            <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}>
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>

          <div className="bsg-login-options">
            <label><input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} /> Remember me</label>
            <button type="button" onClick={handleEmailOtp} disabled={loading || otpLoading || Boolean(socialLoading)}>
              {otpLoading ? "Sending code…" : "Email me a sign-in code"}
            </button>
          </div>

          {error && <div role="alert" className="bsg-login-error">{error}</div>}

          <button type="submit" disabled={loading || otpLoading || Boolean(socialLoading)} className="bsg-login-submit">
            {loading ? "Signing in…" : "Sign in"}
            <span aria-hidden="true">→</span>
          </button>
        </form>

        <div className="bsg-login-divider"><span>or continue with</span></div>
        <div className="bsg-login-socials">
          <button type="button" onClick={() => handleSocialLogin("google")} disabled={Boolean(socialLoading)}>
            <span className="bsg-google-mark" aria-hidden="true">G</span>{socialLoading === "google" ? "Connecting…" : "Google"}
          </button>
          <button type="button" onClick={() => handleSocialLogin("apple")} disabled={Boolean(socialLoading)}>
            <span className="bsg-apple-mark" aria-hidden="true">●</span>{socialLoading === "apple" ? "Connecting…" : "Apple"}
          </button>
        </div>

        <p className="bsg-login-register">New to BEST SALES GHANA? <Link href="/register">Create an account</Link></p>
        <p className="bsg-login-legal">By continuing, you agree to our <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy Policy</Link>.</p>
      </section>

      <div className="bsg-login-mobile-note">A smarter way to buy, sell and connect in Ghana.</div>
    </main>
  );
}
