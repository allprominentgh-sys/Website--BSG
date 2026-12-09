"use client";

import Link from "next/link";
import { FormEvent, Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabaseBrowser } from "@/supabase-browser";

function VerifyEmailForm() {
  const supabase = supabaseBrowser();
  const router = useRouter();
  const searchParams = useSearchParams();

  const email = (searchParams.get("email") || "").trim().toLowerCase();
  const otpType = searchParams.get("type") === "email" ? "email" : "signup";
  const nextPath = searchParams.get("next") || "/dashboard";

  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    if (!email) {
      setError("Email address is missing. Please register again.");
      return;
    }

    if (!/^\d{6}$/.test(token)) {
      setError("Please enter the six-digit code sent to your email.");
      return;
    }

    setLoading(true);

    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email,
        token,
        type: otpType,
      });

      if (verifyError) {
        setError(verifyError.message);
        return;
      }

      const { data: sessionData } = await supabase.auth.getSession();

      if (sessionData.session) {
        setMessage("Email verified successfully. Redirecting...");
        const { data: profile } = await supabase
          .from("profiles")
          .select("account_type, profile_completed")
          .eq("id", sessionData.session.user.id)
          .maybeSingle();
        const destination =
          (profile?.account_type === "seller" || profile?.account_type === "business") &&
          profile?.profile_completed !== true
            ? "/complete-profile"
            : nextPath.startsWith("/") && !nextPath.startsWith("//")
              ? nextPath
              : "/dashboard";
        router.replace(destination);
        router.refresh();
      } else {
        setMessage("Email verified successfully. Please sign in.");
        router.replace("/login");
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Verification failed. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  async function resendCode() {
    setError("");
    setMessage("");

    if (!email) {
      setError("Email address is missing. Please register again.");
      return;
    }

    setResending(true);

    try {
      const { error: resendError } = otpType === "signup"
        ? await supabase.auth.resend({ type: "signup", email })
        : await supabase.auth.signInWithOtp({
            email,
            options: { shouldCreateUser: false },
          });

      if (resendError) {
        setError(resendError.message);
        return;
      }

      setToken("");
      setMessage(
        "A new verification email has been requested. Check your inbox and spam folder."
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to resend the verification email."
      );
    } finally {
      setResending(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-lg sm:p-8">
        <div className="mb-6 text-center">
          <Link
            href="/"
            className="text-xl font-extrabold text-blue-700"
          >
            BEST SALES GHANA
          </Link>

          <div className="mx-auto mt-6 flex h-16 w-16 items-center justify-center rounded-full bg-blue-50 text-3xl">
            ✉️
          </div>

          <h1 className="mt-5 text-2xl font-bold text-slate-900">
            {otpType === "email" ? "Sign In with Email Code" : "Verify Your Email"}
          </h1>

          <p className="mt-3 text-sm leading-6 text-slate-500">
            Enter the six-digit code sent to your email address:
          </p>

          <p className="mt-2 break-all font-semibold text-blue-700">
            {email || "Email address unavailable"}
          </p>
        </div>

        {message && (
          <div
            role="status"
            className="mb-5 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700"
          >
            {message}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleVerify} className="space-y-5">
          <div>
            <label
              htmlFor="otp"
              className="mb-2 block text-sm font-semibold text-slate-700"
            >
              Six-Digit Verification Code
            </label>

            <input
              id="otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={token}
              onChange={(event) =>
                setToken(
                  event.target.value.replace(/\D/g, "").slice(0, 6)
                )
              }
              placeholder="000000"
              required
              className="w-full rounded-xl border border-slate-300 px-4 py-4 text-center text-2xl font-bold tracking-[0.5em] outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <button
            type="submit"
            disabled={loading || token.length !== 6 || !email}
            className="w-full rounded-xl bg-blue-600 px-5 py-4 font-bold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Verifying..." : "Verify Email"}
          </button>
        </form>

        <div className="mt-6 text-center">
          <p className="text-sm text-slate-500">
            Did not receive your code?
          </p>

          <button
            type="button"
            onClick={resendCode}
            disabled={resending || !email}
            className="mt-2 font-semibold text-blue-600 hover:underline disabled:opacity-50"
          >
            {resending ? "Sending..." : "Resend Code"}
          </button>
        </div>

        <div className="mt-6 border-t pt-5 text-center">
          <Link
            href={otpType === "email" ? "/login" : "/register"}
            className="text-sm font-medium text-slate-500 hover:text-blue-600"
          >
            {otpType === "email" ? "Back to Sign In" : "Back to Registration"}
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-slate-50">
          <p className="text-sm text-slate-500">
            Loading verification...
          </p>
        </main>
      }
    >
      <VerifyEmailForm />
    </Suspense>
  );
}
