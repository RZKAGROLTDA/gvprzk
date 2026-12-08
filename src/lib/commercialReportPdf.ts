/** PDF do resumo comercial com jsPDF nativo (sem autotable), mesmos blocos da pré-visualização. */
import { formatCommercialPercent, performanceBand } from '@/lib/myDayPerformance';
import { activityLine, formatHours, formatInt, formatMoney, type ActivityProgress, type CommercialReport } from '@/lib/commercialReport';

type RGB = [number, number, number];
// Mesmos tons da classificação de desempenho (tema claro), fixos para impressão.
const BAND: Record<string, RGB> = { low: [184, 30, 30], attention: [186, 78, 8], moderate: [155, 112, 8], high: [18, 120, 80] };
const PRIMARY: RGB = [22, 101, 52];
const MUTED: RGB = [110, 110, 110];
const DANGER: RGB = [184, 30, 30];
const toneOf = (v: number | null): RGB => (v === null ? MUTED : BAND[performanceBand(v)]);

export async function commercialReportPdf(r: CommercialReport): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, M = 14, CW = W - M * 2;
  let y = 0;
  const ensure = (h: number) => { if (y + h > 285) { doc.addPage(); y = 16; } };
  const text = (s: string, x: number, yy: number, size = 10, color: RGB = [30, 30, 30], bold = false, align: 'left' | 'right' = 'left') => {
    doc.setFontSize(size); doc.setTextColor(...color); doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.text(s, x, yy, { align });
  };
  const section = (n: number, title: string) => {
    ensure(16); y += 4;
    doc.setFillColor(...PRIMARY); doc.circle(M + 2.5, y - 1.3, 2.5, 'F');
    text(String(n), M + 2.5, y, 8, [255, 255, 255], true);
    text(title, M + 7, y, 11, [30, 30, 30], true); y += 3;
    doc.setDrawColor(220, 220, 220); doc.line(M, y, W - M, y); y += 5;
  };
  const bar = (label: string, a: ActivityProgress) => {
    ensure(14);
    text(label, M, y, 10); text(formatCommercialPercent(a.percent), W - M, y, 10, toneOf(a.percent), true, 'right'); y += 2;
    if (a.percent !== null) {
      doc.setFillColor(232, 232, 232); doc.roundedRect(M, y, CW, 2.5, 1, 1, 'F');
      doc.setFillColor(...toneOf(a.percent)); doc.roundedRect(M, y, Math.max(1, CW * a.percent / 100), 2.5, 1, 1, 'F');
    }
    y += 6; text(activityLine(a), M, y, 8, MUTED); y += 6;
  };
  const grid = (items: { label: string; value: string; sub?: string; danger?: boolean }[], cols: number) => {
    const gap = 3, w = (CW - gap * (cols - 1)) / cols, h = 17;
    for (let i = 0; i < items.length; i += cols) {
      ensure(h + 3);
      items.slice(i, i + cols).forEach((it, j) => {
        const x = M + j * (w + gap);
        if (it.danger) { doc.setFillColor(253, 236, 236); doc.setDrawColor(...DANGER); } else { doc.setFillColor(248, 248, 248); doc.setDrawColor(225, 225, 225); }
        doc.roundedRect(x, y, w, h, 1.5, 1.5, 'FD');
        text(it.label, x + 2.5, y + 4.5, 7.5, MUTED);
        text(it.value, x + 2.5, y + 10.5, 12, it.danger ? DANGER : [30, 30, 30], true);
        if (it.sub) text(it.sub, x + 2.5, y + 14.8, 7.5, it.danger ? DANGER : MUTED);
      });
      y += h + 3;
    }
  };

  // 1. Cabeçalho
  doc.setFillColor(...PRIMARY); doc.rect(0, 0, W, 30, 'F');
  text('GVPS | RZK', M, 9, 8, [220, 240, 228], true);
  text(r.title, M, 17, 15, [255, 255, 255], true);
  if (r.subtitle) text(r.subtitle, M, 23, 9, [235, 245, 238]);
  text(`Período: ${r.period}`, W - M, 23, 9, [235, 245, 238], false, 'right');
  y = 36;

  if (r.planning) { section(0, 'Metas da nova semana'); grid([{label:'Visitas',value:r.planning.visits === null ? 'Não se aplica' : formatInt(r.planning.visits)},{label:'Ligações',value:r.planning.calls === null ? 'Não se aplica' : formatInt(r.planning.calls)}],2); }
  section(1, 'Desempenho comercial');
  text(formatCommercialPercent(r.overall), M, y + 6, 26, toneOf(r.overall), true);
  text('desempenho geral', M + 48, y + 6, 9, MUTED); y += 14;
  bar('Visitas', r.visits); bar('Ligações', r.calls);

  section(2, 'Resultados comerciais');
  if (r.results) {
    const x = r.results;
    grid([
      { label: 'Clientes contatados', value: formatInt(x.uniqueClients), sub: x.clientsMayRepeat ? 'soma dos recortes' : undefined },
      { label: 'Oportunidades geradas', value: formatInt(x.opportunities) },
      { label: 'Taxa de conversão', value: x.conversion === null ? '—' : formatCommercialPercent(x.conversion) },
      { label: 'Vendas realizadas', value: formatInt(x.sales.count), sub: formatMoney(x.sales.value) },
      { label: 'Vendas perdidas', value: formatInt(x.lost.count), sub: formatMoney(x.lost.value), danger: true },
      { label: 'Oportunidades em aberto', value: formatInt(x.open.count), sub: formatMoney(x.open.value) },
    ], 3);
  } else { text('Resultados indisponíveis.', M, y, 9, MUTED); y += 6; }
  text('Vendas conforme registros do CRM; não representam faturamento do ERP.', M, y, 7.5, MUTED); y += 4;

  section(3, 'Pendências');
  grid([
    { label: 'Visitas pendentes', value: formatInt(r.pending.visits) }, { label: 'Ligações pendentes', value: formatInt(r.pending.calls) },
    { label: 'Retornos atrasados', value: formatInt(r.pending.returns) }, { label: 'Ações atrasadas', value: formatInt(r.pending.actions) },
    { label: 'Total', value: formatInt(r.pending.total) },
  ], 5);

  if (r.training) {
    const t = r.training;
    section(4, 'Treinamentos');
    grid([
      { label: 'Meta anual', value: t.goalHours > 0 ? formatHours(t.goalHours) : 'Não definida' },
      { label: 'Realizadas', value: formatHours(t.realizedHours) }, { label: 'Restantes', value: formatHours(t.remainingHours) },
      { label: 'Pendentes', value: formatInt(t.pendingCount), sub: `${formatHours(t.weeklyHours)} por semana` },
    ], 4);
    bar('Conclusão', { realized: t.realizedHours, goal: t.goalHours || null, percent: t.percent });
  }

  if (r.members?.length) {
    section(5, 'Resumo gerencial — desempenho individual');
    r.members.forEach((m, i) => {
      ensure(6);
      text(`${i + 1}. ${m.name}${m.filial ? ` · ${m.filial}` : ''}`.slice(0, 80), M, y, 9);
      text(formatCommercialPercent(m.overall), W - M, y, 9, toneOf(m.overall), true, 'right'); y += 5.5;
    });
  }
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) { doc.setPage(p); text(`Gerado em ${r.generatedAt} · página ${p}/${pages}`, W - M, 292, 7, MUTED, false, 'right'); }
  return doc.output('blob');
}
