// Comunicados e Destaques da Semana — regras de apresentação e validação do formulário.
// A autorização real é sempre do servidor (RLS da tabela announcements e do bucket privado).

export type AnnouncementCategory = 'geral' | 'campanha' | 'direcionamento' | 'processo';

export interface Announcement {
  id: string;
  title: string;
  description: string;
  category: AnnouncementCategory;
  image_path: string | null;
  attachment_path: string | null;
  link_url: string | null;
  starts_on: string;
  ends_on: string;
  target_divisionais: string[];
  target_filial_ids: string[];
  pinned: boolean;
  active: boolean;
  author_global: boolean;
  created_by: string | null;
  created_at: string;
}

export const ANNOUNCEMENT_COLUMNS =
  'id, title, description, category, image_path, attachment_path, link_url, starts_on, ends_on, target_divisionais, target_filial_ids, pinned, active, author_global, created_by, created_at';

export const ANNOUNCEMENTS_BUCKET = 'announcements';
export const ANNOUNCEMENT_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const ANNOUNCEMENT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const ANNOUNCEMENT_PANEL_LIMIT = 3;

export const CATEGORY_LABELS: Record<AnnouncementCategory, string> = {
  geral: 'Comunicado Geral',
  campanha: 'Campanha Comercial',
  direcionamento: 'Direcionamento da Semana',
  processo: 'Atualização de Processo',
};

export type AnnouncementStatus = 'vigente' | 'agendado' | 'vencido' | 'inativo';

export const STATUS_LABELS: Record<AnnouncementStatus, string> = {
  vigente: 'Vigente',
  agendado: 'Agendado',
  vencido: 'Vencido',
  inativo: 'Desativado',
};

/** `today` no formato local YYYY-MM-DD (datas comparadas como texto, sem fuso). */
export function announcementStatus(a: Pick<Announcement, 'active' | 'starts_on' | 'ends_on'>, today: string): AnnouncementStatus {
  if (!a.active) return 'inativo';
  if (today < a.starts_on) return 'agendado';
  if (today > a.ends_on) return 'vencido';
  return 'vigente';
}

/**
 * Do mais recente para o mais antigo pela data original de publicação (`created_at`, que o servidor
 * não deixa alterar). Editar o comunicado ou mudar a vigência não muda a posição.
 */
export function sortByPublication<T extends Pick<Announcement, 'id' | 'created_at'>>(list: T[]): T[] {
  const time = (a: T) => Date.parse(a.created_at) || 0;
  return [...list].sort((a, b) => time(b) - time(a) || b.id.localeCompare(a.id));
}

/** Mural: fixados primeiro; dentro de cada grupo, do mais recente para o mais antigo. */
export function sortAnnouncements<T extends Pick<Announcement, 'id' | 'pinned' | 'created_at'>>(list: T[]): T[] {
  return sortByPublication(list).sort((a, b) => Number(b.pinned) - Number(a.pinned));
}

/** Mural: somente ativos e vigentes, já ordenados. */
export function muralAnnouncements<T extends Announcement>(list: T[], today: string): T[] {
  return sortAnnouncements(list.filter((a) => announcementStatus(a, today) === 'vigente'));
}

export interface AnnouncementManager {
  isGlobal: boolean; // administrador ou gerente
  isSupervisor: boolean;
}

export function canManageAnnouncements(m: AnnouncementManager): boolean {
  return m.isGlobal || m.isSupervisor;
}

/** Supervisor não edita nem desativa comunicado publicado por administrador ou gerente. */
/** Excluir é exclusivo do administrador; o servidor repete a regra em delete_announcement. */
export function canDeleteAnnouncement(m: { isAdmin: boolean }): boolean {
  return m.isAdmin;
}

export function canEditAnnouncement(a: Pick<Announcement, 'author_global'>, m: AnnouncementManager): boolean {
  return m.isGlobal || (m.isSupervisor && !a.author_global);
}

export interface AnnouncementForm {
  title: string;
  description: string;
  category: AnnouncementCategory;
  starts_on: string;
  ends_on: string;
  link_url: string;
  target_divisionais: string[];
  target_filial_ids: string[];
  pinned: boolean;
}

export function validateAnnouncement(
  f: AnnouncementForm,
  m: AnnouncementManager & { allowedFilialIds: string[] },
): string | null {
  if (!f.title.trim()) return 'Informe o título.';
  if (!f.starts_on || !f.ends_on) return 'Informe as datas de início e término.';
  if (f.ends_on < f.starts_on) return 'A data de término não pode ser anterior à data de início.';
  if (f.link_url.trim() && !/^https?:\/\/\S+$/i.test(f.link_url.trim())) return 'O link deve começar com http:// ou https://.';
  if (!m.isGlobal) {
    if (f.target_divisionais.length > 0) return 'Supervisores devem escolher filiais, não divisionais.';
    if (f.target_filial_ids.length === 0) return 'Escolha pelo menos uma das suas filiais.';
    if (f.target_filial_ids.some((id) => !m.allowedFilialIds.includes(id))) return 'Escolha somente filiais da sua abrangência.';
  }
  return null;
}

export function validateAnnouncementFile(file: { type: string; size: number }, kind: 'image' | 'pdf'): string | null {
  if (file.size > ANNOUNCEMENT_MAX_FILE_BYTES) return 'O arquivo deve ter no máximo 10 MB.';
  if (kind === 'image' && !ANNOUNCEMENT_IMAGE_TYPES.includes(file.type)) return 'A imagem deve ser JPG, PNG ou WEBP.';
  if (kind === 'pdf' && file.type !== 'application/pdf') return 'O anexo deve ser um PDF.';
  return null;
}

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

/** Cada arquivo fica na pasta do próprio comunicado: `{id}/{nome único}.{ext}`. Nome novo a cada envio (substituição). */
export function announcementFilePath(announcementId: string, mimeType: string, unique: string): string {
  return `${announcementId}/${unique}.${EXT[mimeType] ?? 'bin'}`;
}

export function audienceLabel(
  a: Pick<Announcement, 'target_divisionais' | 'target_filial_ids'>,
  filialNames: Record<string, string>,
): string {
  if (a.target_divisionais.length === 0 && a.target_filial_ids.length === 0) return 'Todos';
  const parts = [
    ...a.target_divisionais.map((d) => `Divisional ${d}`),
    ...a.target_filial_ids.map((id) => filialNames[id] ?? 'Filial'),
  ];
  return parts.join(', ');
}

/** Ordem das seções do mural e do resumo compartilhado. */
export const CATEGORY_ORDER: AnnouncementCategory[] = ['campanha', 'direcionamento', 'processo', 'geral'];

/** Agrupa por categoria na ordem do mural, preservando a ordem recebida e omitindo categorias vazias. */
export function groupByCategory<T extends Pick<Announcement, 'category'>>(list: T[]): { category: AnnouncementCategory; items: T[] }[] {
  return CATEGORY_ORDER
    .map((category) => ({ category, items: list.filter((a) => a.category === category) }))
    .filter((g) => g.items.length > 0);
}
