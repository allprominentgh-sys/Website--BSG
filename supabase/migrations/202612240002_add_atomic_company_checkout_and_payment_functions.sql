-- Dedicated service-role-only functions for company product checkout.
-- Order creation locks the listing and reserves pending quantities.
-- Payment finalization re-locks the listing and decrements tracked stock once.

create or replace function public.create_bsg_company_checkout_order(
  p_buyer_id uuid,
  p_listing_id bigint,
  p_quantity integer,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_delivery_address text,
  p_delivery_region text,
  p_delivery_city text,
  p_delivery_landmark text,
  p_payment_reference text
) returns jsonb
language plpgsql security definer set search_path=public,pg_temp
as $$
declare
  v_listing public.listings%rowtype;
  v_seller_type text;
  v_location_ok boolean;
  v_delivery_enabled boolean;
  v_delivery_configured boolean;
  v_rate public.bsg_delivery_rates%rowtype;
  v_currency text;
  v_unit_price numeric(14,2);
  v_subtotal numeric(14,2);
  v_total numeric(14,2);
  v_reserved bigint;
  v_order_id uuid;
  v_order_number text;
begin
  if p_buyer_id is null or p_listing_id is null or p_quantity is null
     or p_quantity<1 or p_quantity>1000
     or length(trim(coalesce(p_customer_name,''))) not between 1 and 120
     or length(trim(coalesce(p_customer_email,''))) not between 3 and 254
     or length(trim(coalesce(p_customer_phone,''))) not between 5 and 30
     or length(trim(coalesce(p_delivery_address,''))) not between 3 and 300
     or length(trim(coalesce(p_delivery_region,''))) not between 1 and 100
     or length(trim(coalesce(p_delivery_city,''))) not between 1 and 100
     or length(trim(coalesce(p_payment_reference,''))) not between 10 and 100 then
    raise exception 'Invalid checkout details' using errcode='22023';
  end if;

  select * into v_listing from public.listings where id=p_listing_id for update;
  if not found or lower(coalesce(v_listing.status,''))<>'active' then
    raise exception 'Product is unavailable' using errcode='P0002';
  end if;
  if v_listing.owner_type<>'company' or not coalesce(v_listing.delivery_available,false) then
    raise exception 'Product is not eligible for company checkout' using errcode='42501';
  end if;
  if v_listing.seller_id is null then raise exception 'Company seller is missing' using errcode='23502'; end if;

  select account_type into v_seller_type from public.profiles where id=v_listing.seller_id;
  if v_seller_type<>'business' then raise exception 'Only business sellers can use checkout' using errcode='42501'; end if;
  if not exists(select 1 from public.profiles where id=p_buyer_id) then
    raise exception 'Buyer account not found' using errcode='42501';
  end if;

  select coalesce(is_configured,false) into v_location_ok from public.platform_location_settings where id=1;
  if not coalesce(v_location_ok,false) then raise exception 'Platform delivery location is not configured' using errcode='55000'; end if;
  select coalesce(is_configured,false),coalesce(bsg_delivery_enabled,false)
    into v_delivery_configured,v_delivery_enabled from public.bsg_delivery_settings where id=1;
  if not coalesce(v_delivery_configured,false) or not coalesce(v_delivery_enabled,false) then
    raise exception 'BSG delivery is not configured' using errcode='55000';
  end if;

  v_currency:=upper(coalesce(nullif(v_listing.currency_code,''),nullif(v_listing.currency,''),'GHS'));
  if v_currency<>'GHS' then raise exception 'Paystack checkout currently supports GHS company listings only' using errcode='0A000'; end if;
  select * into v_rate from public.bsg_delivery_rates
   where enabled=true and upper(currency_code)=v_currency
     and lower(trim(region))=lower(trim(p_delivery_region))
     and lower(trim(city))=lower(trim(p_delivery_city))
   order by id limit 1;
  if not found then raise exception 'No enabled delivery rate matches this region and city' using errcode='P0001'; end if;

  v_unit_price:=round(v_listing.price,2);
  if v_unit_price<=0 then raise exception 'Product price is invalid' using errcode='22023'; end if;
  v_subtotal:=round(v_unit_price*p_quantity,2);
  v_total:=round(v_subtotal+v_rate.delivery_fee,2);

  if coalesce(v_listing.track_stock,false) then
    select coalesce(sum(quantity),0)::bigint into v_reserved
    from public.bsg_company_checkout_orders
    where listing_id=p_listing_id and payment_status='PENDING' and expires_at>now();
    if coalesce(v_listing.stock_quantity,0)-v_reserved<p_quantity then
      raise exception 'Not enough stock is available' using errcode='P0001';
    end if;
  end if;

  v_order_id:=gen_random_uuid();
  v_order_number:='BSG-'||to_char(now() at time zone 'UTC','YYYYMMDD')||'-'||upper(substr(replace(v_order_id::text,'-',''),1,8));
  insert into public.bsg_company_checkout_orders(
    id,order_number,buyer_id,seller_id,listing_id,product_title,quantity,unit_price,
    subtotal,delivery_fee,total_amount,currency_code,customer_name,customer_email,
    customer_phone,delivery_address,delivery_region,delivery_city,delivery_landmark,
    delivery_rate_region,delivery_rate_city,payment_reference
  ) values(
    v_order_id,v_order_number,p_buyer_id,v_listing.seller_id,v_listing.id,v_listing.title,
    p_quantity,v_unit_price,v_subtotal,v_rate.delivery_fee,v_total,v_currency,trim(p_customer_name),
    lower(trim(p_customer_email)),trim(p_customer_phone),trim(p_delivery_address),
    trim(p_delivery_region),trim(p_delivery_city),nullif(trim(coalesce(p_delivery_landmark,'')),''),
    v_rate.region,v_rate.city,p_payment_reference
  );
  return jsonb_build_object('id',v_order_id,'order_number',v_order_number,'amount',v_total,
    'currency',v_currency,'quantity',p_quantity,'unit_price',v_unit_price,'subtotal',v_subtotal,'delivery_fee',v_rate.delivery_fee);
