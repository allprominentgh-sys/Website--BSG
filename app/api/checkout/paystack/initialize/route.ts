import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const paystackSecretKey = process.env.PAYSTACK_SECRET_KEY;
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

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
  let orderId: string | null = null;
  try {
    if (!supabaseAdmin || !paystackSecretKey || !siteUrl) {
      return fail("Secure checkout is not fully configured.", 503);
    }

    const body = await request.json();
    const authorization = request.headers.get("authorization") || "";
    const accessToken = authorization.startsWith("Bearer ")
      ? authorization.slice(7).trim()
      : "";
    if (!accessToken) return fail("Please sign in before checkout.", 401);

    const { data: authData, error: authError } =
      await supabaseAdmin.auth.getUser(accessToken);
    const buyer = authData.user;
    if (authError || !buyer) return fail("Your session is invalid. Please sign in again.", 401);
    if (!buyer.email) return fail("Your account needs a verified email address for payment.", 400);

    const listingId = Number(body.listingId);
    const quantity = Number(body.quantity ?? 1);
    if (!Number.isSafeInteger(listingId) || listingId <= 0) {
      return fail("A valid company product is required.", 400);
    }
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000) {
      return fail("Enter a valid product quantity.", 400);
    }

    const customerName = String(body.customerName ?? "").trim();
    const customerEmail = String(body.customerEmail ?? "").trim().toLowerCase();
    const customerPhone = String(body.customerPhone ?? "").trim();
    const deliveryAddress = String(body.deliveryAddress ?? "").trim();
    const deliveryRegion = String(body.deliveryRegion ?? "").trim();
    const deliveryCity = String(body.deliveryCity ?? "").trim();
    const deliveryLandmark = String(body.deliveryLandmark ?? "").trim();

    if (
      !customerName || customerName.length > 120 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail) ||
      customerEmail !== buyer.email.toLowerCase() ||
      !customerPhone || customerPhone.length > 30 ||
      !deliveryAddress || deliveryAddress.length > 300 ||
      !deliveryRegion || deliveryRegion.length > 100 ||
      !deliveryCity || deliveryCity.length > 100 ||
      deliveryLandmark.length > 160
    ) {
      return fail("Enter valid customer and delivery details. Use the email address on your signed-in account.", 400);
    }

    const reference = `bsgco_${randomUUID().replace(/-/g, "")}`;
    const { data: created, error: createError } = await supabaseAdmin.rpc(
      "create_bsg_company_checkout_order",
      {
        p_buyer_id: buyer.id,
        p_listing_id: listingId,
        p_quantity: quantity,
        p_customer_name: customerName,
        p_customer_email: customerEmail,
        p_customer_phone: customerPhone,
        p_delivery_address: deliveryAddress,
        p_delivery_region: deliveryRegion,
        p_delivery_city: deliveryCity,
        p_delivery_landmark: deliveryLandmark,
        p_payment_reference: reference,
      }
    );

    if (createError || !created?.id || !Number.isFinite(Number(created.amount))) {
      console.error("Company checkout order creation failed:", createError?.message);
      const message = createError?.message || "Could not prepare this order.";
      const status =
        /unavailable|not eligible|business sellers|not enough stock|delivery|configured|currency/i.test(message)
          ? 409
          : 500;
      return fail(status === 409 ? message : "Could not safely prepare your order. Please try again.", status);
    }

    orderId = String(created.id);
    const amountPesewas = Math.round(Number(created.amount) * 100);
    if (!Number.isSafeInteger(amountPesewas) || amountPesewas <= 0) {
      await supabaseAdmin.from("bsg_company_checkout_orders")
        .update({ payment_status: "FAILED", updated_at: new Date().toISOString() })
        .eq("id", orderId)
        .eq("payment_status", "PENDING");
      return fail("The calculated payment amount is invalid.", 409);
    }

    const callbackUrl = new URL("/checkout/complete", new URL(siteUrl).origin).toString();
    const paystackResponse = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${paystackSecretKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        email: buyer.email,
        amount: amountPesewas,
        currency: created.currency,
        reference,
        callback_url: callbackUrl,
        metadata: {
          checkout_type: "bsg_company_product",
          checkout_order_id: orderId,
          order_number: created.order_number,
          buyer_id: buyer.id,
          listing_id: listingId,
          quantity,
        },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });

    const paystack = await paystackResponse.json().catch(() => null);
    const authorizationUrl = paystack?.data?.authorization_url;
    const accessCode = paystack?.data?.access_code;

    if (!paystackResponse.ok || paystack?.status !== true || !authorizationUrl || !accessCode) {
      console.error("Paystack initialization failed:", paystack?.message || paystackResponse.status);
      await supabaseAdmin.from("bsg_company_checkout_orders")
        .update({ payment_status: "FAILED", updated_at: new Date().toISOString() })
        .eq("id", orderId)
        .eq("payment_status", "PENDING");
      return fail("Paystack could not start this payment. No payment was taken; please try again.", 502);
    }

    const { error: saveError } = await supabaseAdmin
      .from("bsg_company_checkout_orders")
      .update({
        paystack_access_code: accessCode,
        paystack_authorization_url: authorizationUrl,
        updated_at: new Date().toISOString(),
      })
      .eq("id", orderId)
      .eq("payment_status", "PENDING");

    if (saveError) {
      console.error("Could not save Paystack checkout session:", saveError.message);
      return fail("Payment was initialized but the order session could not be saved. Contact support before retrying.", 500);
    }

    return NextResponse.json(
      {
        success: true,
        paymentEnabled: true,
        orderId,
        orderNumber: created.order_number,
        authorization_url: authorizationUrl,
        quote: {
          currency: created.currency,
          quantity: created.quantity,
          unitPrice: created.unit_price,
          subtotal: created.subtotal,
          deliveryFee: created.delivery_fee,
          total: created.amount,
          deliveryRegion,
          deliveryCity,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    console.error("Company checkout initialization error:", error);
    if (orderId && supabaseAdmin) {
      await supabaseAdmin.from("bsg_company_checkout_orders")
        .update({ payment_status: "FAILED", updated_at: new Date().toISOString() })
        .eq("id", orderId)
        .eq("payment_status", "PENDING");
    }
    return fail("Unable to initialize checkout. Please try again.", 500);
  }
}
