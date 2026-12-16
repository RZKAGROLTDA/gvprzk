import { supabase } from '@/integrations/supabase/client';
import type { NotificationKind, NotificationPayload } from '@/lib/commercialReport';
import { divisionalOfFilial } from '@/lib/crmDivisional';
import type { AnnouncementDigestConfig } from '@/lib/announcementShare';

export interface NotificationSettings {
  email_enabled: boolean; internal_enabled: boolean; timezone: string;
  /** `announcements_digest`: envio semanal do resumo de Comunicados por e-mail (somente configuração). */
  schedules: Record<NotificationKind, { enabled: boolean; dow: number; time: string }> & { announcements_digest?: AnnouncementDigestConfig };
  recipients: { divisionals: string[]; divisional_filial_ids: string[]; filial_ids: string[]; functions: string[]; user_ids: string[]; admin_consolidated: boolean };
  criteria: { mode: 'performance' | 'pending' | 'both'; performance_below: number; pending_min: number };
  sender_email: string | null;
}
export interface NotificationRecord {
  id: string; kind: NotificationKind; scope: 'individual' | 'team'; title: string; link: string;
  payload: NotificationPayload; is_test: boolean; read_at: string | null; created_at: string;
}
export async function notificationRpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(name as never, args as never);
  if (error) throw error;
  return data as T;
}
export function recipientConfiguration(settings: NotificationSettings, filiais: { id: string; nome: string }[]): NotificationSettings {
  return { ...settings, recipients: { ...settings.recipients, divisional_filial_ids: filiais
    .filter((f) => settings.recipients.divisionals.includes(divisionalOfFilial(f.nome) ?? '')).map((f) => f.id) } };
}
export function validNotificationSettings(s: NotificationSettings): boolean {
  return Object.values(s.schedules).every((x) => Number.isInteger(x.dow) && x.dow >= 1 && x.dow <= 7 && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.time))
    && s.criteria.performance_below >= 0 && s.criteria.performance_below <= 100 && s.criteria.pending_min >= 1;
}
