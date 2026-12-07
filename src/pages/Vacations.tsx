import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { CalendarDays, Plus, Download, Ban, Trash2, Building2, Users, PlaneTakeoff, Lock, MapPin, ChevronDown, ChevronRight, Home, AlertTriangle } from 'lucide-react';
import { MultiCheckFilter } from '@/components/crm/MultiCheckFilter';
import { CRM_DIVISIONAIS, divisionalOfFilial } from '@/lib/crmDivisional';
import { buildOverview, filiaisWithSimultaneous } from '@/lib/vacationOverview';
import {
  format, parseISO, startOfMonth, endOfMonth, isWithinInterval, addMonths, subMonths,
  startOfWeek, addDays, isToday, differenceInCalendarDays, isBefore, isAfter, isValid,
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  useVacations, useCancelVacation, useDeleteVacation, useCreatorNames,
  VacationRow, VacationStatus,
} from '@/hooks/useVacations';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole } from '@/hooks/useUserRole';
import { isRacEquivalentRole } from '@/lib/roles';
import { VacationFormDialog } from '@/components/vacations/VacationFormDialog';

const statusMeta: Record<VacationStatus, { label: string; className: string }> = {
  scheduled: { label: 'Agendada', className: 'bg-blue-100 text-blue-800 border-blue-200' },
  in_progress: { label: 'Em andamento', className: 'bg-amber-100 text-amber-800 border-amber-200' },
  completed: { label: 'Concluída', className: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  cancelled: { label: 'Cancelada', className: 'bg-slate-100 text-slate-600 border-slate-200' },
};

const roleLabels: Record<string, string> = {
  manager: 'Gerente',
  supervisor: 'Supervisor',
  rac: 'RAC',
  cpa: 'CPA',
  csa: 'CSA',
  sales_consultant: 'Consultor de Vendas',
  technical_consultant: 'Consultor Técnico',
  consultant: 'Consultor',
  admin: 'Administrador',
};
const displayRole = (r?: string | null) => (r ? roleLabels[r] || r : '—');
// Parsing defensivo: datas inconsistentes (ex.: ano com 5 dígitos) não podem derrubar a tela
const safeParse = (iso?: string | null): Date | null => {
  if (!iso) return null;
  const d = parseISO(iso);
  if (!isValid(d)) return null;
  const y = d.getFullYear();
  if (y < 1900 || y > 2200) return null;
  return d;
};
const fmt = (iso?: string | null) => {
  const d = safeParse(iso);
  return d ? format(d, 'dd/MM/yyyy') : 'Data inválida';
};

const VacationsPage: React.FC = () => {
  const { profile } = useProfile();
  const { isAdmin, isManager, isSupervisor, rawRoles, isLoading: rolesLoading } = useUserRole();
  const isRac = rawRoles.some((r) => isRacEquivalentRole(r as string));
  const canView = isAdmin || isManager;
  const canInsert = canView || isSupervisor || isRac;
  const canManage = isAdmin || isManager;
  const canExport = isAdmin || isManager;

  const [formOpen, setFormOpen] = useState(false);
  // null = todas as opções
  const [divSel, setDivSel] = useState<string[] | null>(null);
  const [filialSel, setFilialSel] = useState<string[] | null>(null);
  const [roleSel, setRoleSel] = useState<string[] | null>(null);
  const [kpiDetail, setKpiDetail] = useState<{ title: string; items: VacationRow[] } | null>(null);
  const [expandedFilial, setExpandedFilial] = useState<Set<string>>(new Set());
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [monthCursor, setMonthCursor] = useState<Date>(new Date());
  const [dayDetail, setDayDetail] = useState<{ date: Date; items: VacationRow[] } | null>(null);

  const { data: vacations = [], isLoading } = useVacations(canView);
  const cancel = useCancelVacation();
  const del = useDeleteVacation();

  const creatorIds = useMemo(() => vacations.map((v) => v.created_by).filter(Boolean), [vacations]);
  const { data: creatorMap = {} } = useCreatorNames(creatorIds);

  const divOf = (v: { filial_name: string | null }) => divisionalOfFilial(v.filial_name) || 'Sem divisional';
  const divOptions = useMemo(() => {
    const present = new Set(vacations.map(divOf));
    const list: string[] = CRM_DIVISIONAIS.filter((d) => present.has(d));
    if (present.has('Sem divisional')) list.push('Sem divisional');
    return list.map((d) => ({ value: d, label: d }));
  }, [vacations]);
  const filiaisFromData = useMemo(() => {
    const map = new Map<string, string>();
    vacations.forEach((v) => {
      if (divSel && !divSel.includes(divOf(v))) return;
      if (v.filial_id) map.set(v.filial_id, v.filial_name || v.filial_id);
    });
    return Array.from(map, ([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome));
  }, [vacations, divSel]);

  const rolesFromData = useMemo(() => {
    const set = new Set<string>();
    vacations.forEach((v) => v.employee_role && set.add(v.employee_role));
    return Array.from(set).sort();
  }, [vacations]);

  const filtered = useMemo(() => {
    return vacations.filter((v) => {
      if (divSel && !divSel.includes(divOf(v))) return false;
      if (filialSel && !filialSel.includes(v.filial_id)) return false;
      if (statusFilter !== 'all' && v.status !== statusFilter) return false;
      if (roleSel && !roleSel.includes(v.employee_role || '')) return false;
      if (search && !v.employee_name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [vacations, divSel, filialSel, statusFilter, roleSel, search]);
  const overview = useMemo(() => buildOverview(filtered), [filtered]);
  const simultaneous = useMemo(() => filiaisWithSimultaneous(filtered), [filtered]);
  const filialItems = (key: string) => filtered.filter((v) => (v.filial_id || 'sem-filial') === key && v.status !== 'cancelled');
  const toggleFilial = (key: string) => setExpandedFilial((prev) => {
    const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n;
  });
  const multi = (sel: string[] | null, all: string[], set: (v: string[] | null) => void) => ({
    selected: sel ?? all,
    onChange: (next: string[]) => set(next.length === all.length ? null : next),
  });

  const kpis = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const in7 = addDays(today, 7);
    const mStart = startOfMonth(monthCursor);
    const mEnd = endOfMonth(monthCursor);
    const todayL: VacationRow[] = [], next7L: VacationRow[] = [], monthL: VacationRow[] = [];
    const filiaisSet = new Set<string>();
    filtered.forEach((v) => {
      if (v.status === 'cancelled') return;
      const s = safeParse(v.start_date);
      const e = safeParse(v.end_date);
      if (!s || !e) return;
      if (isWithinInterval(today, { start: s, end: e })) todayL.push(v);
      if (s >= today && s <= in7) next7L.push(v);
      if (!(isAfter(s, mEnd) || isBefore(e, mStart))) {
        monthL.push(v);
        if (v.filial_id) filiaisSet.add(v.filial_id);
      }
    });
    return { todayL, next7L, monthL, todayCount: todayL.length, next7: next7L.length, monthCount: monthL.length, filiais: filiaisSet.size };
  }, [filtered, monthCursor]);

  const byFilial = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const map = new Map<string, {
      key: string; name: string; total: number; active: number; scheduled: number; nextStart: Date | null;
    }>();
    filtered.forEach((v) => {
      if (v.status === 'cancelled') return;
      const key = v.filial_id || 'sem-filial';
      const prev = map.get(key) || {
        key, name: v.filial_name || 'Sem filial',
        total: 0, active: 0, scheduled: 0, nextStart: null as Date | null,
      };
      prev.total += 1;
      if (v.status === 'in_progress') prev.active += 1;
      if (v.status === 'scheduled') prev.scheduled += 1;
      const s = safeParse(v.start_date);
      if (s && s >= today && (!prev.nextStart || s < prev.nextStart)) prev.nextStart = s;
      map.set(key, prev);
    });
    return Array.from(map.values()).sort((a, b) => b.active - a.active || b.total - a.total);
  }, [filtered]);

  const calendarDays = useMemo(() => {
    const mStart = startOfMonth(monthCursor);
    const mEnd = endOfMonth(monthCursor);
    const gridStart = startOfWeek(mStart, { weekStartsOn: 0 });
    const days = [];
    for (let i = 0; i < 42; i++) {
      const d = addDays(gridStart, i);
      const items = filtered.filter(
        (v) => {
          if (v.status === 'cancelled') return false;
          const s = safeParse(v.start_date);
          const e = safeParse(v.end_date);
          return !!s && !!e && isWithinInterval(d, { start: s, end: e });
        }
      );
      days.push({ date: d, inMonth: d >= mStart && d <= mEnd, items });
    }
    return days;
  }, [filtered, monthCursor]);

  // Visão semanal: semana atual do monthCursor
  const weekView = useMemo(() => {
    const wStart = startOfWeek(monthCursor, { weekStartsOn: 0 });
    const wEnd = addDays(wStart, 6);
    const inWeek = filtered.filter(
      (v) => {
        if (v.status === 'cancelled') return false;
        const s = safeParse(v.start_date);
        const e = safeParse(v.end_date);
        return !!s && !!e && !(isAfter(s, wEnd) || isBefore(e, wStart));
      }
    );
    const groups = new Map<string, { name: string; items: VacationRow[] }>();
    inWeek.forEach((v) => {
      const key = v.filial_id || 'sem-filial';
      const g = groups.get(key) || { name: v.filial_name || 'Sem filial', items: [] };
      g.items.push(v);
      groups.set(key, g);
    });
    return { wStart, wEnd, groups: Array.from(groups.values()).sort((a, b) => a.name.localeCompare(b.name)) };
  }, [filtered, monthCursor]);

  const handleExport = async () => {
    const rows = filtered.map((v) => ({
      Funcionário: v.employee_name,
      Cargo: displayRole(v.employee_role),
      Filial: v.filial_name || '',
      Início: fmt(v.start_date),
      Fim: fmt(v.end_date),
      'Total de dias': v.total_days,
      Status: statusMeta[v.status].label,
      Observação: v.observation || '',
      'Criado por': creatorMap[v.created_by] || v.created_by,
    }));
const XLSX = await import('xlsx');
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Férias');
    XLSX.writeFile(wb, `agenda-ferias-${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
  };

  if (rolesLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary" />
      </div>
    );
  }

  // Supervisor / RAC: só cadastro
  if (!canView && canInsert) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <PlaneTakeoff className="h-6 w-6" /> Agenda de Férias
          </h1>
          <p className="text-muted-foreground">
            Cadastre férias dos colaboradores da sua filial. A visualização completa é restrita a administradores e gerentes.
          </p>
        </div>
        <Card>
          <CardContent className="pt-6 space-y-4">
            <div className="flex items-start gap-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <Lock className="h-4 w-4 mt-0.5 shrink-0" />
              <div>
                Você pode cadastrar novos períodos, mas não visualizar ou editar registros existentes. Períodos sobrepostos para o mesmo colaborador serão bloqueados automaticamente.
              </div>
            </div>
            <Button onClick={() => setFormOpen(true)} className="w-full">
              <Plus className="h-4 w-4 mr-2" /> Cadastrar novo período
            </Button>
          </CardContent>
        </Card>
        <VacationFormDialog
          open={formOpen}
          onOpenChange={setFormOpen}
          lockedFilialId={profile?.filial_id || null}
          allowAnyFilial={false}
          successMessage="Férias cadastradas com sucesso e encaminhadas para visualização gerencial."
        />
      </div>
    );
  }

  if (!canView && !canInsert) {
    return (
      <div className="text-center py-16 text-muted-foreground">
        Você não tem acesso à Agenda de Férias.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <PlaneTakeoff className="h-6 w-6" /> Agenda de Férias
          </h1>
          <p className="text-sm text-muted-foreground">
            Visão consolidada de férias do time por filial, semana e mês.
          </p>
        </div>
        <div className="flex gap-2">
          {canExport && (
            <Button variant="outline" onClick={handleExport}>
              <Download className="h-4 w-4 mr-2" /> Exportar Excel
            </Button>
          )}
          <Button onClick={() => setFormOpen(true)}>
            <Plus className="h-4 w-4 mr-2" /> Nova Férias
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiCard label="Em férias hoje" value={kpis.todayCount} icon={PlaneTakeoff} tone="amber"
          onClick={() => setKpiDetail({ title: 'Em férias hoje', items: kpis.todayL })} />
        <KpiCard label="Próximos 7 dias" value={kpis.next7} icon={CalendarDays} tone="blue"
          onClick={() => setKpiDetail({ title: 'Início nos próximos 7 dias', items: kpis.next7L })} />
        <KpiCard
          label={`No mês (${format(monthCursor, 'MMM/yy', { locale: ptBR })})`}
          value={kpis.monthCount}
          icon={CalendarDays}
          tone="emerald"
          onClick={() => setKpiDetail({ title: `Férias em ${format(monthCursor, "MMMM 'de' yyyy", { locale: ptBR })}`, items: kpis.monthL })}
        />
        <KpiCard label="Filiais no período" value={kpis.filiais} icon={Building2} tone="violet"
          onClick={() => setKpiDetail({ title: 'Colaboradores das filiais no período', items: [...kpis.monthL].sort((a, b) => (a.filial_name || '').localeCompare(b.filial_name || '')) })} />
      </div>

      {/* Filtros */}
      <Card>
        <CardContent className="pt-6 grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="md:col-span-3 lg:col-span-2">
            <Input placeholder="Buscar colaborador..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <MultiCheckFilter label="Divisional" allLabel="Todas as divisionais" options={divOptions}
            {...multi(divSel, divOptions.map((o) => o.value), (v) => { setDivSel(v); setFilialSel(null); })} />
          <MultiCheckFilter label="Filiais" allLabel="Todas as filiais" searchable
            options={filiaisFromData.map((f) => ({ value: f.id, label: f.nome }))}
            {...multi(filialSel, filiaisFromData.map((f) => f.id), setFilialSel)} />
          <MultiCheckFilter label="Funções" allLabel="Todas as funções"
            options={rolesFromData.map((r) => ({ value: r, label: displayRole(r) }))}
            {...multi(roleSel, rolesFromData, setRoleSel)} />
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os status</SelectItem>
              <SelectItem value="scheduled">Agendada</SelectItem>
              <SelectItem value="in_progress">Em andamento</SelectItem>
              <SelectItem value="completed">Concluída</SelectItem>
              <SelectItem value="cancelled">Cancelada</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Tabs defaultValue="overview" className="w-full">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="overview">Visão Geral</TabsTrigger>
          <TabsTrigger value="list">Lista</TabsTrigger>
          <TabsTrigger value="calendar">Calendário</TabsTrigger>
          <TabsTrigger value="week">Semana</TabsTrigger>
          <TabsTrigger value="filial">Resumo por Filial</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          {isLoading ? (
            <div className="p-8 text-center text-muted-foreground">Carregando...</div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-3">
              <OverviewGroup title="Em férias agora" tone="clients" icon={PlaneTakeoff} empty="Ninguém de férias hoje."
                items={overview.onVacation.map((o) => ({
                  v: o.v,
                  lines: [`${format(o.start, 'dd/MM/yyyy')} → ${format(o.end, 'dd/MM/yyyy')}`, `Retorno: ${format(o.returnDate, 'dd/MM/yyyy')}`],
                  badge: `${o.daysLeft} ${o.daysLeft === 1 ? 'dia restante' : 'dias restantes'}`,
                }))} />
              <OverviewGroup title="Próximas férias" tone="activities" icon={CalendarDays} empty="Nenhuma férias nos próximos 30 dias."
                items={overview.upcoming.map((o) => ({
                  v: o.v,
                  lines: [`${format(o.start, 'dd/MM/yyyy')} → ${format(o.end, 'dd/MM/yyyy')}`],
                  badge: o.daysUntil === 1 ? 'Começa amanhã' : `Começa em ${o.daysUntil} dias`,
                }))} />
              <OverviewGroup title="Próximos retornos" tone="visits" icon={Home} empty="Nenhum retorno previsto."
                items={overview.returns.map((o) => ({
                  v: o.v,
                  lines: [`Retorno: ${format(o.returnDate, 'dd/MM/yyyy')}`],
                  badge: o.daysUntil === 1 ? 'Volta amanhã' : `Volta em ${o.daysUntil} dias`,
                }))} />
            </div>
          )}
        </TabsContent>

        <TabsContent value="list">
          <Card>
            <CardContent className="p-0">
              {isLoading ? (
                <div className="p-8 text-center text-muted-foreground">Carregando...</div>
              ) : filtered.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground">Nenhum registro encontrado.</div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Colaborador</TableHead>
                        <TableHead>Cargo</TableHead>
                        <TableHead>Filial</TableHead>
                        <TableHead>Período</TableHead>
                        <TableHead className="text-center">Dias</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Criado por</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filtered.map((v) => (
                        <TableRow key={v.id}>
                          <TableCell className="font-medium">{v.employee_name}</TableCell>
                          <TableCell className="text-sm">{displayRole(v.employee_role)}</TableCell>
                          <TableCell className="text-sm">{v.filial_name || '—'}</TableCell>
                          <TableCell className="text-sm whitespace-nowrap">
                            {fmt(v.start_date)} → {fmt(v.end_date)}
                          </TableCell>
                          <TableCell className="text-center">{v.total_days}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className={statusMeta[v.status].className}>
                              {statusMeta[v.status].label}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {creatorMap[v.created_by] || '—'}
                          </TableCell>
                          <TableCell className="text-right space-x-1">
                            {canManage && v.status !== 'cancelled' && v.status !== 'completed' && (
                              <ConfirmButton
                                icon={Ban}
                                label="Cancelar"
                                title="Cancelar férias?"
                                description={`As férias de ${v.employee_name} serão marcadas como canceladas.`}
                                onConfirm={() => cancel.mutate(v.id)}
                              />
                            )}
                            {canManage && (
                              <ConfirmButton
                                icon={Trash2}
                                label="Excluir"
                                variant="destructive"
                                title="Excluir registro?"
                                description="Esta ação não pode ser desfeita."
                                onConfirm={() => del.mutate(v.id)}
                              />
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="calendar">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base capitalize">
                {format(monthCursor, "MMMM 'de' yyyy", { locale: ptBR })}
              </CardTitle>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setMonthCursor((d) => subMonths(d, 1))}>Anterior</Button>
                <Button size="sm" variant="outline" onClick={() => setMonthCursor(new Date())}>Hoje</Button>
                <Button size="sm" variant="outline" onClick={() => setMonthCursor((d) => addMonths(d, 1))}>Próximo</Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-7 gap-1 text-xs">
                {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => (
                  <div key={d} className="text-center font-semibold text-muted-foreground py-1">{d}</div>
                ))}
                {calendarDays.map((c, i) => {
                  const hasItems = c.items.length > 0;
                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={!hasItems}
                      onClick={() => hasItems && setDayDetail({ date: c.date, items: c.items })}
                      className={`min-h-[86px] rounded border p-1 text-left transition ${
                        c.inMonth ? 'bg-background' : 'bg-muted/30 text-muted-foreground'
                      } ${hasItems ? 'hover:border-primary cursor-pointer' : 'cursor-default'} ${
                        isToday(c.date) ? 'ring-2 ring-primary' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium">{format(c.date, 'd')}</span>
                        {hasItems && (
                          <span className="text-[10px] rounded-full bg-primary/10 text-primary px-1.5">
                            {c.items.length}
                          </span>
                        )}
                      </div>
                      <div className="space-y-0.5 mt-1">
                        {c.items.slice(0, 2).map((it) => (
                          <div
                            key={it.id}
                            className={`truncate text-[10px] rounded px-1 py-0.5 ${statusMeta[it.status].className}`}
                            title={`${it.employee_name} — ${it.filial_name || ''}`}
                          >
                            {it.employee_name.split(' ')[0]}
                          </div>
                        ))}
                        {c.items.length > 2 && (
                          <div className="text-[10px] text-muted-foreground">+{c.items.length - 2}</div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="week">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">
                Semana de {format(weekView.wStart, 'dd/MM')} a {format(weekView.wEnd, 'dd/MM/yyyy')}
              </CardTitle>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setMonthCursor((d) => addDays(d, -7))}>Anterior</Button>
                <Button size="sm" variant="outline" onClick={() => setMonthCursor(new Date())}>Hoje</Button>
                <Button size="sm" variant="outline" onClick={() => setMonthCursor((d) => addDays(d, 7))}>Próxima</Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {weekView.groups.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground text-sm">
                  Nenhuma férias nesta semana.
                </div>
              ) : (
                weekView.groups.map((g) => (
                  <div key={g.name}>
                    <div className="flex items-center gap-2 mb-2 text-sm font-semibold">
                      <MapPin className="h-4 w-4 text-muted-foreground" /> {g.name}
                      <Badge variant="secondary">{g.items.length}</Badge>
                    </div>
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Colaborador</TableHead>
                            <TableHead>Cargo</TableHead>
                            <TableHead>Início</TableHead>
                            <TableHead>Fim</TableHead>
                            <TableHead className="text-center">Dias</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {g.items.map((v) => (
                            <TableRow key={v.id}>
                              <TableCell className="font-medium">{v.employee_name}</TableCell>
                              <TableCell className="text-sm">{displayRole(v.employee_role)}</TableCell>
                              <TableCell className="text-sm">{fmt(v.start_date)}</TableCell>
                              <TableCell className="text-sm">{fmt(v.end_date)}</TableCell>
                              <TableCell className="text-center">{v.total_days}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="filial">
          <Card>
            <CardContent className="p-0">
              {byFilial.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground">Nenhum registro para resumir.</div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Filial</TableHead>
                      <TableHead className="text-center">Colaboradores</TableHead>
                      <TableHead className="text-center">Períodos ativos</TableHead>
                      <TableHead className="text-center">Agendadas</TableHead>
                      <TableHead>Próximo início</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {byFilial.map((f) => {
                      const open = expandedFilial.has(f.key);
                      const simul = simultaneous.has(f.key);
                      return (
                      <React.Fragment key={f.key}>
                      <TableRow className={`cursor-pointer ${simul ? 'bg-metric-clients-soft/60' : ''}`} onClick={() => toggleFilial(f.key)}>
                        <TableCell className="font-medium">
                          <button type="button" className="flex items-center gap-2 text-left" aria-expanded={open}>
                            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                            <Building2 className="h-4 w-4 text-muted-foreground" /> {f.name}
                            {simul && (
                              <Badge variant="outline" className="border-metric-clients/40 text-metric-clients gap-1">
                                <AlertTriangle className="h-3 w-3" /> Férias simultâneas
                              </Badge>
                            )}
                          </button>
                        </TableCell>
                        <TableCell className="text-center">{f.total}</TableCell>
                        <TableCell className="text-center">{f.active}</TableCell>
                        <TableCell className="text-center">{f.scheduled}</TableCell>
                        <TableCell className="text-sm">
                          {f.nextStart ? (
                            <>
                              {format(f.nextStart, 'dd/MM/yyyy')}{' '}
                              <span className="text-muted-foreground text-xs">
                                (em {differenceInCalendarDays(f.nextStart, new Date())} d)
                              </span>
                            </>
                          ) : '—'}
                        </TableCell>
                      </TableRow>
                      {open && (
                        <TableRow className="bg-muted/30 hover:bg-muted/30">
                          <TableCell colSpan={5} className="p-3">
                            <div className="grid gap-2 sm:grid-cols-2">
                              {filialItems(f.key).map((v) => (
                                <div key={v.id} className="flex items-center justify-between gap-2 rounded-md border bg-background px-3 py-2 text-sm">
                                  <div className="min-w-0">
                                    <div className="font-medium truncate">{v.employee_name}</div>
                                    <div className="text-xs text-muted-foreground">
                                      {displayRole(v.employee_role)} · {fmt(v.start_date)} → {fmt(v.end_date)}
                                    </div>
                                  </div>
                                  <Badge variant="outline" className={statusMeta[v.status].className}>{statusMeta[v.status].label}</Badge>
                                </div>
                              ))}
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                      </React.Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <VacationFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        lockedFilialId={null}
        allowAnyFilial
      />

      <Dialog open={!!kpiDetail} onOpenChange={(o) => !o && setKpiDetail(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="first-letter:uppercase">{kpiDetail?.title}</DialogTitle></DialogHeader>
          {kpiDetail && (kpiDetail.items.length === 0 ? (
            <div className="py-6 text-center text-sm text-muted-foreground">Nenhum colaborador.</div>
          ) : (
            <div className="space-y-2">
              {kpiDetail.items.map((v) => (
                <div key={v.id} className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{v.employee_name}</div>
                    <div className="text-xs text-muted-foreground">
                      {v.filial_name || 'Sem filial'} · {displayRole(v.employee_role)} · {fmt(v.start_date)} → {fmt(v.end_date)}
                    </div>
                  </div>
                  <Badge variant="outline" className={statusMeta[v.status].className}>{statusMeta[v.status].label}</Badge>
                </div>
              ))}
            </div>
          ))}
        </DialogContent>
      </Dialog>

      {/* Detalhe de dia do calendário */}
      <Dialog open={!!dayDetail} onOpenChange={(o) => !o && setDayDetail(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {dayDetail && format(dayDetail.date, "dd 'de' MMMM 'de' yyyy", { locale: ptBR })}
            </DialogTitle>
          </DialogHeader>
          {dayDetail && (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Colaborador</TableHead>
                    <TableHead>Cargo</TableHead>
                    <TableHead>Filial</TableHead>
                    <TableHead>Período</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dayDetail.items.map((v) => (
                    <TableRow key={v.id}>
                      <TableCell className="font-medium">{v.employee_name}</TableCell>
                      <TableCell className="text-sm">{displayRole(v.employee_role)}</TableCell>
                      <TableCell className="text-sm">{v.filial_name || '—'}</TableCell>
                      <TableCell className="text-sm whitespace-nowrap">
                        {fmt(v.start_date)} → {fmt(v.end_date)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

interface KpiCardProps {
  label: string;
  value: number | string;
  icon: React.ComponentType<{ className?: string }>;
  tone: 'blue' | 'amber' | 'emerald' | 'violet';
  onClick?: () => void;
}
const toneMap: Record<KpiCardProps['tone'], string> = {
  blue: 'bg-blue-50 text-blue-700 border-blue-100',
  amber: 'bg-amber-50 text-amber-700 border-amber-100',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  violet: 'bg-violet-50 text-violet-700 border-violet-100',
};
const KpiCard: React.FC<KpiCardProps> = ({ label, value, icon: Icon, tone, onClick }) => (
  <Card
    className={`${toneMap[tone]} ${onClick ? 'cursor-pointer transition hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring' : ''}`}
    role={onClick ? 'button' : undefined}
    tabIndex={onClick ? 0 : undefined}
    aria-label={onClick ? `Ver colaboradores: ${label}` : undefined}
    onClick={onClick}
    onKeyDown={(e) => { if (onClick && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onClick(); } }}
  >
    <CardContent className="pt-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs uppercase tracking-wide opacity-70">{label}</div>
          <div className="text-2xl font-bold mt-1">{value}</div>
        </div>
        <Icon className="h-6 w-6 opacity-70" />
      </div>
    </CardContent>
  </Card>
);

const groupTone = {
  clients: { wrap: 'border-metric-clients/25 bg-metric-clients-soft/50', head: 'text-metric-clients', badge: 'bg-metric-clients-soft text-metric-clients border-metric-clients/30' },
  activities: { wrap: 'border-metric-activities/25 bg-metric-activities-soft/50', head: 'text-metric-activities', badge: 'bg-metric-activities-soft text-metric-activities border-metric-activities/30' },
  visits: { wrap: 'border-metric-visits/25 bg-metric-visits-soft/50', head: 'text-metric-visits', badge: 'bg-metric-visits-soft text-metric-visits border-metric-visits/30' },
} as const;
const OverviewGroup: React.FC<{
  title: string; tone: keyof typeof groupTone; icon: React.ComponentType<{ className?: string }>; empty: string;
  items: { v: VacationRow; lines: string[]; badge: string }[];
}> = ({ title, tone, icon: Icon, empty, items }) => {
  const t = groupTone[tone];
  return (
    <Card className={t.wrap}>
      <CardHeader className="pb-3">
        <CardTitle className={`flex items-center gap-2 text-base ${t.head}`}>
          <Icon className="h-5 w-5" /> {title}
          <Badge variant="outline" className={`ml-auto ${t.badge}`}>{items.length}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {items.length === 0 ? (
          <div className="py-6 text-center text-sm text-muted-foreground">{empty}</div>
        ) : items.map(({ v, lines, badge }) => (
          <div key={v.id} className="rounded-lg border bg-card px-3 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold leading-tight">{v.employee_name}</div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {v.filial_name || 'Sem filial'} · {displayRole(v.employee_role)}
                </div>
              </div>
              <Badge variant="outline" className={`shrink-0 whitespace-nowrap ${t.badge}`}>{badge}</Badge>
            </div>
            {lines.map((l) => <div key={l} className="text-sm mt-1">{l}</div>)}
          </div>
        ))}
      </CardContent>
    </Card>
  );
};

interface ConfirmButtonProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  title: string;
  description: string;
  onConfirm: () => void;
  variant?: 'default' | 'destructive' | 'outline';
}
const ConfirmButton: React.FC<ConfirmButtonProps> = ({ icon: Icon, label, title, description, onConfirm, variant = 'outline' }) => (
  <AlertDialog>
    <AlertDialogTrigger asChild>
      <Button size="sm" variant={variant}>
        <Icon className="h-3.5 w-3.5 mr-1" /> {label}
      </Button>
    </AlertDialogTrigger>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Voltar</AlertDialogCancel>
        <AlertDialogAction onClick={onConfirm}>Confirmar</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
);

export default VacationsPage;
