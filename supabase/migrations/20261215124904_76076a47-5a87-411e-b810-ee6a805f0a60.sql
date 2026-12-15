CREATE TABLE public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'geral'
    CHECK (category IN ('geral','campanha','direcionamento','processo')),
  image_path text,
  attachment_path text,
  link_url text,
  starts_on date NOT NULL DEFAULT current_date,
  ends_on date NOT NULL,
  target_divisionais text[] NOT NULL DEFAULT '{}',
  target_filial_ids uuid[] NOT NULL DEFAULT '{}',
  pinned boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_by uuid DEFAULT auth.uid(),
  author_global boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT announcements_period_valid CHECK (ends_on >= starts_on),
  CONSTRAINT announcements_image_own_folder CHECK (image_path IS NULL OR image_path LIKE id::text || '/%'),
  CONSTRAINT announcements_attachment_own_folder CHECK (attachment_path IS NULL OR attachment_path LIKE id::text || '/%')
);
CREATE INDEX announcements_period_idx ON public.announcements (ends_on, starts_on);
GRANT SELECT, INSERT, UPDATE ON public.announcements TO authenticated;
GRANT ALL ON public.announcements TO service_role;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.announcement_filial_ids(p_filiais uuid[], p_divs text[])
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT ARRAY(
    SELECT unnest(coalesce(p_filiais,'{}'::uuid[]))
    UNION
    SELECT d.filial_id FROM public.projection_filial_divisional d
     WHERE d.incluida AND d.divisional = ANY(coalesce(p_divs,'{}'::text[])));
$$;

-- Gestão: admin/gerente = global. Supervisor: somente comunicados não publicados por admin/gerente
-- e com todo o público dentro das suas filiais (principal + adicionais ativas, via get_user_filial_ids).
CREATE OR REPLACE FUNCTION public.can_manage_announcement(p_filiais uuid[], p_divs text[], p_author_global boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND public.is_active_approved_user() AND (
    public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')
    OR (public.has_role(auth.uid(),'supervisor')
        AND NOT coalesce(p_author_global, true)
        AND cardinality(public.announcement_filial_ids(p_filiais,p_divs)) > 0
        AND public.announcement_filial_ids(p_filiais,p_divs) <@ public.get_user_filial_ids(auth.uid())));
$$;

CREATE OR REPLACE FUNCTION public.announcement_targets_me(p_filiais uuid[], p_divs text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND public.is_active_approved_user() AND (
    (cardinality(coalesce(p_filiais,'{}'::uuid[])) = 0 AND cardinality(coalesce(p_divs,'{}'::text[])) = 0)
    OR public.announcement_filial_ids(p_filiais,p_divs) && public.get_user_filial_ids(auth.uid()));
$$;

REVOKE ALL ON FUNCTION public.announcement_filial_ids(uuid[],text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_manage_announcement(uuid[],text[],boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.announcement_targets_me(uuid[],text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.announcement_filial_ids(uuid[],text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_announcement(uuid[],text[],boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.announcement_targets_me(uuid[],text[]) TO authenticated;

-- Autoria definida pelo banco na criação e imutável depois.
CREATE OR REPLACE FUNCTION public.announcements_protect_authorship()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := auth.uid();
    NEW.author_global := coalesce(public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'), false);
    NEW.created_at := now();
  ELSE
    NEW.id := OLD.id;
    NEW.created_by := OLD.created_by;
    NEW.author_global := OLD.author_global;
    NEW.created_at := OLD.created_at;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER announcements_authorship BEFORE INSERT OR UPDATE ON public.announcements
FOR EACH ROW EXECUTE FUNCTION public.announcements_protect_authorship();
CREATE TRIGGER announcements_updated_at BEFORE UPDATE ON public.announcements
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE POLICY ann_select ON public.announcements FOR SELECT TO authenticated
USING (public.can_manage_announcement(target_filial_ids, target_divisionais, author_global)
   OR (active AND current_date BETWEEN starts_on AND ends_on
       AND public.announcement_targets_me(target_filial_ids, target_divisionais)));
CREATE POLICY ann_insert ON public.announcements FOR INSERT TO authenticated
WITH CHECK (public.can_manage_announcement(target_filial_ids, target_divisionais, author_global));
CREATE POLICY ann_update ON public.announcements FOR UPDATE TO authenticated
USING (public.can_manage_announcement(target_filial_ids, target_divisionais, author_global))
WITH CHECK (public.can_manage_announcement(target_filial_ids, target_divisionais, author_global));

-- Arquivos: caminho obrigatório {id do comunicado}/{arquivo}.
CREATE POLICY ann_files_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'announcements' AND EXISTS (
  SELECT 1 FROM public.announcements a
   WHERE a.id::text = (storage.foldername(storage.objects.name))[1]
     AND (a.image_path = storage.objects.name OR a.attachment_path = storage.objects.name)));
CREATE POLICY ann_files_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'announcements' AND EXISTS (
  SELECT 1 FROM public.announcements a
   WHERE a.id::text = (storage.foldername(storage.objects.name))[1]
     AND public.can_manage_announcement(a.target_filial_ids, a.target_divisionais, a.author_global)));

CREATE OR REPLACE FUNCTION public.get_announcement_divisionais()
RETURNS TABLE(divisional text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT d.divisional FROM public.projection_filial_divisional d
   WHERE d.incluida AND d.divisional IS NOT NULL AND public.is_active_approved_user() ORDER BY 1;
$$;
REVOKE ALL ON FUNCTION public.get_announcement_divisionais() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_announcement_divisionais() TO authenticated;