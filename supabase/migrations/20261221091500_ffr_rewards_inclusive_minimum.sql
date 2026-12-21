DO $migration$
DECLARE
  original_definition text;
  updated_definition text;
  latest_rule public.epew_ffr_program_rules%ROWTYPE;
  next_version integer;
BEGIN
  LOCK TABLE public.epew_ffr_program_rules IN SHARE ROW EXCLUSIVE MODE;
  original_definition := pg_get_functiondef('public.epew_ffr_rewards_operation(uuid,text,text,text,jsonb)'::regprocedure);
  IF strpos(original_definition, '::integer>1500') > 0 THEN
    updated_definition := replace(original_definition, '::integer>1500', '::integer>=1500');
    EXECUTE updated_definition;
  ELSIF strpos(original_definition, '::integer>=1500') = 0 THEN
    RAISE EXCEPTION 'Unexpected Food Fans rewards operation threshold';
  END IF;

  SELECT * INTO STRICT latest_rule
  FROM public.epew_ffr_program_rules
  WHERE restaurant_unit_id='FFR-001'
  ORDER BY version DESC LIMIT 1;

  IF NOT (latest_rule.rules @> '{"qualifying_meal_min_cents":1500}'::jsonb) THEN
    SELECT coalesce(max(version),0)+1 INTO next_version FROM public.epew_ffr_program_rules;
    PERFORM set_config('epew.change_reason','Include eligible meals priced exactly $15',true);
    PERFORM set_config('epew.change_executor','Food Fans Rewards migration',true);
    PERFORM set_config('epew.change_authorization','Samuel Nelson approved $15 and above',true);
    INSERT INTO public.epew_ffr_program_rules(version,restaurant_unit_id,name,slogan,rules)
    VALUES (next_version,latest_rule.restaurant_unit_id,latest_rule.name,latest_rule.slogan,
      (latest_rule.rules - 'qualifying_meal_min_exclusive_cents') || '{"qualifying_meal_min_cents":1500}'::jsonb);
  END IF;
END
$migration$;
