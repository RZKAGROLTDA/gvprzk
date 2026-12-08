-- Somente leitura. 15 casos validados contra as metas reais, sem inserir dados.
WITH cases(fn,activity,start_date,end_date,period,expected) AS (VALUES
('rac','visita',date '2026-12-07',date '2026-12-08','current_week',6::numeric),
('rac','ligacao',date '2026-12-07',date '2026-12-08','current_week',6::numeric),
('csa','visita',date '2026-12-07',date '2026-12-08','current_week',6::numeric),
('csa','ligacao',date '2026-12-07',date '2026-12-08','current_week',6::numeric),
('consultor','visita',date '2026-12-07',date '2026-12-08','current_week',3::numeric),
('consultor','ligacao',date '2026-12-07',date '2026-12-08','current_week',6::numeric),
('cpa','visita',date '2026-12-07',date '2026-12-08','current_week',NULL),
('cpa','ligacao',date '2026-12-07',date '2026-12-08','current_week',10::numeric),
('televendas','visita',date '2026-12-07',date '2026-12-08','current_week',NULL),
('televendas','ligacao',date '2026-12-07',date '2026-12-08','current_week',40::numeric),
('consultor','visita',date '2026-11-30',date '2026-12-06','previous_week',3::numeric),
('consultor','ligacao',date '2026-11-30',date '2026-12-06','previous_week',15::numeric),
('consultor','visita',date '2026-12-01',date '2026-12-08','current_month',5.4::numeric),
('consultor','ligacao',date '2026-12-01',date '2026-12-08','current_month',18::numeric),
('rac','visita',date '2026-12-01',date '2026-12-08','current_month',18::numeric)),
results AS (SELECT c.*, CASE WHEN NOT g.applicable OR g.target_value IS NULL THEN NULL
   WHEN g.period_type='weekly' AND c.period<>'current_month' THEN g.target_value
   WHEN g.period_type='weekly' THEN g.target_value*(
     SELECT COALESCE(sum(part.days::numeric/full_week.days),0)
     FROM (SELECT DISTINCT date_trunc('week',d)::date AS week_start FROM generate_series(c.start_date::timestamp,c.end_date::timestamp,interval '1 day') d
       WHERE NOT (g.weekdays_only OR c.fn='consultor') OR extract(isodow FROM d)<=5) w
     CROSS JOIN LATERAL (SELECT count(*) AS days FROM generate_series(w.week_start::timestamp,(w.week_start+6)::timestamp,interval '1 day') d
       WHERE NOT (g.weekdays_only OR c.fn='consultor') OR extract(isodow FROM d)<=5) full_week
     CROSS JOIN LATERAL (SELECT count(*) AS days FROM generate_series(GREATEST(w.week_start,c.start_date)::timestamp,
       LEAST(w.week_start+6,(date_trunc('month',c.start_date)+interval '1 month - 1 day')::date)::timestamp,interval '1 day') d
       WHERE NOT (g.weekdays_only OR c.fn='consultor') OR extract(isodow FROM d)<=5) part)
   ELSE g.target_value*(SELECT count(*) FROM generate_series(c.start_date::timestamp,c.end_date::timestamp,interval '1 day') d
     WHERE NOT g.weekdays_only OR extract(isodow FROM d)<=5) END
 AS actual FROM cases c JOIN public.activity_goal_settings g ON g.operational_function=c.fn AND g.activity_type::text=c.activity AND g.active)
SELECT fn,activity,period,expected,actual,actual IS NOT DISTINCT FROM expected AS passed FROM results LIMIT 20;
