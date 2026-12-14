import { formatDateToLocal } from './utils';

/** Activities may be recorded up to this many business days (Mon–Fri) before today. */
export const RETROACTIVE_BUSINESS_DAYS = 3;

/** Earliest allowed realization date (YYYY-MM-DD), counting back business days only. */
export function earliestRetroactiveDate(today: Date = new Date(), days = RETROACTIVE_BUSINESS_DAYS): string {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let left = days;
  while (left > 0) {
    d.setDate(d.getDate() - 1);
    const wd = d.getDay();
    if (wd !== 0 && wd !== 6) left--;
  }
  return formatDateToLocal(d);
}

export function isAllowedRealizationDate(value: string, today: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return value >= earliestRetroactiveDate(today) && value <= formatDateToLocal(today);
}
