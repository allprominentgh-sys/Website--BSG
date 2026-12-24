import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const ADMIN_EMAIL = "admin@bestsalesgh.com";
const COOKIE_NAME = "bsg_admin_session";

async function getDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!url || !key || !secret) return { error: NextResponse.json({ success: false, message: "Server configuration is incomplete." }, { status: 500 }) };
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return { error: NextResponse.json({ success: false, message: "Unauthorized." }, { status: 401 }) };
  const parts = token.split(".");
  if (parts.length !== 2) return { error: NextResponse.json({ success: false, message: "Invalid administrator session." }, { status: 401 }) };
  const [payload, signature] = parts;
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const a = Buffer.from(signature), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { error: NextResponse.json({ success: false, message: "Invalid administrator session." }, { status: 401 }) };
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (session.email !== ADMIN_EMAIL || typeof session.expiresAt !== "number" || session.expiresAt <= Date.now()) throw new Error("expired");
  } catch { return { error: NextResponse.json({ success: false, message: "Administrator session expired." }, { status: 401 }) }; }
  return { db: createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } }) };
}

export async function GET() {
  const context = await getDb();
  if (context.error) return context.error;
  const { data, error } = await context.db.from("bsg_delivery_rates").select("*").order("region").order("city");
  if (error) return NextResponse.json({ success: false, message: "Could not load delivery rates." }, { status: 500 });
  return NextResponse.json({ success: true, rates: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const context = await getDb();
  if (context.error) return context.error;
  const body = await request.json().catch(() => null);
  const region = typeof body?.region === "string" ? body.region.trim() : "";
  const city = typeof body?.city === "string" ? body.city.trim() : "";
  const fee = Number(body?.delivery_fee);
  const currency = typeof body?.currency_code === "string" ? body.currency_code.trim().toUpperCase() : "GHS";
  if (!region || region.length > 120) return NextResponse.json({ success: false, message: "Enter a valid region." }, { status: 400 });
  if (city.length > 120) return NextResponse.json({ success: false, message: "City must be 120 characters or fewer." }, { status: 400 });
  if (!Number.isFinite(fee) || fee < 0 || fee > 100000000) return NextResponse.json({ success: false, message: "Enter a valid non-negative delivery fee." }, { status: 400 });
  if (!/^[A-Z]{3}$/.test(currency)) return NextResponse.json({ success: false, message: "Enter a valid three-letter currency code." }, { status: 400 });
  const { data, error } = await context.db.from("bsg_delivery_rates").insert({
    region, city: city || null, delivery_fee: Math.round(fee * 100) / 100,
    currency_code: currency, enabled: body?.enabled !== false,
    updated_at: new Date().toISOString(),
  }).select("*").single();
  if (error) {
    console.error("Delivery rate insert failed:", error.message);
    return NextResponse.json({ success: false, message: "Could not save this delivery rate. Check whether the same region and city already exist." }, { status: 500 });
  }
  return NextResponse.json({ success: true, rate: data }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const context = await getDb();
  if (context.error) return context.error;
  const body = await request.json().catch(() => null);
  const id = Number(body?.id);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ success: false, message: "A valid rate ID is required." }, { status: 400 });
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body?.region !== undefined) {
    if (typeof body.region !== "string" || !body.region.trim() || body.region.length > 120) return NextResponse.json({ success: false, message: "Enter a valid region." }, { status: 400 });
    updates.region = body.region.trim();
  }
  if (body?.city !== undefined) {
    if (typeof body.city !== "string" || body.city.length > 120) return NextResponse.json({ success: false, message: "Invalid city." }, { status: 400 });
    updates.city = body.city.trim() || null;
  }
  if (body?.delivery_fee !== undefined) {
    const fee = Number(body.delivery_fee);
    if (!Number.isFinite(fee) || fee < 0 || fee > 100000000) return NextResponse.json({ success: false, message: "Invalid delivery fee." }, { status: 400 });
    updates.delivery_fee = Math.round(fee * 100) / 100;
  }
  if (body?.currency_code !== undefined) {
    if (typeof body.currency_code !== "string" || !/^[A-Za-z]{3}$/.test(body.currency_code)) return NextResponse.json({ success: false, message: "Invalid currency code." }, { status: 400 });
    updates.currency_code = body.currency_code.toUpperCase();
  }
  if (body?.enabled !== undefined) {
    if (typeof body.enabled !== "boolean") return NextResponse.json({ success: false, message: "enabled must be true or false." }, { status: 400 });
    updates.enabled = body.enabled;
  }
  const { data, error } = await context.db.from("bsg_delivery_rates").update(updates).eq("id", id).select("*").maybeSingle();
  if (error) return NextResponse.json({ success: false, message: "Could not update delivery rate." }, { status: 500 });
  if (!data) return NextResponse.json({ success: false, message: "Delivery rate not found." }, { status: 404 });
  return NextResponse.json({ success: true, rate: data });
}
