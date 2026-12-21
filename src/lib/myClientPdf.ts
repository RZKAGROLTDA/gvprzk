import { clientMetrics, clientProductTotals, clientTimeline, CLIENT_TYPE, money, type ClientDetail } from '@/lib/myClients';
import { clientAttention, clientDistribution, clientHeader, clientTopics, topicLabel } from '@/lib/clientSummary';
import { formatDateDisplay } from '@/lib/utils';
export type ClientPdfKind = 'onepage' | 'history' | 'full';
type RGB = [number, number, number];
const GREEN: RGB = [22, 101, 52], INK: RGB = [30, 30, 30], GRAY: RGB = [110, 110, 110], LINE: RGB = [222, 226, 230], TRACK: RGB = [233, 237, 242], AMBER: RGB = [217, 119, 6], RED: RGB = [185, 28, 28];
const TITLE: Record<ClientPdfKind, string> = { onepage: 'One Page — Resumo Executivo', history: 'Histórico de Interações', full: 'Relatório Completo do Cliente' };

/** PDFs de Meus Clientes: somente dados registrados e regras fixas, sem IA. */
export async function myClientPdf(d: ClientDetail, kind: ClientPdfKind, period: string, periodEnd: string | null = null): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const m = 14, w = 182; let y = 34;
  const a = clientMetrics(d), topics = clientTopics(d), att = clientAttention(d, periodEnd), dist = clientDistribution(a), head = clientHeader(d), timeline = clientTimeline(d);
  const font = (size: number, bold = false, color: RGB = INK) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...color); };
  const header = () => {
    doc.setFillColor(...GREEN); doc.rect(0, 0, 210, 27, 'F');
    font(8, false, [255, 255, 255]); doc.text('GVPS | RZK', m, 7); doc.text(TITLE[kind], 210 - m, 7, { align: 'right' });
    font(14, true, [255, 255, 255]); doc.text((doc.splitTextToSize(d.client?.name || 'Cliente', w) as string[])[0], m, 15);
    font(8, false, [255, 255, 255]); doc.text(`Código ${d.client?.code || 'não informado'}  ·  Período: ${period}`, m, 22);
  };
  const ensure = (h: number) => { if (y + h > 282) { doc.addPage(); header(); y = 34; } };
  const text = (s: string, size = 8.5, bold = false, color: RGB = INK, x = m, width = w) => { font(size, bold, color); for (const l of doc.splitTextToSize(s, width) as string[]) { ensure(size * 0.5); doc.text(l, x, y); y += size * 0.45; } y += 1; };
  const section = (s: string) => { ensure(12); y += 2; font(10, true, GREEN); doc.text(s, m, y); doc.setDrawColor(...LINE); doc.line(m, y + 1.5, m + w, y + 1.5); y += 6.5; };
  const cards = (items: [string, string, RGB?][]) => {
    ensure(17); const gap = 3, cw = (w - gap * (items.length - 1)) / items.length;
    items.forEach(([label, value, color], k) => { const x = m + k * (cw + gap); doc.setDrawColor(...LINE); doc.roundedRect(x, y, cw, 14, 1.5, 1.5, 'S'); font(7, false, GRAY); doc.text(label, x + 3, y + 4.5); font(value.length > 12 ? 9.5 : 12, true, color || INK); doc.text(value, x + 3, y + 11); });
    y += 17;
  };
  const summary = () => {
    text(`Filial: ${head.filial}  ·  Vendedor: ${head.seller}  ·  Último contato: ${formatDateDisplay(a.last) || '—'}  ·  Frequência: ${a.frequency === null ? 'sem contatos suficientes' : Math.round(a.frequency) + ' dias entre contatos'}`, 8, false, GRAY);
    y += 1;
    cards([['Visitas', String(a.visits)], ['Ligações', String(a.calls)], ['Checklists', String(a.checklists)], ['POPs', String(a.pops)]]);
    section('Negociações originadas no período');
    cards([['Ofertado', money(a.offered)], ['Vendido', money(a.accumulated), GREEN], ['Em Negociação', money(a.balance), AMBER], ['Perdido', money(a.lost), RED]]);
    if (dist) {
      ensure(10); let x = m; const colors: Record<string, RGB> = { sold: GREEN, open: AMBER, lost: RED };
      for (const p of dist) { const pw = w * p.pct / 100; if (pw > 0) { doc.setFillColor(...colors[p.key]); doc.rect(x, y, pw, 3, 'F'); x += pw; } }
      y += 7; font(7, false, GRAY); doc.text(dist.map(p => `${p.label} ${p.pct.toLocaleString('pt-BR')}%`).join('   ·   '), m, y); y += 5.5;
    }
    text(`Vendido no período, pelas datas comerciais: ${money(a.periodSold)}`, 8.5, true);
    section('Principais assuntos abordados');
    const max = Math.max(1, ...topics.list.map(t => t.count));
    for (const t of topics.list) { ensure(6); font(8); doc.text(t.label, m, y + 2.8); doc.setFillColor(...TRACK); doc.rect(m + 72, y, 98, 3.2, 'F'); doc.setFillColor(...GREEN); doc.rect(m + 72, y, 98 * t.count / max, 3.2, 'F'); font(8, true); doc.text(String(t.count), m + w, y + 2.8, { align: 'right' }); y += 5.2; }
    if (!topics.list.length) text('Sem interações no período.', 8, false, GRAY);
    else { y += 2.5; text('Quantidade de interações com menção a cada assunto; não indica venda nem necessidade confirmada.', 7, false, GRAY); }
    section('Pontos de atenção');
    const points: string[] = [];
    if (att.daysWithoutVisit !== null) points.push(`${att.daysWithoutVisit} dias sem visita (última em ${formatDateDisplay(att.lastVisit)})`);
    if (att.noVisit) points.push('Nenhuma visita registrada no histórico consultado');
    if (att.overdueReturns) points.push(`Retornos vencidos: ${att.overdueReturns}`);
    if (att.openNegotiations) points.push(`Negociações abertas: ${att.openNegotiations} (saldo ${money(att.openBalance)})`);
    if (att.racPending) points.push(`Oportunidades RAC pendentes: ${att.racPending}`);
    for (const p of points) { ensure(5); doc.setFillColor(...AMBER); doc.circle(m + 1.2, y - 1, 0.9, 'F'); text(p, 8.5, false, INK, m + 4, w - 4); }
    if (!points.length) text('Nenhum ponto de atenção neste momento.', 8, false, GRAY);
  };
  const entry = (t: (typeof timeline)[number], full: boolean) => {
    ensure(12); doc.setFillColor(...GREEN); doc.circle(m + 1.2, y - 1, 1, 'F');
    text(`${formatDateDisplay(t.date)}  ·  ${CLIENT_TYPE[t.type] || t.type}  ·  ${t.author || 'Autor não informado'}${t.received ? '  ·  Histórico recebido' : ''}`, 8.5, true, INK, m + 4, w - 4);
    const body = t.text || 'Sem observações registradas.';
    text(full || body.length <= 260 ? body : body.slice(0, 260).trimEnd() + '…', 8.5, false, INK, m + 4, w - 4);
    if (full) {
      text(`Assuntos: ${(topics.byId.get(t.id) || []).map(topicLabel).join(', ')}`, 7.5, false, GRAY, m + 4, w - 4);
      if (t.products) text(`Produtos: ${t.products}`, 7.5, false, GRAY, m + 4, w - 4);
      text(`Resultado registrado: ${t.result || '—'}`, 7.5, false, GRAY, m + 4, w - 4);
      if (t.next) text(`Próximos passos registrados: ${t.next}`, 7.5, false, GRAY, m + 4, w - 4);
    }
    y += 1.5;
  };
  header();
  if (kind !== 'history') summary();
  if (kind === 'onepage') { section(`Últimas interações (${Math.min(5, timeline.length)} de ${timeline.length})`); timeline.slice(0, 5).forEach(t => entry(t, false)); }
  else { section(`Histórico de Interações (${timeline.length})`); timeline.forEach(t => entry(t, true)); if (!timeline.length) text('Sem interações no período.', 8, false, GRAY); }
  if (kind === 'full') {
    section('Produtos e Negociações');
    const cols = [m + 78, m + 113, m + 148, m + w];
    const row = (cells: string[], bold = false) => { ensure(6); font(8, bold, bold ? GRAY : INK); doc.text((doc.splitTextToSize(cells[0], 44) as string[])[0], m, y); cells.slice(1).forEach((c, k) => doc.text(c, cols[k], y, { align: 'right' })); y += 5; };
    row(['Produto', 'Ofertado', 'Vendido', 'Perdido', 'Em negociação'], true);
    for (const p of clientProductTotals(d)) row([p.name, money(p.offered), money(p.sold), money(p.lost), money(p.balance)]);
    y += 2;
    for (const n of d.negotiations) { text(`${n.status} · ${n.author_name} · Ofertado ${money(n.ofertado)} · Vendido acumulado ${money(n.vendido)}`, 8.5, true); for (const i of n.items) text(`${i.produto} — ${i.qtd_vendida} de ${i.qtd_ofertada} vendidos`, 8, false, INK, m + 4, w - 4); for (const c of n.credits) text(`${c.seller_name} · ${formatDateDisplay(c.sale_date)} · ${money(c.amount)}`, 7.5, false, GRAY, m + 4, w - 4); }
    if (d.period_sales.length) { section('Vendas no período, por vendedor'); for (const c of d.period_sales) text(`${c.seller_name} · ${formatDateDisplay(c.sale_date)} · ${money(c.amount)}`); }
    if (d.pending.tasks.length || d.pending.rac.length) { section('Pendências comerciais atuais (independentes do período)'); for (const p of d.pending.tasks) text([p.responsible_name || 'Responsável', p.has_negotiation && 'Saldo ' + money(p.balance), p.has_return && 'Retorno ' + formatDateDisplay(p.next_return_date), p.next_action].filter(Boolean).join(' · ')); }
    if (d.rac.length) { section('Oportunidades RAC'); for (const r of d.rac) text(`${r.origin} · ${r.need} · ${r.stage} · ${r.responsible_name || '—'}`); }
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) { doc.setPage(i); font(7, false, GRAY); doc.text(`Informações registradas no CRM · ${formatDateDisplay(new Date())} · página ${i}/${pages}`, m, 291); }
  return doc.output('blob');
}
export function downloadClientPdf(blob: Blob, name: string) { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); }
