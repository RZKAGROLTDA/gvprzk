-- NOVA ESTRUTURA DE TREINAMENTOS — v2 com correções da revisão de 08/12/2026
-- Ciclo inicial: 01/11/2026 a 31/10/2027.
-- Preserva status e todos os dados antigos; apenas arquiva após backups.
-- Funções privilegiadas no schema private; interfaces públicas SECURITY INVOKER.

CREATE TABLE public.trainings_legacy_backup_20261208 AS
SELECT id, name, training_date, training_time, hours, user_id, user_name, filial_id,
       created_by, created_at, updated_at, status, training_catalog_id
FROM public.trainings;
GRANT ALL ON public.trainings_legacy_backup_20261208 TO service_role;
REVOKE ALL ON public.trainings_legacy_backup_20261208 FROM PUBLIC, anon, authenticated;
ALTER TABLE public.trainings_legacy_backup_20261208 ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.training_catalog_legacy_backup_20261208 AS
SELECT id, name, default_hours, active, counts_for_goal, created_at, updated_at
FROM public.training_catalog;
GRANT ALL ON public.training_catalog_legacy_backup_20261208 TO service_role;
REVOKE ALL ON public.training_catalog_legacy_backup_20261208 FROM PUBLIC, anon, authenticated;
ALTER TABLE public.training_catalog_legacy_backup_20261208 ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.trainings ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.training_catalog ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.training_catalog ADD COLUMN IF NOT EXISTS mandatory boolean NOT NULL DEFAULT true;

CREATE TABLE public.training_cycles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.training_cycles TO authenticated;
GRANT ALL ON public.training_cycles TO service_role;
ALTER TABLE public.training_cycles ENABLE ROW LEVEL SECURITY;
CREATE POLICY training_cycles_select_approved ON public.training_cycles FOR SELECT TO authenticated
USING (public.is_active_approved_user());
ALTER TABLE public.training_catalog ADD COLUMN IF NOT EXISTS cycle_id uuid REFERENCES public.training_cycles(id);
ALTER TABLE public.training_catalog DROP CONSTRAINT training_catalog_name_key;
CREATE UNIQUE INDEX training_catalog_cycle_name_unique ON public.training_catalog(cycle_id, name) WHERE cycle_id IS NOT NULL;
CREATE UNIQUE INDEX training_cycles_one_active ON public.training_cycles(active) WHERE active = true;
CREATE TRIGGER trg_training_cycles_updated_at BEFORE UPDATE ON public.training_cycles
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.training_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id uuid NOT NULL REFERENCES public.training_cycles(id) ON DELETE CASCADE,
  training_catalog_id uuid NOT NULL REFERENCES public.training_catalog(id) ON DELETE CASCADE,
  operational_function text,
  filial_id uuid REFERENCES public.filiais(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.training_assignments TO authenticated;
GRANT ALL ON public.training_assignments TO service_role;
ALTER TABLE public.training_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY training_assignments_select_manager ON public.training_assignments FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));
CREATE UNIQUE INDEX training_assignments_function_unique ON public.training_assignments(cycle_id, training_catalog_id, operational_function) WHERE operational_function IS NOT NULL;
CREATE UNIQUE INDEX training_assignments_filial_unique ON public.training_assignments(cycle_id, training_catalog_id, filial_id) WHERE filial_id IS NOT NULL;
CREATE UNIQUE INDEX training_assignments_user_unique ON public.training_assignments(cycle_id, training_catalog_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX training_assignments_user_idx ON public.training_assignments(user_id);
CREATE INDEX training_assignments_filial_idx ON public.training_assignments(filial_id);
CREATE TRIGGER trg_training_assignments_updated_at BEFORE UPDATE ON public.training_assignments
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.training_import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id uuid NOT NULL REFERENCES public.training_cycles(id),
  file_name text NOT NULL,
  imported_rows integer NOT NULL DEFAULT 0,
  assignments_count integer NOT NULL DEFAULT 0,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.training_import_batches TO authenticated;
GRANT ALL ON public.training_import_batches TO service_role;
ALTER TABLE public.training_import_batches ENABLE ROW LEVEL SECURITY;
CREATE POLICY training_import_batches_select_manager ON public.training_import_batches FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));

CREATE OR REPLACE FUNCTION public.validate_training_cycle()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.start_date > NEW.end_date THEN RAISE EXCEPTION 'O início deve anteceder o encerramento'; END IF;
  IF NEW.active AND EXISTS (SELECT 1 FROM public.training_cycles c WHERE c.active AND c.id <> NEW.id) THEN
    RAISE EXCEPTION 'Já existe outro ciclo ativo';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_training_cycles_validate BEFORE INSERT OR UPDATE ON public.training_cycles
FOR EACH ROW EXECUTE FUNCTION public.validate_training_cycle();

CREATE OR REPLACE FUNCTION public.validate_training_assignment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF num_nonnulls(NEW.operational_function, NEW.filial_id, NEW.user_id) <> 1 THEN
    RAISE EXCEPTION 'Informe exatamente uma atribuição: função operacional, filial ou colaborador';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_training_assignments_validate BEFORE INSERT OR UPDATE ON public.training_assignments
FOR EACH ROW EXECUTE FUNCTION public.validate_training_assignment();

INSERT INTO public.training_cycles(name, start_date, end_date, active)
VALUES ('Ano fiscal 2026/2027', DATE '2026-11-01', DATE '2027-10-31', true);

CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

