// "Compartilhar resumo" dos Comunicados e Destaques: seleção, texto e destinatários.
// Trabalha somente sobre o que o servidor já entregou ao usuário (RLS); nunca amplia o público.
import { CATEGORY_LABELS, audienceLabel, groupByCategory, sortByPublication, type Announcement, type AnnouncementCategory } from '@/lib/announcements';
import { divisionalOfFilial } from '@/lib/crmDivisional';
import { sellerFunctionOf } from '@/lib/crmSellerFunction';
import { formatDateDisplay } from '@/lib/utils';

export const ANNOUNCEMENTS_SHARE_URL = 'https://gvprzk.lovable.app/comunicados';
export const SHARE_BRIEF_MAX = 180;

export type ShareChannel = 'whatsapp' | 'email';
type Filial = { id: string; nome: string };

/** `null` = todos (sem filtro); lista = somente os marcados. */
export interface ShareSelection {
  categories: AnnouncementCategory[] | null;
  onlyPinned: boolean;
  divisionais: string[] | null;
  filialIds: string[] | null;
}

export interface ShareRecipientSelection {
  divisionais: string[] | null;
  filialIds: string[] | null;
  functions: string[] | null;
  userIds: string[] | null;
}

export interface ShareConsultant { id: string; name: string; filial_id: string | null; role: string | null }

/** O comunicado só entra se o público dele alcança as divisionais e filiais escolhidas. */
export function announcementMatchesAudience(
  a: Pick<Announcement, 'target_divisionais' | 'target_filial_ids'>,
  sel: Pick<ShareSelection, 'divisionais' | 'filialIds'>,
  filiais: Filial[],
): boolean {
  if (a.target_divisionais.length === 0 && a.target_filial_ids.length === 0) return true;
  const divisionalOf = (id: string) => divisionalOfFilial(filiais.find((f) => f.id === id)?.nome);
  const divisionalOk = sel.divisionais === null
    || a.target_divisionais.some((d) => sel.divisionais!.includes(d))
    || a.target_filial_ids.some((id) => sel.divisionais!.includes(divisionalOf(id) ?? ''));
  const filialOk = sel.filialIds === null
    || a.target_filial_ids.some((id) => sel.filialIds!.includes(id))
    || sel.filialIds.some((id) => a.target_divisionais.includes(divisionalOf(id) ?? ''));
  return divisionalOk && filialOk;
}

/** `mural` = vigentes já ordenados (destaques primeiro). */
export function selectForShare<T extends Announcement>(mural: T[], sel: ShareSelection, filiais: Filial[]): T[] {
  return mural.filter((a) =>
    (sel.categories === null || sel.categories.includes(a.category))
    && (!sel.onlyPinned || a.pinned)
    && announcementMatchesAudience(a, sel, filiais));
}

/** Descrição curta em uma linha, cortada em palavra inteira. */
export function briefDescription(text: string, max = SHARE_BRIEF_MAX): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const at = cut.lastIndexOf(' ');
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s.,;:!?–-]+$/, '')}…`;
}

export const shareEmailSubject = (today: string) => `Comunicados e Destaques — GVPS (${formatDateDisplay(today)})`;

/** Mensagem única, por categoria, terminando com o link do mural. Vazia quando não há nada a compartilhar. */
export function buildShareMessage(
  items: Announcement[],
  opts: { today: string; channel: ShareChannel; filialNames: Record<string, string> },
): string {
  if (items.length === 0) return '';
  const bold = (s: string) => (opts.channel === 'whatsapp' ? `*${s}*` : s);
  const lines: string[] = [bold('GVPS | RZK'), bold('📢 Comunicados e Destaques'), `📅 Vigentes em ${formatDateDisplay(opts.today)}`, ''];
  // Dentro de cada categoria: do mais recente para o mais antigo, pela data de publicação.
  for (const group of groupByCategory(sortByPublication(items))) {
    lines.push(bold(CATEGORY_LABELS[group.category].toUpperCase()), '');
    for (const a of group.items) {
      lines.push(`${a.pinned ? '📌' : '•'} ${bold(a.title.trim())}`);
      const brief = briefDescription(a.description);
      if (brief) lines.push(brief);
      lines.push(`Vigência: ${formatDateDisplay(a.starts_on)} a ${formatDateDisplay(a.ends_on)}`);
      if (a.target_divisionais.length > 0 || a.target_filial_ids.length > 0) lines.push(`Público: ${audienceLabel(a, opts.filialNames)}`);
      lines.push('');
    }
  }
  lines.push('Veja as imagens, condições comerciais e materiais completos no GVPS:', ANNOUNCEMENTS_SHARE_URL);
  return lines.join('\n');
}

/** Destinatários dentro da lista que o servidor já autorizou para o usuário. */
export function shareRecipients<T extends ShareConsultant>(consultants: T[], sel: ShareRecipientSelection, filiais: Filial[]): T[] {
  const nome = (id: string | null) => (id ? filiais.find((f) => f.id === id)?.nome ?? null : null);
  return consultants.filter((c) =>
    (sel.userIds === null || sel.userIds.includes(c.id))
    && (sel.filialIds === null || (!!c.filial_id && sel.filialIds.includes(c.filial_id)))
    && (sel.divisionais === null || sel.divisionais.includes(divisionalOfFilial(nome(c.filial_id)) ?? ''))
    && (sel.functions === null || sel.functions.includes(sellerFunctionOf(c.role, nome(c.filial_id)))));
}

/** Envio semanal por e-mail (guardado junto das configurações de notificações; disparo desativado). */
export interface AnnouncementDigestConfig {
  enabled: boolean;
  dow: number;
  time: string;
  recipients: { divisionals: string[]; divisional_filial_ids: string[]; filial_ids: string[]; functions: string[]; user_ids: string[] };
}
export const DEFAULT_ANNOUNCEMENT_DIGEST: AnnouncementDigestConfig = {
  enabled: false, dow: 1, time: '08:00',
  recipients: { divisionals: [], divisional_filial_ids: [], filial_ids: [], functions: [], user_ids: [] },
};
/** O disparo permanece sempre desligado até a configuração do e-mail ser concluída e autorizada. */
export function normalizeDigest(raw: Partial<AnnouncementDigestConfig> | null | undefined, filiais: Filial[]): AnnouncementDigestConfig {
  const r = { ...DEFAULT_ANNOUNCEMENT_DIGEST.recipients, ...(raw?.recipients ?? {}) };
  return {
    enabled: false,
    dow: Number.isInteger(raw?.dow) && raw!.dow! >= 1 && raw!.dow! <= 7 ? raw!.dow! : DEFAULT_ANNOUNCEMENT_DIGEST.dow,
    time: /^([01]\d|2[0-3]):[0-5]\d$/.test(raw?.time ?? '') ? raw!.time! : DEFAULT_ANNOUNCEMENT_DIGEST.time,
    recipients: { ...r, divisional_filial_ids: filiais.filter((f) => r.divisionals.includes(divisionalOfFilial(f.nome) ?? '')).map((f) => f.id) },
  };
}
