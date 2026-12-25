import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ADMIN_EMAIL = "admin@bestsalesgh.com";

function isAdmin(request: NextRequest) {
  const secret = process.env.ADMIN_SESSION_SECRET;
  const cookie = request.cookies.get("bsg_admin_session")?.value;
  if (!secret || !cookie) return false;
  const separator = cookie.lastIndexOf(".");
  if (separator < 1) return false;
  const payload = cookie.slice(0, separator);
  const supplied = Buffer.from(cookie.slice(separator + 1));
  const expected = Buffer.from(createHmac("sha256", secret).update(payload).digest("base64url"));
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return false;
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return session.email === ADMIN_EMAIL && typeof session.expiresAt === "number" && session.expiresAt > Date.now();
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  if (!isAdmin(request)) {
    return NextResponse.json({ success: false, error: "Unauthorized. Please sign in as Admin." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return NextResponse.json({ success: false, error: "Server database configuration is incomplete." }, { status: 500 });
  }

  const limit = Math.min(200, Math.max(1, Number.parseInt(request.nextUrl.searchParams.get("limit") || "100", 10) || 100));
  const paymentStatus = request.nextUrl.searchParams.get("paymentStatus");
  const orderStatus = request.nextUrl.searchParams.get("orderStatus");

  const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  let query = supabase.from("bsg_company_checkout_orders").select("id,order_number,buyer_id,seller_id,listing_id,product_title,quantity,unit_price,subtotal,delivery_fee,total_amount,currency_code,customer_name,customer_email,customer_phone,delivery_address,region,city,landmark,delivery_rate_region,delivery_rate_city,payment_reference,payment_status,order_status,paystack_transaction_id,payment_verified_at,expires_at,created_at,updated_at").order("created_at", { ascending: false }).limit(limit);

  if (paymentStatus && paymentStatus !== "all") query = query.eq("payment_status", paymentStatus);
  if (orderStatus && orderStatus !== "all") query = query.eq("order_status", orderStatus);

  const { data, error } = await query;
  if (error) {
    console.error("Company checkout orders query failed:", error.message);
    return NextResponse.json({ success: false, error: "Unable to load company checkout orders." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }

  return NextResponse.json({ success: true, orders: data ?? [], limit }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
