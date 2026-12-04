-- Consulta protegida de colaboradores para os filtros operacionais.
-- Não altera profiles, cargos, vínculos ou políticas de RLS.

CREATE SCHEMA IF NOT EXISTS private;

CREATE OR REPLACE FUNCTION private.get_filtered_consultants(p_filial_id uuid DEFAULT NULL::uuid)
RETURNS TABLE(user_id uuid, name text, filial_id uuid, role text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_is_global boolean;
  v_is_supervisor boolean;
  v_scope uuid[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: usuário não autenticado' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.user_id = v_uid
      AND p.approval_status = 'approved'
      AND p.employment_status = 'active'
  ) THEN
    RAISE EXCEPTION 'Acesso negado: usuário inativo ou não aprovado' USING ERRCODE = '42501';
  END IF;

  v_is_global := public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'manager');
  v_is_supervisor := public.has_role(v_uid, 'supervisor');
  v_scope := public.effective_filial_ids(p_filial_id);

  RETURN QUERY
  SELECT p.user_id, p.name, p.filial_id, p.role::text
  FROM public.profiles p
  WHERE p.approval_status = 'approved'
    AND p.employment_status = 'active'
    AND (
      (v_is_global AND (cardinality(v_scope) = 0 OR p.filial_id = ANY(v_scope)))
      OR (v_is_supervisor AND p.filial_id = ANY(v_scope))
      OR (NOT v_is_global AND NOT v_is_supervisor AND p.user_id = v_uid AND p.filial_id = ANY(v_scope))
    )
  ORDER BY p.name, p.user_id;
END;
$function$;

REVOKE ALL ON FUNCTION private.get_filtered_consultants(uuid) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.get_filtered_consultants(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_filtered_consultants(p_filial_id uuid DEFAULT NULL::uuid)
RETURNS TABLE(user_id uuid, name text, filial_id uuid, role text)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $function$
  SELECT * FROM private.get_filtered_consultants(p_filial_id);
$function$;

REVOKE ALL ON FUNCTION public.get_filtered_consultants(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_filtered_consultants(uuid) TO authenticated, service_role;
