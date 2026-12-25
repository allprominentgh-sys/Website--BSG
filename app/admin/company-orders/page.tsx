"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

type CompanyOrder = {
  id: string; order_number: string; buyer_id: string; seller_id: string; listing_id: number;
  product_title: string; quantity: number; unit_price: number; subtotal: number; delivery_fee: number;
  total_amount: number; currency_code: string; customer_name: string; customer_email: string;
  customer_phone: string; delivery_address: string; delivery_region: string; delivery_city: string; delivery_landmark: string | null;
  delivery_rate_region: string; delivery_rate_city: string; payment_reference: string;
  payment_status: string; order_status: string; paystack_transaction_id: string | null;
  payment_verified_at: string | null; expires_at: string; created_at: string; updated_at: string;
};

type OrderEvent = {
  id: string;
  previous_status: string;
  new_status: string;
  changed_by: string;
  note: string | null;
  created_at: string;
};

function amount(value: number, currency: string) {
  return new Intl.NumberFormat("en-GH", { style: "currency", currency, minimumFractionDigits: 2 }).format(Number(value || 0));
}
function date(value: string | null) { return value ? new Date(value).toLocaleString("en-GH") : "—"; }

export default function AdminCompanyOrdersPage() {
  const [orders, setOrders] = useState<CompanyOrder[]>([]);
  const [search, setSearch] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selected, setSelected] = useState<CompanyOrder | null>(null);
  const [events, setEvents] = useState<OrderEvent[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const session = await fetch("/api/admin/session", { credentials: "include", cache: "no-store" });
      const sessionData = await session.json().catch(() => ({}));
      if (!session.ok || sessionData.authenticated !== true) throw new Error("Your Admin session has expired. Please sign in again.");
      const response = await fetch("/api/admin/company-checkout-orders?limit=200", { credentials: "include", cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Unable to load company orders.");
      setOrders(Array.isArray(result.orders) ? result.orders : []);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load company orders."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const openDetails = async (order: CompanyOrder) => {
    setSelected(order); setEvents([]); setStatusNote(""); setDetailLoading(true);
    try {
      const response = await fetch(`/api/admin/company-checkout-orders?id=${encodeURIComponent(order.id)}`, { credentials: "include", cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Unable to load order history.");
      setSelected(result.order || order);
      setEvents(Array.isArray(result.events) ? result.events : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load order history.");
    } finally { setDetailLoading(false); }
  };

  const updateStatus = async (newStatus: string) => {
    if (!selected || savingStatus) return;
    setSavingStatus(true); setError("");
    try {
      const response = await fetch("/api/admin/company-checkout-orders", {
        method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: selected.id, newStatus, note: statusNote })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Unable to update order status.");
      await load();
      await openDetails(selected);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update order status.");
    } finally { setSavingStatus(false); }
  };

  const filtered = useMemo(() => orders.filter(order => {
    const term = search.trim().toLowerCase();
    const matchesSearch = !term || [order.order_number, order.product_title, order.customer_name, order.customer_email, order.customer_phone, order.payment_reference, order.delivery_region, order.delivery_city].some(v => String(v ?? "").toLowerCase().includes(term));
    return matchesSearch && (paymentFilter === "all" || order.payment_status === paymentFilter) && (statusFilter === "all" || order.order_status === statusFilter);
  }), [orders, search, paymentFilter, statusFilter]);

  const card: React.CSSProperties = { background: "#fff", border: "1px solid #dbe3ef", borderRadius: 14, padding: 16, minWidth: 0 };
  const button: React.CSSProperties = { border: 0, borderRadius: 9, background: "#2453e6", color: "#fff", padding: "10px 14px", fontWeight: 700, cursor: "pointer" };

  return <main style={{ minHeight: "100vh", background: "#f4f7fb", color: "#111827", padding: "22px 14px 48px" }}>
    <div style={{ maxWidth: 1200, margin: "0 auto" }}>
      <Link href="/admin/orders" style={{ color: "#2453e6", fontWeight: 700, textDecoration: "none" }}>← Back to All Orders</Link>
      <header style={{ margin: "24px 0" }}>
        <h1 style={{ fontSize: 30, fontWeight: 900, margin: 0 }}>Company Checkout Orders</h1>
        <p style={{ color: "#64748b", lineHeight: 1.7 }}>Orders created through BSG company-product checkout. Payment status is verified by Paystack; this screen does not manually mark payments as paid.</p>
      </header>
      {error && <section role="alert" style={{ ...card, color: "#991b1b", background: "#fef2f2", marginBottom: 16 }}><strong>{error}</strong><p><Link href="/admin/login">Open Admin Login</Link></p><button style={button} onClick={() => void load()}>Try Again</button></section>}
      <section style={{ ...card, display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
        <input aria-label="Search company orders" placeholder="Search order, product, customer or reference..." value={search} onChange={e => setSearch(e.target.value)} style={{ flex: "1 1 260px", minWidth: 0, padding: 12, border: "1px solid #cbd5e1", borderRadius: 9 }} />
        <select aria-label="Payment status" value={paymentFilter} onChange={e => setPaymentFilter(e.target.value)} style={{ padding: 12, border: "1px solid #cbd5e1", borderRadius: 9 }}>
          <option value="all">All payment statuses</option>{["PENDING","PAID","FAILED","ABANDONED","REFUNDED"].map(v => <option key={v}>{v}</option>)}
        </select>
        <select aria-label="Order status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ padding: 12, border: "1px solid #cbd5e1", borderRadius: 9 }}>
          <option value="all">All order statuses</option>{["AWAITING_PAYMENT","PROCESSING","CONFIRMED","DISPATCHED","DELIVERED","CANCELLED"].map(v => <option key={v}>{v}</option>)}
        </select>
        <button style={button} onClick={() => void load()} disabled={loading}>{loading ? "Loading..." : "Refresh"}</button>
      </section>
      <p style={{ color: "#64748b" }}>{filtered.length} matching orders · Showing latest {orders.length} records (maximum 200).</p>
      {loading ? <section style={card}>Loading company checkout orders...</section> : !error && filtered.length === 0 ? <section style={card}>No matching company checkout orders found.</section> :
        <section style={{ display: "grid", gap: 12 }}>{filtered.map(order => <article key={order.id} style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div style={{ minWidth: 0, flex: "1 1 280px" }}>
              <p style={{ margin: "0 0 5px", color: "#64748b", fontSize: 12 }}>ORDER {order.order_number}</p>
              <h2 style={{ margin: "0 0 8px", fontSize: 19 }}>{order.product_title}</h2>
              <p><strong>Customer:</strong> {order.customer_name} · {order.customer_phone}</p>
              <p><strong>Quantity:</strong> {order.quantity} · <strong>Total:</strong> {amount(order.total_amount, order.currency_code)}</p>
              <p><strong>Payment:</strong> {order.payment_status} · <strong>Fulfilment:</strong> {order.order_status}</p>
              <p style={{ color: "#64748b", fontSize: 13 }}>Created: {date(order.created_at)}</p>
            </div>
            <button style={{ ...button, alignSelf: "center" }} onClick={() => void openDetails(order)}>View Details</button>
          </div>
        </article>)}</section>}
      {selected && <div role="dialog" aria-modal="true" aria-labelledby="company-order-detail-title" onClick={() => setSelected(null)} style={{ position: "fixed", inset: 0, zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 14, background: "rgba(15,23,42,.65)" }}>
        <section onClick={e => e.stopPropagation()} style={{ ...card, width: "100%", maxWidth: 680, maxHeight: "88vh", overflowY: "auto" }}>
          <h2 id="company-order-detail-title">Company Order Details</h2>
          {[
            ["Order number",selected.order_number],["Order ID",selected.id],["Product",selected.product_title],["Listing ID",String(selected.listing_id)],["Seller ID",selected.seller_id],["Buyer ID",selected.buyer_id],["Customer",selected.customer_name],["Customer email",selected.customer_email],["Customer phone",selected.customer_phone],["Quantity",String(selected.quantity)],["Unit price",amount(selected.unit_price,selected.currency_code)],["Subtotal",amount(selected.subtotal,selected.currency_code)],["Delivery fee",amount(selected.delivery_fee,selected.currency_code)],["Total",amount(selected.total_amount,selected.currency_code)],["Delivery address",selected.delivery_address],["Region / city",selected.delivery_region+" / "+selected.delivery_city],["Landmark",selected.delivery_landmark || "—"],["Payment status",selected.payment_status],["Order status",selected.order_status],["Payment reference",selected.payment_reference],["Paystack transaction",selected.paystack_transaction_id || "—"],["Payment verified",date(selected.payment_verified_at)],["Created",date(selected.created_at)],["Updated",date(selected.updated_at)]
          ].map(([label,value]) => <p key={label}><strong>{label}:</strong> {value}</p>)}
          {detailLoading ? <p>Loading order history...</p> : <>
            <h3>Fulfilment update</h3>
            <p>Current status: <strong>{selected.order_status}</strong> · Payment: <strong>{selected.payment_status}</strong></p>
            <textarea aria-label="Status update note" placeholder="Optional note for the order history (max 500 characters)" maxLength={500} value={statusNote} onChange={e => setStatusNote(e.target.value)} style={{ width: "100%", minHeight: 76, padding: 10, border: "1px solid #cbd5e1", borderRadius: 9 }} />
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "12px 0" }}>
              {selected.payment_status === "PAID" && selected.order_status === "PROCESSING" && <>
                <button style={button} disabled={savingStatus} onClick={() => void updateStatus("CONFIRMED")}>Confirm Order</button>
                <button style={{ ...button, background: "#b91c1c" }} disabled={savingStatus} onClick={() => void updateStatus("CANCELLED")}>Cancel Order</button>
              </>}
              {selected.payment_status === "PAID" && selected.order_status === "CONFIRMED" && <>
                <button style={button} disabled={savingStatus} onClick={() => void updateStatus("DISPATCHED")}>Mark Dispatched</button>
                <button style={{ ...button, background: "#b91c1c" }} disabled={savingStatus} onClick={() => void updateStatus("CANCELLED")}>Cancel Order</button>
              </>}
              {selected.payment_status === "PAID" && selected.order_status === "DISPATCHED" &&
                <button style={button} disabled={savingStatus} onClick={() => void updateStatus("DELIVERED")}>Mark Delivered</button>}
              {savingStatus && <span>Saving status...</span>}
            </div>
            <h3>Status history</h3>
            {events.length === 0 ? <p>No fulfilment changes recorded yet.</p> : events.map(event => <div key={event.id} style={{ borderLeft: "3px solid #2453e6", padding: "4px 0 8px 12px", margin: "10px 0" }}>
              <strong>{event.previous_status} → {event.new_status}</strong>
              <p style={{ margin: "4px 0", color: "#64748b", fontSize: 13 }}>{date(event.created_at)} · {event.changed_by}</p>
              {event.note && <p style={{ margin: "4px 0" }}>{event.note}</p>}
            </div>)}
          </>}
          <p style={{ background: "#eff6ff", padding: 12, borderRadius: 9, color: "#1e40af" }}>Only paid orders can progress. Payment status remains controlled by Paystack verification; cancelling here does not issue a refund.</p>
          <button style={button} onClick={() => setSelected(null)}>Close</button>
        </section>
      </div>}
    </div>
  </main>;
}
