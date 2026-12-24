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

    // Temporary safety gate: never initialize a charge using a
    // browser-supplied amount. The real checkout must calculate this
    // from verified listing prices and an approved delivery fee.
    return NextResponse.json(
      {
        error:
          "Checkout is not enabled yet. Server-side product pricing, stock validation, and delivery fees must be connected first.",
      },
      { status: 409 }
    );
  } catch {
    return NextResponse.json(
      { error: "Invalid request." },
      { status: 400 }
    );
  }
}
