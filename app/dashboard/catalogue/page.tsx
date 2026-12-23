"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/supabase-browser";

type Catalogue = {
  id: number;
  catalogue_name: string;
  description: string | null;
  slug: string;
  status: "draft" | "published" | "paused";
};

type Product = {
  id: number;
  title: string;
  category: string | null;
  sku: string | null;
  price: number | null;
  currency_code: string;
  stock_quantity: number | null;
  status: "draft" | "published" | "archived";
};

export default function CompanyCataloguePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [companyProfileId, setCompanyProfileId] = useState<number | null>(null);
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [catalogueName, setCatalogueName] = useState("");
  const [catalogueDescription, setCatalogueDescription] = useState("");
  const [productTitle, setProductTitle] = useState("");
  const [productDescription, setProductDescription] = useState("");
  const [productCategory, setProductCategory] = useState("");
  const [sku, setSku] = useState("");
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("");
  const [productImages, setProductImages] = useState<File[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function loadCatalogue() {
    setLoading(true);
    setError("");
    const db = supabaseBrowser();
    const { data: { user }, error: authError } = await db.auth.getUser();
    if (authError || !user) {
      router.replace("/login?redirect=/dashboard/catalogue");
      return;
    }

    const { data: company, error: companyError } = await db
      .from("company_profiles")
      .select("id, company_name")
      .eq("user_id", user.id)
      .maybeSingle();

    if (companyError) {
      setError("Could not load your company profile. Please try again.");
      setLoading(false);
      return;
    }
    if (!company) {
      setCompanyProfileId(null);
      setCatalogue(null);
      setProducts([]);
      setLoading(false);
      return;
    }

    setCompanyProfileId(company.id);
    const { data: catalogueData, error: catalogueError } = await db
      .from("company_catalogues")
      .select("id,catalogue_name,description,slug,status")
      .eq("company_profile_id", company.id)
      .maybeSingle();

    if (catalogueError) {
      setError("Could not load your catalogue. Apply the company catalogue database migration and try again.");
      setLoading(false);
      return;
    }

    if (catalogueData) {
      setCatalogue(catalogueData as Catalogue);
      const { data: productData, error: productError } = await db
        .from("company_catalogue_products")
        .select("id,title,category,sku,price,currency_code,stock_quantity,status")
        .eq("catalogue_id", catalogueData.id)
        .order("created_at", { ascending: false });
      if (productError) {
        setError("Your catalogue loaded, but its products could not be retrieved.");
      } else {
        setProducts((productData ?? []) as Product[]);
      }
    } else {
      setCatalogue(null);
      setProducts([]);
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadCatalogue();
  }, []);

  function makeSlug(value: string) {
    return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }

  async function createCatalogue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!companyProfileId || !catalogueName.trim()) return;
    setSaving(true);
    setError("");
    setMessage("");
    const db = supabaseBrowser();
    const slugBase = makeSlug(catalogueName) || "company-catalogue";
    const slug = `${slugBase}-${companyProfileId}`;
    const { data, error: saveError } = await db
      .from("company_catalogues")
      .insert({
        company_profile_id: companyProfileId,
        catalogue_name: catalogueName.trim(),
        description: catalogueDescription.trim() || null,
        slug,
      })
      .select("id,catalogue_name,description,slug,status")
      .single();
    if (saveError) {
      setError(saveError.code === "23505"
        ? "A catalogue already exists for this company."
        : "Could not create your catalogue. Please try again.");
    } else {
      setCatalogue(data as Catalogue);
      setMessage("Company catalogue created. You can now add products.");
    }
    setSaving(false);
  }

  async function addProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!catalogue || !productTitle.trim()) return;
    if (price.trim() && (!Number.isFinite(Number(price)) || Number(price) < 0)) {
      setError("Enter a valid product price.");
      return;
    }
    if (stock.trim() && (!Number.isInteger(Number(stock)) || Number(stock) < 0)) {
      setError("Stock quantity must be a whole number of zero or more.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    const db = supabaseBrowser();
    const { data: { user }, error: authError } = await db.auth.getUser();
    if (authError || !user) {
      setError("Your session has expired. Please sign in again.");
      setSaving(false);
      return;
    }
    if (productImages.length > 8 || productImages.some((file) => !file.type.startsWith("image/") || file.size > 10 * 1024 * 1024)) {
      setError("Choose up to 8 images, each no larger than 10 MB.");
      setSaving(false);
      return;
    }
    const imageUrls: string[] = [];
    for (let index = 0; index < productImages.length; index++) {
      const file = productImages[index];
      const extension = file.name.split(".").pop()?.replace(/[^a-zA-Z0-9]/g, "") || "jpg";
      const imagePath = `${user.id}/catalogue/${catalogue.id}/${Date.now()}-${index}.${extension}`;
      const { error: uploadError } = await db.storage.from("listing-images").upload(imagePath, file, { contentType: file.type, upsert: false });
      if (uploadError) {
        setError("A product image could not be uploaded. Check your storage permissions and try again.");
        setSaving(false);
        return;
      }
      const { data: publicImage } = db.storage.from("listing-images").getPublicUrl(imagePath);
      imageUrls.push(publicImage.publicUrl);
    }
    const { data, error: saveError } = await db
      .from("company_catalogue_products")
      .insert({
        catalogue_id: catalogue.id,
        title: productTitle.trim(),
        description: productDescription.trim() || null,
        category: productCategory.trim() || null,
        sku: sku.trim() || null,
        price: price.trim() ? Number(price) : null,
        currency_code: "GHS",
        stock_quantity: stock.trim() ? Number(stock) : null,
        image_urls: imageUrls,
      })
      .select("id,title,category,sku,price,currency_code,stock_quantity,status")
      .single();
    if (saveError) {
      setError("Could not add this product. Please try again.");
    } else {
      setProducts((current) => [data as Product, ...current]);
      setProductTitle("");
      setProductDescription("");
      setProductCategory("");
      setSku("");
      setPrice("");
      setStock("");
      setProductImages([]);
      setMessage("Product saved as a draft.");
    }
    setSaving(false);
  }

  async function updateProductStatus(product: Product, status: Product["status"]) {
    const db = supabaseBrowser();
    const { error: updateError } = await db
      .from("company_catalogue_products")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", product.id);
    if (updateError) {
      setError("Could not update this product.");
      return;
    }
    setProducts((current) => current.map((item) => item.id === product.id ? { ...item, status } : item));
    setMessage(status === "published" ? "Product published in your catalogue." : "Product status updated.");
  }

  async function updateCatalogueStatus(status: Catalogue["status"]) {
    if (!catalogue) return;
    const db = supabaseBrowser();
    const { error: updateError } = await db
      .from("company_catalogues")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", catalogue.id);
    if (updateError) {
      setError("Could not update catalogue status.");
      return;
    }
    setCatalogue({ ...catalogue, status });
    setMessage(status === "published" ? "Catalogue is now publicly visible." : "Catalogue status updated.");
  }

  async function deleteProduct(product: Product) {
    if (!window.confirm(`Delete "${product.title}" from this catalogue?`)) return;
    const db = supabaseBrowser();
    const { error: deleteError } = await db
      .from("company_catalogue_products")
      .delete()
      .eq("id", product.id);
    if (deleteError) {
      setError("Could not delete this product.");
      return;
    }
    setProducts((current) => current.filter((item) => item.id !== product.id));
    setMessage("Product deleted.");
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-7 text-slate-900 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <Link href="/dashboard/company" className="font-bold text-blue-700 hover:underline">← Company Profile</Link>
        <header className="mt-5 rounded-3xl bg-[#12345b] p-6 text-white sm:p-8">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-blue-200">BEST SALES GHANA · BUSINESS SELLER</p>
          <h1 className="mt-2 text-3xl font-black sm:text-4xl">Company Product Catalogue</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-blue-100">Build one branded catalogue for your company and manage multiple products from one place.</p>
        </header>

        {error && <div role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
        {message && <div role="status" className="mt-5 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">{message}</div>}

        {loading ? (
          <div className="mt-6 rounded-2xl bg-white p-10 text-center text-slate-500">Loading your company catalogue…</div>
        ) : !companyProfileId ? (
          <section className="mt-6 rounded-2xl border bg-white p-6">
            <h2 className="text-xl font-black">Complete your company profile first</h2>
            <p className="mt-2 text-sm text-slate-600">A catalogue is linked to your registered company profile.</p>
            <Link href="/dashboard/company" className="mt-4 inline-flex rounded-xl bg-blue-700 px-5 py-3 font-bold text-white">Set up Company Profile</Link>
          </section>
        ) : !catalogue ? (
          <form onSubmit={createCatalogue} className="mt-6 space-y-4 rounded-2xl border bg-white p-6 shadow-sm">
            <h2 className="text-xl font-black">Create your company catalogue</h2>
            <div>
              <label htmlFor="catalogue-name" className="mb-2 block text-sm font-bold">Catalogue name</label>
              <input id="catalogue-name" required maxLength={120} value={catalogueName} onChange={(event) => setCatalogueName(event.target.value)} placeholder="e.g. ABC Trading Product Catalogue" className="w-full rounded-xl border border-slate-300 px-4 py-3" />
            </div>
            <div>
              <label htmlFor="catalogue-description" className="mb-2 block text-sm font-bold">Description</label>
              <textarea id="catalogue-description" rows={3} maxLength={1500} value={catalogueDescription} onChange={(event) => setCatalogueDescription(event.target.value)} placeholder="Introduce your company catalogue…" className="w-full rounded-xl border border-slate-300 px-4 py-3" />
            </div>
            <button disabled={saving} className="rounded-xl bg-blue-700 px-6 py-3 font-bold text-white disabled:opacity-50">{saving ? "Creating…" : "Create Catalogue"}</button>
          </form>
        ) : (
          <>
            <section className="mt-6 flex flex-col justify-between gap-4 rounded-2xl border bg-white p-5 sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-black uppercase tracking-widest text-blue-700">Your catalogue</p>
                <h2 className="mt-1 text-2xl font-black">{catalogue.catalogue_name}</h2>
                <p className="mt-1 text-sm text-slate-500">{catalogue.description || "Add products to showcase your company range."}</p>
                <p className="mt-2 text-xs text-slate-500">/{catalogue.slug} · {products.length} products · {catalogue.status}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => void updateCatalogueStatus(catalogue.status === "published" ? "paused" : "published")} className="rounded-xl bg-blue-700 px-4 py-3 text-sm font-bold text-white">{catalogue.status === "published" ? "Pause Catalogue" : "Publish Catalogue"}</button>
                <button onClick={() => void navigator.clipboard.writeText(`${window.location.origin}/catalogue/${catalogue.slug}`)} className="rounded-xl border px-4 py-3 text-sm font-bold">Copy Catalogue Link</button>
              </div>
            </section>

            <section className="mt-6 rounded-2xl border bg-white p-5 shadow-sm sm:p-6">
              <h2 className="text-xl font-black">Add a product</h2>
              <form onSubmit={addProduct} className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="product-title" className="mb-2 block text-sm font-bold">Product name</label>
                  <input id="product-title" required maxLength={150} value={productTitle} onChange={(event) => setProductTitle(event.target.value)} className="w-full rounded-xl border px-4 py-3" placeholder="Product name" />
                </div>
                <div>
                  <label htmlFor="product-category" className="mb-2 block text-sm font-bold">Category</label>
                  <input id="product-category" value={productCategory} onChange={(event) => setProductCategory(event.target.value)} className="w-full rounded-xl border px-4 py-3" placeholder="Category" />
                </div>
                <div>
                  <label htmlFor="product-sku" className="mb-2 block text-sm font-bold">SKU / Product code</label>
                  <input id="product-sku" value={sku} onChange={(event) => setSku(event.target.value)} className="w-full rounded-xl border px-4 py-3" placeholder="Optional product code" />
                </div>
                <div>
                  <label htmlFor="product-price" className="mb-2 block text-sm font-bold">Price (GH₵)</label>
                  <input id="product-price" type="number" min="0" step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} className="w-full rounded-xl border px-4 py-3" placeholder="Optional" />
                </div>
                <div>
                  <label htmlFor="product-stock" className="mb-2 block text-sm font-bold">Stock quantity</label>
                  <input id="product-stock" type="number" min="0" step="1" value={stock} onChange={(event) => setStock(event.target.value)} className="w-full rounded-xl border px-4 py-3" placeholder="Optional" />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="product-images" className="mb-2 block text-sm font-bold">Product images (up to 8, 10 MB each)</label>
                  <input id="product-images" type="file" accept="image/*" multiple onChange={(event) => setProductImages(Array.from(event.target.files ?? []).slice(0, 8))} className="w-full rounded-xl border px-4 py-3 text-sm" />
                  <p className="mt-1 text-xs text-slate-500">{productImages.length} image(s) selected</p>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="product-description" className="mb-2 block text-sm font-bold">Description</label>
                  <textarea id="product-description" rows={3} value={productDescription} onChange={(event) => setProductDescription(event.target.value)} className="w-full rounded-xl border px-4 py-3" placeholder="Describe this product…" />
                </div>
                <div className="sm:col-span-2">
                  <button disabled={saving} className="rounded-xl bg-blue-700 px-6 py-3 font-bold text-white disabled:opacity-50">{saving ? "Saving…" : "Save Product as Draft"}</button>
                </div>
              </form>
            </section>

            <section className="mt-6 rounded-2xl border bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-black">Catalogue products</h2><span className="text-sm text-slate-500">{products.length} total</span></div>
              {products.length === 0 ? <p className="mt-4 rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">No products yet. Add your first product above.</p> : (
                <div className="mt-4 divide-y">
                  {products.map((product) => (
                    <article key={product.id} className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
                      <div className="min-w-0">
                        <h3 className="font-bold">{product.title}</h3>
                        <p className="mt-1 text-xs text-slate-500">{[product.category, product.sku ? `SKU: ${product.sku}` : null, product.stock_quantity === null ? null : `Stock: ${product.stock_quantity}`].filter(Boolean).join(" · ")}</p>
                        <p className="mt-1 text-sm font-bold text-blue-700">{product.price === null ? "Price on request" : `GH₵${Number(product.price).toLocaleString("en-GH")}`}</p>
                        <span className="mt-2 inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{product.status}</span>
                      </div>
                      <div className="flex gap-2">
                        {product.status === "published" ? <button onClick={() => void updateProductStatus(product, "draft")} className="rounded-lg border px-3 py-2 text-sm font-bold">Unpublish</button> : <button onClick={() => void updateProductStatus(product, "published")} className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white">Publish</button>}
                        <button onClick={() => void deleteProduct(product)} className="rounded-lg border border-red-200 px-3 py-2 text-sm font-bold text-red-700">Delete</button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
        <footer className="py-8 text-center text-xs text-slate-500">© 2026 All Prominent Ghana Limited · BEST SALES GHANA</footer>
      </div>
    </main>
  );
}