end;
$$;

alter table public.bsg_company_checkout_orders add column if not exists paystack_transaction_id text;
create unique index if not exists bsg_company_checkout_orders_paystack_transaction_uidx
  on public.bsg_company_checkout_orders(paystack_transaction_id) where paystack_transaction_id is not null;

create or replace function public.finalize_bsg_company_checkout_payment(
  p_payment_reference text,p_paystack_transaction_id text,p_amount_pesewas bigint,p_currency text
) returns jsonb
language plpgsql security definer set search_path=public,pg_temp
as $$
declare
  v_order public.bsg_company_checkout_orders%rowtype;
  v_listing public.listings%rowtype;
  v_expected bigint;
begin
  select * into v_order from public.bsg_company_checkout_orders
   where payment_reference=p_payment_reference for update;
  if not found then raise exception 'Checkout order not found' using errcode='P0002'; end if;
  v_expected:=round(v_order.total_amount*100)::bigint;
  if upper(coalesce(p_currency,''))<>v_order.currency_code or p_amount_pesewas<>v_expected then
    raise exception 'Verified payment amount or currency mismatch' using errcode='22023';
  end if;
  if v_order.payment_status='PAID' then
    return jsonb_build_object('success',true,'already_paid',true,'order_id',v_order.id,'order_number',v_order.order_number);
  end if;
  if v_order.payment_status<>'PENDING' then raise exception 'Checkout order is no longer payable' using errcode='55000'; end if;

  select * into v_listing from public.listings where id=v_order.listing_id for update;
  if not found or lower(coalesce(v_listing.status,''))<>'active'
     or v_listing.owner_type<>'company' or v_listing.seller_id<>v_order.seller_id then
    raise exception 'Company product is no longer eligible for this order' using errcode='55000';
  end if;
  if coalesce(v_listing.track_stock,false) then
    if coalesce(v_listing.stock_quantity,0)<v_order.quantity then raise exception 'Stock changed before payment confirmation' using errcode='P0001'; end if;
    update public.listings set stock_quantity=stock_quantity-v_order.quantity where id=v_order.listing_id;
  end if;
  update public.bsg_company_checkout_orders set payment_status='PAID',order_status='PROCESSING',
    paystack_transaction_id=nullif(p_paystack_transaction_id,''),payment_verified_at=now(),updated_at=now()
    where id=v_order.id;
  return jsonb_build_object('success',true,'already_paid',false,'order_id',v_order.id,'order_number',v_order.order_number);
end;
$$;

revoke all on function public.create_bsg_company_checkout_order(uuid,bigint,integer,text,text,text,text,text,text,text,text) from public,anon,authenticated;
revoke all on function public.finalize_bsg_company_checkout_payment(text,text,bigint,text) from public,anon,authenticated;
grant execute on function public.create_bsg_company_checkout_order(uuid,bigint,integer,text,text,text,text,text,text,text,text) to service_role;
grant execute on function public.finalize_bsg_company_checkout_payment(text,text,bigint,text) to service_role;
