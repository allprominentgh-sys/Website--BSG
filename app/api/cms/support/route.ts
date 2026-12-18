import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function verifySignedCookie(token: string, secret: string) {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const suppliedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (suppliedBuffer.length !== expectedBuffer.length || !timingSafeEqual(suppliedBuffer, expectedBuffer)) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof session.expiresAt !== "number" || session.expiresAt <= Date.now()) return null;
    return session as Record<string, unknown>;
  } catch {
    return null;
  }
}

function error(message: string, status: number) {
  return NextResponse.json({ success: false, error: message }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: NextRequest) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) return error("Server configuration is incomplete.", 500);

    const adminToken = request.cookies.get("bsg_admin_session")?.value;
    const adminSecret = process.env.ADMIN_SESSION_SECRET;
    const adminSession = adminToken && adminSecret
      ? verifySignedCookie(adminToken, adminSecret)
      : null;
    const isAdmin = adminSession?.email === "admin@bestsalesgh.com";

    let authorized = Boolean(isAdmin);
    if (!authorized) {
      const cmsToken = request.cookies.get("bsg_cms_session")?.value;
      const cmsSecret = process.env.CMS_SESSION_SECRET;
      const cmsSession = cmsToken && cmsSecret
        ? verifySignedCookie(cmsToken, cmsSecret)
        : null;
      const role = String(cmsSession?.role ?? "").trim().toLowerCase().replace(/[_-]+/g, " ");
      const isSupportRole = role === "support" || role.includes("customer support") || role.includes("support officer") || role.includes("support agent");
      authorized = Boolean(cmsSession && cmsSession.staffId && isSupportRole);
    }

    if (!authorized) {
      return error("Customer Support staff access is required. Sign in through the CMS staff login.", 403);
    }

    const db = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error: queryError } = await db
      .from("support_messages")
      .select("id, user_id, sender_role, message, created_at")
      .order("created_at", { ascending: false })
      .limit(200);

    if (queryError) {
      console.error("CMS support inbox query failed:", queryError.message);
      return error("Unable to load support messages.", 500);
    }

    return NextResponse.json({ success: true, messages: data ?? [] }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("CMS support inbox error:", err);
    return error("An unexpected server error occurred.", 500);
  }
}
