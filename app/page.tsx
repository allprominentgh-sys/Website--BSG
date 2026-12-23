
"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/supabase-browser";
import LatestListings from "@/components/LatestListings";
import CategoryShowcase from "@/components/CategoryShowcase";
import AppInstallSection from "@/components/AppInstallSection";

const categories = [
  { icon: "🚗", name: "Vehicles", href: "/categories/vehicles" },
  { icon: "🏠", name: "Property", href: "/categories/property" },
  { icon: "📱", name: "Electronics", href: "/categories/electronics" },
  { icon: "⚙️", name: "Machinery", href: "/categories/machinery" },
  { icon: "🌾", name: "Agriculture", href: "/categories/agriculture" },
  { icon: "🛠️", name: "Services", href: "/categories/services" },
];

export default function HomePage() {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState(false);
  const [welcomeName, setWelcomeName] = useState("");
  const [authChecked, setAuthChecked] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [enquirySending, setEnquirySending] = useState(false);
  const [enquiryStatus, setEnquiryStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    const supabase = supabaseBrowser();
    let active = true;

    void supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return;
      setSignedIn(!error && Boolean(data.user));
      const metadata = data.user?.user_metadata;
      setWelcomeName(String(metadata?.full_name || metadata?.name || data.user?.email?.split("@")[0] || ""));
      setAuthChecked(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setSignedIn(Boolean(session?.user));
      const metadata = session?.user?.user_metadata;
      setWelcomeName(String(metadata?.full_name || metadata?.name || session?.user?.email?.split("@")[0] || ""));
      setAuthChecked(true);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function handleEnquirySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (enquirySending) return;
    setEnquirySending(true);
    setEnquiryStatus(null);
    const form = event.currentTarget;
    const payload = Object.fromEntries(new FormData(form).entries());
    try {
      const response = await fetch("/api/enquiries", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error || "Your enquiry could not be sent.");
      form.reset();
      setEnquiryStatus({ type: "success", message: result?.message || "Thank you. Your enquiry has been sent." });
    } catch (error) {
      setEnquiryStatus({ type: "error", message: error instanceof Error ? error.message : "Please try again shortly." });
    } finally {
      setEnquirySending(false);
    }
  }

  async function handleQuickLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loginBusy) return;
    setLoginBusy(true);
    setLoginError("");
    try {
      const { data, error } = await supabaseBrowser().auth.signInWithPassword({ email: loginEmail.trim().toLowerCase(), password: loginPassword });
      if (error) {
        if (error.code === "email_not_confirmed" || error.message.toLowerCase().includes("email not confirmed")) {
          router.push(`/verify-email?email=${encodeURIComponent(loginEmail.trim().toLowerCase())}`);
          return;
        }
        setLoginError("Unable to sign in. Check your email and password and try again.");
        return;
      }
      if (!data.user || !data.session) {
        setLoginError("Your sign-in could not be completed. Please try again.");
        return;
      }
      setLoginOpen(false);
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setLoginError("Unable to sign in right now. Please try again.");
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    const { error } = await supabaseBrowser().auth.signOut();
    if (error) {
      console.error("Marketplace logout failed:", error.message);
      setLoggingOut(false);
      return;
    }
    setSignedIn(false);
    router.replace("/");
    router.refresh();
  }

  const accountAction = signedIn ? (
    <button type="button" onClick={handleLogout} disabled={loggingOut}
      className="rounded-xl border border-blue-700 px-5 py-3 font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-60">
      {loggingOut ? "Logging out..." : "Logout"}
    </button>
  ) : (
    <Link href="/login" className="rounded-xl border border-blue-700 px-5 py-3 font-bold text-blue-700 hover:bg-blue-50">
      {authChecked ? "Login" : "…"}
    </Link>
  );

  return (
    <main className="min-h-screen bg-slate-50">
      <section className="bsg-home-hero relative overflow-hidden bg-gradient-to-br from-blue-700 via-blue-600 to-cyan-400">
        <button type="button" onClick={() => { setLoginError(""); setLoginOpen(true); }} className="bsg-hero-login">Login</button>
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-white/10" />
        <div className="absolute -bottom-40 -left-32 h-96 w-96 rounded-full bg-white/10" />

        <div className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-20 lg:px-8 lg:py-28">
          {signedIn && (
            <div className="mb-8 inline-flex max-w-full flex-wrap items-center gap-2 rounded-2xl border border-white/30 bg-white/15 px-5 py-3 text-white shadow-lg backdrop-blur-xl" role="status">
              <span className="text-xl" aria-hidden="true">👋</span>
              <span className="font-semibold">Welcome back{welcomeName ? `, ${welcomeName}` : ""}!</span>
              <span className="text-white/80">Good to have you on BEST SALES GHANA.</span>
            </div>
          )}
          <div className="max-w-4xl">
            <p className="mb-5 text-sm font-black uppercase tracking-[0.2em] text-cyan-100">
              Ghana&apos;s Marketplace
            </p>

            <h1 className="text-[2.65rem] font-black leading-[0.98] tracking-tight text-white sm:text-6xl lg:text-7xl">
              Buy.<br />
              Sell.<br />
              <span className="text-cyan-100">Connect.</span>
            </h1>

            <p className="mt-4 max-w-3xl text-base leading-7 text-white/90 sm:mt-6 sm:text-xl sm:leading-8">
              Discover products, vehicles, property, machinery, equipment,
              services and business opportunities from sellers across Ghana.
            </p>

            <form
              action="/listings"
              method="GET"
              className="mt-6 rounded-2xl border border-white/30 bg-white/15 p-2 shadow-xl backdrop-blur-xl sm:mt-8"
            >
              <div className="grid gap-2 sm:grid-cols-[1fr_180px_auto]">
                <div className="flex min-w-0 items-center rounded-xl bg-white px-4">
                  <span className="mr-3 text-xl text-slate-400">🔎</span>
                  <input
                    type="text"
                    name="q"
                    placeholder="What are you looking for?"
                    className="w-full min-w-0 border-0 bg-white py-4 text-slate-900 placeholder:text-slate-500 outline-none focus:ring-0"
                  />
                </div>

                <select
                  name="category"
                  defaultValue=""
                  className="rounded-xl border-0 bg-white px-4 py-4 text-slate-800 outline-none focus:ring-2 focus:ring-blue-300"
                >
                  <option value="">All categories</option>
                  <option value="vehicles">Vehicles</option>
                  <option value="property">Property</option>
                  <option value="electronics">Electronics</option>
                  <option value="machinery">Machinery</option>
                  <option value="agriculture">Agriculture</option>
                  <option value="services">Services</option>
                </select>

                <button
                  type="submit"
                  className="rounded-xl bg-blue-700 px-7 py-4 font-bold text-white transition hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  Search
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-black uppercase tracking-widest text-blue-700">Explore</p>
            <h2 className="mt-2 text-3xl font-black text-slate-900">Popular Categories</h2>
            <p className="mt-2 text-slate-500">Find what you need from sellers across Ghana.</p>
          </div>
          <Link href="/categories" className="font-bold text-blue-700 hover:text-blue-900">
            View all categories →
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {categories.map((category) => (
            <Link
              key={category.name}
              href={category.href}
              className="group rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm transition hover:-translate-y-1 hover:border-blue-200 hover:shadow-xl"
            >
              <div className="text-4xl">{category.icon}</div>
              <div className="mt-4 font-bold text-slate-800 group-hover:text-blue-700">
                {category.name}
              </div>
            </Link>
          ))}
        </div>
      </section>

      <CategoryShowcase />

      <section className="border-y border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-sm font-black uppercase tracking-widest text-blue-700">Marketplace</p>
              <h2 className="mt-2 text-3xl font-black text-slate-900">Latest Listings</h2>
              <p className="mt-2 text-slate-500">
                Browse products and opportunities available on BEST SALES GHANA.
              </p>
            </div>
            <Link href="/listings" className="font-bold text-blue-700 hover:text-blue-900">
              View all listings →
            </Link>
          </div>

          <div className="mb-8 overflow-hidden rounded-2xl bg-gradient-to-r from-blue-900 via-blue-700 to-cyan-500 p-7 text-white shadow-xl sm:p-10">
            <p className="text-sm font-bold uppercase tracking-widest text-cyan-100">
              Sell on BEST SALES GHANA
            </p>
            <h3 className="mt-2 text-2xl font-black sm:text-3xl">
              Put your products in front of Ghanaian buyers.
            </h3>
            <p className="mt-3 max-w-2xl text-white/85">
              Create your listing, advertise your business and connect directly
              with potential customers.
            </p>
            <Link
              href="/sell"
              className="mt-6 inline-flex rounded-xl bg-white px-6 py-3 font-black text-blue-800 hover:bg-cyan-100"
            >
              Post Your Ad
            </Link>
          </div>

          <LatestListings />
        </div>
      </section>

      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="rounded-3xl bg-slate-950 p-8 text-white sm:p-12">
            <p className="text-sm font-black uppercase tracking-widest text-cyan-400">
              BEST SALES GHANA DELIVERY
            </p>
            <h2 className="mt-3 text-3xl font-black sm:text-4xl">
              Buy with delivery and tracking.
            </h2>
            <p className="mt-4 max-w-3xl text-white/70">
              Buyers can choose BEST SALES GHANA delivery when available.
              Eligible orders will receive a tracking number and delivery
              status updates.
            </p>

            <div className="mt-8 grid gap-4 md:grid-cols-3">
              <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
                <div className="text-3xl">🚚</div>
                <h3 className="mt-3 font-black">Company Delivery</h3>
                <p className="mt-2 text-sm text-white/60">
                  Businesses can manage deliveries through the marketplace.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
                <div className="text-3xl">📦</div>
                <h3 className="mt-3 font-black">Optional Seller Delivery</h3>
                <p className="mt-2 text-sm text-white/60">
                  Individual sellers can use their own delivery service or
                  offer BEST SALES GHANA delivery.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
                <div className="text-3xl">📍</div>
                <h3 className="mt-3 font-black">Order Tracking</h3>
                <p className="mt-2 text-sm text-white/60">
                  Buyers can track eligible orders using their tracking number.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="rounded-3xl bg-blue-700 p-8 text-white sm:p-12 lg:flex lg:items-center lg:justify-between">
            <div>
              <p className="text-sm font-black uppercase tracking-widest text-cyan-100">
                For Sellers &amp; Businesses
              </p>
              <h2 className="mt-3 text-3xl font-black sm:text-4xl">
                Ready to sell on BEST SALES GHANA?
              </h2>
              <p className="mt-4 max-w-2xl text-white/80">
                Post your products, promote your business and connect with
                customers across Ghana.
              </p>
            </div>
            <Link
              href="/sell"
              className="mt-7 inline-flex shrink-0 rounded-xl bg-white px-7 py-4 font-black text-blue-700 hover:bg-cyan-100 lg:mt-0"
            >
              Create a Listing
            </Link>
          </div>
        </div>
      </section>

      <AppInstallSection />

      <footer className="bg-slate-950 text-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid gap-10 sm:grid-cols-2 md:grid-cols-4">
            <div className="md:col-span-2">
              <div className="text-2xl font-black">BEST SALES GHANA</div>
              <p className="mt-3 max-w-md text-sm leading-6 text-slate-400">
                Ghana&apos;s marketplace for products, vehicles, property,
                services, machinery, equipment and business opportunities.
              </p>
              <p className="mt-4 text-sm font-semibold text-cyan-400">
                Buy • Sell • Advertise • Connect
              </p>
            </div>

            <div>
              <h3 className="font-bold">Marketplace</h3>
              <div className="mt-4 space-y-3 text-sm text-slate-400">
                <Link href="/categories" className="block hover:text-white">Categories</Link>
                <Link href="/listings" className="block hover:text-white">Listings</Link>
                <Link href="/sell" className="block hover:text-white">Sell</Link>
                <Link href="/login" className="block hover:text-white">Login</Link>
              </div>
            </div>

            <div>
              <h3 className="font-bold">Company</h3>
              <div className="mt-4 space-y-3 text-sm text-slate-400">
                <Link href="/about" className="block hover:text-white">About Us</Link>
                <Link href="/contact" className="block hover:text-white">Contact</Link>
                <Link href="/help" className="block hover:text-white">Help Centre</Link>
                <Link href="/terms" className="block hover:text-white">Terms &amp; Conditions</Link>
                <Link href="/privacy" className="block hover:text-white">Privacy Policy</Link>
              </div>
            </div>
          </div>

          <section className="mt-12 rounded-3xl border border-white/10 bg-white/[0.06] p-6 shadow-2xl sm:p-8" aria-labelledby="footer-enquiry-title">
            <div className="grid gap-8 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.2em] text-cyan-400">We are here to help</p>
                <h3 id="footer-enquiry-title" className="mt-3 text-2xl font-black sm:text-3xl">Have an enquiry?</h3>
                <p className="mt-3 max-w-md text-sm leading-6 text-slate-400">Send our team a message about buying, selling, advertising, partnerships or using the marketplace. We will get back to you by email.</p>
              </div>
              <form onSubmit={handleEnquirySubmit} className="grid gap-4 sm:grid-cols-2">
                <div className="sr-only" aria-hidden="true"><label htmlFor="enquiry-website">Website</label><input id="enquiry-website" name="website" type="text" tabIndex={-1} autoComplete="off" /></div>
                <label className="grid gap-2 text-sm font-semibold text-slate-200">Full name
                  <input name="fullName" required minLength={2} maxLength={120} autoComplete="name" placeholder="Your name" className="w-full rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-white placeholder:text-slate-400 outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20" />
                </label>
                <label className="grid gap-2 text-sm font-semibold text-slate-200">Email address
                  <input name="email" type="email" required maxLength={254} autoComplete="email" placeholder="you@example.com" className="w-full rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-white placeholder:text-slate-400 outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20" />
                </label>
                <label className="grid gap-2 text-sm font-semibold text-slate-200">Phone number <span className="font-normal text-slate-500">(optional)</span>
                  <input name="phone" type="tel" maxLength={40} autoComplete="tel" placeholder="Your phone number" className="w-full rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-white placeholder:text-slate-400 outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20" />
                </label>
                <label className="grid gap-2 text-sm font-semibold text-slate-200">Enquiry topic
                  <select name="subject" required defaultValue="" className="w-full rounded-xl border border-white/15 bg-slate-900 px-4 py-3 text-white outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20">
                    <option value="" disabled>Select a topic</option><option value="Buying on the marketplace">Buying on the marketplace</option><option value="Selling on the marketplace">Selling on the marketplace</option><option value="Advertising and promotions">Advertising and promotions</option><option value="Business partnership">Business partnership</option><option value="Account or technical support">Account or technical support</option><option value="Other enquiry">Other enquiry</option>
                  </select>
                </label>
                <label className="grid gap-2 text-sm font-semibold text-slate-200 sm:col-span-2">Your message
                  <textarea name="message" required minLength={10} maxLength={5000} rows={4} placeholder="Tell us how we can help..." className="w-full resize-y rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-white placeholder:text-slate-400 outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20" />
                </label>
                {enquiryStatus && <p role="status" aria-live="polite" className={`sm:col-span-2 rounded-xl px-4 py-3 text-sm ${enquiryStatus.type === "success" ? "border border-emerald-400/30 bg-emerald-400/10 text-emerald-200" : "border border-red-400/30 bg-red-400/10 text-red-200"}`}>{enquiryStatus.message}</p>}
                <div className="sm:col-span-2">
                  <button type="submit" disabled={enquirySending} className="inline-flex min-h-12 items-center justify-center rounded-xl bg-cyan-400 px-6 py-3 font-black text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-60">{enquirySending ? "Sending enquiry..." : "Send enquiry →"}</button>
                  <p className="mt-3 text-xs text-slate-500">Your details will only be used to respond to this enquiry.</p>
                </div>
              </form>
            </div>
          </section>

          {/* Follow Us */}
          <div className="mt-10 border-t border-white/10 pt-8">
            <h3 className="text-lg font-black">Follow Us</h3>
            <p className="mt-2 text-sm text-slate-400">
              Connect with BEST SALES GHANA on social media.
            </p>

            <div className="mt-5 flex flex-wrap gap-3">
              <a
                href="https://www.facebook.com/allprominentgh/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Follow BEST SALES GHANA on Facebook (opens in a new tab)"
                className="inline-flex items-center gap-3 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-bold text-white transition hover:border-blue-400 hover:bg-blue-700"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 fill-current">
                  <path d="M13.5 21v-8.2h2.8l.4-3.2h-3.2V7.5c0-.9.3-1.5 1.6-1.5h1.7V3.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.3H7.3v3.2h2.8V21h3.4Z" />
                </svg>
                Facebook
              </a>

              <a
                href="https://www.instagram.com/allprominent_/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Follow BEST SALES GHANA on Instagram (opens in a new tab)"
                className="inline-flex items-center gap-3 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-bold text-white transition hover:border-pink-400 hover:bg-pink-600"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 fill-none stroke-current" strokeWidth="1.8">
                  <rect x="3" y="3" width="18" height="18" rx="5" />
                  <circle cx="12" cy="12" r="4" />
                  <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
                </svg>
                Instagram
              </a>
            </div>
          </div>

          <div className="mt-8 border-t border-white/10 pt-6 text-center text-sm text-slate-500">
            © 2026 All Prominent Ghana Limited. All rights reserved.
          </div>
        </div>
      </footer>
    </main>
  );
}
