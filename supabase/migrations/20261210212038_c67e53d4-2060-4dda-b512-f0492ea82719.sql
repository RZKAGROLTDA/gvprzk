ALTER TABLE public.rac_opportunities
  ADD COLUMN IF NOT EXISTS origin_filial_id uuid REFERENCES public.filiais(id);

UPDATE public.rac_opportunities
SET origin_filial_id = filial_id
WHERE origin_filial_id IS NULL;

CREATE INDEX IF NOT EXISTS rac_opportunities_origin_filial_idx
  ON public.rac_opportunities(origin_filial_id);

CREATE OR REPLACE FUNCTION private.rac_preserve_origin_filial()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.origin_filial_id := COALESCE(NEW.origin_filial_id, NEW.filial_id);
  ELSE
    NEW.origin_filial_id := COALESCE(OLD.origin_filial_id, OLD.filial_id);
  END IF;
  RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS rac_preserve_origin_filial ON public.rac_opportunities;
CREATE TRIGGER rac_preserve_origin_filial
BEFORE INSERT OR UPDATE ON public.rac_opportunities
FOR EACH ROW EXECUTE FUNCTION private.rac_preserve_origin_filial();

CREATE OR REPLACE FUNCTION private.rac_transfer_scope()
RETURNS TABLE(filial_id uuid, filial_nome text, divisional text)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT private.rac_is_manager() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT f.id, f.nome::text, d.divisional::text
    FROM public.filiais f
    LEFT JOIN public.projection_filial_divisional d ON d.filial_id = f.id
    ORDER BY f.nome;
END
$function$;

CREATE OR REPLACE FUNCTION public.get_rac_transfer_scope()
RETURNS TABLE(filial_id uuid, filial_nome text, divisional text)
LANGUAGE sql
STABLE SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT filial_id, filial_nome, divisional FROM private.rac_transfer_scope()
$function$;

CREATE OR REPLACE FUNCTION private.rac_transfer_responsibles(p_filial uuid)
RETURNS TABLE(user_id uuid, name text)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT private.rac_is_manager() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  IF p_filial IS NULL OR NOT EXISTS (SELECT 1 FROM public.filiais f WHERE f.id = p_filial) THEN
    RAISE EXCEPTION 'Filial de destino inválida' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    SELECT u, p.name
    FROM unnest(private.rac_users_of_filial(p_filial)) u
    JOIN public.profiles p ON p.user_id = u
    ORDER BY p.name;
END
$function$;

CREATE OR REPLACE FUNCTION public.get_rac_transfer_responsibles(p_filial uuid)
RETURNS TABLE(user_id uuid, name text)
LANGUAGE sql
STABLE SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT user_id, name FROM private.rac_transfer_responsibles(p_filial)
$function$;

CREATE OR REPLACE FUNCTION private.rac_transfer(p_ids uuid[], p_filial uuid, p_user uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  i uuid;
  o record;
  v_target uuid;
  n integer := 0;
BEGIN
  IF NOT private.rac_is_manager() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  IF p_filial IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.filiais f WHERE f.id = p_filial) THEN
    RAISE EXCEPTION 'Filial de destino inválida' USING ERRCODE = '22023';
  END IF;

  FOREACH i IN ARRAY COALESCE(p_ids, '{}') LOOP
    SELECT ro.id, ro.filial_id, ro.responsible_user_id
    INTO o
    FROM public.rac_opportunities ro
    WHERE ro.id = i
    FOR UPDATE;

    IF o.id IS NULL OR NOT private.rac_visible(o.filial_id) THEN
      RAISE EXCEPTION 'Oportunidade fora do escopo' USING ERRCODE = '42501';
    END IF;

    v_target := COALESCE(p_filial, o.filial_id);
    IF p_user IS NOT NULL AND (v_target IS NULL OR NOT (p_user = ANY(private.rac_users_of_filial(v_target)))) THEN
      RAISE EXCEPTION 'Responsável não é RAC ativo da filial de destino' USING ERRCODE = '22023';
    END IF;

    IF o.filial_id IS DISTINCT FROM v_target OR o.responsible_user_id IS DISTINCT FROM p_user THEN
      UPDATE public.rac_opportunities
      SET filial_id = v_target,
          responsible_user_id = p_user,
          updated_at = now()
      WHERE id = i;

      INSERT INTO public.rac_opportunity_events (rac_opportunity_id, event_type, note, created_by)
      VALUES (
        i,
        'transferencia',
        jsonb_build_object(
          'filial_anterior', o.filial_id,
          'filial_destino', v_target,
          'responsavel_anterior', o.responsible_user_id,
          'responsavel_destino', p_user
        )::text,
        auth.uid()
      );
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END
$function$;

CREATE OR REPLACE FUNCTION public.rac_transfer(p_ids uuid[], p_filial uuid DEFAULT NULL, p_user uuid DEFAULT NULL)
RETURNS integer
LANGUAGE sql
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT private.rac_transfer(p_ids, p_filial, p_user)
$function$;

REVOKE ALL ON FUNCTION public.get_rac_transfer_scope() FROM public, anon;
REVOKE ALL ON FUNCTION public.get_rac_transfer_responsibles(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.rac_transfer(uuid[],uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_rac_transfer_scope() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_rac_transfer_responsibles(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rac_transfer(uuid[],uuid,uuid) TO authenticated, service_role;