ALTER TABLE public.rac_opportunities
  ADD COLUMN IF NOT EXISTS origin_client_code text,
  ADD COLUMN IF NOT EXISTS origin_client_name text,
  ADD COLUMN IF NOT EXISTS client_status text NOT NULL DEFAULT 'nao_identificado';

CREATE INDEX IF NOT EXISTS clients_master_rac_code_idx ON public.clients_master ((ltrim(private.rac_norm(client_code),'0'))) WHERE active;
CREATE INDEX IF NOT EXISTS client_equipment_rac_serial_idx ON public.client_equipment ((upper(trim(serial_chassis))));

CREATE OR REPLACE FUNCTION private.rac_code(p text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp'
AS $$ SELECT NULLIF(ltrim(private.rac_norm(p),'0'),'') $$;

CREATE OR REPLACE FUNCTION private.rac_official_client(p_origin text, p_code text, p_serial text, p_equipment_id uuid,
  OUT code text, OUT name text, OUT status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v_cands text[]; v_n int;
BEGIN
  IF p_origin = 'pop' THEN
    SELECT array_agg(DISTINCT private.rac_code(ce.client_code)) INTO v_cands
      FROM public.client_equipment ce
     WHERE (p_equipment_id IS NOT NULL AND ce.id = p_equipment_id)
        OR (NULLIF(trim(p_serial),'') IS NOT NULL AND upper(trim(ce.serial_chassis)) = upper(trim(p_serial)));
    v_cands := array_remove(v_cands, NULL);
    IF COALESCE(cardinality(v_cands),0) > 1 THEN status := 'varios'; RETURN; END IF;
    IF COALESCE(cardinality(v_cands),0) = 1 THEN
      SELECT cm.client_code, cm.client_name INTO code, name FROM public.clients_master cm
       WHERE cm.active AND ltrim(private.rac_norm(cm.client_code),'0') = v_cands[1] ORDER BY cm.client_code LIMIT 1;
    END IF;
    status := CASE WHEN code IS NULL THEN 'nao_identificado' ELSE 'identificado' END;
  ELSE
    SELECT cm.client_code, cm.client_name INTO code, name FROM public.clients_master cm
     WHERE cm.active AND ltrim(private.rac_norm(cm.client_code),'0') = private.rac_code(p_code) ORDER BY cm.client_code LIMIT 1;
    IF code IS NULL THEN status := 'nao_identificado';
    ELSIF EXISTS (SELECT 1 FROM public.client_equipment ce
                   WHERE NULLIF(trim(p_serial),'') IS NOT NULL AND upper(trim(ce.serial_chassis)) = upper(trim(p_serial))
                     AND private.rac_code(ce.client_code) IS DISTINCT FROM private.rac_code(code)) THEN status := 'divergente';
    ELSE status := 'identificado'; END IF;
  END IF;
END $$;
REVOKE ALL ON FUNCTION private.rac_official_client(text,text,text,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.rac_trg_official_client() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE r record;
BEGIN
  NEW.origin_client_code := COALESCE(NEW.origin_client_code, NEW.client_code);
  NEW.origin_client_name := COALESCE(NEW.origin_client_name, NEW.client_name);
  IF NEW.is_test THEN NEW.client_status := 'identificado'; RETURN NEW; END IF;
  SELECT * INTO r FROM private.rac_official_client(NEW.origin, NEW.origin_client_code, NEW.machine_serial, NEW.equipment_id);
  NEW.client_status := r.status;
  IF r.code IS NOT NULL THEN
    NEW.client_code := r.code; NEW.client_name := r.name; NEW.client_key := 'cod:'||private.rac_code(r.code);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS rac_official_client ON public.rac_opportunities;
CREATE TRIGGER rac_official_client BEFORE INSERT ON public.rac_opportunities FOR EACH ROW EXECUTE FUNCTION private.rac_trg_official_client();

UPDATE public.rac_opportunities SET origin_client_code = client_code, origin_client_name = client_name WHERE origin_client_name IS NULL;
CREATE TEMP TABLE rac_m ON COMMIT DROP AS
  SELECT DISTINCT ON (k) k, client_code, client_name FROM (
    SELECT ltrim(private.rac_norm(client_code),'0') k, client_code, client_name FROM public.clients_master WHERE active) s
  WHERE k <> '' ORDER BY k, client_code;
CREATE TEMP TABLE rac_ce ON COMMIT DROP AS
  SELECT id, upper(trim(serial_chassis)) s, NULLIF(ltrim(private.rac_norm(client_code),'0'),'') k FROM public.client_equipment;
CREATE TEMP TABLE rac_r ON COMMIT DROP AS
  WITH o AS (SELECT id, origin, origin_client_code, upper(trim(machine_serial)) s, equipment_id FROM public.rac_opportunities WHERE NOT is_test),
  pc AS (SELECT o.id, array_remove(array_agg(DISTINCT ce.k), NULL) c FROM o LEFT JOIN rac_ce ce
           ON (o.equipment_id IS NOT NULL AND ce.id = o.equipment_id) OR (o.s <> '' AND ce.s = o.s)
          WHERE o.origin = 'pop' GROUP BY o.id),
  pop AS (SELECT pc.id, m.client_code code, m.client_name name,
                 CASE WHEN cardinality(pc.c) > 1 THEN 'varios' WHEN m.k IS NULL THEN 'nao_identificado' ELSE 'identificado' END status
            FROM pc LEFT JOIN rac_m m ON cardinality(pc.c) = 1 AND m.k = pc.c[1]),
  chk AS (SELECT o.id, m.client_code code, m.client_name name,
                 CASE WHEN m.k IS NULL THEN 'nao_identificado'
                      WHEN EXISTS (SELECT 1 FROM rac_ce ce WHERE o.s <> '' AND ce.s = o.s AND ce.k IS DISTINCT FROM m.k) THEN 'divergente'
                      ELSE 'identificado' END status
            FROM o LEFT JOIN rac_m m ON m.k = NULLIF(ltrim(private.rac_norm(o.origin_client_code),'0'),'')
           WHERE o.origin = 'checklist')
  SELECT * FROM pop UNION ALL SELECT * FROM chk;
UPDATE public.rac_opportunities o SET client_status = r.status,
       client_code = COALESCE(r.code, o.client_code), client_name = COALESCE(r.name, o.client_name),
       client_key = CASE WHEN r.code IS NOT NULL THEN 'cod:'||private.rac_code(r.code) ELSE o.client_key END
  FROM rac_r r WHERE r.id = o.id;
UPDATE public.rac_opportunities SET client_status = 'identificado' WHERE is_test;

-- Bloqueio no banco: sem vínculo antes da regularização
CREATE OR REPLACE FUNCTION private.rac_trg_block_unresolved() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
  IF NEW.event_type IN ('ligacao','visita','agendamento','negocio') AND EXISTS (
     SELECT 1 FROM public.rac_opportunities o WHERE o.id = NEW.rac_opportunity_id AND o.client_status IN ('varios','nao_identificado')) THEN
    RAISE EXCEPTION 'Oportunidade sem cliente oficial identificado: regularize o cadastro na aba Gestão antes de vincular atividades' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS rac_block_unresolved ON public.rac_opportunity_events;
CREATE TRIGGER rac_block_unresolved BEFORE INSERT ON public.rac_opportunity_events FOR EACH ROW EXECUTE FUNCTION private.rac_trg_block_unresolved();

CREATE OR REPLACE FUNCTION private.rac_same_client(p_code_a text, p_name_a text, p_code_b text, p_name_b text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$ SELECT private.rac_code(p_code_a) IS NOT NULL AND private.rac_code(p_code_a) = private.rac_code(p_code_b) $$;

CREATE OR REPLACE FUNCTION private.rac_set_client(p_ids uuid[], p_client_code text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v_code text; v_name text; i uuid; o record; n int := 0;
BEGIN
  IF NOT private.rac_is_manager() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
  SELECT cm.client_code, cm.client_name INTO v_code, v_name FROM public.clients_master cm
   WHERE cm.active AND ltrim(private.rac_norm(cm.client_code),'0') = private.rac_code(p_client_code) ORDER BY cm.client_code LIMIT 1;
  IF v_code IS NULL THEN RAISE EXCEPTION 'Código % não existe no cadastro oficial de clientes', COALESCE(p_client_code,'-') USING ERRCODE='22023'; END IF;
  FOREACH i IN ARRAY COALESCE(p_ids,'{}') LOOP
    SELECT ro.id, ro.filial_id, ro.client_code, ro.is_test, ro.client_status, ro.crm_opportunity_id INTO o FROM public.rac_opportunities ro WHERE ro.id = i FOR UPDATE;
    IF o.id IS NULL OR NOT private.rac_visible(o.filial_id) THEN RAISE EXCEPTION 'Oportunidade fora das filiais autorizadas para este usuário' USING ERRCODE='42501'; END IF;
    IF o.is_test OR o.client_status NOT IN ('varios','nao_identificado') THEN
      RAISE EXCEPTION 'Somente oportunidades sem identificação segura podem ser regularizadas' USING ERRCODE='22023'; END IF;
    IF o.crm_opportunity_id IS NOT NULL OR EXISTS (SELECT 1 FROM public.rac_opportunity_events e WHERE e.rac_opportunity_id = i AND e.event_type IN ('ligacao','visita','agendamento','negocio')) THEN
      RAISE EXCEPTION 'Oportunidade já vinculada a atividade ou negociação não pode ser regularizada' USING ERRCODE='22023'; END IF;
    UPDATE public.rac_opportunities SET client_code = v_code, client_name = v_name, client_key = 'cod:'||private.rac_code(v_code), client_status = 'regularizado' WHERE id = i;
    INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, note, created_by)
    VALUES (i, 'cliente_regularizado', COALESCE(o.client_code,'-')||' -> '||v_code, auth.uid());
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION private.rac_set_client(uuid[],text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.rac_set_client(uuid[],text) TO authenticated;
CREATE OR REPLACE FUNCTION public.rac_set_client(p_ids uuid[], p_client_code text) RETURNS integer
LANGUAGE sql SECURITY INVOKER SET search_path TO 'public','pg_temp' AS $$ SELECT private.rac_set_client(p_ids, p_client_code) $$;
REVOKE ALL ON FUNCTION public.rac_set_client(uuid[],text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rac_set_client(uuid[],text) TO authenticated;

DROP FUNCTION public.get_rac_portfolio(uuid[],text[],uuid,text,text,text,text,boolean,uuid,integer);
CREATE FUNCTION public.get_rac_portfolio(p_filial_ids uuid[] DEFAULT NULL, p_divisionals text[] DEFAULT NULL, p_responsible uuid DEFAULT NULL, p_origin text DEFAULT NULL, p_stage text DEFAULT NULL, p_revisit text DEFAULT NULL, p_search text DEFAULT NULL, p_test boolean DEFAULT false, p_after_id uuid DEFAULT NULL, p_limit integer DEFAULT 1000)
 RETURNS TABLE(id uuid, origin text, filial_id uuid, client_code text, client_key text, client_name text, machine_serial text, machine_model text, machine_key text, need text, family text, technical_status text, stage text, revisited_at date, crm_opportunity_id uuid, business_status text, business_total numeric, business_sold numeric, business_open_balance numeric, loss_reason text, responsible_user_id uuid, source_task_id uuid, created_at timestamptz, origin_client_code text, origin_client_name text, client_status text)
 LANGUAGE sql STABLE SET search_path TO 'public','pg_temp'
AS $$
  WITH l AS (
    SELECT * FROM private.rac_list(p_filial_ids, p_divisionals, p_responsible, p_origin, p_stage, p_revisit, p_search, p_test) x
     WHERE p_after_id IS NULL OR x.id > p_after_id
     ORDER BY x.id LIMIT LEAST(GREATEST(COALESCE(p_limit,1000),1),1000))
  SELECT l.id, l.origin, l.filial_id, l.client_code, l.client_key, l.client_name, l.machine_serial, l.machine_model, l.machine_key,
         l.need, l.family, l.technical_status, l.stage, l.revisited_at, l.crm_opportunity_id,
         b.status, b.total, b.sold, b.open_balance,
         l.loss_reason, l.responsible_user_id, l.source_task_id, l.created_at, l.origin_client_code, l.origin_client_name, l.client_status
    FROM l LEFT JOIN private.rac_business_values((SELECT array_agg(DISTINCT l2.crm_opportunity_id) FROM l l2)) b ON b.id = l.crm_opportunity_id
   ORDER BY l.id $$;
REVOKE ALL ON FUNCTION public.get_rac_portfolio(uuid[],text[],uuid,text,text,text,text,boolean,uuid,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_rac_portfolio(uuid[],text[],uuid,text,text,text,text,boolean,uuid,integer) TO authenticated;