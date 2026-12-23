"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/supabase-browser";

type SavedListing = {
  id: number;
  title: string | null;
  price: number | null;
  currency_code: string | null;
  currency: string | null;
  location: string | null;
  item_area: string | null;
  item_city: string | null;
  item_region: string | null;
};
type SavedImage = { listing_id: number; image_url: string };

export default function SavedItemsPage() {
  const router = useRouter();
  const [items, setItems] = useState<SavedListing[]>([]);
  const [images, setImages] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [removing, setRemoving] = useState<number | null>(null);
  const [error, setError] = useState("");

  const loadSavedItems = useCallback(async () => {
    setLoading(true);
    setError("");
    const db = supabaseBrowser() as any;
    const { data: { user }, error: authError } = await db.auth.getUser();
    if (authError || !user) {
      router.replace("/login?next=%2Fdashboard%2Fsaved-items");
      return;
    }

    const { data: favorites, error: favoritesError } = await db
      .from("favorites")
      .select("listing_id,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (favoritesError) {
      setError("Your saved items could not be loaded. Please try again.");
      setLoading(false);
      return;
    }

    const ids = (favorites || []).map((row: { listing_id: number }) => Number(row.listing_id));
    if (!ids.length) {
      setItems([]);
      setImages({});
      setLoading(false);
      return;
    }

    const [{ data: listings, error: listingsError }, { data: listingImages }] = await Promise.all([
      db.from("listings")
        .select("id,title,price,currency_code,currency,location,item_area,item_city,item_region")
        .in("id", ids)
        .eq("status", "active"),
      db.from("listing_images").select("listing_id,image_url").in("listing_id", ids),
    ]);

    if (listingsError) {
      setError("Saved products could not be displayed. Please refresh and try again.");
      setLoading(false);
      return;
    }

    const order = new Map<number, number>(ids.map((id: number, index: number) => [id, index] as const));
    const sorted = ((listings || []) as SavedListing[]).sort(
      (a, b) => (order.get(a.id) ?? 999999) - (order.get(b.id) ?? 999999)
    );
    setItems(sorted);
    const imageMap: Record<number, string> = {};
    for (const image of (listingImages || []) as SavedImage[]) {
      if (!imageMap[image.listing_id] && image.image_url) imageMap[image.listing_id] = image.image_url;
    }
    setImages(imageMap);
    setLoading(false);
  }, [router]);

  useEffect(() => { void loadSavedItems(); }, [loadSavedItems]);

  async function removeSavedItem(id: number) {
    setRemoving(id);
    const db = supabaseBrowser() as any;
    const { data: { user } } = await db.auth.getUser();
    if (!user) {
      setRemoving(null);
      router.replace("/login?next=%2Fdashboard%2Fsaved-items");
      return;
    }
    const { error: deleteError } = await db.from("favorites")
      .delete().eq("user_id", user.id).eq("listing_id", id);
    if (deleteError) setError("This item could not be removed. Please try again.");
    else setItems((current) => current.filter((item) => item.id !== id));
    setRemoving(null);
  }

  function priceLabel(item: SavedListing) {
    if (item.price == null) return "Price on request";
    const code = item.currency_code || item.currency || "GHS";
    try {
      return new Intl.NumberFormat("en-GH", { style: "currency", currency: code, maximumFractionDigits: 2 }).format(Number(item.price));
    } catch {
      return code + " " + Number(item.price).toLocaleString();
    }
  }

  return (
    <main className="min-h-[70vh] bg-slate-50 px-3 py-6 text-slate-900 sm:px-6 sm:py-9">
      <div className="mx-auto max-w-5xl">
        <Link href="/dashboard" className="text-sm font-bold text-blue-700 hover:underline">← Dashboard</Link>
        <header className="mt-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-[.18em] text-blue-700">Buyer collection</p>
            <h1 className="mt-1 text-2xl font-black sm:text-3xl">Saved items</h1>
            <p className="mt-1 text-sm text-slate-500">Products you have bookmarked to revisit.</p>
          </div>
          <span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800">{items.length} saved</span>
        </header>

        {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

        {loading ? (
          <div className="mt-6 rounded-2xl border bg-white p-10 text-center text-sm text-slate-500">Loading your saved items…</div>
        ) : items.length === 0 ? (
          <section className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center">
            <div className="text-4xl" aria-hidden="true">♡</div>
            <h2 className="mt-3 text-lg font-extrabold">No saved items yet</h2>
            <p className="mt-1 text-sm text-slate-500">Tap the heart on any product to keep it here.</p>
            <Link href="/listings" className="mt-5 inline-flex rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white hover:bg-blue-800">Explore products</Link>
          </section>
        ) : (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {items.map((item) => (
              <article key={item.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                <Link href={"/listings/" + item.id} className="relative block aspect-[5/4] bg-slate-100">
                  {images[item.id] ? <img src={images[item.id]} alt={item.title || "Saved product"} loading="lazy" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-3xl text-slate-300">🛍️</div>}
                </Link>
                <div className="p-2.5">
                  <Link href={"/listings/" + item.id} className="line-clamp-1 text-xs font-bold text-slate-900 hover:text-blue-700 sm:text-sm">{item.title || "Untitled listing"}</Link>
                  <p className="mt-1 truncate text-sm font-black text-blue-700">{priceLabel(item)}</p>
                  <p className="mt-1 truncate text-[10px] text-slate-500">{[item.item_area,item.item_city,item.item_region].filter(Boolean).join(", ") || item.location || "Ghana"}</p>
                  <div className="mt-2 flex gap-2">
                    <Link href={"/listings/" + item.id} className="flex-1 rounded-lg bg-blue-700 px-2 py-2 text-center text-[10px] font-bold text-white">View</Link>
                    <button type="button" onClick={() => void removeSavedItem(item.id)} disabled={removing === item.id} className="rounded-lg border border-rose-200 px-3 py-2 text-[10px] font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50">{removing === item.id ? "…" : "Remove"}</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
