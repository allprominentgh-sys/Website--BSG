import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import nodemailer from "nodemailer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const paystackSecretKey = process.env.PAYSTACK_SECRET_KEY;
const supabaseAdmin =
  supabaseUrl && serviceRoleKey
    ? createClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : null;

function fail(message: string, status: number) {
  return NextResponse.json(
    { success: false, error: message },
    { status, headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}

async function sendCompanyOrderEmail(orderId: string) {
  if (!supabaseAdmin) return;
  const { data: order, error } = await supabaseAdmin
    .from("bsg_company_checkout_orders")
    .select("id,order_number,seller_id,product_title,quantity,total_amount,currency_code,customer_name,customer_phone,delivery_address,delivery_region,delivery_city,delivery_landmark")
    .eq("id", orderId)
    .maybeSingle();
  if (error || !order) {
    console.error("Company order email: order lookup failed", error?.message);
    return;
  }

  const { data: sellerResult, error: sellerError } =
    await supabaseAdmin.auth.admin.getUserById(order.seller_id);
  const recipient = sellerResult?.user?.email;
  if (sellerError || !recipient) {
    console.error("Company order email: seller email unavailable", sellerError?.message);
    return;
  }

  const { data: claimed, error: claimError } = await supabaseAdmin.rpc(
    "claim_bsg_company_order_email",
    { p_order_id: order.id, p_recipient_email: recipient }
  );
  if (claimError || claimed !== true) {
    if (claimError) console.error("Company order email claim failed", claimError.message);
    return;
  }

  try {
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT || 465);
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    const from = process.env.SMTP_FROM;
    if (!host || !user || !pass || !from || !Number.isInteger(port)) {
      throw new Error("SMTP configuration is incomplete");
    }
    const transporter = nodemailer.createTransport({
      host, port, secure: process.env.SMTP_SECURE === "true",
      auth: { user, pass }, connectionTimeout: 12000, greetingTimeout: 12000,
      socketTimeout: 15000,
    });
    const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.bestsalesgh.com").replace(/\/$/, "");
    const address = [order.delivery_address, order.delivery_landmark, order.delivery_city, order.delivery_region].filter(Boolean).join(", ");
    const amount = new Intl.NumberFormat("en-GH", {
      style: "currency", currency: order.currency_code || "GHS",
    }).format(Number(order.total_amount || 0));
    const safe = (value: unknown) => String(value ?? "—").replace(/[&<>"]/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;",
    }[c] || c));
    await transporter.sendMail({
      from, to: recipient,
      subject: `New paid order ${order.order_number} – Best Sales Ghana`,
      text: [
        "A customer has paid for your company listing on Best Sales Ghana.",
        `Order: ${order.order_number}`, `Product: ${order.product_title}`,
        `Quantity: ${order.quantity}`, `Total paid: ${amount}`,
        `Customer: ${order.customer_name}`, `Phone: ${order.customer_phone}`,
        `Delivery: ${address || "Not provided"}`,
        `Manage order: ${site}/dashboard/company-orders`,
      ].join("\n"),
      html: `<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#172033"><h2>New paid company order</h2><p>A customer has paid for one of your listings on Best Sales Ghana.</p><table cellpadding="8" cellspacing="0" style="border-collapse:collapse;width:100%"><tr><td>Order</td><td><b>${safe(order.order_number)}</b></td></tr><tr><td>Product</td><td>${safe(order.product_title)}</td></tr><tr><td>Quantity</td><td>${safe(order.quantity)}</td></tr><tr><td>Total paid</td><td><b>${safe(amount)}</b></td></tr><tr><td>Customer</td><td>${safe(order.customer_name)}</td></tr><tr><td>Phone</td><td>${safe(order.customer_phone)}</td></tr><tr><td>Delivery</td><td>${safe(address || "Not provided")}</td></tr></table><p><a href="${site}/dashboard/company-orders">Open Company Orders</a></p></div>`,
    });
    await supabaseAdmin.rpc("finish_bsg_company_order_email", {
      p_order_id: order.id, p_sent: true, p_error: null,
    });
  } catch (sendError) {
    const message = sendError instanceof Error ? sendError.message : "SMTP send failed";
    console.error("Company order email send failed:", message);
    await supabaseAdmin.rpc("finish_bsg_company_order_email", {
      p_order_id: order.id, p_sent: false, p_error: message,
    });
  }
}

export async function POST(request: Request) {
  try {
    if (!supabaseAdmin || !paystackSecretKey) {
      return fail("Payment verification is not configured.", 503);
    }
    const body = await request.json();
    const reference = typeof body.reference === "string" ? body.reference.trim() : "";
    if (!/^bsgco_[a-f0-9]{32}$/i.test(reference)) {
      return fail("A valid BSG company checkout reference is required.", 400);
    }

    const { data: order, error: orderError } = await supabaseAdmin
      .from("bsg_company_checkout_orders")
      .select("id,order_number,payment_reference,total_amount,currency_code,payment_status,expires_at")
      .eq("payment_reference", reference)
      .maybeSingle();

    if (orderError) {
      console.error("Company checkout order lookup failed:", orderError.message);
      return fail("Could not find this checkout order.", 500);
    }
    if (!order) return fail("No company checkout order matches this reference.", 404);

    const response = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: { Authorization: `Bearer ${paystackSecretKey}`, Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      }
    );
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.status !== true || !result?.data) {
      return fail("Paystack could not verify this transaction yet.", 502);
    }

    const payment = result.data;
    if (payment.reference !== reference) return fail("The verified payment reference does not match.", 400);
    if (payment.status !== "success") {
      if (["failed", "abandoned"].includes(String(payment.status).toLowerCase())) {
        await supabaseAdmin.from("bsg_company_checkout_orders")
          .update({ payment_status: "FAILED", updated_at: new Date().toISOString() })
          .eq("id", order.id).eq("payment_status", "PENDING");
      }
      return NextResponse.json({
        success: false, status: payment.status,
        message: "Payment has not been confirmed as successful.",
      }, { status: 402, headers: { "Cache-Control": "no-store, max-age=0" } });
    }

    const expectedPesewas = Math.round(Number(order.total_amount) * 100);
    if (
      !Number.isSafeInteger(expectedPesewas) ||
      Number(payment.amount) !== expectedPesewas ||
      String(payment.currency).toUpperCase() !== String(order.currency_code).toUpperCase()
    ) {
      console.error("Company checkout payment amount/currency mismatch", {
        reference, expectedPesewas, actualAmount: payment.amount,
        expectedCurrency: order.currency_code, actualCurrency: payment.currency,
      });
      return fail("The verified payment does not match the order total or currency. Contact support.", 400);
    }

    const { data: finalized, error: finalizeError } = await supabaseAdmin.rpc(
      "finalize_bsg_company_checkout_payment",
      {
        p_payment_reference: reference,
        p_paystack_transaction_id: String(payment.id ?? ""),
        p_amount_pesewas: Number(payment.amount),
        p_currency: String(payment.currency),
      }
    );

    if (finalizeError || finalized?.success !== true) {
      console.error("Company checkout order finalization failed:", finalizeError?.message);
      return fail("Payment is verified, but order confirmation is pending. Please retry verification or contact support.", 500);
    }

    // Email delivery is best-effort and must never reverse or block a confirmed payment.
    await sendCompanyOrderEmail(String(finalized.order_id || order.id));

    return NextResponse.json({
      success: true, status: "PAID",
      orderId: finalized.order_id, orderNumber: finalized.order_number,
      message: "Payment verified and your company product order is confirmed.",
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("Company checkout verification error:", error);
    return fail("Unable to verify this payment right now.", 500);
  }
}
