"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/supabase-browser";

type Product = {
  id: number;
  title: string;
  description: string | null;
  category: string | null;
  price: number | null;
  currency_code: string;
  stock_quantity: number | null;
  image_urls: string[];
};

type Catalogue = {
  id: number;
  catalogue_name: string;
  description: string | null;
  status: string;
};

export default function PublicCompanyCataloguePage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const db = supabaseBrowser();
      const { data, error: catalogueError } = await db
        .from("company_catalogues")
        .select("id,catalogue_name,description,status")
        .eq("slug", slug)
        .eq("status", "published")
        .maybeSingle();
      if (cancelled) return;
      if (catalogueError || !data) {
        setError("This catalogue is unavailable or has not been published.");
        setLoading(false);
        return;
      }
      setCatalogue(data as Catalogue);
      const { data: items, error: productsError } = await db
        .from("company_catalogue_products")
        .select("id,title,description,category,price,currency_code,stock_quantity,image_urls")
        .eq("catalogue_id", data.id)
        .eq("status", "published")
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (productsError) setError("Products could not be loaded. Please try again later.");
      else setProducts((items ?? []) as Product[]);
      setLoading(false);
    }
    if (slug) void load();
    return () => { cancelled = true; };
  }, [slug]);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <Link href="/listings" className="font-bold text-blue-700 hover:underline">← Explore BestSalesGH</Link>
        {loading ? (
          <div className="mt-6 rounded-2xl bg-white p-10 text-center text-slate-500">Loading company catalogue…</div>
        ) : error || !catalogue ? (
          <div role="alert" className="mt-6 rounded-2xl border bg-white p-8 text-center">
            <h1 className="text-2xl font-black">Catalogue unavailable</h1>
            <p className="mt-2 text-sm text-slate-600">{error || "This catalogue could not be found."}</p>
          </div>
        ) : (
          <>
            <header className="mt-5 rounded-3xl bg-[#12345b] p-7 text-white sm:p-10">
              <p className="text-xs font-black uppercase tracking-[0.2em] text-blue-200">BEST SALES GHANA · COMPANY CATALOGUE</p>
              <h1 className="mt-3 text-3xl font-black sm:text-4xl">{catalogue.catalogue_name}</h1>
              {catalogue.description && <p className="mt-3 max-w-3xl leading-7 text-blue-100">{catalogue.description}</p>}
              <p className="mt-4 text-sm text-blue-200">{products.length} published products</p>
            </header>
            {products.length === 0 ? (
              <div className="mt-6 rounded-2xl border bg-white p-10 text-center text-slate-500">This catalogue has no published products yet.</div>
            ) : (
              <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {products.map((product) => (
                  <article key={product.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    {product.image_urls?.[0] && <img src={product.image_urls[0]} alt={product.title} className="h-48 w-full bg-slate-100 object-contain" />}
                    <div className="p-5">
                    <p className="text-xs font-bold uppercase tracking-wide text-blue-700">{product.category || "Company product"}</p>
                    <h2 className="mt-2 text-lg font-black">{product.title}</h2>
                    {product.description && <p className="mt-2 line-clamp-3 text-sm leading-6 text-slate-600">{product.description}</p>}
                    <p className="mt-4 text-xl font-black text-blue-800">{product.price === null ? "Price on request" : `${product.currency_code} ${Number(product.price).toLocaleString("en-GH")}`}</p>
                    {product.stock_quantity !== null && <p className="mt-1 text-xs text-slate-500">{product.stock_quantity > 0 ? `${product.stock_quantity} in stock` : "Currently out of stock"}</p>}
                    </div>
                  </article>
                ))}
              </section>
            )}
          </>
        )}
        <footer className="py-8 text-center text-xs text-slate-500">BEST SALES GHANA · Buy · Sell · Connect</footer>
      </div>
    </main>
  );
}
