import React, { useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ArrowRight, Info, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { formatDateDisplay } from '@/lib/utils';
import { getRoleLabel } from '@/lib/roles';
import {
  EMPTY_SCOPE, applyRolePeriod, eligibleTargets, formatBRL, isScoped, originCandidates, previewRows, saleCorrectionCheck,
  racIncludedByDefault, racSummary, transferBlockReason, transferFiliais, usersOfFilial,
  type RolePeriod, type TransferRecord, type TransferSale, type TransferScope, type TransferUser,
} from '@/lib/historyTransfer';
import {
  useCorrectSale, useExecuteTransfer, useResolveScheduleConflict, useTransferHistory, useTransferPreview,
  useTransferRolePeriods, useTransferSales, useTransferUserFiliais, useTransferUsers,
} from '@/hooks/useHistoryTransfer';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const userLabel = (u: TransferUser) => (
  <span className="inline-flex flex-wrap items-center gap-1.5">
    <span>{`${u.name || 'Sem nome'}${u.filial_nome ? ` — ${u.filial_nome}` : ''}`}</span>
    {!u.is_active && <Badge variant="outline" className="h-5 px-1.5 text-[11px] font-normal">Inativo</Badge>}
  </span>
);

// A lista nunca passa do espaço livre da tela: em telas baixas ela rola em vez de cortar as primeiras opções.
const LIST = 'max-h-[min(24rem,var(--radix-select-content-available-height))]';

const ALL = 'all';

const periodText = (from: string | null | undefined, to: string | null | undefined): string | null => {
  if (from && to) return `de ${formatDateDisplay(from)} a ${formatDateDisplay(to)}`;
  if (from) return `a partir de ${formatDateDisplay(from)}`;
  if (to) return `até ${formatDateDisplay(to)}`;
  return null;
};

const rolePeriodLabel = (p: RolePeriod) => [getRoleLabel(p.role), periodText(p.from, p.to)].filter(Boolean).join(' — ');

/** Texto do escopo: cargo, período e filial das atividades. */
const scopeText = (role?: string | null, from?: string | null, to?: string | null, filial?: string | null): string | null => {
  const parts = [
    role ? `cargo ${getRoleLabel(role)}` : null,
    periodText(from, to),
    filial ? `filial ${filial}` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
};

const errorText = (e: unknown) => (e as { message?: string })?.message || 'Não foi possível concluir.';

export const HistoryTransferDialog: React.FC<Props> = ({ open, onOpenChange }) => {
  const [originId, setOriginId] = useState<string | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const users = useTransferUsers(open);
  const [scope, setScope] = useState<TransferScope>(EMPTY_SCOPE);
  const [periodIdx, setPeriodIdx] = useState(ALL);
  // Escopo por cargo: o gestor confirma o período; qualquer mudança de cargo ou data pede nova confirmação.
  const [periodConfirmed, setPeriodConfirmed] = useState(false);
  // Carteira RAC: null = segue o padrão (marcada quando o escopo envolve a atuação como RAC).
  const [racChoice, setRacChoice] = useState<boolean | null>(null);
  const resetScope = () => { setScope(EMPTY_SCOPE); setPeriodIdx(ALL); setPeriodConfirmed(false); setRacChoice(null); };
  const preview = useTransferPreview(open ? originId : null, targetId, scope);
  const rolePeriods = useTransferRolePeriods(open ? originId : null);
  const periods = rolePeriods.data ?? [];
  const history = useTransferHistory(open);
  const execute = useExecuteTransfer();

  const [originFilial, setOriginFilial] = useState<string | null>(null);
  const [targetFilial, setTargetFilial] = useState<string | null>(null);
  const links = useTransferUserFiliais(open);
  const linkRows = links.data ?? [];

  // Origem: ativos e inativos com histórico. Destino: somente ativos e aprovados.
  const allOrigins = useMemo(() => originCandidates(users.data ?? []), [users.data]);
  const allTargets = useMemo(() => eligibleTargets(users.data ?? [], null), [users.data]);
  const originFiliais = useMemo(() => transferFiliais(allOrigins, linkRows), [allOrigins, linkRows]);
  const targetFiliais = useMemo(() => transferFiliais(allTargets, linkRows), [allTargets, linkRows]);
  const origins = useMemo(() => usersOfFilial(allOrigins, linkRows, originFilial), [allOrigins, linkRows, originFilial]);
  const targets = useMemo(
    () => usersOfFilial(eligibleTargets(users.data ?? [], originId), linkRows, targetFilial),
    [users.data, linkRows, originId, targetFilial],
  );
  const origin = (users.data ?? []).find((u) => u.user_id === originId);
  const target = (users.data ?? []).find((u) => u.user_id === targetId);
  const rac = preview.data?.rac ?? null;
  const racTotal = Number(rac?.total ?? 0);
  const includeRac = racTotal > 0 && (racChoice ?? racIncludedByDefault(scope, rac));
  const block = transferBlockReason(preview.data, originId, targetId, scope, periodConfirmed, includeRac);
  const scopeFilialNome = originFiliais.find((f) => f.id === scope.filialId)?.nome ?? null;
  const scopeLabel = scopeText(scope.role, scope.from, scope.to, scopeFilialNome);
  const rows = previewRows(preview.data?.counts);
  const conflicts = preview.data?.schedule_conflicts ?? [];

  const run = () =>
    execute.mutate(
      { originId: originId as string, targetId: targetId as string, scope, includeRac },
      {
        onSuccess: () => {
          toast.success('Histórico comercial transferido.');
          setConfirming(false);
          setOriginId(null);
          setTargetId(null);
          setOriginFilial(null);
          setTargetFilial(null);
          resetScope();
        },
        onError: (e) => {
          setConfirming(false);
          toast.error(errorText(e));
        },
      },
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Transferir Histórico Comercial</DialogTitle>
          <DialogDescription>
            O novo vendedor consulta o histórico e assume somente as pendências. Autoria, datas, vendas e indicadores do
            vendedor original não mudam.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="nova">
          <TabsList>
            <TabsTrigger value="nova">Nova transferência</TabsTrigger>
            <TabsTrigger value="feitas">Transferências realizadas</TabsTrigger>
          </TabsList>

          <TabsContent value="nova" className="space-y-4">
            {preview.data && !preview.data.enabled && (
              <Alert>
                <Info className="h-4 w-4" />
                <AlertDescription>
                  A transferência ainda não está habilitada. Você pode conferir o resumo, mas a confirmação fica bloqueada.
                </AlertDescription>
              </Alert>
            )}
            <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label>Filial de origem</Label>
                  <Select value={originFilial ?? ''} onValueChange={(v) => { setOriginFilial(v); setOriginId(null); resetScope(); }}>
                    <SelectTrigger aria-label="Filial de origem"><SelectValue placeholder={users.isLoading ? 'Carregando…' : 'Selecione a filial'} /></SelectTrigger>
                    <SelectContent className={LIST}>
                      {originFiliais.map((f) => <SelectItem key={f.id} value={f.id}>{f.nome}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Vendedor de origem</Label>
                  <Select value={originId ?? ''} onValueChange={(v) => { setOriginId(v); resetScope(); if (v === targetId) setTargetId(null); }} disabled={!originFilial}>
                    <SelectTrigger aria-label="Vendedor de origem"><SelectValue placeholder={originFilial ? 'Selecione' : 'Escolha a filial primeiro'} /></SelectTrigger>
                    <SelectContent className={LIST}>
                      {origins.map((u) => <SelectItem key={u.user_id} value={u.user_id}>{userLabel(u)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <ArrowRight className="mx-auto hidden h-5 w-5 text-muted-foreground sm:mb-2.5 sm:block" />
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label>Filial de destino</Label>
                  <Select value={targetFilial ?? ''} onValueChange={(v) => { setTargetFilial(v); setTargetId(null); }}>
                    <SelectTrigger aria-label="Filial de destino"><SelectValue placeholder={users.isLoading ? 'Carregando…' : 'Selecione a filial'} /></SelectTrigger>
                    <SelectContent className={LIST}>
                      {targetFiliais.map((f) => <SelectItem key={f.id} value={f.id}>{f.nome}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Vendedor que vai receber</Label>
                  <Select value={targetId ?? ''} onValueChange={setTargetId} disabled={!targetFilial}>
                    <SelectTrigger aria-label="Vendedor que vai receber"><SelectValue placeholder={targetFilial ? 'Selecione' : 'Escolha a filial primeiro'} /></SelectTrigger>
                    <SelectContent className={LIST}>
                      {targets.map((u) => <SelectItem key={u.user_id} value={u.user_id}>{userLabel(u)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            {originId && (
              <div className="space-y-2 rounded-md border p-3">
                <div>
                  <h4 className="text-sm font-semibold">O que transferir</h4>
                  <p className="text-xs text-muted-foreground">
                    Sem filtros, vai todo o histórico. Os filtros podem ser combinados; o que ficar de fora continua com o vendedor de origem.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Cargo de atuação</Label>
                    <Select
                      value={periodIdx}
                      onValueChange={(v) => { setPeriodIdx(v); setPeriodConfirmed(false); setScope((s) => applyRolePeriod(s, v === ALL ? null : periods[Number(v)] ?? null)); }}
                    >
                      <SelectTrigger aria-label="Cargo de atuação"><SelectValue /></SelectTrigger>
                      <SelectContent className={LIST}>
                        <SelectItem value={ALL}>Todos os cargos</SelectItem>
                        {periods.map((p, i) => <SelectItem key={`${p.role}-${i}`} value={String(i)}>{rolePeriodLabel(p)}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Filial das atividades</Label>
                    <Select value={scope.filialId ?? ALL} onValueChange={(v) => setScope((s) => ({ ...s, filialId: v === ALL ? null : v }))}>
                      <SelectTrigger aria-label="Filial das atividades"><SelectValue /></SelectTrigger>
                      <SelectContent className={LIST}>
                        <SelectItem value={ALL}>Todas as filiais</SelectItem>
                        {originFiliais.map((f) => <SelectItem key={f.id} value={f.id}>{f.nome}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="transfer-scope-from">Atividades de</Label>
                    <Input
                      id="transfer-scope-from"
                      type="date"
                      value={scope.from ?? ''}
                      max={scope.to ?? undefined}
                      onChange={(e) => { setPeriodConfirmed(false); setScope((s) => ({ ...s, from: e.target.value || null })); }}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="transfer-scope-to">até</Label>
                    <Input
                      id="transfer-scope-to"
                      type="date"
                      value={scope.to ?? ''}
                      min={scope.from ?? undefined}
                      onChange={(e) => { setPeriodConfirmed(false); setScope((s) => ({ ...s, to: e.target.value || null })); }}
                    />
                  </div>
                </div>
                {scope.role && (
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground">
                      Período sugerido pelo registro de trocas de cargo. Confira e ajuste as datas se necessário. Sem datas, a
                      transferência por cargo não é feita.
                    </p>
                    {(scope.from || scope.to) && (
                      <div className="flex items-start gap-2">
                        <Checkbox
                          id="transfer-scope-confirm"
                          className="mt-0.5"
                          checked={periodConfirmed}
                          onCheckedChange={(v) => setPeriodConfirmed(v === true)}
                        />
                        <Label htmlFor="transfer-scope-confirm" className="text-sm font-normal leading-5">
                          Confirmo que {origin?.name || 'o vendedor'} atuou como {getRoleLabel(scope.role)} {periodText(scope.from, scope.to)}.
                        </Label>
                      </div>
                    )}
                  </div>
                )}
                {isScoped(scope) && (
                  <Button size="sm" variant="ghost" className="h-7 px-2" onClick={resetScope}>Limpar filtros</Button>
                )}
              </div>
            )}

            {users.isError && <p className="text-sm text-destructive">{errorText(users.error)}</p>}
            {preview.isError && <p className="text-sm text-destructive">{errorText(preview.error)}</p>}
            {originId && preview.isLoading && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Calculando o resumo…</p>
            )}

            {preview.data && (
              <div className="space-y-3 rounded-md border p-3">
                <p className="text-sm font-medium">
                  {scopeLabel ? `Resumo somente do escopo: ${scopeLabel}` : 'Resumo de todo o histórico'}
                </p>
                {preview.data.period_start && (
                  <p className="text-sm text-muted-foreground">
                    Este vendedor já teve o histórico transferido para {preview.data.last_transfer_to || 'outro vendedor'} em{' '}
                    {formatDateDisplay(preview.data.period_start)}. Só o que surgiu depois entra agora.
                  </p>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  {(['historico', 'pendencias'] as const).map((g) => (
                    <div key={g}>
                      <h4 className="mb-1 text-sm font-semibold">
                        {g === 'historico' ? 'Histórico (somente consulta)' : 'Pendências (mudam de responsável)'}
                      </h4>
                      <dl className="space-y-1 text-sm">
                        {rows.filter((r) => r.group === g).map((r) => (
                          <div key={r.label} className="flex justify-between gap-3">
                            <dt className="text-muted-foreground">{r.label}</dt>
                            <dd className="font-medium tabular-nums">{r.value}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </div>
                {racTotal > 0 && (
                  <div className="space-y-1 rounded-md border p-3">
                    <div className="flex items-start gap-2">
                      <Checkbox
                        id="transfer-include-rac"
                        className="mt-0.5"
                        checked={includeRac}
                        onCheckedChange={(v) => setRacChoice(v === true)}
                      />
                      <Label htmlFor="transfer-include-rac" className="text-sm font-medium leading-5">
                        Incluir carteira de oportunidades RAC
                      </Label>
                    </div>
                    <p className="pl-6 text-sm text-muted-foreground">
                      {racSummary(rac)}. Passam para quem vai receber na mesma operação; máquinas, tratativas e resultados
                      anteriores não mudam.
                    </p>
                    {includeRac && Number(rac?.bloqueadas ?? 0) > 0 && (
                      <p className="pl-6 text-sm text-destructive">
                        Quem vai receber não é RAC ativo da filial de {Number(rac?.bloqueadas)} dessas oportunidades.
                      </p>
                    )}
                  </div>
                )}
                {conflicts.length > 0 && (
                  <Alert>
                    <Info className="h-4 w-4" />
                    <AlertDescription>
                      {conflicts.length} visita(s) programada(s) coincidem com cliente e data já programados para quem vai receber.
                      Elas não são encerradas: ficam registradas para você decidir em “Transferências realizadas”.
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground">{block ?? 'Confira o resumo antes de confirmar.'}</p>
              <Button disabled={!!block || execute.isPending} onClick={() => setConfirming(true)}>Transferir histórico</Button>
            </div>
          </TabsContent>

          <TabsContent value="feitas" className="space-y-3">
            {history.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
            {history.isError && <p className="text-sm text-destructive">{errorText(history.error)}</p>}
            {history.data?.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma transferência realizada.</p>}
            {(history.data ?? []).map((t) => <TransferCard key={t.id} t={t} />)}
          </TabsContent>
        </Tabs>
      </DialogContent>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar transferência</AlertDialogTitle>
            <AlertDialogDescription>
              O histórico de {origin?.name}{scopeLabel ? ` (${scopeLabel})` : ''} passa a ser consultado por {target?.name}, que
              assume as pendências listadas. As atividades continuam em nome de {origin?.name}
              {scopeLabel ? ', e o que está fora do escopo não muda.' : '.'}
              {includeRac ? ` Também passa a carteira RAC: ${racSummary(rac)}.` : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={execute.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={execute.isPending} onClick={(e) => { e.preventDefault(); run(); }}>
              {execute.isPending ? 'Transferindo…' : 'Confirmar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
};

const TransferCard: React.FC<{ t: TransferRecord }> = ({ t }) => {
  const resolve = useResolveScheduleConflict();
  const [dates, setDates] = useState<Record<string, string>>({});
  const c = t.counts ?? {};
  const e = (c as Record<string, unknown>).escopo as { de?: string | null; ate?: string | null; filial?: string | null; cargo?: string | null } | undefined;
  const scopeLabel = e ? scopeText(e.cargo, e.de, e.ate, e.filial) : null;
  return (
    <div className="space-y-2 rounded-md border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{t.origin_name}</span>
        <ArrowRight className="h-4 w-4 text-muted-foreground" />
        <span className="font-medium">{t.target_name}</span>
        {t.current_holder_id !== t.target_user_id && <Badge variant="outline">Hoje com {t.current_holder_name || '—'}</Badge>}
        {t.open_conflicts > 0 && <Badge variant="secondary">{t.open_conflicts} programação(ões) a decidir</Badge>}
      </div>
      <p className="text-muted-foreground">
        {formatDateDisplay(t.created_at)} · por {t.transferred_by_name || '—'} · {Number(c.atividades ?? 0)} atividades ·{' '}
        {Number(c.pendencias_transferidas ?? 0)} pendências · {Number(c.programacoes_transferidas ?? 0)} programações
        {Number(c.rac_transferidas ?? 0) > 0 &&
          ` · ${Number(c.rac_transferidas)} oportunidades RAC (${Number(c.rac_pops ?? 0)} de POPs, ${Number(c.rac_checklists ?? 0)} de checklists)`}
      </p>
      {scopeLabel && <p className="text-muted-foreground">Escopo: {scopeLabel}</p>}
      {t.open_conflicts > 0 && (t.schedule_conflicts ?? []).map((s) => (
        <div key={s.schedule_id} className="flex flex-col gap-2 rounded bg-muted/50 p-2 sm:flex-row sm:items-center">
          <span className="flex-1">{s.client_name || s.client_code} — {formatDateDisplay(s.planned_date)}</span>
          <Input
            type="date"
            aria-label={`Nova data para ${s.client_name || s.client_code}`}
            className="h-8 sm:w-40"
            value={dates[s.schedule_id] ?? ''}
            onChange={(e) => setDates((d) => ({ ...d, [s.schedule_id]: e.target.value }))}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={!dates[s.schedule_id] || resolve.isPending}
            onClick={() =>
              resolve.mutate(
                { transferId: t.id, scheduleId: s.schedule_id, newDate: dates[s.schedule_id] },
                { onSuccess: () => toast.success('Programação passada ao novo vendedor.'), onError: (e) => toast.error(errorText(e)) },
              )
            }
          >
            Passar nesta data
          </Button>
        </div>
      ))}
      <TransferSales transferId={t.id} />
    </div>
  );
};

const SOURCE_LABEL: Record<string, string> = { baseline: 'Vendido antes da transferência', sale: 'Venda' };

/** Vendas das negociações de uma transferência, com a correção de uma venda específica. */
const TransferSales: React.FC<{ transferId: string }> = ({ transferId }) => {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<TransferSale | null>(null);
  const sales = useTransferSales(transferId, open);
  return (
    <div className="space-y-2">
      <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setOpen((v) => !v)}>
        {open ? 'Ocultar vendas' : 'Ver vendas das negociações'}
      </Button>
      {open && sales.isLoading && <p className="text-muted-foreground">Carregando…</p>}
      {open && sales.isError && <p className="text-destructive">{errorText(sales.error)}</p>}
      {open && sales.data?.length === 0 && <p className="text-muted-foreground">Nenhuma venda registrada nestas negociações.</p>}
      {open && (sales.data ?? []).map((s) => (
        <div key={s.credit_id} className="flex flex-col gap-1 rounded bg-muted/50 p-2 sm:flex-row sm:items-center">
          <span className="flex-1 break-words">
            {s.client || s.client_code || 'Cliente'} · {s.seller_name || '—'} · {formatDateDisplay(s.sale_date)} ·{' '}
            {SOURCE_LABEL[s.source] ?? s.source}
          </span>
          <span className="font-medium tabular-nums">{formatBRL(s.amount)}</span>
          <Button size="sm" variant="outline" disabled={!s.opportunity_id} onClick={() => setEditing(s)}>Corrigir</Button>
        </div>
      ))}
      {editing && <SaleCorrectionDialog key={editing.credit_id} sale={editing} onClose={() => setEditing(null)} />}
    </div>
  );
};

const SaleCorrectionDialog: React.FC<{ sale: TransferSale; onClose: () => void }> = ({ sale, onClose }) => {
  const correct = useCorrectSale();
  const [amount, setAmount] = useState(String(sale.amount));
  const [qty, setQty] = useState<Record<string, string>>(
    () => Object.fromEntries(sale.items.map((i) => [i.id, String(i.qtd_vendida)])),
  );
  const quantities = Object.fromEntries(Object.entries(qty).map(([k, v]) => [k, Number(v.replace(',', '.'))]));
  const check = saleCorrectionCheck(sale, Number(amount.replace(',', '.')), quantities);

  const save = () =>
    correct.mutate(
      { creditId: sale.credit_id, newAmount: Number(amount.replace(',', '.')), items: sale.items.length ? quantities : null },
      {
        onSuccess: () => { toast.success('Venda corrigida.'); onClose(); },
        onError: (e) => toast.error(errorText(e)),
      },
    );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Corrigir venda</DialogTitle>
          <DialogDescription>
            {sale.client || sale.client_code} · venda de {sale.seller_name || '—'} em {formatDateDisplay(sale.sale_date)}. A correção
            fica ligada a esta venda, com o mesmo vendedor e a mesma data; não cria venda nova.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            Negociação: ofertado {formatBRL(sale.offered)} · vendido {formatBRL(sale.sold)} · esta venda {formatBRL(sale.amount)}
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="sale-correct-amount">Valor correto desta venda (R$)</Label>
            <Input id="sale-correct-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          {sale.items.length > 0 && (
            <div className="space-y-2">
              <p className="font-medium">Quantidade vendida correta de cada item</p>
              {sale.items.map((i) => (
                <div key={i.id} className="flex items-center gap-2">
                  <Label htmlFor={`sale-correct-${i.id}`} className="flex-1 break-words font-normal">
                    {i.produto} · {formatBRL(i.preco_unit)} · ofertado {Number(i.qtd_ofertada)}
                  </Label>
                  <Input
                    id={`sale-correct-${i.id}`}
                    inputMode="decimal"
                    className="h-8 w-24"
                    value={qty[i.id] ?? ''}
                    onChange={(e) => setQty((q) => ({ ...q, [i.id]: e.target.value }))}
                  />
                </div>
              ))}
            </div>
          )}
          <p className={check.ok ? 'text-muted-foreground' : 'text-destructive'}>
            {check.reason ?? `Novo total vendido da negociação: ${formatBRL(check.newSold)} · saldo em aberto ${formatBRL(Math.max(Number(sale.offered ?? 0) - check.newSold, 0))}`}
            {check.itemsTotal !== null && !check.ok ? ` Itens somam ${formatBRL(check.itemsTotal)}; o total seria ${formatBRL(check.newSold)}.` : ''}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={correct.isPending}>Cancelar</Button>
            <Button onClick={save} disabled={!check.ok || correct.isPending}>{correct.isPending ? 'Salvando…' : 'Salvar correção'}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
