import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "node:crypto";

export const dynamic = "force-dynamic";
const COOKIE_NAME = "bsg_admin_session";
const ADMIN_EMAIL = "admin@bestsalesgh.com";

function verifyAdmin(request: NextRequest): boolean {
  const secret = process.env.ADMIN_SESSION_SECRET;
  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!secret || !token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, signature] = parts;
  try {
    const expected = createHmac("sha256", secret).update(payload).digest("base64url");
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return session.email === ADMIN_EMAIL &&
      typeof session.expiresAt === "number" &&
      session.expiresAt > Date.now();
  } catch {
    return false;
  }
}

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing server-side Supabase environment variables.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function POST(request: NextRequest) {
  if (!verifyAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized. Please sign in as Admin." }, { status: 401 });
  }

  let listingId: number | null = null;
  const uploadedPaths: string[] = [];
  try {
    const form = await request.formData();
    const productName = String(form.get("productName") || "").trim();
    const category = String(form.get("category") || "").trim();
    const subcategory = String(form.get("subcategory") || "").trim();
    const price = Number(form.get("price"));
    const currency = String(form.get("currency") || "GHS").trim().toUpperCase();
    const description = String(form.get("description") || "").trim();
    const specifications = String(form.get("specifications") || "").trim();
    const stockRaw = String(form.get("stock") || "").trim();
    const stock = stockRaw ? Number(stockRaw) : null;
    const deliveryAvailable = String(form.get("deliveryAvailable")) === "true";
    const requestedStatus = String(form.get("status") || "Draft");
    const status = requestedStatus === "Published" ? "active" : "draft";
    const images = form.getAll("images").filter((item): item is File => item instanceof File && item.size > 0);

    if (!productName || productName.length > 150 || !category || !subcategory) {
      return NextResponse.json({ error: "Product name, category and subcategory are required." }, { status: 400 });
    }
    if (!Number.isFinite(price) || price <= 0) {
      return NextResponse.json({ error: "Enter a valid price greater than zero." }, { status: 400 });
    }
    if (stock !== null && (!Number.isInteger(stock) || stock < 0)) {
      return NextResponse.json({ error: "Stock must be a whole number greater than or equal to zero." }, { status: 400 });
    }
    if (!/^[A-Z]{3}$/.test(currency)) {
      return NextResponse.json({ error: "Invalid currency code." }, { status: 400 });
    }
    if (images.length > 8 || images.some(file => !file.type.startsWith("image/") || file.size > 10 * 1024 * 1024)) {
      return NextResponse.json({ error: "Choose up to 8 images, each no larger than 10 MB." }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: categoryRow } = await supabase.from("categories").select("id").eq("name", category).maybeSingle();

    const { data: listing, error: insertError } = await supabase.from("listings").insert({
      seller_id: null,
      category_id: categoryRow?.id ?? null,
      title: productName,
      description: description || null,
      price,
      currency_code: currency,
      currency,
      location: "Ghana",
      status,
      featured: false,
      category,
      subcategory,
      owner_type: "company",
      specifications: specifications || null,
      stock_quantity: stock,
      delivery_available: deliveryAvailable
    }).select("id").single();

    if (insertError || !listing) {
      console.error("Direct sales listing insert failed:", insertError?.message);
      return NextResponse.json({ error: "Product record could not be created. Check that the database migration has been applied." }, { status: 500 });
    }
    listingId = Number(listing.id);

    for (let index = 0; index < images.length; index++) {
      const file = images[index];
      const extension = file.name.split(".").pop()?.replace(/[^a-zA-Z0-9]/g, "") || "jpg";
      const path = `company/${listingId}/${Date.now()}-${index}.${extension}`;
      const bytes = Buffer.from(await file.arrayBuffer());
      const { error: uploadError } = await supabase.storage.from("listing-images").upload(path, bytes, {
        contentType: file.type,
        upsert: false
      });
      if (uploadError) throw new Error("A product image could not be uploaded. " + uploadError.message);
      uploadedPaths.push(path);
      const { data: publicUrl } = supabase.storage.from("listing-images").getPublicUrl(path);
      const { error: imageError } = await supabase.from("listing_images").insert({
        listing_id: listingId,
        image_url: publicUrl.publicUrl
      });
      if (imageError) throw new Error("Product image record could not be saved. " + imageError.message);
    }

    return NextResponse.json({
      success: true,
      listingId,
      message: status === "active"
        ? `Product #${listingId} published to the marketplace.`
        : `Product #${listingId} saved as a draft.`
    });
  } catch (error) {
    console.error("Direct sales product save failed:", error);
    if (listingId !== null) {
      try {
        const supabase = getSupabaseAdmin();
        if (uploadedPaths.length) await supabase.storage.from("listing-images").remove(uploadedPaths);
        await supabase.from("listings").delete().eq("id", listingId);
      } catch (cleanupError) {
        console.error("Direct sales cleanup failed:", cleanupError);
      }
    }
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Unable to save this product."
    }, { status: 500 });
  }
}
