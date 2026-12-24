import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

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
    if (payment.reference !== reference) {
      return fail("The verified payment reference does not match.", 400);
    }
    if (payment.status !== "success") {
      if (["failed", "abandoned"].includes(String(payment.status).toLowerCase())) {
        await supabaseAdmin.from("bsg_company_checkout_orders")
          .update({ payment_status: "FAILED", updated_at: new Date().toISOString() })
          .eq("id", order.id)
          .eq("payment_status", "PENDING");
      }
      return NextResponse.json({
        success: false,
        status: payment.status,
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
        reference,
        expectedPesewas,
        actualAmount: payment.amount,
        expectedCurrency: order.currency_code,
        actualCurrency: payment.currency,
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

    return NextResponse.json({
      success: true,
      status: "PAID",
      orderId: finalized.order_id,
      orderNumber: finalized.order_number,
      message: "Payment verified and your company product order is confirmed.",
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("Company checkout verification error:", error);
    return fail("Unable to verify this payment right now.", 500);
  }
}
