"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

type VerifyState = {
  status: "checking" | "success" | "pending" | "error";
  message: string;
  orderNumber?: string;
};

function CheckoutCompleteContent() {
  const params = useSearchParams();
  const reference = params.get("reference") || params.get("trxref") || "";
  const [state, setState] = useState<VerifyState>({
    status: "checking",
    message: "Verifying your payment directly with Paystack…",
  });

  useEffect(() => {
    let active = true;
    async function verify() {
      if (!/^bsgco_[a-f0-9]{32}$/i.test(reference)) {
        setState({ status: "error", message: "A valid checkout payment reference was not found." });
        return;
      }
      try {
        const response = await fetch("/api/checkout/paystack/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reference }),
          cache: "no-store",
        });
        const result = await response.json().catch(() => ({}));
        if (!active) return;
        if (response.ok && result.success === true) {
          setState({
            status: "success",
            message: result.message || "Your payment has been verified and your order is confirmed.",
            orderNumber: result.orderNumber,
          });
        } else if (response.status === 402 || response.status === 502) {
          setState({
            status: "pending",
            message: result.message || result.error || "Payment has not been confirmed yet. You can retry verification shortly.",
          });
        } else {
          setState({
            status: "error",
            message: result.error || "We could not confirm this payment. Please contact support before trying to pay again.",
          });
        }
      } catch {
        if (active) setState({
          status: "pending",
          message: "We could not reach the verification service. Your payment may still be processing; please retry shortly.",
        });
      }
    }
    void verify();
    return () => { active = false; };
  }, [reference]);

  async function retry() {
    setState({ status: "checking", message: "Checking payment status again…" });
    try {
      const response = await fetch("/api/checkout/paystack/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference }),
        cache: "no-store",
      });
      const result = await response.json().catch(() => ({}));
      if (response.ok && result.success) {
        setState({ status: "success", message: result.message, orderNumber: result.orderNumber });
      } else {
        setState({ status: response.status === 402 || response.status === 502 ? "pending" : "error", message: result.message || result.error || "Payment is not confirmed yet." });
      }
    } catch {
      setState({ status: "pending", message: "Unable to reach verification service. Please try again shortly." });
    }
  }

  const success = state.status === "success";
  const pending = state.status === "pending" || state.status === "checking";
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 text-slate-900">
      <section className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-sm sm:p-10">
        <div className="text-5xl" aria-hidden="true">{success ? "✓" : pending ? "…" : "!"}</div>
        <p className="mt-4 text-xs font-black uppercase tracking-[0.2em] text-blue-700">BEST SALES GHANA</p>
        <h1 className="mt-2 text-2xl font-black">{success ? "Payment confirmed" : pending ? "Checking your payment" : "Payment needs attention"}</h1>
        <p role="status" aria-live="polite" className="mt-4 leading-7 text-slate-600">{state.message}</p>
        {state.orderNumber && (
          <div className="mt-5 rounded-xl bg-green-50 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-green-800">Your order number</p>
            <p className="mt-1 text-xl font-black text-green-900">{state.orderNumber}</p>
          </div>
        )}
        {pending && (
          <button type="button" onClick={retry} disabled={state.status === "checking"} className="mt-6 rounded-xl bg-blue-700 px-6 py-3 font-black text-white disabled:opacity-60">
            Check payment again
          </button>
        )}
        <div className="mt-6">
          <Link href="/listings" className="font-bold text-blue-700">Return to marketplace →</Link>
        </div>
      </section>
    </main>
  );
}

export default function CheckoutCompletePage() {
  return (
    <Suspense fallback={<main className="flex min-h-screen items-center justify-center bg-slate-50">Verifying payment…</main>}>
      <CheckoutCompleteContent />
    </Suspense>
  );
}
