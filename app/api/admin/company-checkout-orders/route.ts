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
  } catch { return false; }
}

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Server database configuration is incomplete.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

function error(message: string, status: number) {
  return NextResponse.json({ success: false, error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: NextRequest) {
  if (!isAdmin(request)) return error("Unauthorized. Please sign in as Admin.", 401);
  try {
    const supabase = getSupabase();
    const params = request.nextUrl.searchParams;
    const orderId = params.get("id");
    if (orderId) {
      const { data: order, error: orderError } = await supabase
        .from("bsg_company_checkout_orders")
        .select("*")
        .eq("id", orderId)
        .maybeSingle();
      if (orderError) return error("Unable to load the selected company order.", 500);
      if (!order) return error("Company checkout order not found.", 404);
      const { data: events, error: eventError } = await supabase
        .from("bsg_company_checkout_order_events")
        .select("id,previous_status,new_status,changed_by,note,created_at")
        .eq("order_id", orderId)
        .order("created_at", { ascending: false });
      if (eventError) return error("Unable to load the order history.", 500);
      return NextResponse.json({ success: true, order, events: events ?? [] }, { headers: { "Cache-Control": "no-store" } });
    }

    const limit = Math.min(200, Math.max(1, Number.parseInt(params.get("limit") || "100", 10) || 100));
    const paymentStatus = params.get("paymentStatus");
    const orderStatus = params.get("orderStatus");
    let query = supabase.from("bsg_company_checkout_orders")
      .select("id,order_number,buyer_id,seller_id,listing_id,product_title,quantity,unit_price,subtotal,delivery_fee,total_amount,currency_code,customer_name,customer_email,customer_phone,delivery_address,delivery_region,delivery_city,delivery_landmark,delivery_rate_region,delivery_rate_city,payment_reference,payment_status,order_status,paystack_transaction_id,payment_verified_at,expires_at,created_at,updated_at")
      .order("created_at", { ascending: false }).limit(limit);
    if (paymentStatus && paymentStatus !== "all") query = query.eq("payment_status", paymentStatus);
    if (orderStatus && orderStatus !== "all") query = query.eq("order_status", orderStatus);
    const { data, error: queryError } = await query;
    if (queryError) {
      console.error("Company checkout orders query failed:", queryError.message);
      return error("Unable to load company checkout orders.", 500);
    }
    return NextResponse.json({ success: true, orders: data ?? [], limit }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (e) {
    console.error("Company checkout orders API error:", e);
    return error(e instanceof Error ? e.message : "Unexpected server error.", 500);
  }
}

export async function PATCH(request: NextRequest) {
  if (!isAdmin(request)) return error("Unauthorized. Please sign in as Admin.", 401);
  try {
    const body = await request.json();
    const orderId = typeof body.orderId === "string" ? body.orderId : "";
    const newStatus = typeof body.newStatus === "string" ? body.newStatus.toUpperCase() : "";
    const note = typeof body.note === "string" ? body.note.trim() : "";
    if (!orderId || !["CONFIRMED", "DISPATCHED", "DELIVERED", "CANCELLED"].includes(newStatus)) {
      return error("Provide a valid order and fulfilment status.", 400);
    }
    if (note.length > 500) return error("The update note must be 500 characters or fewer.", 400);

    const supabase = getSupabase();
    const { data, error: rpcError } = await supabase.rpc("update_bsg_company_checkout_fulfilment", {
      p_order_id: orderId,
      p_new_status: newStatus,
      p_changed_by: ADMIN_EMAIL,
      p_note: note || null,
    });
    if (rpcError) {
      const message = rpcError.message || "Unable to update fulfilment status.";
      const status = message.includes("not found") ? 404 : message.includes("not allowed") || message.includes("paid orders") ? 409 : 400;
      return error(message, status);
    }
    return NextResponse.json({ success: true, result: data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("Company order status update failed:", e);
    return error(e instanceof Error ? e.message : "Unexpected server error.", 500);
  }
}
