import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "crypto";
import bcrypt from "bcryptjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ADMIN_EMAIL = "admin@bestsalesgh.com";

function fail(message: string, status: number) {
  return NextResponse.json({ success: false, error: message }, {
    status, headers: { "Cache-Control": "no-store" },
  });
}

function validAdmin(token: string, secret: string) {
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, signature] = parts;
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return session.email === ADMIN_EMAIL && typeof session.expiresAt === "number" && session.expiresAt > Date.now();
  } catch { return false; }
}

function context(request: NextRequest) {
  const secret = process.env.ADMIN_SESSION_SECRET;
  const token = request.cookies.get("bsg_admin_session")?.value;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret || !url || !key) return { response: fail("Server configuration is incomplete.", 500) };
  if (!token || !validAdmin(token, secret)) return { response: fail("Administrator login is required.", 401) };
  return { db: createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } }) };
}

export async function GET(request: NextRequest) {
  const ctx = context(request);
  if ("response" in ctx) return ctx.response;
  const staffId = request.nextUrl.searchParams.get("staff_member_id") || "";
  if (!staffId) return fail("Staff record ID is required.", 400);
  const { data, error } = await ctx.db.from("cms_staff")
    .select("id, company_id, staff_id, role, is_active, staff_member_id")
    .eq("staff_member_id", staffId).maybeSingle();
  if (error) {
    console.error("CMS staff lookup failed:", error.message);
    return fail("Unable to check CMS access.", 500);
  }
  return NextResponse.json({ success: true, cmsAccount: data }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const ctx = context(request);
  if ("response" in ctx) return ctx.response;
  try {
    const body = await request.json();
    const staffMemberId = typeof body.staff_member_id === "string" ? body.staff_member_id : "";
    const companyId = typeof body.company_id === "string" ? body.company_id.trim() : "";
    const role = typeof body.role === "string" ? body.role.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!staffMemberId || !companyId || !role || password.length < 10 || password.length > 1024) {
      return fail("Staff record, Company ID, role and a password of at least 10 characters are required.", 400);
    }
    const { data: employee, error: employeeError } = await ctx.db.from("staff_members")
      .select("id, staff_number, full_name, status").eq("id", staffMemberId).maybeSingle();
    if (employeeError || !employee) return fail("Staff record was not found.", 404);
    if (employee.status !== "active") return fail("Only active employees can be granted CMS access.", 400);

    const passwordHash = await bcrypt.hash(password, 12);
    const { data, error } = await ctx.db.from("cms_staff").upsert({
      company_id: companyId,
      staff_id: employee.staff_number,
      staff_member_id: employee.id,
      password_hash: passwordHash,
      role,
      is_active: true,
      updated_at: new Date().toISOString(),
    }, { onConflict: "company_id,staff_id" })
      .select("id, company_id, staff_id, role, is_active, staff_member_id").single();

    if (error) {
      console.error("CMS account provisioning failed:", error.code, error.message);
      return fail("Unable to create or update the CMS account. Check the CMS staff table constraints.", 500);
    }
    return NextResponse.json({ success: true, cmsAccount: data }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("CMS account provisioning error:", error);
    return fail("Unable to process CMS account request.", 500);
  }
}

export async function PATCH(request: NextRequest) {
  const ctx = context(request);
  if ("response" in ctx) return ctx.response;
  try {
    const body = await request.json();
    const staffMemberId = typeof body.staff_member_id === "string" ? body.staff_member_id : "";
    const isActive = body.is_active;
    if (!staffMemberId || typeof isActive !== "boolean") return fail("Staff record and access status are required.", 400);
    const { data, error } = await ctx.db.from("cms_staff")
      .update({ is_active: isActive, updated_at: new Date().toISOString() })
      .eq("staff_member_id", staffMemberId)
      .select("id, company_id, staff_id, role, is_active, staff_member_id").maybeSingle();
    if (error) {
      console.error("CMS account status update failed:", error.message);
      return fail("Unable to update CMS access.", 500);
    }
    if (!data) return fail("No CMS account exists for this employee.", 404);
    return NextResponse.json({ success: true, cmsAccount: data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("CMS account status error:", error);
    return fail("Unable to process CMS access update.", 500);
  }
}
