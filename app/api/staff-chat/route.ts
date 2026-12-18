import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Identity = { type: "admin" | "staff"; id: string; name: string };

function verify(token: string, secret: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const a = Buffer.from(signature), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const value = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof value.expiresAt === "number" && value.expiresAt > Date.now() ? value : null;
  } catch { return null; }
}

function fail(message: string, status = 400) {
  return NextResponse.json({ success: false, error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

async function getContext(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { response: fail("Chat service is not configured.", 500) } as const;
  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const adminSecret = process.env.ADMIN_SESSION_SECRET;
  const adminToken = request.cookies.get("bsg_admin_session")?.value;
  const admin = adminToken && adminSecret ? verify(adminToken, adminSecret) : null;
  if (admin?.email === "admin@bestsalesgh.com") {
    return { db, identity: { type: "admin", id: "admin@bestsalesgh.com", name: "Administrator" } as Identity } as const;
  }
  const cmsSecret = process.env.CMS_SESSION_SECRET;
  const cmsToken = request.cookies.get("bsg_cms_session")?.value;
  const cms = cmsToken && cmsSecret ? verify(cmsToken, cmsSecret) : null;
  if (!cms?.staffId || typeof cms.staffId !== "string") return { response: fail("Sign in as Administrator or CMS staff to use internal chat.", 401) } as const;
  const { data: staff, error } = await db.from("cms_staff")
    .select("id, role, is_active, staff_id, staff_member_id")
    .eq("id", cms.staffId).maybeSingle();
  if (error) return { response: fail("Unable to verify staff access.", 500) } as const;
  if (!staff || staff.is_active !== true) return { response: fail("Your staff chat access is inactive.", 403) } as const;
  let name = staff.staff_id as string;
  if (staff.staff_member_id) {
    const { data: employee } = await db.from("staff_members").select("full_name").eq("id", staff.staff_member_id).maybeSingle();
    if (employee?.full_name) name = employee.full_name;
  }
  return { db, identity: { type: "staff", id: staff.id, name } as Identity } as const;
}

function isParticipant(row: any, identity: Identity) {
  return (row.participant_a_type === identity.type && row.participant_a_id === identity.id) ||
    (row.participant_b_type === identity.type && row.participant_b_id === identity.id);
}

export async function GET(request: NextRequest) {
  const ctx = await getContext(request);
  if ("response" in ctx) return ctx.response;
  const conversationId = request.nextUrl.searchParams.get("conversation_id");
  if (conversationId) {
    const { data: conversation, error: conversationError } = await ctx.db.from("staff_chat_conversations").select("*").eq("id", conversationId).maybeSingle();
    if (conversationError) return fail("Unable to load conversation.", 500);
    const isAdminStaffPair = conversation &&
      ((conversation.participant_a_type === "admin" && conversation.participant_b_type === "staff") ||
       (conversation.participant_a_type === "staff" && conversation.participant_b_type === "admin"));
    if (!conversation || !isAdminStaffPair || !isParticipant(conversation, ctx.identity)) return fail("Conversation not found.", 404);
    const { data: messages, error } = await ctx.db.from("staff_chat_messages").select("id, sender_type, sender_id, message, created_at, read_at").eq("conversation_id", conversationId).order("created_at", { ascending: true }).limit(500);
    if (error) return fail("Unable to load messages.", 500);
    await ctx.db.from("staff_chat_messages").update({ read_at: new Date().toISOString() }).eq("conversation_id", conversationId).neq("sender_id", ctx.identity.id).is("read_at", null);
    return NextResponse.json({ success: true, messages: messages ?? [], identity: ctx.identity }, { headers: { "Cache-Control": "no-store" } });
  }

  const { data: conversations, error: conversationError } = await ctx.db.from("staff_chat_conversations").select("*").or(
    `and(participant_a_type.eq.${ctx.identity.type},participant_a_id.eq.${ctx.identity.id}),and(participant_b_type.eq.${ctx.identity.type},participant_b_id.eq.${ctx.identity.id})`
  ).order("updated_at", { ascending: false });
  if (conversationError) return fail("Unable to load conversations.", 500);

  const { data: staffRows, error: staffError } = await ctx.db.from("cms_staff").select("id, staff_id, staff_member_id, role").eq("is_active", true);
  if (staffError) return fail("Unable to load staff directory.", 500);
  const staffIds = (staffRows ?? []).map((s: any) => s.staff_member_id).filter(Boolean);
  const names = new Map<string, string>();
  if (staffIds.length) {
    const { data: employees } = await ctx.db.from("staff_members").select("id, full_name").in("id", staffIds);
    for (const employee of employees ?? []) names.set(employee.id, employee.full_name);
  }
  const peers: Array<{ type: "admin" | "staff"; id: string; name: string; role: string }> =
    ctx.identity.type === "admin"
      ? (staffRows ?? []).map((s: any) => ({
          type: "staff" as const,
          id: s.id,
          name: (s.staff_member_id && names.get(s.staff_member_id)) || s.staff_id,
          role: s.role,
        }))
      : [{ type: "admin", id: "admin@bestsalesgh.com", name: "Administrator", role: "Administrator" }];
  const enriched = await Promise.all((conversations ?? []).map(async (c: any) => {
    const peerType = c.participant_a_type === ctx.identity.type && c.participant_a_id === ctx.identity.id ? c.participant_b_type : c.participant_a_type;
    const peerId = c.participant_a_type === ctx.identity.type && c.participant_a_id === ctx.identity.id ? c.participant_b_id : c.participant_a_id;
    const peer = peers.find((p) => p.type === peerType && p.id === peerId) ?? (peerType === "admin" ? { type: "admin", id: peerId, name: "Administrator", role: "Administrator" } : null);
    const { data: last } = await ctx.db.from("staff_chat_messages").select("message, created_at, sender_id, sender_type, read_at").eq("conversation_id", c.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    const { count } = await ctx.db.from("staff_chat_messages").select("id", { count: "exact", head: true }).eq("conversation_id", c.id).neq("sender_id", ctx.identity.id).is("read_at", null);
    return { id: c.id, peer, lastMessage: last, unread: count ?? 0, updated_at: c.updated_at };
  }));
  return NextResponse.json({ success: true, identity: ctx.identity, peers, conversations: enriched }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const ctx = await getContext(request);
  if ("response" in ctx) return ctx.response;
  try {
    const body = await request.json();
    const peerType = body.peer_type;
    const peerId = typeof body.peer_id === "string" ? body.peer_id : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!["admin", "staff"].includes(peerType) || !peerId || !message || message.length > 5000) return fail("Choose a recipient and enter a message (up to 5,000 characters).");
    if (peerType === ctx.identity.type) return fail("Internal chat is limited to Administrator-to-staff conversations.", 403);
    if (ctx.identity.type === "staff" && (peerType !== "admin" || peerId !== "admin@bestsalesgh.com")) return fail("Staff can only message the Administrator.", 403);
    if (ctx.identity.type === "admin" && peerType !== "staff") return fail("The Administrator can only message staff accounts.", 403);
    if (peerType === "admin" && peerId !== "admin@bestsalesgh.com") return fail("Invalid Administrator recipient.", 403);
    if (peerType === "staff") {
      const { data: recipient } = await ctx.db.from("cms_staff").select("id, is_active").eq("id", peerId).maybeSingle();
      if (!recipient || recipient.is_active !== true) return fail("That staff account is not active.", 404);
    }
    const left = [ctx.identity.type, ctx.identity.id];
    const right = [peerType, peerId];
    const [a, b] = [left, right].sort((x, y) => (x[0] + ":" + x[1]).localeCompare(y[0] + ":" + y[1]));
    let { data: conversation, error: findError } = await ctx.db.from("staff_chat_conversations").select("*")
      .eq("participant_a_type", a[0]).eq("participant_a_id", a[1])
      .eq("participant_b_type", b[0]).eq("participant_b_id", b[1]).maybeSingle();
    if (findError) return fail("Unable to open private conversation.", 500);
    if (!conversation) {
      const created = await ctx.db.from("staff_chat_conversations").insert({
        participant_a_type: a[0], participant_a_id: a[1],
        participant_b_type: b[0], participant_b_id: b[1],
      }).select("*").single();
      if (created.error) return fail("Unable to create private conversation.", 500);
      conversation = created.data;
    }
    const { data: sent, error: sendError } = await ctx.db.from("staff_chat_messages").insert({
      conversation_id: conversation.id, sender_type: ctx.identity.type, sender_id: ctx.identity.id, message,
    }).select("id, sender_type, sender_id, message, created_at, read_at").single();
    if (sendError) return fail("Unable to send message.", 500);
    await ctx.db.from("staff_chat_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversation.id);
    return NextResponse.json({ success: true, conversation_id: conversation.id, message: sent }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    return fail("Unable to send your message.", 500);
  }
}
