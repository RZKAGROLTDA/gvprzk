-- Comunicados — PROPOSTA (não executada)
-- Bucket privado "announcements" é criado pela ferramenta de Storage (SQL em storage.buckets não é permitido),
-- com limite de 10MB e tipos: image/jpeg, image/png, image/webp, application/pdf.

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
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT announcements_period_valid CHECK (ends_on >= starts_on)
);
GRANT SELECT, INSERT, UPDATE ON public.announcements TO authenticated;
GRANT ALL ON public.announcements TO service_role;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

-- Filiais alcançadas pelo comunicado (vazio + vazio = todas). Divisional via projection_filial_divisional.
CREATE OR REPLACE FUNCTION public.announcement_filial_ids(p_filiais uuid[], p_divs text[])
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT ARRAY(
    SELECT unnest(coalesce(p_filiais,'{}'))
    UNION
    SELECT d.filial_id FROM public.projection_filial_divisional d
     WHERE d.incluida AND d.divisional = ANY(coalesce(p_divs,'{}')));
$$;

-- Gestão: usuário ativo/aprovado; global = admin ou gerente (regra existente de effective_filial_ids/equipment_park_scope);
-- caso contrário, gestão somente quando todo o público está dentro das filiais autorizadas (principal + adicionais ativas).
CREATE OR REPLACE FUNCTION public.can_manage_announcement(p_filiais uuid[], p_divs text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND public.is_active_approved_user() AND (
    public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')
    OR (public.has_role(auth.uid(),'supervisor')   -- supervisor: só filiais principal + adicionais ativas
        AND cardinality(public.announcement_filial_ids(p_filiais,p_divs)) > 0
        AND public.announcement_filial_ids(p_filiais,p_divs) <@ public.get_user_filial_ids(auth.uid())));
$$;

-- Leitura no mural: ativo, vigente e destinado ao usuário ativo/aprovado (filial principal + adicionais ativas).
CREATE OR REPLACE FUNCTION public.announcement_targets_me(p_filiais uuid[], p_divs text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND public.is_active_approved_user() AND (
    (cardinality(coalesce(p_filiais,'{}')) = 0 AND cardinality(coalesce(p_divs,'{}')) = 0)
    OR public.announcement_filial_ids(p_filiais,p_divs) && public.get_user_filial_ids(auth.uid()));
$$;

REVOKE ALL ON FUNCTION public.announcement_filial_ids(uuid[],text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_manage_announcement(uuid[],text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.announcement_targets_me(uuid[],text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.announcement_filial_ids(uuid[],text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_announcement(uuid[],text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.announcement_targets_me(uuid[],text[]) TO authenticated;

CREATE POLICY ann_select ON public.announcements FOR SELECT TO authenticated
USING (public.can_manage_announcement(target_filial_ids, target_divisionais)
   OR (active AND current_date BETWEEN starts_on AND ends_on
       AND public.announcement_targets_me(target_filial_ids, target_divisionais)));
CREATE POLICY ann_insert ON public.announcements FOR INSERT TO authenticated
WITH CHECK (public.can_manage_announcement(target_filial_ids, target_divisionais));
CREATE POLICY ann_update ON public.announcements FOR UPDATE TO authenticated
USING (public.can_manage_announcement(target_filial_ids, target_divisionais))
WITH CHECK (public.can_manage_announcement(target_filial_ids, target_divisionais));
-- Sem DELETE: desativar = active=false (histórico preservado).

CREATE TRIGGER announcements_updated_at BEFORE UPDATE ON public.announcements
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Arquivos: leitura somente se o comunicado que referencia o arquivo é visível ao usuário (RLS acima aplicada).
CREATE POLICY ann_files_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'announcements' AND EXISTS (
  SELECT 1 FROM public.announcements a
   WHERE a.image_path = storage.objects.name OR a.attachment_path = storage.objects.name));
-- Envio: somente quem pode gerenciar algum comunicado; o arquivo só fica legível após ser vinculado a um comunicado visível.
CREATE POLICY ann_files_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'announcements' AND public.is_active_approved_user() AND (
  public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager') OR public.has_role(auth.uid(),'supervisor')));

-- Lista de divisionais para o formulário.
CREATE OR REPLACE FUNCTION public.get_announcement_divisionais()
RETURNS TABLE(divisional text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT d.divisional FROM public.projection_filial_divisional d
   WHERE d.incluida AND d.divisional IS NOT NULL AND public.is_active_approved_user() ORDER BY 1;
$$;
REVOKE ALL ON FUNCTION public.get_announcement_divisionais() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_announcement_divisionais() TO authenticated;
