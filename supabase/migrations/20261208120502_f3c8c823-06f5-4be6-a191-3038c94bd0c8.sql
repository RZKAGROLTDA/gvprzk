DO $mig$
DECLARE v_def text;
BEGIN
  v_def := pg_get_functiondef('private.get_my_day_team_summary(uuid,text,uuid)'::regprocedure);
  IF position('enriched AS (' IN v_def) = 0 THEN RAISE EXCEPTION 'trecho enriched não encontrado'; END IF;
  v_def := replace(v_def, 'enriched AS (', 'enriched AS MATERIALIZED (');
  EXECUTE v_def;
END $mig$;