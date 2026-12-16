import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Save, Eye, Send, RefreshCw, Mail } from 'lucide-react';
import { useUserRole } from '@/hooks/useUserRole';
import { useFiliaisList } from '@/hooks/useVacations';
import { useFilteredConsultants } from '@/hooks/useFilteredConsultants';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { MultiCheckFilter } from '@/components/crm/MultiCheckFilter';
import { AnnouncementDigestSettings } from '@/components/announcements/AnnouncementDigestSettings';
import { CommercialReportView } from '@/components/myday/CommercialReportView';
import { ShareSummaryDialog } from '@/components/myday/ShareSummaryDialog';
import { notificationRpc, recipientConfiguration, validNotificationSettings, type NotificationSettings } from '@/lib/notifications';
import { NOTIFICATION_KIND_LABELS, reportFromPayload, type NotificationKind, type NotificationPayload } from '@/lib/commercialReport';
import { SELLER_FUNCTION_LABELS } from '@/lib/crmSellerFunction';
import { CRM_DIVISIONAIS } from '@/lib/crmDivisional';

const DOW = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
const CACHE = { staleTime: 5 * 60000, refetchOnWindowFocus: false };
export default function NotificationsAdmin() {
  const { isAdmin, isLoading: rolesLoading } = useUserRole();
  const { toast } = useToast(); const cache = useQueryClient();
  const { data: filiais = [] } = useFiliaisList(); const { consultants } = useFilteredConsultants(null);
  const config = useQuery({ queryKey: ['notification-settings'], queryFn: () => notificationRpc<NotificationSettings>('notification_settings_get'), enabled: isAdmin, ...CACHE });
  const history = useQuery({ queryKey: ['notification-history'], queryFn: () => notificationRpc<any[]>('notification_dispatch_history'), enabled: isAdmin, ...CACHE });
  const invalidEmails = useQuery({ queryKey: ['notification-invalid-emails'], queryFn: () => notificationRpc<any[]>('notification_users_without_email'), enabled: isAdmin, ...CACHE });
  const recipients = useQuery({ queryKey: ['notification-recipients'], queryFn: () => notificationRpc<any[]>('notification_recipients_preview'), enabled: isAdmin, ...CACHE });
  const [settings, setSettings] = useState<NotificationSettings | null>(null); const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<NotificationKind>('weekly_summary'); const [previewUser, setPreviewUser] = useState('self');
  const [payload, setPayload] = useState<NotificationPayload | null>(null);
  useEffect(() => { if (config.data) setSettings(config.data); }, [config.data]);
  const report = payload ? reportFromPayload(payload) : null;
  if (rolesLoading) return <p>Carregando…</p>;
  if (!isAdmin) return <Alert variant="destructive"><AlertDescription>Acesso restrito aos administradores ativos e aprovados.</AlertDescription></Alert>;
  if (config.isError) return <Alert variant="destructive"><AlertDescription>Não foi possível carregar as configurações.<Button onClick={() => void config.refetch()} variant="outline">Tentar novamente</Button></AlertDescription></Alert>;
  if (!settings) return <p>Carregando configurações…</p>;
  const save = async () => {
    if (!validNotificationSettings(settings)) { toast({ title: 'Confira dias, horários e critérios', variant: 'destructive' }); return; }
    setBusy(true); try { await notificationRpc('notification_settings_save', { p: recipientConfiguration(settings, filiais) });
      await Promise.all([cache.invalidateQueries({ queryKey: ['notification-settings'] }), cache.invalidateQueries({ queryKey: ['notification-recipients'] })]); toast({ title: 'Configurações salvas' });
    } catch (e) { toast({ title: 'Não foi possível salvar', description: e instanceof Error ? e.message : undefined, variant: 'destructive' }); } finally { setBusy(false); }
  };
  const preview = async () => { setBusy(true); try { setPayload(await notificationRpc<NotificationPayload>('notification_preview', { p_kind: kind, p_user_id: previewUser === 'self' ? null : previewUser })); }
    catch (e) { toast({ title: 'Não foi possível gerar a pré-visualização', description: e instanceof Error ? e.message : undefined, variant: 'destructive' }); } finally { setBusy(false); } };
  const test = async () => { setBusy(true); try { const n = await notificationRpc<number>('notification_send_test', { p_kind: kind }); toast({ title: `${n} notificação de teste criada para você` }); await Promise.all(['notification-history', 'notifications', 'notification-count'].map((k) => cache.invalidateQueries({ queryKey: [k] }))); }
    catch { toast({ title: 'Não foi possível criar o teste', variant: 'destructive' }); } finally { setBusy(false); } };
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="flex items-center gap-2 text-2xl font-bold"><Bell className="h-6 w-6 text-primary" />Notificações</h1><Button onClick={() => void save()} disabled={busy}><Save className="mr-2 h-4 w-4" />Salvar configurações</Button></div>
    <Alert><AlertDescription>Disparos automáticos desativados. A conexão do Resend e a ativação dos agendamentos aguardam autorização.</AlertDescription></Alert>
    <Tabs defaultValue="settings"><TabsList className="flex h-auto flex-wrap justify-start"><TabsTrigger value="settings">Configurações</TabsTrigger><TabsTrigger value="preview">Pré-visualização e teste</TabsTrigger><TabsTrigger value="history">Histórico</TabsTrigger><TabsTrigger value="emails">E-mails inválidos</TabsTrigger></TabsList>
      <TabsContent value="settings" className="space-y-6">
        <section className="space-y-3 border-b pb-5"><h2 className="font-semibold">Comunicações</h2>
          <div className="flex items-center gap-3"><Switch id="internal" checked={settings.internal_enabled} onCheckedChange={(v) => setSettings({ ...settings, internal_enabled: v })} /><Label htmlFor="internal">Notificações internas</Label></div>
          <div className="flex items-center gap-3"><Switch id="email-enabled" checked={settings.email_enabled} disabled /><Label htmlFor="email-enabled">E-mails automáticos · aguardando Resend</Label></div>
          <div className="grid gap-3 sm:grid-cols-2"><div><Label htmlFor="sender">E-mail do remetente</Label><Input id="sender" type="email" placeholder="notificacoes@empresa.com.br" value={settings.sender_email ?? ''} onChange={(e) => setSettings({ ...settings, sender_email: e.target.value })} /></div><div><Label>Fuso horário</Label><Select value={settings.timezone} onValueChange={(v) => setSettings({ ...settings, timezone: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{['America/Sao_Paulo','America/Cuiaba','America/Belem','America/Manaus','UTC'].map((z) => <SelectItem value={z} key={z}>{z}</SelectItem>)}</SelectContent></Select></div></div>
        </section>
        <section className="space-y-3 border-b pb-5"><h2 className="font-semibold">Dias e horários</h2>{Object.entries(NOTIFICATION_KIND_LABELS).map(([key, label]) => {
          const k = key as NotificationKind; const s = settings.schedules[k]; const change = (v: Partial<typeof s>) => setSettings({ ...settings, schedules: { ...settings.schedules, [k]: { ...s, ...v } } });
          return <div className="grid items-center gap-3 sm:grid-cols-[1fr_180px_120px]" key={k}><div className="flex items-center gap-3"><Switch id={k} checked={s.enabled} onCheckedChange={(v) => change({ enabled: v })} /><Label htmlFor={k}>{label}</Label></div><Select value={String(s.dow)} onValueChange={(v) => change({ dow: Number(v) })}><SelectTrigger aria-label={`Dia de ${label}`}><SelectValue /></SelectTrigger><SelectContent>{DOW.map((d,i) => <SelectItem key={d} value={String(i+1)}>{d}</SelectItem>)}</SelectContent></Select><Input aria-label={`Horário de ${label}`} type="time" value={s.time} onChange={(e) => change({ time: e.target.value })} /></div>;
        })}</section>
        <section className="space-y-3 border-b pb-5"><h2 className="font-semibold">Destinatários</h2><p className="text-xs text-muted-foreground">Seleção vazia inclui todos do respectivo grupo.</p><div className="grid gap-3 sm:grid-cols-2">
          <MultiCheckFilter label="Divisionais" allLabel="Todas as divisionais" options={CRM_DIVISIONAIS.map((d) => ({ value: d, label: d }))} selected={settings.recipients.divisionals} onChange={(v) => setSettings({ ...settings, recipients: { ...settings.recipients, divisionals: v } })} />
          <MultiCheckFilter label="Filiais" allLabel="Todas as filiais" options={filiais.map((f) => ({ value: f.id, label: f.nome }))} searchable selected={settings.recipients.filial_ids} onChange={(v) => setSettings({ ...settings, recipients: { ...settings.recipients, filial_ids: v } })} />
          <MultiCheckFilter label="Funções" allLabel="Todas as funções" options={Object.entries(SELLER_FUNCTION_LABELS).map(([v,l]) => ({ value:v, label:l }))} selected={settings.recipients.functions} onChange={(v) => setSettings({ ...settings, recipients: { ...settings.recipients, functions: v } })} />
          <MultiCheckFilter label="Colaboradores" allLabel="Todos os colaboradores" options={consultants.map((c) => ({ value:c.id, label:c.name }))} searchable selected={settings.recipients.user_ids} onChange={(v) => setSettings({ ...settings, recipients: { ...settings.recipients, user_ids: v } })} />
        </div><div className="flex items-center gap-3"><Switch id="admin-consolidated" checked={settings.recipients.admin_consolidated} onCheckedChange={(v) => setSettings({ ...settings, recipients: { ...settings.recipients, admin_consolidated: v } })} /><Label htmlFor="admin-consolidated">Administradores recebem consolidado geral</Label></div>
        <p className="text-sm text-muted-foreground">{recipients.data?.length ?? '…'} destinatários nas configurações salvas</p>
        </section>
        <AnnouncementDigestSettings value={settings.schedules.announcements_digest} filiais={filiais} consultants={consultants} onChange={(v) => setSettings({ ...settings, schedules: { ...settings.schedules, announcements_digest: v } })} />
        <section className="space-y-3"><h2 className="font-semibold">Critérios de alerta</h2><div className="grid gap-3 sm:grid-cols-3"><div><Label>Enviar por</Label><Select value={settings.criteria.mode} onValueChange={(v) => setSettings({ ...settings, criteria: { ...settings.criteria, mode: v as 'both' } })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="performance">Baixo desempenho</SelectItem><SelectItem value="pending">Pendências</SelectItem><SelectItem value="both">Baixo desempenho ou pendências</SelectItem></SelectContent></Select></div><div><Label htmlFor="threshold">Desempenho abaixo de (%)</Label><Input id="threshold" type="number" min={0} max={100} value={settings.criteria.performance_below} onChange={(e) => setSettings({ ...settings, criteria: { ...settings.criteria, performance_below: Number(e.target.value) } })} /></div><div><Label htmlFor="pending-min">Mínimo de pendências</Label><Input id="pending-min" type="number" min={1} value={settings.criteria.pending_min} onChange={(e) => setSettings({ ...settings, criteria: { ...settings.criteria, pending_min: Number(e.target.value) } })} /></div></div></section>
      </TabsContent>
      <TabsContent value="preview" className="space-y-4"><div className="flex flex-wrap gap-3"><Select value={kind} onValueChange={(v) => setKind(v as NotificationKind)}><SelectTrigger className="w-60"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(NOTIFICATION_KIND_LABELS).map(([k,l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select><Select value={previewUser} onValueChange={setPreviewUser}><SelectTrigger className="w-60"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="self">Meu resumo</SelectItem>{consultants.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select><Button onClick={() => void preview()} disabled={busy}><Eye className="mr-2 h-4 w-4" />Pré-visualizar</Button><Button variant="outline" onClick={() => void test()} disabled={busy}><Send className="mr-2 h-4 w-4" />Teste interno para mim</Button><Button variant="outline" disabled title="Conecte o Resend e verifique o domínio primeiro"><Mail className="mr-2 h-4 w-4" />Teste por e-mail</Button></div>{report && <><ShareSummaryDialog report={report} /><CommercialReportView report={report} /></>}</TabsContent>
      <TabsContent value="history" className="space-y-3"><Button variant="outline" size="sm" onClick={() => void history.refetch()}><RefreshCw className="mr-2 h-4 w-4" />Atualizar histórico</Button><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b">{['Data','Tipo','Canal','Destinatário','Situação','Falha'].map((x) => <th className="p-2" key={x}>{x}</th>)}</tr></thead><tbody>{history.data?.map((x) => <tr className="border-b" key={x.id}><td className="whitespace-nowrap p-2">{new Date(x.created_at).toLocaleString('pt-BR')}</td><td className="p-2">{NOTIFICATION_KIND_LABELS[x.kind as NotificationKind]}{x.is_test && ' (teste)'}</td><td className="p-2">{x.channel}</td><td className="p-2">{x.user_name || x.email}</td><td className="p-2">{x.status}</td><td className="p-2 text-destructive">{x.error}</td></tr>)}</tbody></table>{!history.data?.length && <p className="p-5 text-muted-foreground">Nenhum envio registrado.</p>}</div></TabsContent>
      <TabsContent value="emails"><h2 className="mb-3 font-semibold">Usuários ativos e aprovados sem e-mail válido</h2>{invalidEmails.data?.length ? <ul className="divide-y">{invalidEmails.data.map((x) => <li className="py-3" key={x.user_id}>{x.name}<span className="ml-2 text-sm text-muted-foreground">{x.filial_nome} · {x.email || 'Sem e-mail'}</span></li>)}</ul> : <p className="text-muted-foreground">Nenhum usuário sem e-mail válido.</p>}</TabsContent>
    </Tabs>
  </div>;
}
