"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/supabase-browser";

type CompanyOrder = {
  id: string; order_number: string; listing_id: number; product_title: string; quantity: number;
  unit_price: number; subtotal: number; delivery_fee: number; total_amount: number; currency_code: string;
  customer_name: string; customer_email: string; customer_phone: string; delivery_address: string;
  delivery_region: string; delivery_city: string; delivery_landmark: string | null;
  payment_status: string; order_status: string; payment_verified_at: string | null; created_at: string;
};

function money(value: number, currency: string) {
  try { return new Intl.NumberFormat("en-GH", { style: "currency", currency }).format(Number(value || 0)); }
  catch { return `${currency} ${Number(value || 0).toFixed(2)}`; }
}

export default function CompanySellerOrdersPage() {
  const [orders, setOrders] = useState<CompanyOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const supabase = supabaseBrowser();
      const { data: { session }, error: authError } = await supabase.auth.getSession();
      if (authError || !session?.access_token) { window.location.replace("/login"); return; }
      const response = await fetch("/api/seller/company-orders", {
        headers: { Authorization: `Bearer ${session.access_token}` }, cache: "no-store"
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Unable to load your orders.");
      setOrders(Array.isArray(result.orders) ? result.orders : []);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load company orders."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:px-6">
    <div className="mx-auto max-w-6xl">
      <Link href="/dashboard" className="text-sm font-bold text-blue-700">← Seller dashboard</Link>
      <header className="my-6 flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-xs font-black uppercase tracking-widest text-blue-700">Company seller centre</p>
          <h1 className="mt-1 text-3xl font-black">Customer Orders</h1>
          <p className="mt-2 text-sm text-slate-600">View orders placed for your company products and monitor payment and fulfilment progress.</p></div>
        <button onClick={() => void load()} disabled={loading} className="rounded-xl border bg-white px-4 py-2.5 text-sm font-bold disabled:opacity-50">{loading ? "Refreshing…" : "Refresh orders"}</button>
      </header>
      {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      {loading ? <div className="rounded-2xl border bg-white p-8 text-center">Loading your orders…</div>
        : orders.length === 0 ? <div className="rounded-2xl border bg-white p-10 text-center"><h2 className="font-bold">No company checkout orders yet</h2><p className="mt-2 text-sm text-slate-500">Orders for eligible company products will appear here after customers complete checkout.</p></div>
        : <div className="grid gap-4">{orders.map(order => <article key={order.id} className="rounded-2xl border bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-xs font-bold tracking-wide text-slate-500">{order.order_number}</p><h2 className="mt-1 text-lg font-black">{order.product_title}</h2><p className="mt-1 text-sm text-slate-600">Qty {order.quantity} · {money(order.total_amount, order.currency_code)}</p></div>
            <div className="flex flex-wrap gap-2 text-xs font-bold"><span className="rounded-full bg-blue-50 px-3 py-1.5 text-blue-800">Payment: {order.payment_status}</span><span className="rounded-full bg-slate-100 px-3 py-1.5 text-slate-700">Order: {order.order_status}</span></div>
          </div>
          <div className="mt-4 grid gap-3 border-t pt-4 text-sm sm:grid-cols-2">
            <div><p className="font-bold">Customer</p><p>{order.customer_name}</p><p className="text-slate-600">{order.customer_phone}</p><p className="text-slate-600">{order.customer_email}</p></div>
            <div><p className="font-bold">Delivery destination</p><p>{order.delivery_address}</p><p className="text-slate-600">{order.delivery_city}, {order.delivery_region}</p>{order.delivery_landmark && <p className="text-slate-600">Landmark: {order.delivery_landmark}</p>}</div>
          </div>
          <p className="mt-4 text-xs text-slate-500">Placed: {new Date(order.created_at).toLocaleString("en-GH")} · Payment verified: {order.payment_verified_at ? new Date(order.payment_verified_at).toLocaleString("en-GH") : "Not yet verified"}</p>
          <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">This page is read-only. Order confirmation, dispatch and delivery status are managed by BSG Admin.</p>
        </article>)}</div>}
    </div>
  </main>;
}
