create or replace function public.notify_bsg_company_checkout_paid()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.payment_status is distinct from 'PAID' and new.payment_status = 'PAID' then
    insert into public.notifications (user_id, type, title, body, href, data)
    values
      (new.seller_id, 'company_order', 'New paid company order',
       'Order ' || new.order_number || ' for ' || new.product_title || ' has been paid. Open your Company Orders page to view it.',
       '/dashboard/company-orders',
       jsonb_build_object('order_id', new.id, 'order_number', new.order_number, 'payment_status', new.payment_status)),
      (new.buyer_id, 'order_payment', 'Payment confirmed',
       'Your payment for order ' || new.order_number || ' has been confirmed.',
       '/dashboard',
       jsonb_build_object('order_id', new.id, 'order_number', new.order_number, 'payment_status', new.payment_status));
  end if;
  return new;
end;
$$;

drop trigger if exists bsg_company_checkout_paid_notifications on public.bsg_company_checkout_orders;
create trigger bsg_company_checkout_paid_notifications
after update of payment_status on public.bsg_company_checkout_orders
for each row
when (old.payment_status is distinct from new.payment_status)
execute function public.notify_bsg_company_checkout_paid();

revoke all on function public.notify_bsg_company_checkout_paid() from public, anon, authenticated;