-- Ciclos encerrados ficam congelados: metas, cargas horárias e atribuições não mudam.
CREATE OR REPLACE FUNCTION private.training_cycle_closed(p_cycle_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT COALESCE((SELECT c.end_date < (now() AT TIME ZONE 'America/Sao_Paulo')::date FROM public.training_cycles c WHERE c.id = p_cycle_id), false);
$$;
REVOKE ALL ON FUNCTION private.training_cycle_closed(uuid) FROM PUBLIC, anon, authenticated;

-- Toda interface exige usuário autenticado, aprovado e ativo, inclusive em chamadas diretas.
CREATE OR REPLACE FUNCTION private.assert_active_approved_caller()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Acesso negado: usuário não autenticado' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.approval_status = 'approved' AND p.employment_status = 'active') THEN
    RAISE EXCEPTION 'Acesso negado: usuário não aprovado ou inativo' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.assert_active_approved_caller() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.guard_closed_training_cycle()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_TABLE_NAME = 'training_cycles' THEN
    IF TG_OP = 'UPDATE' AND OLD.end_date < (now() AT TIME ZONE 'America/Sao_Paulo')::date
       AND (NEW.start_date IS DISTINCT FROM OLD.start_date OR NEW.end_date IS DISTINCT FROM OLD.end_date) THEN
      RAISE EXCEPTION 'Ciclo encerrado: o período não pode ser alterado' USING ERRCODE = '42501';
    END IF;
    IF TG_OP = 'DELETE' AND OLD.end_date < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN
      RAISE EXCEPTION 'Ciclo encerrado não pode ser excluído' USING ERRCODE = '42501';
    END IF;
  ELSIF TG_TABLE_NAME = 'training_catalog' THEN
    IF TG_OP IN ('UPDATE','DELETE') AND OLD.cycle_id IS NOT NULL AND private.training_cycle_closed(OLD.cycle_id) THEN
      RAISE EXCEPTION 'Ciclo encerrado: catálogo e cargas horárias não podem ser alterados' USING ERRCODE = '42501';
    END IF;
    IF TG_OP IN ('INSERT','UPDATE') AND NEW.cycle_id IS NOT NULL AND private.training_cycle_closed(NEW.cycle_id) THEN
      RAISE EXCEPTION 'Ciclo encerrado: catálogo e cargas horárias não podem ser alterados' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF TG_OP IN ('UPDATE','DELETE') AND private.training_cycle_closed(OLD.cycle_id) THEN
      RAISE EXCEPTION 'Ciclo encerrado: atribuições e metas não podem ser alteradas' USING ERRCODE = '42501';
    END IF;
    IF TG_OP IN ('INSERT','UPDATE') AND private.training_cycle_closed(NEW.cycle_id) THEN
      RAISE EXCEPTION 'Ciclo encerrado: atribuições e metas não podem ser alteradas' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
REVOKE ALL ON FUNCTION private.guard_closed_training_cycle() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_training_cycles_closed_guard BEFORE UPDATE OR DELETE ON public.training_cycles
FOR EACH ROW EXECUTE FUNCTION private.guard_closed_training_cycle();
CREATE TRIGGER trg_training_catalog_closed_guard BEFORE INSERT OR UPDATE OR DELETE ON public.training_catalog
FOR EACH ROW EXECUTE FUNCTION private.guard_closed_training_cycle();
CREATE TRIGGER trg_training_assignments_closed_guard BEFORE INSERT OR UPDATE OR DELETE ON public.training_assignments
FOR EACH ROW EXECUTE FUNCTION private.guard_closed_training_cycle();

-- Metas congeladas: ao encerrar, o ciclo guarda a meta de cada colaborador; mudanças futuras
-- de função, filial ou vínculo não alteram ciclos encerrados.
CREATE TABLE public.training_cycle_frozen_goals (
  cycle_id uuid NOT NULL REFERENCES public.training_cycles(id),
  user_id uuid NOT NULL,
  training_catalog_id uuid NOT NULL REFERENCES public.training_catalog(id),
  name text NOT NULL,
  hours numeric NOT NULL,
  frozen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cycle_id, user_id, training_catalog_id)
);
GRANT ALL ON public.training_cycle_frozen_goals TO service_role;
REVOKE ALL ON public.training_cycle_frozen_goals FROM PUBLIC, anon, authenticated;
ALTER TABLE public.training_cycle_frozen_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.training_cycles ADD COLUMN frozen_at timestamptz;

-- Mesma classificação do CRM (src/lib/crmSellerFunction.ts): Tele Vendas pela filial principal
-- ou vínculo adicional ativo, independentemente do cargo de acesso; demais pelo cadastro operacional.
CREATE OR REPLACE FUNCTION private.my_day_operational_function(p_user_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_role text; v_tele boolean;
BEGIN
  SELECT p.role::text INTO v_role FROM public.profiles p WHERE p.user_id = p_user_id;
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p JOIN public.filiais f ON f.id = p.filial_id
    WHERE p.user_id = p_user_id AND regexp_replace(lower(f.nome), '\s', '', 'g') LIKE '%televendas%'
  ) OR EXISTS (
    SELECT 1 FROM public.user_filiais uf JOIN public.filiais f ON f.id = uf.filial_id
    WHERE uf.user_id = p_user_id AND uf.active AND regexp_replace(lower(f.nome), '\s', '', 'g') LIKE '%televendas%'
  ) INTO v_tele;
  IF v_tele THEN RETURN 'televendas'; END IF;
  RETURN CASE lower(btrim(COALESCE(v_role, '')))
    WHEN 'consultant' THEN 'consultor' WHEN 'sales_consultant' THEN 'consultor'
    WHEN 'technical_consultant' THEN 'consultor_tecnico'
    WHEN 'rac' THEN 'rac' WHEN 'cpa' THEN 'cpa' WHEN 'csa' THEN 'csa' WHEN 'cep' THEN 'cep'
    WHEN 'supervisor' THEN 'supervisor'
    WHEN 'manager' THEN 'gerente' WHEN 'admin' THEN 'gerente'
    ELSE 'outra' END;
