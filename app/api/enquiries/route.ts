import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };
const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

export async function POST(request: NextRequest) {
  try {
    const length = Number(request.headers.get("content-length") || 0);
    if (length > 12_000) {
      return NextResponse.json({ error: "Your enquiry is too large." }, { status: 413, headers });
    }
    const body = await request.json();
    if (clean(body?.website, 200)) {
      return NextResponse.json({ success: true }, { headers });
    }

    const fullName = clean(body?.fullName, 120);
    const email = clean(body?.email, 254).toLowerCase();
    const phone = clean(body?.phone, 40);
    const subject = clean(body?.subject, 120);
    const message = clean(body?.message, 5000);
    if (fullName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || subject.length < 2 || message.length < 10) {
      return NextResponse.json({ error: "Please provide your name, a valid email, a subject and a message of at least 10 characters." }, { status: 400, headers });
    }

    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from("bsg_visitor_enquiries").insert({
      full_name: fullName, email, phone: phone || null, subject, message, source: "HOMEPAGE_FOOTER",
    });
    if (error) {
      console.error("Visitor enquiry could not be saved:", error.message);
      return NextResponse.json({ error: "We could not send your enquiry right now. Please try again shortly." }, { status: 500, headers });
    }
    return NextResponse.json({ success: true, message: "Thank you. Your enquiry has been sent to our team." }, { status: 201, headers });
  } catch {
    return NextResponse.json({ error: "We could not process your enquiry. Please check the form and try again." }, { status: 400, headers });
  }
}
