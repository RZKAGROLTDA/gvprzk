-- Oportunidades RAC: escopo de filiais/divisionais para os filtros (NÃO EXECUTADA - aguardando aprovação)
-- Somente leitura; não altera registros. Tele Vendas incluída (sem divisional = "Sem divisional").
CREATE SCHEMA IF NOT EXISTS private;

CREATE OR REPLACE FUNCTION private.rac_filial_scope()
RETURNS TABLE(filial_id uuid, filial_nome text, divisional text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE v_uid uuid := auth.uid(); v_global boolean; v_allowed uuid[];
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p
      WHERE p.user_id = v_uid AND p.approval_status = 'approved' AND p.employment_status = 'active') THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  -- Mesmo critério global de effective_filial_ids / notification_visible
  v_global := public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'manager');
  -- Mesma fonte multifilial (principal + vínculos ativos) usada por effective_filial_ids
  IF NOT v_global THEN
    v_allowed := COALESCE(public.get_user_filial_ids_internal(v_uid), '{}');
  END IF;
  RETURN QUERY
    SELECT f.id, f.nome::text, d.divisional::text
      FROM public.filiais f
      LEFT JOIN public.projection_filial_divisional d ON d.filial_id = f.id  -- PK em filial_id: no máximo 1 linha por filial
     WHERE v_global OR f.id = ANY (v_allowed)
     ORDER BY f.nome;
END $$;
REVOKE ALL ON FUNCTION private.rac_filial_scope() FROM public, anon, authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.rac_filial_scope() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_rac_filial_scope()
RETURNS TABLE(filial_id uuid, filial_nome text, divisional text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public', 'pg_temp'
AS $$ SELECT * FROM private.rac_filial_scope() $$;
REVOKE ALL ON FUNCTION public.get_rac_filial_scope() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_rac_filial_scope() TO authenticated;
