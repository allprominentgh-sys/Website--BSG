import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Server database configuration is incomplete.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

export async function GET(request: NextRequest) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token) return NextResponse.json({ success: false, error: "Sign in to view your company orders." }, { status: 401 });

  try {
    const supabase = getSupabase();
    const { data: auth, error: authError } = await supabase.auth.getUser(token);
    if (authError || !auth.user) return NextResponse.json({ success: false, error: "Your session is invalid. Please sign in again." }, { status: 401 });

    const { data: profile, error: profileError } = await supabase.from("profiles")
      .select("account_type").eq("id", auth.user.id).maybeSingle();
    if (profileError) return NextResponse.json({ success: false, error: "Unable to verify seller account." }, { status: 500 });
    if (profile?.account_type !== "business") return NextResponse.json({ success: false, error: "Company seller access is required." }, { status: 403 });

    const { data, error } = await supabase.from("bsg_company_checkout_orders")
      .select("id,order_number,listing_id,product_title,quantity,unit_price,subtotal,delivery_fee,total_amount,currency_code,customer_name,customer_email,customer_phone,delivery_address,delivery_region,delivery_city,delivery_landmark,payment_status,order_status,payment_verified_at,created_at,updated_at")
      .eq("seller_id", auth.user.id).order("created_at", { ascending: false }).limit(200);
    if (error) return NextResponse.json({ success: false, error: "Unable to load your company orders." }, { status: 500 });
    return NextResponse.json({ success: true, orders: data ?? [] }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("Seller company orders API error:", error);
    return NextResponse.json({ success: false, error: "Unexpected server error." }, { status: 500 });
  }
}
