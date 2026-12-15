ALTER FUNCTION public.announcement_filial_ids(uuid[],text[]) SET SCHEMA private;
ALTER FUNCTION public.can_manage_announcement(uuid[],text[],boolean) SET SCHEMA private;
ALTER FUNCTION public.announcement_targets_me(uuid[],text[]) SET SCHEMA private;
ALTER FUNCTION public.get_announcement_divisionais() SET SCHEMA private;

CREATE OR REPLACE FUNCTION private.can_manage_announcement(p_filiais uuid[], p_divs text[], p_author_global boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND public.is_active_approved_user() AND (
    public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')
    OR (public.has_role(auth.uid(),'supervisor')
        AND NOT coalesce(p_author_global, true)
        AND cardinality(private.announcement_filial_ids(p_filiais,p_divs)) > 0
        AND private.announcement_filial_ids(p_filiais,p_divs) <@ public.get_user_filial_ids(auth.uid())));
$$;

CREATE OR REPLACE FUNCTION private.announcement_targets_me(p_filiais uuid[], p_divs text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND public.is_active_approved_user() AND (
    (cardinality(coalesce(p_filiais,'{}'::uuid[])) = 0 AND cardinality(coalesce(p_divs,'{}'::text[])) = 0)
    OR private.announcement_filial_ids(p_filiais,p_divs) && public.get_user_filial_ids(auth.uid()));
$$;

CREATE OR REPLACE FUNCTION public.get_announcement_divisionais()
RETURNS TABLE(divisional text) LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT divisional FROM private.get_announcement_divisionais();
$$;
REVOKE ALL ON FUNCTION public.get_announcement_divisionais() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_announcement_divisionais() TO authenticated;