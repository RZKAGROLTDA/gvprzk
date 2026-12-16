-- 1) Exclusão lógica: registro de quando e por quem
ALTER TABLE public.announcements
  ADD COLUMN deleted_at timestamptz,
  ADD COLUMN deleted_by uuid;

-- 2) Exclusão física permanece bloqueada (não há política de DELETE; privilégio retirado explicitamente)
REVOKE DELETE, TRUNCATE ON public.announcements FROM anon, authenticated;

-- 3) Comunicado excluído some de todas as leituras e não pode mais ser alterado
ALTER POLICY ann_select ON public.announcements
  USING (deleted_at IS NULL AND (private.can_manage_announcement(target_filial_ids, target_divisionais, author_global) OR (active AND ((CURRENT_DATE >= starts_on) AND (CURRENT_DATE <= ends_on)) AND private.announcement_targets_me(target_filial_ids, target_divisionais))));

ALTER POLICY ann_update ON public.announcements
  USING (deleted_at IS NULL AND private.can_manage_announcement(target_filial_ids, target_divisionais, author_global))
  WITH CHECK (deleted_at IS NULL AND private.can_manage_announcement(target_filial_ids, target_divisionais, author_global));

ALTER POLICY ann_insert ON public.announcements
  WITH CHECK (deleted_at IS NULL AND private.can_manage_announcement(target_filial_ids, target_divisionais, author_global));

-- 4) Arquivos do bucket announcements: leitura e envio somente para comunicado não excluído
ALTER POLICY ann_files_read ON storage.objects
  USING ((bucket_id = 'announcements'::text) AND ((SELECT auth.uid() AS uid) IS NOT NULL) AND public.is_active_approved_user() AND (EXISTS ( SELECT 1
     FROM public.announcements a
    WHERE (((a.id)::text = (storage.foldername(objects.name))[1]) AND a.deleted_at IS NULL AND ((a.image_path = objects.name) OR (a.attachment_path = objects.name)) AND (private.can_manage_announcement(a.target_filial_ids, a.target_divisionais, a.author_global) OR (a.active AND ((CURRENT_DATE >= a.starts_on) AND (CURRENT_DATE <= a.ends_on)) AND private.announcement_targets_me(a.target_filial_ids, a.target_divisionais)))))));

ALTER POLICY ann_files_insert ON storage.objects
  WITH CHECK ((bucket_id = 'announcements'::text) AND (EXISTS ( SELECT 1
     FROM public.announcements a
    WHERE (((a.id)::text = (storage.foldername(objects.name))[1]) AND a.deleted_at IS NULL AND private.can_manage_announcement(a.target_filial_ids, a.target_divisionais, a.author_global)))));

-- 5) deleted_at/deleted_by não aceitam manipulação direta de nenhum usuário do app (inclusive administradores).
--    Só mudam quando a alteração roda como o dono da tabela, isto é, dentro de private.delete_announcement
--    (SECURITY DEFINER) ou em recuperação administrativa direta no banco.
CREATE OR REPLACE FUNCTION public.announcements_protect_authorship()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := auth.uid();
    NEW.author_global := coalesce(public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'), false);
    NEW.created_at := now();
    NEW.deleted_at := NULL;
    NEW.deleted_by := NULL;
  ELSE
    NEW.id := OLD.id;
    NEW.created_by := OLD.created_by;
    NEW.author_global := OLD.author_global;
    NEW.created_at := OLD.created_at;
    IF (NEW.deleted_at IS DISTINCT FROM OLD.deleted_at OR NEW.deleted_by IS DISTINCT FROM OLD.deleted_by)
       AND current_user <> (SELECT pg_get_userbyid(c.relowner) FROM pg_class c WHERE c.oid = TG_RELID) THEN
      RAISE EXCEPTION 'A exclusão de comunicados só pode ser feita pela função delete_announcement.' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

-- 6) Única porta de exclusão: somente Administrador ativo e aprovado
CREATE OR REPLACE FUNCTION private.delete_announcement(p_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL
     OR NOT coalesce(public.is_active_approved_user() AND public.has_role(auth.uid(),'admin'), false) THEN
    RAISE EXCEPTION 'Somente administradores podem excluir comunicados.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.announcements
     SET deleted_at = now(), deleted_by = auth.uid()
   WHERE id = p_id AND deleted_at IS NULL;
  RETURN FOUND;
END;
$function$;

REVOKE ALL ON FUNCTION private.delete_announcement(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.delete_announcement(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.delete_announcement(p_id uuid)
 RETURNS boolean
 LANGUAGE sql
 SET search_path TO 'public'
AS $function$
  SELECT private.delete_announcement(p_id);
$function$;

REVOKE ALL ON FUNCTION public.delete_announcement(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_announcement(uuid) TO authenticated, service_role;