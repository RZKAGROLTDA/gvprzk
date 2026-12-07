import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  format, parseISO, isValid, startOfMonth, endOfMonth, addMonths, subMonths, addDays,
  differenceInCalendarDays, isWeekend, isToday,
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import type { VacationRow, VacationStatus } from '@/hooks/useVacations';

const barClass: Record<VacationStatus, string> = {
  in_progress: 'bg-orange-500 text-white',
  scheduled: 'bg-blue-600 text-white',
  completed: 'bg-emerald-600 text-white',
  cancelled: 'bg-slate-300 text-slate-700',
};
const statusLabel: Record<VacationStatus, string> = {
  in_progress: 'Em andamento', scheduled: 'Agendada', completed: 'Concluída', cancelled: 'Cancelada',
};

const parse = (iso?: string | null) => {
  if (!iso) return null;
  const d = parseISO(iso);
  return isValid(d) && d.getFullYear() > 1900 && d.getFullYear() < 2200 ? d : null;
};

interface Props {
  rows: VacationRow[];
  displayRole: (r?: string | null) => string;
}

export const VacationGantt: React.FC<Props> = ({ rows, displayRole }) => {
  const [cursor, setCursor] = useState(new Date());
  const [mode, setMode] = useState<'month' | 'half'>('month');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [detail, setDetail] = useState<VacationRow | null>(null);

  const { start, end } = useMemo(() => {
    const ms = startOfMonth(cursor), me = endOfMonth(cursor);
    if (mode === 'month') return { start: ms, end: me };
    return cursor.getDate() <= 15
      ? { start: ms, end: addDays(ms, 14) }
      : { start: addDays(ms, 15), end: me };
  }, [cursor, mode]);
  const days = useMemo(() => {
    const n = differenceInCalendarDays(end, start) + 1;
    return Array.from({ length: n }, (_, i) => addDays(start, i));
  }, [start, end]);
  const colW = mode === 'month' ? 34 : 64;
  const trackW = days.length * colW;

  const go = (dir: 1 | -1) => setCursor((c) => {
    if (mode === 'month') return dir > 0 ? addMonths(c, 1) : subMonths(c, 1);
    const ms = startOfMonth(c);
    if (c.getDate() <= 15) return dir > 0 ? addDays(ms, 15) : addDays(startOfMonth(subMonths(c, 1)), 15);
    return dir > 0 ? startOfMonth(addMonths(c, 1)) : ms;
  });

  const groups = useMemo(() => {
    const map = new Map<string, { key: string; name: string; items: { v: VacationRow; s: Date; e: Date }[] }>();
    rows.forEach((v) => {
      const s = parse(v.start_date), e = parse(v.end_date);
      if (!s || !e || e < start || s > end) return;
      const key = v.filial_id || 'sem-filial';
      if (!map.has(key)) map.set(key, { key, name: v.filial_name || 'Sem filial', items: [] });
      map.get(key)!.items.push({ v, s, e });
    });
    return Array.from(map.values())
      .map((g) => {
        const counts = days.map((d) => g.items.filter((i) => i.v.status !== 'cancelled' && i.s <= d && i.e >= d).length);
        const people = new Map<string, { label: string; role: string | null; items: typeof g.items }>();
        g.items.forEach((i) => {
          const pk = i.v.employee_user_id || i.v.employee_name;
          if (!people.has(pk)) people.set(pk, { label: i.v.employee_name, role: i.v.employee_role, items: [] });
          people.get(pk)!.items.push(i);
        });
        return { ...g, counts, people: Array.from(people.values()).sort((a, b) => a.label.localeCompare(b.label)) };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [rows, start, end, days]);

  const toggle = (k: string) => setCollapsed((p) => { const n = new Set(p); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const todayIdx = days.findIndex((d) => isToday(d));
  const NAME_W = 240;

  const DayBg = () => (
    <div className="absolute inset-0 flex pointer-events-none">
      {days.map((d, i) => (
        <div key={i} style={{ width: colW }} className={`h-full border-r border-border/40 ${isWeekend(d) ? 'bg-muted/60' : ''}`} />
      ))}
      {todayIdx >= 0 && (
        <div className="absolute top-0 bottom-0 w-0.5 bg-red-500" style={{ left: todayIdx * colW + colW / 2 }} />
      )}
    </div>
  );

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base capitalize">
          {format(start, "MMMM 'de' yyyy", { locale: ptBR })}
          {mode === 'half' && <span className="ml-2 text-sm font-normal text-muted-foreground">({format(start, 'dd')}–{format(end, 'dd')})</span>}
        </CardTitle>
        <div className="flex flex-wrap gap-2">
          <div className="flex rounded-md border">
            <Button size="sm" variant={mode === 'month' ? 'default' : 'ghost'} onClick={() => setMode('month')}>Mensal</Button>
            <Button size="sm" variant={mode === 'half' ? 'default' : 'ghost'} onClick={() => setMode('half')}>Quinzenal</Button>
          </div>
          <Button size="sm" variant="outline" onClick={() => go(-1)} aria-label="Período anterior"><ChevronLeft className="h-4 w-4" />Anterior</Button>
          <Button size="sm" variant="outline" onClick={() => setCursor(new Date())}>Hoje</Button>
          <Button size="sm" variant="outline" onClick={() => go(1)} aria-label="Próximo período">Próximo<ChevronRight className="h-4 w-4" /></Button>
        </div>
      </CardHeader>
      <CardContent>
        <div className="mb-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-orange-500" />Em andamento</span>
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-blue-600" />Agendada</span>
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-emerald-600" />Concluída</span>
          <span className="flex items-center gap-1"><span className="h-3 w-0.5 bg-red-500" />Hoje</span>
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-muted" />Fim de semana</span>
        </div>
        {groups.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma férias neste período com os filtros selecionados.</p>
        ) : (
          <div className="overflow-x-auto rounded border">
            <div style={{ width: NAME_W + trackW }} className="text-xs">
              {/* Cabeçalho de dias */}
              <div className="flex border-b bg-background sticky top-0 z-20">
                <div style={{ width: NAME_W }} className="sticky left-0 z-30 shrink-0 border-r bg-background px-2 py-1 font-semibold">Colaborador</div>
                {days.map((d, i) => (
                  <div key={i} style={{ width: colW }} className={`shrink-0 border-r border-border/40 py-1 text-center ${isWeekend(d) ? 'bg-muted/60' : ''} ${isToday(d) ? 'font-bold text-red-600' : ''}`}>
                    <div>{format(d, 'd')}</div>
                    <div className="text-[10px] uppercase text-muted-foreground">{format(d, 'EEEEE', { locale: ptBR })}</div>
                  </div>
                ))}
              </div>
              {groups.map((g) => {
                const open = !collapsed.has(g.key);
                return (
                  <div key={g.key}>
                    <div className="flex border-b bg-muted/30">
                      <button type="button" onClick={() => toggle(g.key)} style={{ width: NAME_W }}
                        className="sticky left-0 z-10 flex shrink-0 items-center gap-1 border-r bg-muted px-2 py-1.5 text-left font-semibold">
                        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                        <span className="truncate">{g.name}</span>
                        <Badge variant="secondary" className="ml-auto text-[10px]">{g.people.length}</Badge>
                      </button>
                      {g.counts.map((c, i) => (
                        <div key={i} style={{ width: colW }} title={`${c} de férias em ${format(days[i], 'dd/MM')}`}
                          className={`shrink-0 border-r border-border/40 py-1.5 text-center font-medium ${c >= 2 ? 'text-orange-700 bg-orange-100' : c === 1 ? 'text-foreground' : 'text-muted-foreground/50'}`}>
                          {c || '·'}
                        </div>
                      ))}
                    </div>
                    {open && g.people.map((p) => (
                      <div key={p.label + g.key} className="flex border-b">
                        <div style={{ width: NAME_W }} className="sticky left-0 z-10 shrink-0 border-r bg-background px-2 py-1">
                          <div className="truncate font-medium" title={p.label}>{p.label}</div>
                          <div className="truncate text-[10px] text-muted-foreground">{displayRole(p.role)}</div>
                        </div>
                        <div className="relative h-10 shrink-0" style={{ width: trackW }}>
                          <DayBg />
                          {p.items.map(({ v, s, e }) => {
                            const from = s < start ? start : s;
                            const to = e > end ? end : e;
                            const left = differenceInCalendarDays(from, start) * colW + 2;
                            const width = (differenceInCalendarDays(to, from) + 1) * colW - 4;
                            const label = `${format(s, 'dd/MM')} – ${format(e, 'dd/MM')}`;
                            return (
                              <button key={v.id} type="button" onClick={() => setDetail(v)}
                                title={`${v.employee_name}: ${label}`}
                                style={{ left, width }}
                                className={`absolute top-1.5 h-7 overflow-hidden whitespace-nowrap rounded px-1.5 text-[11px] font-medium shadow-sm hover:opacity-90 ${barClass[v.status]}`}>
                                {width >= 80 ? label : ''}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Detalhes das férias</DialogTitle></DialogHeader>
          {detail && (() => {
            const s = parse(detail.start_date), e = parse(detail.end_date);
            const rows: [string, React.ReactNode][] = [
              ['Nome', detail.employee_name],
              ['Filial', detail.filial_name || '—'],
              ['Função', displayRole(detail.employee_role)],
              ['Início', s ? format(s, 'dd/MM/yyyy') : '—'],
              ['Término', e ? format(e, 'dd/MM/yyyy') : '—'],
              ['Retorno', e ? format(addDays(e, 1), 'dd/MM/yyyy') : '—'],
              ['Dias', detail.total_days],
              ['Status', statusLabel[detail.status]],
            ];
            return (
              <dl className="grid grid-cols-[110px_1fr] gap-y-2 text-sm">
                {rows.map(([k, val]) => (<React.Fragment key={k}><dt className="text-muted-foreground">{k}</dt><dd className="font-medium">{val}</dd></React.Fragment>))}
              </dl>
            );
          })()}
        </DialogContent>
      </Dialog>
    </Card>
  );
};
