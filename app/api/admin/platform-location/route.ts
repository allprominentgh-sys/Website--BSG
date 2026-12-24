import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TABLE_NAME = "platform_location_settings";
const SETTINGS_ID = 1;
const ADMIN_EMAIL = "admin@bestsalesgh.com";
const COOKIE_NAME = "bsg_admin_session";

function jsonError(message: string, status: number) {
  return NextResponse.json({ success: false, message }, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

async function getAdminContext() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!url || !serviceKey || !secret) {
    return { response: jsonError("Server configuration is incomplete.", 500) };
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return { response: jsonError("Unauthorized. Please sign in as Admin.", 401) };

  const parts = token.split(".");
  if (parts.length !== 2) return { response: jsonError("Invalid administrator session.", 401) };
  const [payload, signature] = parts;
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const suppliedBytes = Buffer.from(signature);
  const expectedBytes = Buffer.from(expected);
  if (suppliedBytes.length !== expectedBytes.length || !timingSafeEqual(suppliedBytes, expectedBytes)) {
    return { response: jsonError("Invalid administrator session.", 401) };
  }

  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (session.email !== ADMIN_EMAIL || typeof session.expiresAt !== "number" || session.expiresAt <= Date.now()) {
      return { response: jsonError("Administrator session expired. Please sign in again.", 401) };
    }
  } catch {
    return { response: jsonError("Invalid administrator session.", 401) };
  }

  const db = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return { db };
}

const defaultSettings = {
  id: SETTINGS_ID,
  company_name: "BestSalesGH",
  address: "",
  region: "",
  city: "",
  landmark: "",
  ghana_post_gps: "",
  latitude: null,
  longitude: null,
  is_configured: false,
};

export async function GET() {
  try {
    const context = await getAdminContext();
    if ("response" in context) return context.response;
    const { data, error } = await context.db.from(TABLE_NAME).select("*").eq("id", SETTINGS_ID).maybeSingle();
    if (error) return jsonError("Could not load platform location settings.", 500);
    return NextResponse.json({ success: true, settings: data ?? defaultSettings }, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Platform location GET failed:", error);
    return jsonError("Unexpected server error.", 500);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const context = await getAdminContext();
    if ("response" in context) return context.response;
    const body = await request.json();
    const textFields = ["company_name", "address", "region", "city", "landmark", "ghana_post_gps"] as const;
    const updates: Record<string, unknown> = {};

    for (const field of textFields) {
      if (body[field] !== undefined) {
        if (typeof body[field] !== "string" || body[field].length > 300) {
          return jsonError(field + " must be text (300 characters maximum).", 400);
        }
        updates[field] = body[field].trim();
      }
    }
    for (const field of ["latitude", "longitude"] as const) {
      if (body[field] !== undefined) {
        const value = body[field];
        if (value === null || value === "") updates[field] = null;
        else if (typeof value === "number" && Number.isFinite(value) &&
          (field === "latitude" ? value >= -90 && value <= 90 : value >= -180 && value <= 180)) updates[field] = value;
        else return jsonError("Invalid " + field + ".", 400);
      }
    }

    const { data: existing, error: existingError } = await context.db
      .from(TABLE_NAME).select("*").eq("id", SETTINGS_ID).maybeSingle();
    if (existingError) return jsonError("Could not verify existing platform location settings.", 500);
    const candidate = { ...defaultSettings, ...(existing ?? {}), ...updates };
    const complete = Boolean(
      String(candidate.company_name || "").trim() &&
      String(candidate.address || "").trim() &&
      String(candidate.region || "").trim() &&
      String(candidate.city || "").trim()
    );
    if (body.is_configured === true && !complete) {
      return jsonError("Complete the company name, address, region and city before marking the location configured.", 400);
    }
    updates.is_configured = body.is_configured === false ? false : complete;
    const { data, error } = await context.db.from(TABLE_NAME).upsert({
      ...updates,
      id: SETTINGS_ID,
      updated_at: new Date().toISOString(),
    }, { onConflict: "id" }).select("*").single();

    if (error) {
      console.error("Platform location save failed:", error.message);
      return jsonError("Could not save platform location settings.", 500);
    }
    return NextResponse.json({ success: true, message: "Platform location settings saved.", settings: data });
  } catch (error) {
    console.error("Platform location PATCH failed:", error);
    return jsonError("Unexpected server error.", 500);
  }
}
