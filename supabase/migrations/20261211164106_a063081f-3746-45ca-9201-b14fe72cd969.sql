CREATE OR REPLACE FUNCTION private.rac_list(p_filial_ids uuid[], p_divisionals text[], p_responsible uuid, p_origin text, p_stage text, p_revisit text, p_search text, p_test boolean)
 RETURNS SETOF rac_opportunities LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_f uuid[]; v_nofilial boolean; v_test_user uuid;
BEGIN
  IF NOT private.rac_caller_ok() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  IF COALESCE(p_test,false) THEN
    SELECT test_user_id INTO v_test_user FROM public.rac_settings;
    IF NOT (private.rac_is_admin() OR auth.uid() = v_test_user) THEN RAISE EXCEPTION 'Acesso negado aos testes' USING ERRCODE='42501'; END IF;
  END IF;
  v_f := private.rac_effective_filiais(p_filial_ids, p_divisionals);
  v_nofilial := private.rac_is_global() AND COALESCE(cardinality(p_filial_ids),0) = 0 AND COALESCE(cardinality(p_divisionals),0) = 0;
  RETURN QUERY SELECT o.* FROM public.rac_opportunities o
   WHERE (o.filial_id = ANY(v_f) OR (o.filial_id IS NULL AND v_nofilial))
     AND o.is_test = COALESCE(p_test,false)
     AND (p_responsible IS NULL
          OR (p_responsible = '00000000-0000-0000-0000-000000000000'::uuid AND o.responsible_user_id IS NULL)
          OR o.responsible_user_id = p_responsible)
     AND (p_origin IS NULL OR o.origin = p_origin)
     AND (p_stage IS NULL OR o.stage = p_stage OR (p_stage = 'em_negociacao' AND o.stage = 'venda_parcial'))
     AND (p_revisit IS NULL OR (p_revisit = 'revisitada') = (o.revisited_at IS NOT NULL))
     AND (NULLIF(trim(p_search),'') IS NULL OR o.client_code ILIKE '%'||trim(p_search)||'%' OR o.client_name ILIKE '%'||trim(p_search)||'%');
END $function$;