DO $mig$
DECLARE v text; n int;
  v_ids text := 'tr.user_id IN (SELECT l.alias_user_id FROM public.user_account_links l WHERE l.primary_user_id = p_user_id UNION ALL SELECT p_user_id WHERE NOT EXISTS (SELECT 1 FROM public.user_account_links l2 WHERE l2.alias_user_id = p_user_id))';
BEGIN
  v := pg_get_functiondef('private.my_day_assigned_catalog(uuid,uuid)'::regprocedure);
  IF position('a.operational_function = private.my_day_operational_function(p_user_id)' IN v)=0 THEN RAISE EXCEPTION 'catalog'; END IF;
  v := replace(v, 'a.operational_function = private.my_day_operational_function(p_user_id)', 'a.operational_function = (SELECT private.my_day_operational_function(p_user_id))');
  EXECUTE v;
  v := pg_get_functiondef('private.my_day_training_pending(uuid,uuid)'::regprocedure);
  n := (length(v)-length(replace(v,'public.resolve_primary_user_id(tr.user_id) = p_user_id','')))/length('public.resolve_primary_user_id(tr.user_id) = p_user_id');
  IF n<>2 THEN RAISE EXCEPTION 'pending %',n; END IF;
  EXECUTE replace(v,'public.resolve_primary_user_id(tr.user_id) = p_user_id', v_ids);
  v := pg_get_functiondef('private.my_day_training_progress(uuid)'::regprocedure);
  IF position('public.resolve_primary_user_id(tr.user_id) = p_user_id' IN v)=0 THEN RAISE EXCEPTION 'progress'; END IF;
  EXECUTE replace(v,'public.resolve_primary_user_id(tr.user_id) = p_user_id', v_ids);
END $mig$;
CREATE INDEX IF NOT EXISTS trainings_catalog_user_idx ON public.trainings (training_catalog_id, user_id) WHERE archived_at IS NULL;