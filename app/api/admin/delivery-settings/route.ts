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
  const { data, error } = await context.db.from("bsg_delivery_settings").select("*").eq("id", 1).maybeSingle();
  if (error) return NextResponse.json({ success: false, message: "Could not load delivery settings." }, { status: 500 });
  return NextResponse.json({ success: true, settings: data ?? { id: 1, is_configured: false, bsg_delivery_enabled: true, delivery_method_default: "BSG_DELIVERY", alternative_methods_enabled: false } });
}

export async function PATCH(request: NextRequest) {
  const context = await getDb();
  if (context.error) return context.error;
  const body = await request.json().catch(() => null);
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body?.bsg_delivery_enabled !== undefined) {
    if (typeof body.bsg_delivery_enabled !== "boolean") return NextResponse.json({ success: false, message: "Invalid delivery enabled setting." }, { status: 400 });
    updates.bsg_delivery_enabled = body.bsg_delivery_enabled;
  }
  if (body?.alternative_methods_enabled !== undefined) {
    if (typeof body.alternative_methods_enabled !== "boolean") return NextResponse.json({ success: false, message: "Invalid alternative delivery setting." }, { status: 400 });
    updates.alternative_methods_enabled = body.alternative_methods_enabled;
  }
  if (body?.delivery_method_default !== undefined) {
    if (!["BSG_DELIVERY", "SELLER_DELIVERY", "SELF_PICKUP"].includes(body.delivery_method_default)) return NextResponse.json({ success: false, message: "Invalid default delivery method." }, { status: 400 });
    updates.delivery_method_default = body.delivery_method_default;
  }
  if (body?.is_configured !== undefined) {
    if (typeof body.is_configured !== "boolean") return NextResponse.json({ success: false, message: "Invalid configuration status." }, { status: 400 });
    if (body.is_configured) {
      const [{ data: location }, { data: rates }] = await Promise.all([
        context.db.from("platform_location_settings").select("is_configured").eq("id", 1).maybeSingle(),
        context.db.from("bsg_delivery_rates").select("id").eq("enabled", true).limit(1),
      ]);
      if (!location?.is_configured || !rates?.length) return NextResponse.json({ success: false, message: "Configure the platform location and add at least one enabled delivery rate first." }, { status: 409 });
    }
    updates.is_configured = body.is_configured;
  }
  const { data: existing, error: existingError } = await context.db
    .from("bsg_delivery_settings").select("*").eq("id", 1).maybeSingle();
  if (existingError) return NextResponse.json({ success: false, message: "Could not verify existing delivery settings." }, { status: 500 });
  const merged = {
    id: 1,
    bsg_delivery_enabled: true,
    delivery_method_default: "BSG_DELIVERY",
    alternative_methods_enabled: false,
    is_configured: false,
    ...(existing ?? {}),
    ...updates,
  };
  const { data, error } = await context.db.from("bsg_delivery_settings").upsert(
    merged, { onConflict: "id" }
  ).select("*").single();
  if (error) return NextResponse.json({ success: false, message: "Could not save delivery settings." }, { status: 500 });
  return NextResponse.json({ success: true, settings: data, message: "Delivery settings saved." });
}
