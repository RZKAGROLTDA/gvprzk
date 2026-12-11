DO $do$
DECLARE r record; d text;
BEGIN
  FOR r IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
           WHERE n.nspname='private' AND p.proname IN ('my_day_realized_count','get_my_day_team_summary','get_my_day_commercial_panel') LOOP
    d := pg_get_functiondef(r.oid);
    d := replace(d, 'AND f.followup_status = ANY(private.my_day_realized_statuses())', '');
    d := replace(d, 'AND f.followup_status=ANY(private.my_day_realized_statuses())', '');
    IF position('my_day_realized_statuses' in d) > 0 THEN RAISE EXCEPTION 'replace failed %', r.oid::regprocedure; END IF;
    EXECUTE d;
  END LOOP;
END $do$;
DROP FUNCTION private.my_day_realized_statuses();