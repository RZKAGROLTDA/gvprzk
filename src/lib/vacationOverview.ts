/**
 * Regras de apresentação da Agenda de Férias (Visão Geral e Resumo por Filial).
 * Apenas agrupa os registros já liberados ao usuário; não altera regras de férias.
 */
import { addDays, differenceInCalendarDays, isValid, parseISO } from 'date-fns';

export interface VacationLike {
  id: string;
  employee_name: string;
  employee_user_id?: string | null;
  filial_id: string | null;
  start_date: string;
  end_date: string;
  status: string;
}

export const parseVacationDate = (iso?: string | null): Date | null => {
  if (!iso) return null;
  const d = parseISO(iso);
  if (!isValid(d)) return null;
  const y = d.getFullYear();
  return y < 1900 || y > 2200 ? null : d;
};

const dayStart = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

export interface OnVacationItem<T> { v: T; start: Date; end: Date; returnDate: Date; daysLeft: number }
export interface UpcomingItem<T> { v: T; start: Date; end: Date; daysUntil: number }
export interface ReturnItem<T> { v: T; returnDate: Date; daysUntil: number }

/** Em férias agora, próximas férias (até `horizonDays`) e próximos retornos. */
export function buildOverview<T extends VacationLike>(rows: T[], now = new Date(), horizonDays = 30) {
  const today = dayStart(now);
  const limit = addDays(today, horizonDays);
  const onVacation: OnVacationItem<T>[] = [];
  const upcoming: UpcomingItem<T>[] = [];
  const returns: ReturnItem<T>[] = [];
  for (const v of rows) {
    if (v.status === 'cancelled') continue;
    const start = parseVacationDate(v.start_date);
    const end = parseVacationDate(v.end_date);
    if (!start || !end) continue;
    const returnDate = addDays(end, 1);
    if (start <= today && today <= end) {
      // Dias restantes incluem o dia de hoje
      onVacation.push({ v, start, end, returnDate, daysLeft: differenceInCalendarDays(end, today) + 1 });
      returns.push({ v, returnDate, daysUntil: differenceInCalendarDays(returnDate, today) });
    } else if (start > today && start <= limit) {
      upcoming.push({ v, start, end, daysUntil: differenceInCalendarDays(start, today) });
    }
  }
  onVacation.sort((a, b) => a.end.getTime() - b.end.getTime());
  upcoming.sort((a, b) => a.daysUntil - b.daysUntil);
  returns.sort((a, b) => a.daysUntil - b.daysUntil);
  return { onVacation, upcoming, returns };
}

/** Filiais com ao menos dois colaboradores diferentes de férias em dias coincidentes. */
export function filiaisWithSimultaneous<T extends VacationLike>(rows: T[]): Set<string> {
  const byFilial = new Map<string, { who: string; s: number; e: number }[]>();
  for (const v of rows) {
    if (v.status === 'cancelled') continue;
    const s = parseVacationDate(v.start_date);
    const e = parseVacationDate(v.end_date);
    if (!s || !e) continue;
    const key = v.filial_id || 'sem-filial';
    const who = v.employee_user_id || v.employee_name.trim().toLowerCase();
    const list = byFilial.get(key) || [];
    list.push({ who, s: s.getTime(), e: e.getTime() });
    byFilial.set(key, list);
  }
  const out = new Set<string>();
  byFilial.forEach((list, key) => {
    for (let i = 0; i < list.length && !out.has(key); i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (a.who !== b.who && a.s <= b.e && b.s <= a.e) { out.add(key); break; }
      }
  });
  return out;
}
