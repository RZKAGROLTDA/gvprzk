import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MultiCheckFilter } from '@/components/crm/MultiCheckFilter';
import { normalizeDigest, type AnnouncementDigestConfig } from '@/lib/announcementShare';
import { CRM_DIVISIONAIS } from '@/lib/crmDivisional';
import { SELLER_FUNCTION_LABELS } from '@/lib/crmSellerFunction';

const DOW = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];

/** Envio semanal do resumo de Comunicados por e-mail: só a configuração; o disparo permanece desativado. */
export const AnnouncementDigestSettings: React.FC<{
  value: Partial<AnnouncementDigestConfig> | undefined;
  onChange: (next: AnnouncementDigestConfig) => void;
  filiais: { id: string; nome: string }[];
  consultants: { id: string; name: string }[];
}> = ({ value, onChange, filiais, consultants }) => {
  const cfg = normalizeDigest(value, filiais);
  const change = (patch: Partial<AnnouncementDigestConfig>) => onChange(normalizeDigest({ ...cfg, ...patch }, filiais));
  const recipients = (patch: Partial<AnnouncementDigestConfig['recipients']>) => change({ recipients: { ...cfg.recipients, ...patch } });
  return (
    <section className="space-y-3 border-b pb-5">
      <h2 className="font-semibold">Resumo semanal de Comunicados por e-mail</h2>
      <div className="grid items-center gap-3 sm:grid-cols-[1fr_180px_120px]">
        <div className="flex items-center gap-3">
          <Switch id="announcements-digest" checked={false} disabled />
          <Label htmlFor="announcements-digest">Envio semanal · aguardando a configuração do e-mail</Label>
        </div>
        <Select value={String(cfg.dow)} onValueChange={(v) => change({ dow: Number(v) })}>
          <SelectTrigger aria-label="Dia do resumo de Comunicados"><SelectValue /></SelectTrigger>
          <SelectContent>{DOW.map((d, i) => <SelectItem key={d} value={String(i + 1)}>{d}</SelectItem>)}</SelectContent>
        </Select>
        <Input aria-label="Horário do resumo de Comunicados" type="time" value={cfg.time} onChange={(e) => change({ time: e.target.value })} />
      </div>
      <p className="text-xs text-muted-foreground">Destinatários do resumo. Seleção vazia inclui todos do respectivo grupo; cada pessoa recebe somente os comunicados destinados a ela.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <MultiCheckFilter label="Divisionais" allLabel="Todas as divisionais" options={CRM_DIVISIONAIS.map((d) => ({ value: d, label: d }))} selected={cfg.recipients.divisionals} onChange={(v) => recipients({ divisionals: v })} />
        <MultiCheckFilter label="Filiais" allLabel="Todas as filiais" options={filiais.map((f) => ({ value: f.id, label: f.nome }))} searchable selected={cfg.recipients.filial_ids} onChange={(v) => recipients({ filial_ids: v })} />
        <MultiCheckFilter label="Funções" allLabel="Todas as funções" options={Object.entries(SELLER_FUNCTION_LABELS).map(([v, l]) => ({ value: v, label: l }))} selected={cfg.recipients.functions} onChange={(v) => recipients({ functions: v })} />
        <MultiCheckFilter label="Colaboradores" allLabel="Todos os colaboradores" options={consultants.map((c) => ({ value: c.id, label: c.name }))} searchable selected={cfg.recipients.user_ids} onChange={(v) => recipients({ user_ids: v })} />
      </div>
    </section>
  );
};
