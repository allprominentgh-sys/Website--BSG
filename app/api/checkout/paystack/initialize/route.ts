import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";

export const runtime = "nodejs";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const paystackSecretKey = process.env.PAYSTACK_SECRET_KEY!;

const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

export async function POST(request: Request) {
  try {
    if (!supabaseUrl || !serviceRoleKey || !paystackSecretKey) {
      return NextResponse.json(
        { error: "Payment service is not configured." },
        { status: 500 }
      );
    }

    const body = await request.json();

    const authorization = request.headers.get("authorization") || "";
    const accessToken = authorization.startsWith("Bearer ")
      ? authorization.slice(7).trim()
      : "";
    if (!accessToken) {
      return NextResponse.json({ error: "Please sign in before checkout." }, { status: 401 });
    }

    const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(accessToken);
    if (authError || !authData.user) {
      return NextResponse.json({ error: "Your session is invalid. Please sign in again." }, { status: 401 });
    }

    const listingId = Number(body.listingId);
    if (!Number.isSafeInteger(listingId) || listingId <= 0) {
      return NextResponse.json({ error: "A valid company product is required." }, { status: 400 });
    }

    const { data: listing, error: listingError } = await supabaseAdmin
      .from("listings")
      .select("id,seller_id,status,owner_type,price,currency_code,currency,track_stock,stock_quantity,delivery_available")
      .eq("id", listingId)
      .maybeSingle();
    if (listingError) {
      return NextResponse.json({ error: "Could not verify this product." }, { status: 500 });
    }
    if (!listing || String(listing.status || "").toLowerCase() !== "active") {
      return NextResponse.json({ error: "This product is not available for purchase." }, { status: 404 });
    }
    if (listing.owner_type !== "company") {
      return NextResponse.json({ error: "Only products specifically listed as company-owned products can use BSG checkout." }, { status: 403 });
    }

    const quantity = Number(body.quantity ?? 1);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000) {
      return NextResponse.json({ error: "Enter a valid product quantity." }, { status: 400 });
    }
    const unitPrice = Number(listing.price);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      return NextResponse.json({ error: "This company product does not have a valid purchase price." }, { status: 409 });
    }
    if (listing.track_stock && (listing.stock_quantity === null || Number(listing.stock_quantity) < quantity)) {
      return NextResponse.json({ error: "There is not enough stock available for this quantity." }, { status: 409 });
    }
    if (!listing.delivery_available) {
      return NextResponse.json({ error: "Delivery is not enabled for this product yet." }, { status: 409 });
    }

    const { data: sellerProfile, error: sellerError } = await supabaseAdmin
      .from("profiles")
      .select("account_type")
      .eq("id", listing.seller_id)
      .maybeSingle();
    if (sellerError) {
      return NextResponse.json({ error: "Could not verify the seller account." }, { status: 500 });
    }
    if (sellerProfile?.account_type !== "business") {
      return NextResponse.json({ error: "Checkout is available only for products listed by company/business sellers." }, { status: 403 });
    }

    const customerName = String(body.customerName ?? "").trim();
    const customerEmail = String(body.customerEmail ?? "")
      .trim()
      .toLowerCase();
    const customerPhone = String(body.customerPhone ?? "").trim();
    const deliveryAddress = String(body.deliveryAddress ?? "").trim();
    const deliveryRegion = String(body.deliveryRegion ?? "").trim();
    const deliveryCity = String(body.deliveryCity ?? "").trim();
    const deliveryLandmark = String(body.deliveryLandmark ?? "").trim();

    if (
      !customerName ||
      !customerEmail ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail) ||
      !customerPhone ||
      !deliveryAddress ||
      !deliveryRegion ||
      !deliveryCity
    ) {
      return NextResponse.json(
        { error: "Please provide valid customer and delivery details." },
        { status: 400 }
      );
    }

    // Product price and requested stock quantity are validated from the
    // database above. The browser never supplies a trusted amount. We still
    // keep payment disabled until approved delivery rates and the order/payment
    // transaction are implemented atomically.
    const { data: location, error: locationError } =
      await supabaseAdmin
        .from("platform_location_settings")
        .select(
          "company_name,address,region,city,landmark,latitude,longitude,is_configured"
        )
        .eq("id", 1)
        .maybeSingle();

    if (locationError) {
      return NextResponse.json(
        { error: "Could not load platform delivery settings." },
        { status: 500 }
      );
    }

    if (!location?.is_configured) {
      return NextResponse.json(
        { error: "The platform location must be configured by an admin first." },
        { status: 409 }
      );
    }

    const { data: deliverySettings, error: settingsError } = await supabaseAdmin
      .from("bsg_delivery_settings")
      .select("bsg_delivery_enabled,is_configured,delivery_method_default,alternative_methods_enabled")
      .eq("id", 1)
      .maybeSingle();

    if (settingsError) {
      return NextResponse.json({ error: "Could not load delivery configuration." }, { status: 500 });
    }
    if (!deliverySettings?.is_configured || !deliverySettings.bsg_delivery_enabled) {
      return NextResponse.json({ error: "BSG delivery has not been configured by the administrator yet." }, { status: 409 });
    }

    const productCurrency = String(listing.currency_code || listing.currency || "GHS").toUpperCase();
    const { data: rates, error: rateError } = await supabaseAdmin
      .from("bsg_delivery_rates")
      .select("region,city,delivery_fee,currency_code")
      .eq("enabled", true)
      .ilike("region", deliveryRegion)
      .ilike("city", deliveryCity)
      .limit(2);

    if (rateError) {
      return NextResponse.json({ error: "Could not verify the delivery fee." }, { status: 500 });
    }
    const matchingRate = (rates || []).find(
      (rate) => String(rate.currency_code || "").toUpperCase() === productCurrency
    );
    if (!matchingRate) {
      return NextResponse.json({ error: "Delivery is not currently available for this region and city in the product currency." }, { status: 409 });
    }

    const deliveryFee = Number(matchingRate.delivery_fee);
    if (!Number.isFinite(deliveryFee) || deliveryFee < 0) {
      return NextResponse.json({ error: "The configured delivery fee is invalid. Please contact support." }, { status: 409 });
    }

    const subtotal = Math.round(unitPrice * quantity * 100) / 100;
    const total = Math.round((subtotal + deliveryFee) * 100) / 100;

    // Quote only: no order is inserted and no Paystack charge is started.
    // Payment remains disabled until atomic order reservation and payment
    // verification are connected.
    return NextResponse.json(
      {
        success: true,
        paymentEnabled: false,
        message: "Your company-product delivery quote is ready. Payment is not enabled yet.",
        quote: {
          productId: listing.id,
          quantity,
          currency: productCurrency,
          unitPrice,
          subtotal,
          deliveryFee,
          total,
          deliveryRegion: matchingRate.region,
          deliveryCity: matchingRate.city,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Invalid request." },
      { status: 400 }
    );
  }
}
