"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";

type LocationSettings = {
  company_name: string; address: string; region: string; city: string;
  landmark: string; ghana_post_gps: string; latitude: number | null;
  longitude: number | null; is_configured: boolean;
};
type Rate = { id: number; region: string; city: string | null; delivery_fee: number | string; currency_code: string; enabled: boolean };
type DeliverySettings = { is_configured: boolean; bsg_delivery_enabled: boolean; delivery_method_default: string; alternative_methods_enabled: boolean };

const emptyLocation: LocationSettings = {
  company_name: "BestSalesGH", address: "", region: "", city: "",
  landmark: "", ghana_post_gps: "", latitude: null, longitude: null, is_configured: false,
};

export default function CheckoutSettingsPage() {
  const [location, setLocation] = useState<LocationSettings>(emptyLocation);
  const [rates, setRates] = useState<Rate[]>([]);
  const [delivery, setDelivery] = useState<DeliverySettings>({
    is_configured: false, bsg_delivery_enabled: true,
    delivery_method_default: "BSG_DELIVERY", alternative_methods_enabled: false,
  });
  const [region, setRegion] = useState("");
  const [city, setCity] = useState("");
  const [fee, setFee] = useState("");
  const [currency, setCurrency] = useState("GHS");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true); setError("");
    try {
      const responses = await Promise.all([
        fetch("/api/admin/platform-location", { credentials: "same-origin", cache: "no-store" }),
        fetch("/api/admin/delivery-rates", { credentials: "same-origin", cache: "no-store" }),
        fetch("/api/admin/delivery-settings", { credentials: "same-origin", cache: "no-store" }),
      ]);
      const [loc, rateData, deliveryData] = await Promise.all(responses.map(r => r.json()));
      if (responses.some(r => r.status === 401 || r.status === 403)) { window.location.assign("/admin/login"); return; }
      if (responses.some(r => !r.ok)) throw new Error(loc.message || rateData.message || deliveryData.message || "Could not load checkout settings.");
      setLocation({ ...emptyLocation, ...loc.settings });
      setRates(rateData.rates || []);
      setDelivery({ ...delivery, ...deliveryData.settings });
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load settings."); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  async function saveLocation(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/platform-location", {
        method: "PATCH", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...location, is_configured: true }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Could not save platform location.");
      setLocation({ ...emptyLocation, ...data.settings });
      setNotice("Platform location saved and marked configured.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save location."); }
    finally { setSaving(false); }
  }

  async function addRate(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/delivery-rates", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ region, city, delivery_fee: Number(fee), currency_code: currency, enabled: true }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Could not add delivery rate.");
      setRates(current => [...current, data.rate].sort((a,b) => a.region.localeCompare(b.region)));
      setRegion(""); setCity(""); setFee("");
      setNotice("Delivery rate added.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not add rate."); }
    finally { setSaving(false); }
  }

  async function toggleRate(rate: Rate) {
    setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/delivery-rates", {
        method: "PATCH", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: rate.id, enabled: !rate.enabled }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Could not update rate.");
      setRates(current => current.map(item => item.id === rate.id ? data.rate : item));
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update rate."); }
  }

  async function saveDeliverySettings() {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/delivery-settings", {
        method: "PATCH", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...delivery, is_configured: true }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Could not activate delivery configuration.");
      setDelivery({ ...delivery, ...data.settings });
      setNotice("Delivery configuration saved. Checkout may now use the configured delivery settings, subject to product and stock validation.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save delivery settings."); }
    finally { setSaving(false); }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <Link href="/admin" className="inline-flex min-h-10 items-center rounded-xl border border-blue-700 px-4 py-2 font-bold text-blue-700">← Admin Dashboard</Link>
        <header className="rounded-3xl bg-gradient-to-r from-blue-900 to-cyan-700 p-6 text-white sm:p-8">
          <p className="text-xs font-bold uppercase tracking-widest text-cyan-100">BestSalesGH administration</p>
          <h1 className="mt-2 text-3xl font-black sm:text-4xl">Checkout & Delivery Settings</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-white/90">Set the platform dispatch address and approved regional delivery rates. These values are used by server-side checkout calculations.</p>
        </header>
        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
        {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
        {loading ? <div className="rounded-2xl bg-white p-8 text-slate-500">Loading checkout configuration…</div> : <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="text-xl font-black">Platform Location</h2><p className="mt-1 text-sm text-slate-500">Official dispatch/return address for BestSalesGH.</p></div>
              <span className={location.is_configured ? "rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800" : "rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800"}>{location.is_configured ? "Configured" : "Not configured"}</span>
            </div>
            <form onSubmit={saveLocation} className="mt-5 grid gap-4 sm:grid-cols-2">
              {([
                ["company_name","Company name"],["address","Street address"],["region","Region"],["city","City / town"],["landmark","Nearby landmark"],["ghana_post_gps","GhanaPost GPS address"],
              ] as const).map(([key,label]) => <label key={key} className="text-sm font-semibold">{label}<input required={["company_name","address","region","city"].includes(key)} value={location[key]} onChange={e => setLocation(current => ({...current,[key]:e.target.value}))} className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 px-3 font-normal outline-none focus:border-blue-600" /></label>)}
              <label className="text-sm font-semibold">Latitude (optional)<input type="number" step="any" value={location.latitude ?? ""} onChange={e => setLocation(current => ({...current,latitude:e.target.value === "" ? null : Number(e.target.value)}))} className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 px-3 font-normal" /></label>
              <label className="text-sm font-semibold">Longitude (optional)<input type="number" step="any" value={location.longitude ?? ""} onChange={e => setLocation(current => ({...current,longitude:e.target.value === "" ? null : Number(e.target.value)}))} className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 px-3 font-normal" /></label>
              <div className="sm:col-span-2"><button disabled={saving} className="min-h-11 rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50">{saving ? "Saving…" : "Save Platform Location"}</button></div>
            </form>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <h2 className="text-xl font-black">Regional Delivery Rates</h2>
            <p className="mt-1 text-sm text-slate-500">Add the actual fee approved by the business for each region or city. No default fee is assumed.</p>
            <form onSubmit={addRate} className="mt-5 grid gap-3 sm:grid-cols-5">
              <input required value={region} onChange={e=>setRegion(e.target.value)} placeholder="Region" className="min-h-11 rounded-xl border border-slate-300 px-3 sm:col-span-1" />
              <input value={city} onChange={e=>setCity(e.target.value)} placeholder="City (optional)" className="min-h-11 rounded-xl border border-slate-300 px-3 sm:col-span-1" />
              <input required type="number" min="0" step="0.01" value={fee} onChange={e=>setFee(e.target.value)} placeholder="Fee" className="min-h-11 rounded-xl border border-slate-300 px-3" />
              <select value={currency} onChange={e=>setCurrency(e.target.value)} className="min-h-11 rounded-xl border border-slate-300 px-3"><option>GHS</option><option>USD</option><option>GBP</option><option>EUR</option></select>
              <button disabled={saving} className="min-h-11 rounded-xl bg-blue-700 px-4 font-bold text-white disabled:opacity-50">Add Rate</button>
            </form>
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm"><thead><tr className="border-b bg-slate-50"><th className="p-3">Region</th><th className="p-3">City</th><th className="p-3">Fee</th><th className="p-3">Status</th><th className="p-3">Action</th></tr></thead><tbody>
                {rates.map(rate=><tr key={rate.id} className="border-b last:border-0"><td className="p-3 font-semibold">{rate.region}</td><td className="p-3">{rate.city || "All cities"}</td><td className="p-3">{rate.currency_code} {Number(rate.delivery_fee).toFixed(2)}</td><td className="p-3">{rate.enabled ? "Enabled" : "Disabled"}</td><td className="p-3"><button type="button" onClick={()=>void toggleRate(rate)} className="rounded-lg border px-3 py-2 font-semibold">{rate.enabled ? "Disable" : "Enable"}</button></td></tr>)}
                {rates.length===0 && <tr><td colSpan={5} className="p-6 text-center text-slate-500">No delivery rates have been added yet.</td></tr>}
              </tbody></table>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <h2 className="text-xl font-black">Delivery Operation</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="flex items-center gap-3 rounded-xl border p-4 text-sm font-semibold"><input type="checkbox" checked={delivery.bsg_delivery_enabled} onChange={e=>setDelivery(current=>({...current,bsg_delivery_enabled:e.target.checked}))} className="h-5 w-5" />BestSalesGH delivery enabled</label>
              <label className="flex items-center gap-3 rounded-xl border p-4 text-sm font-semibold"><input type="checkbox" checked={delivery.alternative_methods_enabled} onChange={e=>setDelivery(current=>({...current,alternative_methods_enabled:e.target.checked}))} className="h-5 w-5" />Allow seller delivery / self-pickup</label>
            </div>
            <label className="mt-4 block text-sm font-semibold">Default delivery method<select value={delivery.delivery_method_default} onChange={e=>setDelivery(current=>({...current,delivery_method_default:e.target.value}))} className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 px-3 sm:max-w-md"><option value="BSG_DELIVERY">BestSalesGH Delivery</option><option value="SELLER_DELIVERY">Seller Delivery</option><option value="SELF_PICKUP">Customer Self-Pickup</option></select></label>
            <div className="mt-5 flex flex-wrap items-center gap-3"><button type="button" onClick={()=>void saveDeliverySettings()} disabled={saving} className="min-h-11 rounded-xl bg-emerald-700 px-5 py-3 font-bold text-white disabled:opacity-50">{saving ? "Saving…" : "Save & Mark Delivery Configured"}</button><span className="text-sm text-slate-500">Requires a configured location and at least one enabled rate.</span></div>
          </section>
        </>}
      </div>
    </main>
  );
}
