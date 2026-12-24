"use client";

import { Suspense } from "react";
import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabaseBrowser } from "@/supabase-browser";

type CheckoutQuote = {
  currency: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  deliveryRegion: string;
  deliveryCity: string;
};

type Product = {
  id: number;
  title: string;
  price: number | null;
  currency_code: string | null;
  currency: string | null;
  status: string | null;
  owner_type: string | null;
  track_stock: boolean | null;
  stock_quantity: number | null;
  delivery_available: boolean | null;
  seller_id: string;
};

function CompanyCheckoutContent() {
  const params = useSearchParams();
  const listingId = params.get("listing");
  const supabase = useMemo(() => supabaseBrowser(), []);
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"error" | "success">("error");
  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [form, setForm] = useState({
    customerName: "",
    customerEmail: "",
    customerPhone: "",
    deliveryAddress: "",
    deliveryRegion: "",
    deliveryCity: "",
    deliveryLandmark: "",
  });

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      const id = Number(listingId);
      if (!listingId || !Number.isSafeInteger(id) || id <= 0) {
        setMessage("Select a valid company product to continue.");
        setLoading(false);
        return;
      }
      const { data, error } = await supabase
        .from("listings")
        .select("id,title,price,currency_code,currency,status,owner_type,track_stock,stock_quantity,delivery_available,seller_id")
        .eq("id", id)
        .maybeSingle();
      if (!active) return;
      if (error || !data) {
        setMessage("This product could not be found.");
        setLoading(false);
        return;
      }
      const { data: seller } = await supabase
        .from("profiles")
        .select("account_type")
        .eq("id", data.seller_id)
        .maybeSingle();
      if (!active) return;
      if (data.owner_type !== "company" || seller?.account_type !== "business") {
        setMessage("Checkout is available only for company-owned products listed by business sellers.");
        setProduct(null);
      } else {
        setProduct(data as Product);
      }
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [listingId, supabase]);

  function updateField(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!product || busy) return;
    setBusy(true);
    setMessage("");
    setQuote(null);
    try {
      const { data: auth, error: authError } = await supabase.auth.getSession();
      const token = auth.session?.access_token;
      if (authError || !token) {
        window.location.href = `/login?error=login_required&next=${encodeURIComponent(`/checkout?listing=${product.id}`)}`;
        return;
      }
      const response = await fetch("/api/checkout/paystack/initialize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ listingId: product.id, quantity, ...form }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(result.error || "Checkout is not available yet. Please try again later.");
        setMessageType("error");
        return;
      }
      if (result.authorization_url) {
        window.location.href = result.authorization_url;
        return;
      }
      if (result.quote) {
        setQuote(result.quote as CheckoutQuote);
        setMessage(result.message || "Delivery quote calculated. Payment is not enabled yet.");
        setMessageType("success");
      } else {
        setMessage("The checkout response was incomplete. No payment was taken.");
        setMessageType("error");
      }
    } catch {
      setMessage("Unable to reach checkout. Please check your connection and try again.");
      setMessageType("error");
    } finally {
      setBusy(false);
    }
  }

  const currency = (product?.currency_code || product?.currency || "GHS").toUpperCase();
  const symbol = currency === "GHS" ? "GH₵" : currency === "USD" ? "$" : currency;
  const price = product?.price == null ? null : Number(product.price);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Link href={product ? `/listings/${product.id}` : "/listings"} className="font-bold text-blue-700">← Back to product</Link>
        <div className="mt-5 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="bg-slate-950 px-6 py-7 text-white sm:px-8">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-blue-300">BEST SALES GHANA</p>
            <h1 className="mt-2 text-3xl font-black">Company product checkout</h1>
            <p className="mt-2 text-sm text-slate-300">Secure checkout is reserved for company-owned products.</p>
          </div>
          <div className="p-5 sm:p-8">
            {loading ? (
              <p className="py-10 text-center font-semibold text-slate-500">Loading product details…</p>
            ) : !product ? (
              <div className="rounded-2xl bg-amber-50 p-5 text-amber-950">
                <p className="font-bold">{message || "This product is not eligible for company checkout."}</p>
                <Link href="/listings" className="mt-4 inline-block font-bold text-blue-700">Browse marketplace</Link>
              </div>
            ) : (
              <>
                <div className="rounded-2xl bg-slate-50 p-5">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Your product</p>
                  <h2 className="mt-2 text-xl font-black">{product.title}</h2>
                  <p className="mt-2 text-2xl font-black text-blue-800">{price === null ? "Price unavailable" : `${symbol} ${price.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}</p>
                  {product.track_stock && <p className="mt-1 text-sm text-slate-500">{product.stock_quantity ?? 0} in stock</p>}
                </div>
                <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
                  BSG checks the product price, stock and delivery fee on the server. If everything is available, you will continue to Paystack. Your order is confirmed only after payment verification.
                </div>
                {quote && (
                  <section className="mt-5 rounded-2xl border border-blue-200 bg-blue-50 p-5" aria-live="polite">
                    <h3 className="text-lg font-black text-blue-950">Delivery quote</h3>
                    <div className="mt-3 space-y-2 text-sm text-blue-950">
                      <div className="flex justify-between gap-4"><span>Quantity × unit price</span><strong>{quote.quantity} × {quote.currency} {quote.unitPrice.toFixed(2)}</strong></div>
                      <div className="flex justify-between gap-4"><span>Product subtotal</span><strong>{quote.currency} {quote.subtotal.toFixed(2)}</strong></div>
                      <div className="flex justify-between gap-4"><span>Delivery ({quote.deliveryCity}, {quote.deliveryRegion})</span><strong>{quote.currency} {quote.deliveryFee.toFixed(2)}</strong></div>
                      <div className="flex justify-between gap-4 border-t border-blue-200 pt-3 text-base"><span className="font-black">Estimated total</span><strong>{quote.currency} {quote.total.toFixed(2)}</strong></div>
                    </div>
                    <p className="mt-3 text-xs leading-5 text-blue-900">This is a server-calculated estimate only. No order has been placed and no payment has been taken.</p>
                  </section>
                )}
                <form onSubmit={submit} className="mt-7 space-y-5">
                  <div>
                    <h3 className="text-lg font-black">Customer details</h3>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <input required maxLength={120} value={form.customerName} onChange={(e) => updateField("customerName", e.target.value)} placeholder="Full name" className="rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-blue-600" />
                      <input required type="email" maxLength={254} value={form.customerEmail} onChange={(e) => updateField("customerEmail", e.target.value)} placeholder="Email address" className="rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-blue-600" />
                      <input required type="tel" maxLength={30} value={form.customerPhone} onChange={(e) => updateField("customerPhone", e.target.value)} placeholder="Phone number" className="rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-blue-600 sm:col-span-2" />
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-black">Delivery address</h3>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <input required maxLength={300} value={form.deliveryAddress} onChange={(e) => updateField("deliveryAddress", e.target.value)} placeholder="House number / street / address" className="rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-blue-600 sm:col-span-2" />
                      <input required maxLength={100} value={form.deliveryRegion} onChange={(e) => updateField("deliveryRegion", e.target.value)} placeholder="Region" className="rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-blue-600" />
                      <input required maxLength={100} value={form.deliveryCity} onChange={(e) => updateField("deliveryCity", e.target.value)} placeholder="City / town" className="rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-blue-600" />
                      <input maxLength={160} value={form.deliveryLandmark} onChange={(e) => updateField("deliveryLandmark", e.target.value)} placeholder="Nearby landmark (optional)" className="rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-blue-600 sm:col-span-2" />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="quantity" className="block text-sm font-bold text-slate-700">Quantity</label>
                    <input id="quantity" type="number" min={1} max={1000} value={quantity} onChange={(e) => setQuantity(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))} className="mt-2 w-32 rounded-xl border border-slate-300 px-4 py-3" />
                  </div>
                  {message && <p role="alert" className={`rounded-xl p-4 text-sm font-semibold ${messageType === "error" ? "bg-amber-50 text-amber-950" : "bg-green-50 text-green-900"}`}>{message}</p>}
                  <button disabled={busy} type="submit" className="w-full rounded-xl bg-blue-700 px-5 py-4 font-black text-white hover:bg-blue-800 disabled:opacity-60">{busy ? "Checking checkout…" : "Continue to secure checkout"}</button>
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

export default function CompanyCheckoutPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
          <p className="font-semibold text-slate-600">Preparing secure checkout…</p>
        </main>
      }
    >
      <CompanyCheckoutContent />
    </Suspense>
  );
}
