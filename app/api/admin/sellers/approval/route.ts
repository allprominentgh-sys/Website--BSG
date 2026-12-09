import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ADMIN_EMAIL = "admin@bestsalesgh.com";
const COOKIE_NAME = "bsg_admin_session";

function isAdmin(request: NextRequest): boolean {
  const secret = process.env.ADMIN_SESSION_SECRET;
  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!secret || !token) return false;

  const parts = token.split(".");
  if (parts.length !== 2) return false;

  const [payload, suppliedSignature] = parts;
  const expectedSignature = createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");

  const supplied = Buffer.from(suppliedSignature);
  const expected = Buffer.from(expectedSignature);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return false;
  }

  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return session.email === ADMIN_EMAIL &&
      typeof session.expiresAt === "number" &&
      session.expiresAt > Date.now();
  } catch {
    return false;
  }
}

export async function PATCH(request: NextRequest) {
  if (!isAdmin(request)) {
    return NextResponse.json({ error: "Administrator access required." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const sellerId = typeof body?.sellerId === "string" ? body.sellerId : "";
    const action = body?.action;

    if (!sellerId || !/^[0-9a-f-]{36}$/i.test(sellerId)) {
      return NextResponse.json({ error: "A valid seller ID is required." }, { status: 400 });
    }
    if (action !== "approve") {
      return NextResponse.json({ error: "Unsupported seller action." }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: seller, error: lookupError } = await supabase
      .from("profiles")
      .select("id, account_type, verified")
      .eq("id", sellerId)
      .maybeSingle();

    if (lookupError) throw lookupError;
    if (!seller || !["seller", "business", "individual", "company"].includes(String(seller.account_type).toLowerCase())) {
      return NextResponse.json({ error: "Seller account not found." }, { status: 404 });
    }

    const { data: updated, error: updateError } = await supabase
      .from("profiles")
      .update({ verified: true, verification_status: "approved" })
      .eq("id", sellerId)
      .select("id, verified, verification_status")
      .single();

    if (updateError) throw updateError;

    return NextResponse.json({
      success: true,
      seller: updated,
      message: "Seller approved successfully."
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("ADMIN SELLER APPROVAL ERROR:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Unable to approve seller."
    }, { status: 500 });
  }
}