END;
$$;
REVOKE ALL ON FUNCTION private.my_day_operational_function(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.my_day_assigned_catalog(p_user_id uuid, p_cycle_id uuid)
RETURNS TABLE(training_catalog_id uuid, name text, hours numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT g.training_catalog_id, g.name, g.hours FROM public.training_cycle_frozen_goals g
  WHERE g.cycle_id = p_cycle_id AND g.user_id = p_user_id
    AND EXISTS (SELECT 1 FROM public.training_cycles c WHERE c.id = p_cycle_id AND c.frozen_at IS NOT NULL)
  UNION ALL
  SELECT DISTINCT c.id, c.name, c.default_hours
  FROM public.training_assignments a
  JOIN public.training_catalog c ON c.id = a.training_catalog_id
  JOIN public.profiles p ON p.user_id = p_user_id
  WHERE a.cycle_id = p_cycle_id AND c.cycle_id = p_cycle_id
    AND c.mandatory AND c.counts_for_goal AND c.active AND c.archived_at IS NULL
    AND (
      a.user_id = p_user_id
      OR a.operational_function = private.my_day_operational_function(p_user_id)
      OR a.filial_id = p.filial_id
      OR EXISTS (SELECT 1 FROM public.user_filiais uf WHERE uf.user_id = p_user_id AND uf.filial_id = a.filial_id AND uf.active)
    )
    AND NOT EXISTS (SELECT 1 FROM public.training_cycles cy WHERE cy.id = p_cycle_id AND cy.frozen_at IS NOT NULL);
$$;
REVOKE ALL ON FUNCTION private.my_day_assigned_catalog(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Congela todos os ciclos encerrados ainda não congelados (idempotente).
CREATE OR REPLACE FUNCTION private.freeze_closed_training_cycles()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_cycle uuid;
BEGIN
  FOR v_cycle IN SELECT c.id FROM public.training_cycles c WHERE c.frozen_at IS NULL
      AND c.end_date < (now() AT TIME ZONE 'America/Sao_Paulo')::date FOR UPDATE LOOP
    INSERT INTO public.training_cycle_frozen_goals(cycle_id, user_id, training_catalog_id, name, hours)
    SELECT v_cycle, p.user_id, a.training_catalog_id, a.name, a.hours
    FROM public.profiles p CROSS JOIN LATERAL private.my_day_assigned_catalog(p.user_id, v_cycle) a
    ON CONFLICT DO NOTHING;
    UPDATE public.training_cycles SET frozen_at = now() WHERE id = v_cycle;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION private.freeze_closed_training_cycles() FROM PUBLIC, anon, authenticated;

-- Antes de qualquer mudança de função, filial ou vínculo, os ciclos encerrados são congelados.
CREATE OR REPLACE FUNCTION private.freeze_before_assignment_basis_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.training_cycles c WHERE c.frozen_at IS NULL AND c.end_date < (now() AT TIME ZONE 'America/Sao_Paulo')::date) THEN
    PERFORM private.freeze_closed_training_cycles();
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.freeze_before_assignment_basis_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_profiles_freeze_training_goals BEFORE UPDATE OF role, filial_id, approval_status, employment_status ON public.profiles
FOR EACH STATEMENT EXECUTE FUNCTION private.freeze_before_assignment_basis_change();
CREATE TRIGGER trg_user_filiais_freeze_training_goals BEFORE INSERT OR UPDATE OR DELETE ON public.user_filiais
FOR EACH STATEMENT EXECUTE FUNCTION private.freeze_before_assignment_basis_change();

-- Uma linha por curso obrigatório ainda não concluído. Só conta como realizado o que tem data até hoje;
-- registro "realizado" com data futura é tratado como agendado. Data NULL = não agendado.
CREATE OR REPLACE FUNCTION private.my_day_training_pending(p_user_id uuid, p_cycle_id uuid)
RETURNS TABLE(training_catalog_id uuid, name text, hours numeric, training_id uuid, training_date date, training_time time)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH cy AS (
    SELECT c.start_date, c.end_date, (now() AT TIME ZONE 'America/Sao_Paulo')::date AS today
    FROM public.training_cycles c WHERE c.id = p_cycle_id
  )
  SELECT a.training_catalog_id, a.name, a.hours, s.id, s.training_date, s.training_time
  FROM private.my_day_assigned_catalog(p_user_id, p_cycle_id) a
  CROSS JOIN cy
  LEFT JOIN LATERAL (
    SELECT tr.id, tr.training_date, tr.training_time FROM public.trainings tr
    WHERE tr.training_catalog_id = a.training_catalog_id AND public.resolve_primary_user_id(tr.user_id) = p_user_id
      AND tr.archived_at IS NULL AND tr.training_date >= cy.start_date AND tr.training_date <= cy.end_date
      AND (tr.status = 'pendente' OR (tr.status = 'realizado' AND tr.training_date > cy.today))
    ORDER BY tr.training_date, tr.training_time, tr.id LIMIT 1
  ) s ON true
  WHERE NOT EXISTS (
    SELECT 1 FROM public.trainings tr
    WHERE tr.training_catalog_id = a.training_catalog_id AND public.resolve_primary_user_id(tr.user_id) = p_user_id
      AND tr.status = 'realizado' AND tr.archived_at IS NULL
      AND tr.training_date >= cy.start_date AND tr.training_date <= cy.end_date AND tr.training_date <= cy.today
  );
$$;
REVOKE ALL ON FUNCTION private.my_day_training_pending(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Fonte única da evolução: CRM, Minha visão e Minha equipe.
CREATE OR REPLACE FUNCTION private.my_day_training_progress(p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_cycle record; v_today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_total numeric := 0; v_realized numeric := 0; v_pending numeric := 0;
  v_scheduled_pending numeric := 0; v_execution numeric := 0; v_expected numeric := 0;
  v_weekly numeric := 0; v_pending_count integer := 0; v_scheduled_count integer := 0;
  v_unscheduled_count integer := 0; v_overdue_count integer := 0; v_weeks integer := 1;
  v_status text := 'sem_meta'; v_pending_rows jsonb := '[]'::jsonb;
BEGIN
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'Colaborador não informado' USING ERRCODE = '42501'; END IF;
  SELECT id, start_date, end_date INTO v_cycle FROM public.training_cycles WHERE active LIMIT 1;
  IF v_cycle.id IS NULL THEN
    RETURN jsonb_build_object('total_hours',0,'realized_hours',0,'pending_hours',0,'scheduled_pending_hours',0,'execution_percent',0,'expected_percent',0,'suggested_weekly_hours',0,'pending_count',0,'scheduled_count',0,'unscheduled_count',0,'overdue_count',0,'status','sem_meta','below_expected',false,'deadline',NULL,'pending_trainings','[]'::jsonb);
  END IF;
  SELECT COALESCE(SUM(a.hours), 0) INTO v_total FROM private.my_day_assigned_catalog(p_user_id, v_cycle.id) a;
  SELECT COALESCE(SUM(a.hours), 0) INTO v_realized FROM private.my_day_assigned_catalog(p_user_id, v_cycle.id) a
  WHERE EXISTS (SELECT 1 FROM public.trainings tr WHERE tr.training_catalog_id = a.training_catalog_id
    AND public.resolve_primary_user_id(tr.user_id) = p_user_id AND tr.status = 'realizado' AND tr.archived_at IS NULL
    AND tr.training_date >= v_cycle.start_date AND tr.training_date <= v_cycle.end_date AND tr.training_date <= v_today);
  v_pending := GREATEST(v_total - v_realized, 0);
  v_execution := CASE WHEN v_total > 0 THEN ROUND(LEAST(v_realized / v_total, 1) * 100, 1) ELSE 0 END;
  v_expected := CASE WHEN v_total <= 0 OR v_today < v_cycle.start_date THEN 0 WHEN v_today >= v_cycle.end_date THEN 100
    ELSE ROUND(((v_today - v_cycle.start_date + 1)::numeric / (v_cycle.end_date - v_cycle.start_date + 1)) * 100, 1) END;
  v_weeks := GREATEST(CEIL((v_cycle.end_date - v_today + 1)::numeric / 7), 1)::integer;
  v_weekly := CASE WHEN v_total <= 0 OR v_today > v_cycle.end_date THEN 0 ELSE ROUND(v_pending / v_weeks, 1) END;
  v_status := CASE WHEN v_total <= 0 THEN 'sem_meta' WHEN v_pending <= 0 THEN 'concluida'
    WHEN v_today > v_cycle.end_date THEN 'meta_vencida'
    WHEN v_execution + 0.1 < v_expected THEN 'abaixo' WHEN v_execution > v_expected + 0.1 THEN 'adiantado' ELSE 'no_ritmo' END;
  SELECT COUNT(*)::integer, COUNT(p.training_id)::integer, COUNT(*) FILTER(WHERE p.training_id IS NULL)::integer,
    COUNT(*) FILTER(WHERE p.training_id IS NOT NULL AND p.training_date < v_today)::integer,
    COALESCE(SUM(p.hours) FILTER(WHERE p.training_id IS NOT NULL),0),
    COALESCE(jsonb_agg(jsonb_build_object('id',p.training_catalog_id,'training_id',p.training_id,'name',p.name,
      'training_date',p.training_date,'training_time',p.training_time,'hours',p.hours,
      'schedule_status',CASE WHEN p.training_id IS NULL THEN 'nao_agendado' WHEN p.training_date < v_today THEN 'atrasado' ELSE 'agendado' END
    ) ORDER BY p.training_date NULLS FIRST, p.name),'[]'::jsonb)
  INTO v_pending_count, v_scheduled_count, v_unscheduled_count, v_overdue_count, v_scheduled_pending, v_pending_rows
  FROM private.my_day_training_pending(p_user_id, v_cycle.id) p;
  RETURN jsonb_build_object('total_hours',v_total,'realized_hours',v_realized,'pending_hours',v_pending,
    'scheduled_pending_hours',v_scheduled_pending,'execution_percent',v_execution,'expected_percent',v_expected,
    'suggested_weekly_hours',v_weekly,'pending_count',v_pending_count,'scheduled_count',v_scheduled_count,
    'unscheduled_count',v_unscheduled_count,'overdue_count',v_overdue_count,'status',v_status,
    'below_expected',v_status IN ('abaixo','meta_vencida'),'deadline',v_cycle.end_date,'pending_trainings',v_pending_rows);
END;
$$;
REVOKE ALL ON FUNCTION private.my_day_training_progress(uuid) FROM PUBLIC, anon, authenticated;

-- Bloco operacional do Meu Dia derivado da mesma fonte: só agendamentos reais; não agendados nunca são atraso.
CREATE OR REPLACE FUNCTION private.my_day_scheduled_training_block(p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_cycle record; v_result jsonb; v_today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  SELECT id INTO v_cycle FROM public.training_cycles WHERE active LIMIT 1;
  IF v_cycle.id IS NULL THEN RETURN jsonb_build_object('overdue_count',0,'today_count',0,'upcoming_count',0,'overdue_preview','[]'::jsonb,'today_preview','[]'::jsonb,'upcoming_preview','[]'::jsonb); END IF;
  WITH source AS (
    SELECT p.training_id, p.name, p.hours, p.training_date, p.training_time,
      CASE WHEN p.training_date < v_today THEN 'overdue' WHEN p.training_date = v_today THEN 'today' ELSE 'upcoming' END AS bucket
    FROM private.my_day_training_pending(p_user_id, v_cycle.id) p
    WHERE p.training_id IS NOT NULL AND p.training_date <= v_today + 30
  ), ranked AS (SELECT s.*, row_number() OVER(PARTITION BY bucket ORDER BY training_date, training_time, training_id) rn FROM source s)
  SELECT jsonb_build_object('overdue_count',count(*) FILTER(WHERE bucket='overdue'),'today_count',count(*) FILTER(WHERE bucket='today'),
    'upcoming_count',count(*) FILTER(WHERE bucket='upcoming'),
    'overdue_preview',COALESCE(jsonb_agg(item ORDER BY training_date) FILTER(WHERE bucket='overdue' AND rn<=5),'[]'::jsonb),
    'today_preview',COALESCE(jsonb_agg(item ORDER BY training_date) FILTER(WHERE bucket='today' AND rn<=5),'[]'::jsonb),
    'upcoming_preview',COALESCE(jsonb_agg(item ORDER BY training_date) FILTER(WHERE bucket='upcoming' AND rn<=5),'[]'::jsonb)) INTO v_result
  FROM (SELECT bucket,training_date,rn,jsonb_build_object('id',training_id,'name',name,'training_date',training_date,'training_time',training_time,'hours',hours) item FROM ranked) x;
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION private.my_day_scheduled_training_block(uuid) FROM PUBLIC, anon, authenticated;

-- ===== Interfaces: implementação privada (SECURITY DEFINER) + wrapper público (SECURITY INVOKER) =====
CREATE OR REPLACE FUNCTION private.get_my_day_training_progress(p_user_id uuid DEFAULT NULL, p_filial_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE t record;
BEGIN
  PERFORM private.assert_active_approved_caller();
  SELECT user_id, role INTO t FROM public.my_day_assert_target(p_user_id, p_filial_id) LIMIT 1;
  RETURN private.my_day_training_progress(t.user_id);
END;
$$;

CREATE OR REPLACE FUNCTION private.get_my_day_summary()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE c record; v_result jsonb;
BEGIN
  PERFORM private.assert_active_approved_caller();
  SELECT user_id, role INTO c FROM public.my_day_context() LIMIT 1;
  v_result := public.my_day_summary_build(c.user_id, c.role);
  RETURN jsonb_set(v_result, '{trainings}', private.my_day_scheduled_training_block(c.user_id), true);
END;
$$;

CREATE OR REPLACE FUNCTION private.get_my_day_user_summary(p_user_id uuid, p_filial_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE t record; v_result jsonb;
BEGIN
  PERFORM private.assert_active_approved_caller();
  SELECT user_id, role INTO t FROM public.my_day_assert_target(p_user_id, p_filial_id) LIMIT 1;
  v_result := public.my_day_summary_build(t.user_id, t.role);
  RETURN jsonb_set(v_result, '{trainings}', private.my_day_scheduled_training_block(t.user_id), true);
END;
$$;

CREATE OR REPLACE FUNCTION private.save_training_cycle(p_id uuid DEFAULT NULL, p_name text DEFAULT NULL, p_start_date date DEFAULT NULL, p_end_date date DEFAULT NULL, p_active boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_id uuid;
BEGIN
  PERFORM private.assert_active_approved_caller();
  IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')) THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  PERFORM private.freeze_closed_training_cycles();
  IF NULLIF(btrim(COALESCE(p_name,'')),'') IS NULL OR p_start_date IS NULL OR p_end_date IS NULL OR p_start_date > p_end_date THEN RAISE EXCEPTION 'Informe nome e período válidos'; END IF;
  IF p_active THEN UPDATE public.training_cycles SET active=false WHERE active AND (p_id IS NULL OR id<>p_id); END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.training_cycles(name,start_date,end_date,active) VALUES (btrim(p_name),p_start_date,p_end_date,p_active) RETURNING id INTO v_id;
  ELSE
    UPDATE public.training_cycles SET name=btrim(p_name),start_date=p_start_date,end_date=p_end_date,active=p_active WHERE id=p_id RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Ciclo não encontrado'; END IF;
  END IF;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION private.save_training_assignment(p_cycle_id uuid, p_row jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_name text := NULLIF(btrim(COALESCE(p_row->>'name','')),''); v_hours numeric := NULLIF(p_row->>'hours','')::numeric;
  v_mandatory boolean := COALESCE((p_row->>'mandatory')::boolean,true); v_counts boolean := COALESCE((p_row->>'counts_for_goal')::boolean,true);
  v_function text := NULLIF(lower(btrim(COALESCE(p_row->>'operational_function',''))),''); v_filial uuid := NULLIF(p_row->>'filial_id','')::uuid; v_user uuid := NULLIF(p_row->>'user_id','')::uuid;
  v_catalog uuid;
BEGIN
  PERFORM private.assert_active_approved_caller();
  IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')) THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.training_cycles WHERE id=p_cycle_id) THEN RAISE EXCEPTION 'Ciclo não encontrado'; END IF;
  IF private.training_cycle_closed(p_cycle_id) THEN RAISE EXCEPTION 'Ciclo encerrado: metas e cargas horárias não podem ser alteradas' USING ERRCODE='42501'; END IF;
  IF v_name IS NULL OR v_hours IS NULL OR v_hours<=0 THEN RAISE EXCEPTION 'Nome e horas válidos são obrigatórios'; END IF;
  IF num_nonnulls(v_function,v_filial,v_user)<>1 THEN RAISE EXCEPTION 'Informe exatamente uma atribuição'; END IF;
  IF v_function IS NOT NULL AND v_function NOT IN ('televendas','consultor','consultor_tecnico','rac','cpa','csa','cep','supervisor','gerente','outra') THEN RAISE EXCEPTION 'Função operacional não reconhecida'; END IF;
  IF v_filial IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.filiais WHERE id=v_filial) THEN RAISE EXCEPTION 'Filial não encontrada'; END IF;
  IF v_user IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE user_id=v_user AND approval_status='approved' AND employment_status='active') THEN RAISE EXCEPTION 'Colaborador não encontrado ou inativo'; END IF;
  INSERT INTO public.training_catalog(cycle_id,name,default_hours,active,counts_for_goal,mandatory,archived_at) VALUES(p_cycle_id,v_name,v_hours,true,v_counts,v_mandatory,NULL)
  ON CONFLICT(cycle_id,name) WHERE cycle_id IS NOT NULL DO UPDATE SET default_hours=EXCLUDED.default_hours,active=true,counts_for_goal=EXCLUDED.counts_for_goal,mandatory=EXCLUDED.mandatory,archived_at=NULL RETURNING id INTO v_catalog;
  INSERT INTO public.training_assignments(cycle_id,training_catalog_id,operational_function,filial_id,user_id) VALUES(p_cycle_id,v_catalog,v_function,v_filial,v_user) ON CONFLICT DO NOTHING;
  RETURN v_catalog;
END;
$$;

CREATE OR REPLACE FUNCTION private.import_training_base(p_cycle_id uuid, p_file_name text, p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_batch uuid; v_row jsonb; v_count integer:=0; v_assignments integer:=0;
BEGIN
  PERFORM private.assert_active_approved_caller();
  IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')) THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  IF private.training_cycle_closed(p_cycle_id) THEN RAISE EXCEPTION 'Ciclo encerrado: metas e cargas horárias não podem ser alteradas' USING ERRCODE='42501'; END IF;
  IF jsonb_typeof(p_rows)<>'array' OR jsonb_array_length(p_rows)=0 THEN RAISE EXCEPTION 'A planilha não possui linhas válidas'; END IF;
  INSERT INTO public.training_import_batches(cycle_id,file_name,created_by) VALUES(p_cycle_id,left(COALESCE(p_file_name,'planilha.xlsx'),255),auth.uid()) RETURNING id INTO v_batch;
  FOR v_row IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
    PERFORM private.save_training_assignment(p_cycle_id,v_row); v_count:=v_count+1;
  END LOOP;
  SELECT COUNT(*) INTO v_assignments FROM public.training_assignments WHERE cycle_id=p_cycle_id;
  UPDATE public.training_import_batches SET imported_rows=v_count,assignments_count=v_assignments WHERE id=v_batch;
  RETURN jsonb_build_object('batch_id',v_batch,'imported_rows',v_count,'assignments',v_assignments);
END;
$$;

CREATE OR REPLACE FUNCTION private.get_my_day_team_summary(p_filial_id uuid DEFAULT NULL, p_role text DEFAULT NULL, p_user_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  s record; v_today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date; v_week_start date; v_week_end date; v_is_weekend boolean;
  v_month_start date; v_month_end date; v_win_start date; v_win_end date; v_elapsed_wd integer; v_elapsed_all integer; v_total_wd integer; v_total_all integer;
  v_filial uuid:=p_filial_id; v_filiais uuid[]; v_role text:=NULLIF(btrim(COALESCE(p_role,'')),''); v_rows jsonb; v_kpi jsonb;
BEGIN
  PERFORM private.assert_active_approved_caller();
  SELECT user_id, role, filial_id, scope INTO s FROM public.my_day_scope() LIMIT 1;
  IF s.scope='self' THEN RAISE EXCEPTION 'Acesso negado: sem permissão para visão de equipe' USING ERRCODE='42501'; END IF;
  IF s.scope='global' THEN v_filiais:=CASE WHEN p_filial_id IS NULL THEN NULL ELSE ARRAY[p_filial_id] END;
  ELSE v_filiais:=CASE WHEN p_filial_id IS NULL THEN public.get_user_filial_ids_internal(s.user_id) ELSE public.effective_filial_ids(p_filial_id) END; END IF;
  v_week_start:=(v_today-(EXTRACT(ISODOW FROM v_today)::int-1))::date; v_week_end:=(v_week_start+6)::date; v_is_weekend:=EXTRACT(ISODOW FROM v_today)::int>=6;
  v_month_start:=date_trunc('month',v_today)::date; v_month_end:=(v_month_start+interval '1 month - 1 day')::date; v_win_start:=GREATEST(v_week_start,v_month_start); v_win_end:=LEAST(v_week_end,v_month_end);
  SELECT count(*) FILTER(WHERE EXTRACT(ISODOW FROM d)::int<=5)::int,count(*)::int INTO v_elapsed_wd,v_elapsed_all FROM generate_series(v_win_start::timestamp,v_today::timestamp,interval '1 day') d;
  SELECT count(*) FILTER(WHERE EXTRACT(ISODOW FROM d)::int<=5)::int,count(*)::int INTO v_total_wd,v_total_all FROM generate_series(v_win_start::timestamp,v_win_end::timestamp,interval '1 day') d;
  WITH membros AS (
    SELECT p.user_id,p.name,p.filial_id,fi.nome AS filial_nome,private.my_day_operational_function(p.user_id) AS operational_role,public.my_day_role_of(p.user_id) AS role FROM public.profiles p LEFT JOIN public.filiais fi ON fi.id=p.filial_id
    WHERE p.approval_status='approved' AND p.employment_status='active' AND (p_user_id IS NULL OR p.user_id=p_user_id) AND p.user_id<>s.user_id
      -- Filial principal autorizada, ou vínculo ativo com Tele Vendas autorizada (Televendas independe do cargo de acesso).
      AND (v_filiais IS NULL OR p.filial_id=ANY(v_filiais) OR EXISTS(SELECT 1 FROM public.user_filiais uf JOIN public.filiais tf ON tf.id=uf.filial_id
            WHERE uf.user_id=p.user_id AND uf.active AND uf.filial_id=ANY(v_filiais) AND regexp_replace(lower(tf.nome),'\s','','g') LIKE '%televendas%'))
      AND NOT EXISTS(SELECT 1 FROM public.user_account_links l WHERE l.alias_user_id=p.user_id)
      AND (public.my_day_role_of(p.user_id) IN('supervisor','sales_consultant','consultant','technical_consultant','rac','cpa','csa')
           OR private.my_day_operational_function(p.user_id)='televendas')
  ), filtrados AS (SELECT user_id, name, filial_id, filial_nome, operational_role, role FROM membros WHERE v_role IS NULL OR operational_role=lower(v_role)) /* filtro pela classificação operacional do CRM; metas seguem o cargo (role) */, metas AS (
    SELECT f.*,gv.target_value AS meta_visitas,gv.period_type AS visitas_period,gv.weekdays_only AS visitas_weekdays_only,gl.target_value AS meta_ligacoes,gl.period_type AS ligacoes_period,gl.weekdays_only AS ligacoes_weekdays_only
    FROM filtrados f LEFT JOIN public.activity_goal_settings gv ON gv.active AND gv.activity_type='visita' AND gv.role::text=f.role LEFT JOIN public.activity_goal_settings gl ON gl.active AND gl.activity_type='ligacao' AND gl.role::text=f.role
  ), agg AS (
    SELECT m.*,
      CASE WHEN m.meta_visitas IS NULL THEN NULL WHEN m.visitas_weekdays_only AND v_is_weekend THEN 0 ELSE m.meta_visitas END AS meta_visitas_hoje_base,
      CASE WHEN m.meta_ligacoes IS NULL THEN NULL WHEN m.ligacoes_weekdays_only AND v_is_weekend THEN 0 ELSE m.meta_ligacoes END AS meta_ligacoes_hoje_base,
      CASE WHEN m.meta_visitas IS NULL OR m.visitas_period<>'daily' THEN NULL WHEN m.visitas_weekdays_only AND v_is_weekend THEN 0 ELSE m.meta_visitas END AS meta_visitas_hoje,
      CASE WHEN m.meta_ligacoes IS NULL OR m.ligacoes_period<>'daily' THEN NULL WHEN m.ligacoes_weekdays_only AND v_is_weekend THEN 0 ELSE m.meta_ligacoes END AS meta_ligacoes_hoje,
      CASE WHEN m.meta_visitas IS NULL THEN NULL WHEN m.visitas_period='weekly' THEN CASE WHEN COALESCE(CASE WHEN m.visitas_weekdays_only THEN v_total_wd ELSE v_total_all END,0)=0 THEN 0 ELSE CEIL(m.meta_visitas::numeric*(CASE WHEN m.visitas_weekdays_only THEN v_elapsed_wd ELSE v_elapsed_all END)/(CASE WHEN m.visitas_weekdays_only THEN v_total_wd ELSE v_total_all END))::int END ELSE m.meta_visitas*(CASE WHEN m.visitas_weekdays_only THEN v_elapsed_wd ELSE v_elapsed_all END) END AS meta_visitas_semana,
      CASE WHEN m.meta_ligacoes IS NULL THEN NULL WHEN m.ligacoes_period='weekly' THEN CASE WHEN COALESCE(CASE WHEN m.ligacoes_weekdays_only THEN v_total_wd ELSE v_total_all END,0)=0 THEN 0 ELSE CEIL(m.meta_ligacoes::numeric*(CASE WHEN m.ligacoes_weekdays_only THEN v_elapsed_wd ELSE v_elapsed_all END)/(CASE WHEN m.ligacoes_weekdays_only THEN v_total_wd ELSE v_total_all END))::int END ELSE m.meta_ligacoes*(CASE WHEN m.ligacoes_weekdays_only THEN v_elapsed_wd ELSE v_elapsed_all END) END AS meta_ligacoes_semana,
      CASE WHEN m.meta_visitas IS NULL THEN NULL WHEN m.visitas_period='weekly' THEN m.meta_visitas ELSE m.meta_visitas*(CASE WHEN m.visitas_weekdays_only THEN v_total_wd ELSE v_total_all END) END AS meta_visitas_semana_total,
      (SELECT count(*)::int FROM public.tasks t WHERE public.resolve_primary_user_id(t.created_by)=m.user_id AND t.task_type IN('visita','technical_visit') AND t.start_date>=CASE WHEN m.visitas_period='weekly' THEN v_week_start ELSE v_today END AND t.start_date<=v_today) AS visitas_realizado,
      (SELECT count(*)::int FROM public.tasks t WHERE public.resolve_primary_user_id(t.created_by)=m.user_id AND t.task_type IN('ligacao','prospection') AND t.start_date=v_today) AS ligacoes_realizado,
      (SELECT count(*)::int FROM public.tasks t WHERE public.resolve_primary_user_id(t.created_by)=m.user_id AND t.task_type IN('visita','technical_visit') AND t.start_date=v_today) AS visitas_hoje,
      (SELECT count(*)::int FROM public.tasks t WHERE public.resolve_primary_user_id(t.created_by)=m.user_id AND t.task_type IN('ligacao','prospection') AND t.start_date=v_today) AS ligacoes_hoje,
      (SELECT count(*)::int FROM public.tasks t WHERE public.resolve_primary_user_id(t.created_by)=m.user_id AND t.task_type IN('visita','technical_visit') AND t.start_date>=v_win_start AND t.start_date<=v_today) AS visitas_semana,
      (SELECT count(*)::int FROM public.tasks t WHERE public.resolve_primary_user_id(t.created_by)=m.user_id AND t.task_type IN('ligacao','prospection') AND t.start_date>=v_win_start AND t.start_date<=v_today) AS ligacoes_semana,
      (SELECT count(*)::int FROM public.visit_schedules vs WHERE public.resolve_primary_user_id(vs.seller_id)=m.user_id AND vs.status='planejado' AND vs.planned_date<v_today) AS visitas_atrasadas,
      (SELECT count(*)::int FROM public.task_followups f2 WHERE public.resolve_primary_user_id(f2.responsible_user_id)=m.user_id AND f2.followup_status='pendente' AND f2.next_return_date IS NOT NULL AND f2.next_return_date<v_today) AS retornos_atrasados,
      (SELECT count(*)::int FROM public.task_followups f2 WHERE public.resolve_primary_user_id(f2.responsible_user_id)=m.user_id AND f2.followup_status='pendente' AND f2.next_return_date=v_today) AS retornos_hoje,
      (SELECT count(*)::int FROM public.tasks t WHERE public.resolve_primary_user_id(t.created_by)=m.user_id AND t.next_action_date IS NOT NULL AND COALESCE(t.status,'pending') NOT IN('closed','completed') AND t.next_action_date<v_today) AS acoes_atrasadas,
      (SELECT count(*)::int FROM public.tasks t WHERE public.resolve_primary_user_id(t.created_by)=m.user_id AND t.next_action_date IS NOT NULL AND COALESCE(t.status,'pending') NOT IN('closed','completed') AND t.next_action_date=v_today) AS acoes_hoje
    FROM metas m
  ), enriched AS (
    SELECT a.*, private.my_day_training_progress(a.user_id) AS training FROM agg a
  ), final AS (
    -- Só treinamentos efetivamente atrasados compõem as pendências operacionais.
    SELECT e.*, COALESCE((e.training->>'overdue_count')::int,0) AS treinamentos_atrasados,
      COALESCE((e.training->>'pending_count')::int,0) AS treinamentos_obrigatorios_pendentes
    FROM enriched e
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'user_id',user_id,'name',name,'role',role,'operational_role',operational_role,'filial_id',filial_id,'filial_nome',filial_nome,'visitas_realizado',visitas_realizado,'visitas_meta',meta_visitas_hoje_base,'ligacoes_realizado',ligacoes_realizado,'ligacoes_meta',meta_ligacoes_hoje_base,
    'visitas_hoje',visitas_hoje,'visitas_meta_hoje',meta_visitas_hoje,'ligacoes_hoje',ligacoes_hoje,'ligacoes_meta_hoje',meta_ligacoes_hoje,'visitas_semana',visitas_semana,'visitas_meta_semana',meta_visitas_semana,'visitas_meta_semana_total',meta_visitas_semana_total,'ligacoes_semana',ligacoes_semana,'ligacoes_meta_semana',meta_ligacoes_semana,
    'visitas_pendencia_semana',CASE WHEN meta_visitas_semana IS NULL THEN NULL ELSE GREATEST(meta_visitas_semana-visitas_semana,0) END,'ligacoes_pendencia_semana',CASE WHEN meta_ligacoes_semana IS NULL THEN NULL ELSE GREATEST(meta_ligacoes_semana-ligacoes_semana,0) END,
    'visitas_atrasadas',visitas_atrasadas,'retornos_atrasados',retornos_atrasados,'retornos_hoje',retornos_hoje,
    'treinamentos_pendentes',treinamentos_atrasados,'treinamentos_atrasados',treinamentos_atrasados,'treinamentos_obrigatorios_pendentes',treinamentos_obrigatorios_pendentes,
    'acoes_atrasadas',acoes_atrasadas,'acoes_hoje',acoes_hoje,'training_progress',training,
    'total_pendencias',visitas_atrasadas+retornos_atrasados+treinamentos_atrasados+acoes_atrasadas,'meta_atingida',CASE WHEN meta_visitas_hoje_base IS NULL AND meta_ligacoes_hoje_base IS NULL THEN NULL ELSE COALESCE(visitas_realizado>=meta_visitas_hoje_base,true) AND COALESCE(ligacoes_realizado>=meta_ligacoes_hoje_base,true) END
  ) ORDER BY name),'[]'::jsonb),jsonb_build_object('colaboradores',count(*),'com_pendencias',count(*) FILTER(WHERE visitas_atrasadas+retornos_atrasados+treinamentos_atrasados+acoes_atrasadas>0),'meta_nao_atingida',count(*) FILTER(WHERE(meta_visitas_hoje_base IS NOT NULL AND visitas_realizado<meta_visitas_hoje_base)OR(meta_ligacoes_hoje_base IS NOT NULL AND ligacoes_realizado<meta_ligacoes_hoje_base)),'visitas_atrasadas',COALESCE(sum(visitas_atrasadas),0),'retornos_atrasados',COALESCE(sum(retornos_atrasados),0),'treinamentos_pendentes',COALESCE(sum(treinamentos_atrasados),0),'treinamentos_atrasados',COALESCE(sum(treinamentos_atrasados),0),'treinamentos_obrigatorios_pendentes',COALESCE(sum(treinamentos_obrigatorios_pendentes),0),'acoes_atrasadas',COALESCE(sum(acoes_atrasadas),0),'visitas_pendencia_semana',COALESCE(sum(GREATEST(COALESCE(meta_visitas_semana,0)-visitas_semana,0)),0),'ligacoes_pendencia_semana',COALESCE(sum(GREATEST(COALESCE(meta_ligacoes_semana,0)-ligacoes_semana,0)),0)) INTO v_rows,v_kpi FROM final;
  RETURN jsonb_build_object('scope',s.scope,'viewer',jsonb_build_object('user_id',s.user_id,'role',s.role,'filial_id',s.filial_id),'today',v_today,'week_start',v_week_start,'week_end',v_week_end,'is_weekend',v_is_weekend,'week_window',jsonb_build_object('start',v_win_start,'end',v_win_end,'elapsed_days',v_elapsed_all,'elapsed_weekdays',v_elapsed_wd,'total_days',v_total_all,'total_weekdays',v_total_wd),'filters',jsonb_build_object('filial_id',v_filial,'role',v_role,'user_id',p_user_id),'kpis',v_kpi,'rows',v_rows);
END;
$$;


CREATE OR REPLACE FUNCTION public.get_trainings_stats(p_start_date date DEFAULT NULL, p_end_date date DEFAULT NULL, p_user_id uuid DEFAULT NULL, p_filial_id uuid DEFAULT NULL, p_status text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  WITH filtered AS (SELECT t.status,t.hours,t.user_id FROM public.trainings t WHERE t.archived_at IS NULL AND (p_start_date IS NULL OR t.training_date>=p_start_date) AND (p_end_date IS NULL OR t.training_date<=p_end_date) AND (p_user_id IS NULL OR t.user_id=p_user_id) AND (p_filial_id IS NULL OR t.filial_id=p_filial_id) AND (p_status IS NULL OR t.status=p_status))
  SELECT jsonb_build_object('scheduled_count',COUNT(*),'done_count',COUNT(*) FILTER(WHERE status='realizado'),'pending_count',COUNT(*) FILTER(WHERE status='pendente'),'not_done_count',COUNT(*) FILTER(WHERE status='nao_realizado'),'scheduled_hours',COALESCE(SUM(hours),0),'done_hours',COALESCE(SUM(hours) FILTER(WHERE status='realizado'),0),'pending_hours',COALESCE(SUM(hours) FILTER(WHERE status='pendente'),0),'trained_users',COUNT(DISTINCT user_id) FILTER(WHERE status='realizado'),'execution_rate',CASE WHEN COUNT(*)=0 THEN 0 ELSE ROUND((COUNT(*) FILTER(WHERE status='realizado'))::numeric*100/COUNT(*),1) END) FROM filtered;
$$;


-- Arquivamento sem alterar status, datas, horas ou qualquer outro dado histórico.
-- Os gatilhos de snapshot/updated_at são suspensos só nesta transação para não regravar
-- user_name, filial_id, created_by nem updated_at dos registros históricos.
ALTER TABLE public.trainings DISABLE TRIGGER trg_trainings_enforce_snapshot;
ALTER TABLE public.training_catalog DISABLE TRIGGER trg_training_catalog_updated_at;
UPDATE public.trainings SET archived_at=now() WHERE archived_at IS NULL;
UPDATE public.training_catalog SET archived_at=now() WHERE archived_at IS NULL;
ALTER TABLE public.trainings ENABLE TRIGGER trg_trainings_enforce_snapshot;
ALTER TABLE public.training_catalog ENABLE TRIGGER trg_training_catalog_updated_at;


-- Grants: implementações privadas só via interfaces públicas autenticadas.
REVOKE ALL ON FUNCTION private.get_my_day_training_progress(uuid,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.get_my_day_summary() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.get_my_day_user_summary(uuid,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.get_my_day_team_summary(uuid,text,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.save_training_cycle(uuid,text,date,date,boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.save_training_assignment(uuid,jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.import_training_base(uuid,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_my_day_training_progress(uuid,uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.get_my_day_summary() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.get_my_day_user_summary(uuid,uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.get_my_day_team_summary(uuid,text,uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.save_training_cycle(uuid,text,date,date,boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.save_training_assignment(uuid,jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.import_training_base(uuid,text,jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_my_day_training_progress(p_user_id uuid DEFAULT NULL, p_filial_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$ SELECT private.get_my_day_training_progress(p_user_id, p_filial_id); $$;
CREATE OR REPLACE FUNCTION public.get_my_day_summary()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$ SELECT private.get_my_day_summary(); $$;
CREATE OR REPLACE FUNCTION public.get_my_day_user_summary(p_user_id uuid, p_filial_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$ SELECT private.get_my_day_user_summary(p_user_id, p_filial_id); $$;
CREATE OR REPLACE FUNCTION public.get_my_day_team_summary(p_filial_id uuid DEFAULT NULL, p_role text DEFAULT NULL, p_user_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$ SELECT private.get_my_day_team_summary(p_filial_id, p_role, p_user_id); $$;
CREATE OR REPLACE FUNCTION public.save_training_cycle(p_id uuid DEFAULT NULL, p_name text DEFAULT NULL, p_start_date date DEFAULT NULL, p_end_date date DEFAULT NULL, p_active boolean DEFAULT false)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path = public, pg_temp AS $$ SELECT private.save_training_cycle(p_id, p_name, p_start_date, p_end_date, p_active); $$;
CREATE OR REPLACE FUNCTION public.save_training_assignment(p_cycle_id uuid, p_row jsonb)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path = public, pg_temp AS $$ SELECT private.save_training_assignment(p_cycle_id, p_row); $$;
CREATE OR REPLACE FUNCTION public.import_training_base(p_cycle_id uuid, p_file_name text, p_rows jsonb)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = public, pg_temp AS $$ SELECT private.import_training_base(p_cycle_id, p_file_name, p_rows); $$;
REVOKE ALL ON FUNCTION public.get_my_day_training_progress(uuid,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_day_summary() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_day_user_summary(uuid,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_day_team_summary(uuid,text,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_training_cycle(uuid,text,date,date,boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_training_assignment(uuid,jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.import_training_base(uuid,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_day_training_progress(uuid,uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_day_summary() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_day_user_summary(uuid,uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_day_team_summary(uuid,text,uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_training_cycle(uuid,text,date,date,boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_training_assignment(uuid,jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.import_training_base(uuid,text,jsonb) TO authenticated, service_role;
