ALTER TABLE public.epew_ffr_orders ADD COLUMN IF NOT EXISTS clover_paid_at timestamptz;
CREATE INDEX IF NOT EXISTS epew_ffr_orders_clover_member_time_idx
 ON public.epew_ffr_orders(restaurant_unit_id,member_id,clover_paid_at)
 WHERE clover_paid_at IS NOT NULL;

DO $migration$
DECLARE
  body text := pg_get_functiondef('public.epew_ffr_rewards_operation(uuid,text,text,text,jsonb)'::regprocedure);
  anchor text := $$   if p_input->>'payment_status'<>'paid' or p_input->>'order_status'<>'completed' then amount:=0; end if;$$;
  columns_anchor text := 'receipt_reference,recorded_by_user_id)';
  values_anchor text := $$btrim(p_input->>'receipt_reference'),p_actor)
   on conflict(restaurant_unit_id,order_id)$$;
BEGIN
  IF strpos(body, 'clover_paid_at,') > 0 OR strpos(body, 'recorded_by_user_id,clover_paid_at)') > 0 THEN
    RETURN;
  END IF;
  IF strpos(body, anchor) = 0 OR strpos(body, columns_anchor) = 0 OR strpos(body, values_anchor) = 0 THEN
    RAISE EXCEPTION 'Unexpected Food Fans rewards procedure';
  END IF;
  body := replace(body, anchor, $$   -- The member row is already locked by this operation.
   if p_input ? 'clover_paid_at' then
    if p_unit<>'FFR-001' or coalesce(p_input->>'order_id','') !~ '^clover:[A-Z0-9]{13}:[A-Z0-9]{13}$'
      or nullif(p_input->>'clover_paid_at','') is null
      or (p_input->>'clover_paid_at')::timestamptz > now()+interval '1 minute'
      or coalesce(p_input->>'clover_subtotal_cents','') !~ '^[0-9]{1,10}$' then
      raise exception using errcode='22023',message='Invalid verified Clover purchase';
    end if;
    amount:=0;
    if (p_input->>'clover_subtotal_cents')::bigint>=1500 then
      if exists (
        select 1 from public.epew_ffr_orders o
        where o.restaurant_unit_id=p_unit and o.member_id=member.member_id
          and o.clover_paid_at>(p_input->>'clover_paid_at')::timestamptz
          and o.qualifying_quantity>0
      ) then
        raise exception using errcode='22023',message='Older Clover receipt needs manager review';
      end if;
      if not exists (
        select 1 from public.epew_ffr_orders o
        where o.restaurant_unit_id=p_unit and o.member_id=member.member_id
          and o.clover_paid_at>(p_input->>'clover_paid_at')::timestamptz-interval '60 minutes'
          and o.clover_paid_at<=(p_input->>'clover_paid_at')::timestamptz
          and o.qualifying_quantity>0
      ) then amount:=1; end if;
    end if;
   end if;
$$ || anchor);
  body := replace(body,
    'lines,qualifying_quantity,' || columns_anchor,
    'lines,qualifying_quantity,receipt_reference,recorded_by_user_id,clover_paid_at)');
  body := replace(body, values_anchor, $$btrim(p_input->>'receipt_reference'),p_actor,nullif(p_input->>'clover_paid_at','')::timestamptz)
   on conflict(restaurant_unit_id,order_id)$$);
  body := replace(body,
    $old$ result:=jsonb_build_object('saved',true,'member_id',member.member_id);$old$,
    $new$ result:=jsonb_build_object('saved',true,'member_id',member.member_id);
  if p_action='record_order' and p_input ? 'clover_paid_at' then
    result:=result||jsonb_build_object('visit_credits',amount);
  end if;$new$);
  EXECUTE body;
END
$migration$;
