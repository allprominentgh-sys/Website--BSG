import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type PaystackPayment = {
  reference?: unknown;
  status?: unknown;
  currency?: unknown;
  amount?: unknown;
};

type PaystackEvent = {
  event?: unknown;
  data?: PaystackPayment;
};

export async function POST(request: NextRequest) {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

  if (!secretKey || !siteUrl) {
    console.error("Paystack webhook configuration is incomplete.");
    return NextResponse.json(
      { error: "Webhook configuration is missing." },
      { status: 500 }
    );
  }

  try {
    // Paystack signs the exact raw request body.
    const rawBody = await request.text();
    const signature = request.headers.get("x-paystack-signature");

    if (!signature || !/^[a-fA-F0-9]{128}$/.test(signature)) {
      return NextResponse.json(
        { error: "Invalid webhook signature." },
        { status: 401 }
      );
    }

    const expectedSignature = createHmac("sha512", secretKey)
      .update(rawBody)
      .digest("hex");
    const actualBuffer = Buffer.from(signature, "hex");
    const expectedBuffer = Buffer.from(expectedSignature, "hex");

    if (
      actualBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(actualBuffer, expectedBuffer)
    ) {
      return NextResponse.json(
        { error: "Webhook signature verification failed." },
        { status: 401 }
      );
    }

    let event: PaystackEvent;
    try {
      event = JSON.parse(rawBody) as PaystackEvent;
    } catch {
      return NextResponse.json(
        { error: "Invalid webhook payload." },
        { status: 400 }
      );
    }

    // This webhook only fulfils successful promotion payments.
    // Other BSG payment flows continue to be handled by their own endpoints.
    if (event.event !== "charge.success") {
      return NextResponse.json({ received: true, processed: false });
    }

    const payment = event.data;
    if (
      !payment ||
      payment.status !== "success" ||
      typeof payment.reference !== "string" ||
      !/^bsgpromo_[a-f0-9]{32}$/i.test(payment.reference) ||
      typeof payment.amount !== "number" ||
      !Number.isSafeInteger(payment.amount) ||
      payment.amount <= 0 ||
      payment.currency !== "GHS"
    ) {
      // Do not process unrelated or malformed notifications here.
      return NextResponse.json({ received: true, processed: false });
    }

    // Do not trust the webhook's amount alone. The verification endpoint
    // fetches the transaction directly from Paystack, checks the saved
    // promotion amount/currency/reference, and performs idempotent activation
    // plus the optional BTool entitlement.
    const baseUrl = siteUrl.replace(/\\/+$/, "");
    const verificationResponse = await fetch(
      `${baseUrl}/api/payments/verify`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: payment.reference }),
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      }
    );

    const verification = await verificationResponse.json().catch(() => null);

    if (!verificationResponse.ok || verification?.success !== true) {
      console.error("Promotion webhook verification/activation did not complete:", {
        reference: payment.reference,
        status: verificationResponse.status,
        message: verification?.error ?? verification?.message ?? "Unknown verification error",
      });

      // A non-2xx response asks Paystack to retry instead of silently
      // acknowledging a payment that has not yet been activated.
      return NextResponse.json(
        { error: "Payment verification or activation is pending retry." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      received: true,
      verified: true,
      processed: true,
      reference: payment.reference,
      promotionStatus: verification.promotionStatus,
      btoolSelected: verification.btoolSelected === true,
    });
  } catch (error) {
    console.error(
      "Paystack webhook processing error:",
      error instanceof Error ? error.message : "Unknown error"
    );
    return NextResponse.json(
      { error: "Could not process webhook." },
      { status: 500 }
    );
  }
}
