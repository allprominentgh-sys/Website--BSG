"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/supabase-browser";

type AccessState = "checking" | "allowed" | "denied" | "error";
type Item = { description: string; quantity: string; unit_price: string };
type DocumentRow = {
  id: string; document_type: "invoice" | "receipt"; document_number: string;
  customer_name: string; customer_phone: string | null; customer_email: string | null;
  customer_address: string | null; issue_date: string; currency_code: string;
  subtotal: number; discount: number; total: number; payment_method: string | null;
  notes: string | null; items: Array<{description:string;quantity:number;unit_price:number;line_total:number}>;
  seller_business_name: string | null; seller_business_address: string | null;
  seller_business_phone: string | null; seller_business_email: string | null;
};
type SaleRow = {
  id: string; sale_number: string; customer_name: string; currency_code: string;
  subtotal: number; discount: number; total: number; payment_method: string | null;
  sold_at: string; items: Array<{description:string;quantity:number;unit_price:number;line_total:number}>;
};

const money = (amount: number, currency: string) => new Intl.NumberFormat("en", {
  style: "currency", currency: currency || "GHS", maximumFractionDigits: 2,
}).format(Number(amount || 0));

export default function BusinessToolPage() {
  const [access, setAccess] = useState<AccessState>("checking");
  const [message, setMessage] = useState("Checking your Business Tools access...");
  const [tab, setTab] = useState<"create"|"invoices"|"receipts"|"sales">("create");
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [sales, setSales] = useState<SaleRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [documentType, setDocumentType] = useState<"invoice"|"receipt">("invoice");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [currency, setCurrency] = useState("GHS");
  const [discount, setDiscount] = useState("0");
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<Item[]>([{description:"",quantity:"1",unit_price:""}]);
  const [selected, setSelected] = useState<DocumentRow|null>(null);

  const subtotal = useMemo(() => items.reduce((sum,item) =>
    sum + Math.max(0,Number(item.quantity)||0) * Math.max(0,Number(item.unit_price)||0),0),[items]);
  const total = Math.max(0,subtotal-Math.max(0,Number(discount)||0));

  const loadRecords = useCallback(async () => {
    setLoading(true); setError("");
    const supabase = supabaseBrowser();
    const [docs,saleRows] = await Promise.all([
      supabase.from("business_tool_documents").select("*").order("created_at",{ascending:false}).limit(100),
      supabase.from("business_tool_sales").select("*").order("sold_at",{ascending:false}).limit(100),
    ]);
    if (docs.error) setError(docs.error.message);
    else setDocuments((docs.data||[]) as DocumentRow[]);
    if (saleRows.error) setError((current)=>current || saleRows.error!.message);
    else setSales((saleRows.data||[]) as SaleRow[]);
    setLoading(false);
  },[]);

  const checkAccess = useCallback(async () => {
    setAccess("checking"); setMessage("Checking your Business Tools access...");
    try {
      const supabase=supabaseBrowser();
      const {data:{user},error:authError}=await supabase.auth.getUser();
      if(authError||!user){setAccess("denied");setMessage("Please sign in to access Business Tools.");return;}
      const {data,error:entitlementError}=await supabase.from("btool_entitlements")
        .select("id").eq("user_id",user.id).eq("status","active")
        .gt("expires_at",new Date().toISOString()).limit(1);
      if(entitlementError){console.error(entitlementError);setAccess("error");setMessage("We could not verify your access. Please try again.");return;}
      if(!data?.length){setAccess("denied");setMessage("Business Tools requires an active BTools entitlement.");return;}
      setAccess("allowed");setMessage("");
    } catch(e){console.error(e);setAccess("error");setMessage("An unexpected error occurred while checking access.");}
  },[]);

  useEffect(()=>{void checkAccess();},[checkAccess]);
  useEffect(()=>{if(access==="allowed") void loadRecords();},[access,loadRecords]);

  function updateItem(index:number, field:keyof Item, value:string) {
    setItems(current=>current.map((item,i)=>i===index?{...item,[field]:value}:item));
  }

  async function createDocument(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); if(saving)return;
    setSaving(true);setError("");setNotice("");
    const cleanItems=items.filter(item=>item.description.trim()).map(item=>({
      description:item.description.trim(),quantity:Number(item.quantity),unit_price:Number(item.unit_price)
    }));
    if(!cleanItems.length || cleanItems.some(item=>!Number.isFinite(item.quantity)||item.quantity<=0||!Number.isFinite(item.unit_price)||item.unit_price<0)){
      setError("Add at least one valid item with a positive quantity and a non-negative unit price.");setSaving(false);return;
    }
    try{
      const {data,error:rpcError}=await supabaseBrowser().rpc("create_business_tool_document",{
        p_document_type:documentType,p_customer_name:customerName,p_customer_phone:customerPhone,
        p_customer_email:customerEmail,p_customer_address:customerAddress,p_currency_code:currency,
        p_discount:Number(discount)||0,p_payment_method:documentType==="receipt"?paymentMethod:null,
        p_notes:notes,p_items:cleanItems,p_customer_type:"individual",
        p_customer_company_name:null,p_customer_contact_person:null,
        p_customer_registration_number:null,p_customer_tax_id:null
      });
      if(rpcError)throw rpcError;
      const created=data as DocumentRow;
      setSelected(created);setNotice(`${documentType==="invoice"?"Invoice":"Receipt"} ${created.document_number} created successfully.`);
      setCustomerName("");setCustomerPhone("");setCustomerEmail("");setCustomerAddress("");
      setDiscount("0");setNotes("");setItems([{description:"",quantity:"1",unit_price:""}]);
      await loadRecords();
      setTab(documentType==="invoice"?"invoices":"receipts");
    }catch(e){setError(e instanceof Error?e.message:"Could not create the document.");}
    finally{setSaving(false);}
  }

  const visibleDocs=documents.filter(doc=>doc.document_type===(tab==="receipts"?"receipt":"invoice"));
  const tabs=[{id:"create",label:"Create document"},{id:"invoices",label:"Invoices"},{id:"receipts",label:"Receipts"},{id:"sales",label:"Sales records"}] as const;

  if(access==="checking") return <main className="min-h-screen bg-slate-50 p-6 grid place-items-center"><div className="rounded-2xl border bg-white p-8 text-center shadow-sm"><div className="mx-auto mb-4 h-9 w-9 animate-spin rounded-full border-4 border-blue-700 border-t-transparent"/><h1 className="text-xl font-bold">BEST SALES GHANA Business Tools</h1><p className="mt-3 text-sm text-slate-600">{message}</p></div></main>;
  if(access!=="allowed") return <main className="min-h-screen bg-slate-50 p-6 grid place-items-center"><div className="w-full max-w-lg rounded-2xl border bg-white p-8 text-center shadow-sm"><h1 className="text-2xl font-bold text-slate-900">Business Tools</h1><p className="mt-3 text-slate-600">{message}</p>{access==="denied"?<Link href="/dashboard/promote" className="mt-6 inline-block rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white">View access packages</Link>:<button onClick={()=>void checkAccess()} className="mt-6 rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white">Retry</button>}<Link href="/dashboard" className="mt-4 block text-sm font-semibold text-blue-700">Return to dashboard</Link></div></main>;

  return <main className="min-h-screen bg-slate-50 p-4 sm:p-8">
    <div className="mx-auto max-w-7xl">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div><p className="text-xs font-bold uppercase tracking-[.2em] text-blue-700">Seller workspace</p><h1 className="mt-1 text-3xl font-black text-slate-900">Business Tools</h1><p className="mt-1 text-sm text-slate-600">Create professional invoices and receipts, and keep your sales records together.</p></div>
        <Link href="/dashboard" className="rounded-xl border bg-white px-4 py-2.5 text-sm font-semibold text-slate-700">← Dashboard</Link>
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[{label:"Invoices",value:documents.filter(d=>d.document_type==="invoice").length},{label:"Receipts",value:documents.filter(d=>d.document_type==="receipt").length},{label:"Recorded sales",value:sales.length},{label:"Sales total",value:money(sales.reduce((s,x)=>s+Number(x.total),0),"GHS")}].map(card=><div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{card.label}</p><p className="mt-2 text-2xl font-black text-slate-900">{card.value}</p></div>)}
      </div>
      <div className="mb-5 flex gap-2 overflow-x-auto rounded-2xl border bg-white p-2">{tabs.map(t=><button key={t.id} onClick={()=>{setTab(t.id);setSelected(null);setError("");setNotice("");}} className={`whitespace-nowrap rounded-xl px-4 py-3 text-sm font-bold transition ${tab===t.id?"bg-blue-700 text-white":"text-slate-600 hover:bg-slate-100"}`}>{t.label}</button>)}</div>
      {error&&<div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {notice&&<div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
      {tab==="create"&&<form onSubmit={createDocument} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <section className="rounded-2xl border bg-white p-5 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-extrabold">Document details</h2><div className="flex rounded-xl bg-slate-100 p-1"><button type="button" onClick={()=>setDocumentType("invoice")} className={`rounded-lg px-4 py-2 text-sm font-bold ${documentType==="invoice"?"bg-white text-blue-700 shadow":"text-slate-600"}`}>Invoice</button><button type="button" onClick={()=>setDocumentType("receipt")} className={`rounded-lg px-4 py-2 text-sm font-bold ${documentType==="receipt"?"bg-white text-blue-700 shadow":"text-slate-600"}`}>Receipt</button></div></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Customer name *<input required minLength={2} value={customerName} onChange={e=>setCustomerName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal" placeholder="Customer or company name"/></label>
              <label className="text-sm font-semibold text-slate-700">Phone<input value={customerPhone} onChange={e=>setCustomerPhone(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal" placeholder="Customer phone"/></label>
              <label className="text-sm font-semibold text-slate-700">Email<input type="email" value={customerEmail} onChange={e=>setCustomerEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal" placeholder="name@example.com"/></label>
              <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Address<input value={customerAddress} onChange={e=>setCustomerAddress(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal" placeholder="Customer address"/></label>
              <label className="text-sm font-semibold text-slate-700">Currency<select value={currency} onChange={e=>setCurrency(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 font-normal">{["GHS","USD","GBP","EUR","NGN","ZAR","KES"].map(c=><option key={c}>{c}</option>)}</select></label>
              {documentType==="receipt"&&<label className="text-sm font-semibold text-slate-700">Payment method<select value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 font-normal">{["Cash","Mobile Money","Bank Transfer","Card","Other"].map(c=><option key={c}>{c}</option>)}</select></label>}
            </div>
          </section>
          <section className="rounded-2xl border bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-extrabold">Items and services</h2><button type="button" onClick={()=>setItems(v=>[...v,{description:"",quantity:"1",unit_price:""}])} className="rounded-lg bg-blue-50 px-3 py-2 text-sm font-bold text-blue-700">+ Add item</button></div>
            <div className="space-y-3">{items.map((item,index)=><div key={index} className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-[minmax(0,1fr)_90px_130px_36px] sm:items-end">
              <label className="text-xs font-bold text-slate-500">Description<input required value={item.description} onChange={e=>updateItem(index,"description",e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm font-normal text-slate-900" placeholder="Product or service"/></label>
              <label className="text-xs font-bold text-slate-500">Qty<input required type="number" min="0.01" step="0.01" value={item.quantity} onChange={e=>updateItem(index,"quantity",e.target.value)} className="mt-1 w-full rounded-lg border px-2 py-2.5 text-sm font-normal text-slate-900"/></label>
              <label className="text-xs font-bold text-slate-500">Unit price<input required type="number" min="0" step="0.01" value={item.unit_price} onChange={e=>updateItem(index,"unit_price",e.target.value)} className="mt-1 w-full rounded-lg border px-2 py-2.5 text-sm font-normal text-slate-900"/></label>
              <button type="button" disabled={items.length===1} onClick={()=>setItems(v=>v.filter((_,i)=>i!==index))} aria-label="Remove item" className="h-10 rounded-lg text-lg text-red-600 disabled:opacity-30">×</button>
            </div>)}</div>
            <label className="mt-4 block text-sm font-semibold text-slate-700">Notes<textarea rows={2} value={notes} onChange={e=>setNotes(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal" placeholder="Optional notes or payment terms"/></label>
          </section>
        </div>
        <aside className="h-fit rounded-2xl border bg-white p-5 shadow-sm lg:sticky lg:top-24">
          <h2 className="text-lg font-extrabold">Summary</h2><div className="mt-5 space-y-3 text-sm"><div className="flex justify-between text-slate-600"><span>Subtotal</span><span>{money(subtotal,currency)}</span></div><label className="flex items-center justify-between gap-3 text-slate-600"><span>Discount</span><input type="number" min="0" max={subtotal} step="0.01" value={discount} onChange={e=>setDiscount(e.target.value)} className="w-32 rounded-lg border px-2 py-2 text-right text-slate-900"/></label><div className="border-t pt-3"><div className="flex justify-between text-base font-black text-slate-900"><span>Total</span><span>{money(total,currency)}</span></div></div></div>
          <button disabled={saving||!customerName.trim()||!items.some(i=>i.description.trim())} className="mt-6 w-full rounded-xl bg-blue-700 px-4 py-3.5 font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">{saving?"Saving document…":`Create ${documentType}`}</button>
          <p className="mt-3 text-xs leading-5 text-slate-500">A unique document number is generated automatically. Receipts are also added to your sales records.</p>
        </aside>
      </form>}
      {(tab==="invoices"||tab==="receipts")&&<section className="rounded-2xl border bg-white p-5 shadow-sm"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-extrabold">{tab==="invoices"?"Invoices":"Receipts"}</h2><button onClick={()=>void loadRecords()} className="rounded-lg border px-3 py-2 text-sm font-semibold">Refresh</button></div>{loading?<p className="py-8 text-center text-slate-500">Loading documents…</p>:visibleDocs.length===0?<div className="py-12 text-center"><p className="font-bold text-slate-700">No {tab} yet</p><p className="mt-1 text-sm text-slate-500">Create your first document to see it here.</p><button onClick={()=>setTab("create")} className="mt-4 rounded-xl bg-blue-700 px-4 py-2.5 font-bold text-white">Create {tab==="invoices"?"invoice":"receipt"}</button></div>:<div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="border-b text-xs uppercase text-slate-500"><tr><th className="py-3">Document</th><th>Customer</th><th>Date</th><th>Total</th><th></th></tr></thead><tbody>{visibleDocs.map(doc=><tr key={doc.id} className="border-b last:border-0"><td className="py-4 font-bold text-blue-700">{doc.document_number}</td><td>{doc.customer_name}</td><td>{doc.issue_date}</td><td className="font-semibold">{money(Number(doc.total),doc.currency_code)}</td><td><button onClick={()=>setSelected(doc)} className="rounded-lg border px-3 py-2 font-semibold">View / Print</button></td></tr>)}</tbody></table></div>}</section>}
      {tab==="sales"&&<section className="rounded-2xl border bg-white p-5 shadow-sm"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-extrabold">Sales records</h2><button onClick={()=>void loadRecords()} className="rounded-lg border px-3 py-2 text-sm font-semibold">Refresh</button></div>{loading?<p className="py-8 text-center text-slate-500">Loading sales…</p>:sales.length===0?<p className="py-12 text-center text-slate-500">No sales receipts have been recorded yet.</p>:<div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="border-b text-xs uppercase text-slate-500"><tr><th className="py-3">Sale number</th><th>Customer</th><th>Date</th><th>Payment</th><th>Total</th></tr></thead><tbody>{sales.map(s=><tr key={s.id} className="border-b last:border-0"><td className="py-4 font-bold">{s.sale_number}</td><td>{s.customer_name}</td><td>{new Date(s.sold_at).toLocaleDateString()}</td><td>{s.payment_method||"—"}</td><td className="font-semibold">{money(Number(s.total),s.currency_code)}</td></tr>)}</tbody></table></div>}</section>}
      {selected&&<div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 p-3 sm:p-8" role="dialog" aria-modal="true" aria-label="Document preview"><div className="mx-auto max-w-3xl rounded-2xl bg-white p-5 shadow-2xl sm:p-8"><div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden"><h2 className="text-xl font-black">Document preview</h2><div className="flex gap-2"><button onClick={()=>window.print()} className="rounded-xl bg-blue-700 px-4 py-2.5 font-bold text-white">Print / Save PDF</button><button onClick={()=>setSelected(null)} className="rounded-xl border px-4 py-2.5 font-bold">Close</button></div></div><div id="business-tool-print" className="text-slate-900"><div className="flex justify-between gap-4 border-b pb-5"><div><p className="text-xs font-bold uppercase tracking-widest text-blue-700">BEST SALES GHANA · BUSINESS DOCUMENT</p><h1 className="mt-2 text-3xl font-black">{selected.document_type==="invoice"?"INVOICE":"RECEIPT"}</h1><p className="mt-1 font-bold">{selected.document_number}</p></div><div className="text-right text-sm"><p className="font-bold">{selected.seller_business_name||"Seller"}</p><p>{selected.seller_business_address}</p><p>{selected.seller_business_phone}</p><p>{selected.seller_business_email}</p></div></div><div className="grid gap-4 py-5 sm:grid-cols-2"><div><p className="text-xs font-bold uppercase text-slate-500">Bill to</p><p className="mt-1 font-bold">{selected.customer_name}</p><p className="text-sm">{selected.customer_address}</p><p className="text-sm">{selected.customer_phone}</p><p className="text-sm">{selected.customer_email}</p></div><div className="sm:text-right"><p className="text-xs font-bold uppercase text-slate-500">Issue date</p><p className="mt-1 font-semibold">{selected.issue_date}</p>{selected.payment_method&&<p className="mt-2 text-sm">Payment: {selected.payment_method}</p>}</div></div><table className="w-full text-left text-sm"><thead className="border-y bg-slate-50"><tr><th className="py-3">Description</th><th className="text-right">Qty</th><th className="text-right">Unit price</th><th className="text-right">Amount</th></tr></thead><tbody>{(selected.items||[]).map((item,i)=><tr key={i} className="border-b"><td className="py-3">{item.description}</td><td className="text-right">{item.quantity}</td><td className="text-right">{money(item.unit_price,selected.currency_code)}</td><td className="text-right">{money(item.line_total,selected.currency_code)}</td></tr>)}</tbody></table><div className="ml-auto mt-5 max-w-xs space-y-2 text-sm"><div className="flex justify-between"><span>Subtotal</span><span>{money(Number(selected.subtotal),selected.currency_code)}</span></div><div className="flex justify-between"><span>Discount</span><span>{money(Number(selected.discount),selected.currency_code)}</span></div><div className="flex justify-between border-t pt-3 text-lg font-black"><span>Total</span><span>{money(Number(selected.total),selected.currency_code)}</span></div></div>{selected.notes&&<p className="mt-6 border-t pt-4 text-sm"><strong>Notes:</strong> {selected.notes}</p>}<p className="mt-10 border-t pt-4 text-center text-xs text-slate-500">Thank you for your business.</p></div></div><style jsx global>{`@media print { body * { visibility:hidden !important; } #business-tool-print, #business-tool-print * { visibility:visible !important; } #business-tool-print { position:absolute; inset:0; width:100%; padding:24px; } }`}</style></div>}
    </div>
  </main>;
}
