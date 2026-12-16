import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import {
  ANNOUNCEMENT_COLUMNS,
  ANNOUNCEMENTS_BUCKET,
  announcementFilePath,
  type Announcement,
  type AnnouncementForm,
} from '@/lib/announcements';

const KEY = 'announcements';

/** Lista o que o servidor autoriza: vigentes destinados ao usuário e, para quem gerencia, também o histórico. */
export const useAnnouncements = () => {
  const { user } = useAuth();
  return useQuery({
    queryKey: [KEY, user?.id ?? null],
    enabled: !!user?.id,
    queryFn: async () => {
      const rows: Announcement[] = [];
      let cursor: string | null = null;
      do {
        let request = supabase.from('announcements').select(ANNOUNCEMENT_COLUMNS).order('id').limit(500);
        if (cursor) request = request.gt('id', cursor);
        const { data, error } = await request;
        if (error) throw error;
        const page = (data ?? []) as unknown as Announcement[];
        rows.push(...page);
        cursor = page.length === 500 ? page[page.length - 1].id : null;
      } while (cursor);
      return rows;
    },
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
};

export const useAnnouncementDivisionais = (enabled: boolean) =>
  useQuery({
    queryKey: [KEY, 'divisionais'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_announcement_divisionais');
      if (error) throw error;
      return ((data ?? []) as { divisional: string }[]).map((d) => d.divisional);
    },
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

/** Endereço temporário do arquivo privado; o servidor só libera se o comunicado é visível ao usuário. */
export const useAnnouncementFileUrl = (path: string | null | undefined) => {
  const { user } = useAuth();
  return useQuery({
    queryKey: [KEY, 'file', user?.id ?? null, path ?? null],
    enabled: !!path && !!user,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(ANNOUNCEMENTS_BUCKET).createSignedUrl(path as string, 3600);
      if (error) throw error;
      return data.signedUrl;
    },
    staleTime: 30 * 60 * 1000,
    gcTime: 45 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
};

async function uploadFile(announcementId: string, file: File): Promise<string> {
  const path = announcementFilePath(announcementId, file.type, crypto.randomUUID());
  const { error } = await supabase.storage
    .from(ANNOUNCEMENTS_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}

export interface SaveAnnouncementInput {
  id?: string;
  form: AnnouncementForm;
  image?: File | null;
  attachment?: File | null;
}

export const useSaveAnnouncement = () => {
  const qc = useQueryClient();
  const createdId = useRef<string | null>(null);
  return useMutation({
    mutationFn: async ({ id, form, image, attachment }: SaveAnnouncementInput) => {
      const fields = {
        title: form.title.trim(),
        description: form.description.trim(),
        category: form.category,
        starts_on: form.starts_on,
        ends_on: form.ends_on,
        link_url: form.link_url.trim() || null,
        target_divisionais: form.target_divisionais,
        target_filial_ids: form.target_filial_ids,
        pinned: form.pinned,
      };
      let announcementId = id ?? createdId.current;
      if (announcementId) {
        const { data, error } = await supabase.from('announcements').update(fields).eq('id', announcementId).select('id');
        if (error) throw error;
        if (!data?.length) throw new Error('Você não tem permissão para editar este comunicado.');
      } else {
        const { data, error } = await supabase.from('announcements').insert(fields).select('id').single();
        if (error) throw error;
        announcementId = data.id;
        createdId.current = data.id;
      }
      // Arquivos só depois que o comunicado existe: o caminho fica preso à pasta dele.
      const paths: { image_path?: string; attachment_path?: string } = {};
      if (image) paths.image_path = await uploadFile(announcementId as string, image);
      if (attachment) paths.attachment_path = await uploadFile(announcementId as string, attachment);
      if (Object.keys(paths).length > 0) {
        const { error } = await supabase.from('announcements').update(paths).eq('id', announcementId as string);
        if (error) throw error;
      }
      return announcementId as string;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: [KEY] }),
  });
};

export const useSetAnnouncementActive = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const { data, error } = await supabase.from('announcements').update({ active }).eq('id', id).select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('Você não tem permissão para alterar este comunicado.');
    },
    onSettled: () => qc.invalidateQueries({ queryKey: [KEY] }),
  });
};

/** Exclusão lógica, somente administrador: o servidor confere o perfil e esconde o comunicado de todos. */
export const useDeleteAnnouncement = () => {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc('delete_announcement', { p_id: id });
      if (error) throw new Error(error.code === '42501' ? 'Somente administradores podem excluir comunicados.' : error.message);
      if (!data) throw new Error('Comunicado não encontrado ou já excluído.');
      qc.setQueryData<Announcement[]>([KEY, user?.id ?? null], (rows) => rows?.filter((a) => a.id !== id));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: [KEY] }),
  });
};
