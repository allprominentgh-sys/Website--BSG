"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/supabase-browser";

export default function AccountPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const supabase = supabaseBrowser();
    let active = true;

    const loadUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;
      if (user) {
        setEmail(user.email || "");
        const metadata = user.user_metadata || {};
        setName(String(metadata.full_name || metadata.name || metadata.first_name || ""));
      }
      setChecking(false);
    };

    void loadUser();
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const user = session?.user;
      if (user) {
        setEmail(user.email || "");
        const metadata = user.user_metadata || {};
        setName(String(metadata.full_name || metadata.name || metadata.first_name || ""));
      } else {
        setEmail("");
        setName("");
      }
      setChecking(false);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function handleLogout() {
    if (busy) return;
    setBusy(true);
    const { error } = await supabaseBrowser().auth.signOut();
    if (error) {
      console.error("Account logout failed:", error.message);
      setBusy(false);
      return;
    }
    router.replace("/login");
    router.refresh();
  }

  if (checking) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center px-5">
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-5 text-sm font-semibold text-slate-600 shadow-sm">
          Loading your account…
        </div>
      </main>
    );
  }

  if (!email) {
    return (
      <main className="min-h-[75vh] bg-gradient-to-b from-blue-50 via-slate-50 to-white px-4 py-12 sm:py-16">
        <section className="mx-auto max-w-lg rounded-3xl border border-white bg-white p-7 text-center shadow-xl shadow-blue-900/5 sm:p-10">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-blue-50 text-3xl" aria-hidden="true">👤</div>
          <p className="mt-6 text-xs font-black uppercase tracking-[0.2em] text-blue-700">Your BSG account</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-900">Welcome to your account</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">Sign in or create an account to manage your listings, messages and marketplace activity.</p>
          <div className="mt-7 grid gap-3 sm:grid-cols-2">
            <Link href="/login?next=%2Faccount" className="rounded-xl bg-blue-700 px-5 py-3.5 text-center text-sm font-bold text-white shadow-lg shadow-blue-700/20 transition hover:bg-blue-800">Sign in</Link>
            <Link href="/register" className="rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-center text-sm font-bold text-slate-700 transition hover:border-blue-300 hover:text-blue-800">Create account</Link>
          </div>
          <Link href="/sell" className="mt-6 inline-flex text-sm font-bold text-blue-700 hover:text-blue-900">Explore selling on BSG →</Link>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-[75vh] bg-gradient-to-b from-blue-50 via-slate-50 to-white px-4 py-10 sm:py-14">
      <div className="mx-auto max-w-3xl">
        <section className="overflow-hidden rounded-3xl border border-white bg-white shadow-xl shadow-blue-900/5">
          <div className="bg-gradient-to-r from-blue-900 via-blue-700 to-blue-500 px-6 py-8 text-white sm:px-9">
            <div className="text-3xl" aria-hidden="true">👋</div>
            <p className="mt-3 text-xs font-black uppercase tracking-[0.2em] text-blue-100">BEST SALES GHANA</p>
            <h1 className="mt-2 text-3xl font-black">Welcome back{name ? `, ${name}` : ""}!</h1>
            <p className="mt-2 break-all text-sm text-white/80">{email}</p>
          </div>
          <div className="grid grid-cols-2 gap-3 p-4 sm:gap-4 sm:p-8">
            <Link href="/dashboard" className="group min-h-32 rounded-2xl border border-blue-200 bg-blue-50/70 p-3 transition hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-md sm:min-h-36 sm:p-4">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-700 text-xl text-white shadow-sm" aria-hidden="true">▦</span>
              <h2 className="mt-3 text-sm font-extrabold text-slate-900 sm:text-base">My dashboard</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">Manage your account.</p>
            </Link>
            <Link href="/dashboard/saved-items" className="group min-h-32 rounded-2xl border border-slate-200 bg-white p-3 transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md sm:min-h-36 sm:p-4">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-rose-50 text-2xl text-rose-600" aria-hidden="true">♡</span>
              <h2 className="mt-3 text-sm font-extrabold text-slate-900 sm:text-base">Saved items</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">Your bookmarked products.</p>
            </Link>
            <Link href="/sell" className="group min-h-32 rounded-2xl border border-slate-200 bg-white p-3 transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md sm:min-h-36 sm:p-4">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-sky-50 text-xl text-sky-700" aria-hidden="true">＋</span>
              <h2 className="mt-3 text-sm font-extrabold text-slate-900 sm:text-base">My listings</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">Create or manage adverts.</p>
            </Link>
            <Link href="/chat" className="group min-h-32 rounded-2xl border border-slate-200 bg-white p-3 transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md sm:min-h-36 sm:p-4">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-xl text-slate-700" aria-hidden="true">✉</span>
              <h2 className="mt-3 text-sm font-extrabold text-slate-900 sm:text-base">Messages</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">Your buyer and seller chats.</p>
            </Link>
            <Link href="/listings" className="group col-span-2 flex min-h-20 items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 transition hover:border-blue-300 hover:bg-blue-50/50 sm:p-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-xl text-indigo-700" aria-hidden="true">⌕</span>
              <span className="min-w-0">
                <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">Explore marketplace</h2>
                <p className="mt-1 text-xs text-slate-500">Discover products and services.</p>
              </span>
              <span className="ml-auto text-lg text-slate-400" aria-hidden="true">→</span>
            </Link>
          </div>
          <div className="flex flex-col gap-3 border-t border-slate-100 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <Link href="/" className="text-sm font-semibold text-slate-500 hover:text-blue-700">Back to home</Link>
            <button type="button" onClick={handleLogout} disabled={busy} className="rounded-xl border border-red-200 px-5 py-3 text-sm font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-60">{busy ? "Signing out…" : "Sign out"}</button>
          </div>
        </section>
      </div>
    </main>
  );
}
