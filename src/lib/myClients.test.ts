import {describe,it,expect} from 'vitest';
import {clientMetrics,clientProductTotals,clientTimeline,type ClientDetail} from './myClients';
const base:ClientDetail={client:null,interactions:[],negotiations:[],period_sales:[],pops:[],rac:[],pending:{tasks:[],rac:[],pops_focus:[]}};
describe('Meus Clientes',()=>{
 it('produtos consolidam itens sem duplicar negociações',()=>{const n={id:'1',status:'Venda Parcial',items:[{produto:'Peças',subtotal_ofertado:100000,subtotal_vendido:40000}]} as ClientDetail['negotiations'][number];expect(clientProductTotals({...base,negotiations:[n,n]})).toEqual([{name:'Peças',offered:100000,sold:40000,lost:0,balance:60000}]);});
 it('separa vendido no período do acumulado e não duplica negociações',()=>{const n={id:'1',ofertado:100000,vendido:100000,status:'Venda Total'} as ClientDetail['negotiations'][number];const d={...base,negotiations:[n,n],period_sales:[{amount:40000}] as ClientDetail['period_sales']};expect(clientMetrics(d)).toMatchObject({offered:100000,accumulated:100000,periodSold:40000,balance:0});});
 it('saldo parcial e perdido ficam separados',()=>{const d={...base,negotiations:[{id:'1',ofertado:100000,vendido:40000,status:'Venda Parcial'},{id:'2',ofertado:20000,vendido:0,status:'Venda Perdida'}] as ClientDetail['negotiations']};expect(clientMetrics(d)).toMatchObject({balance:60000,lost:20000});});
 it('todas as execuções da mesma máquina ficam na linha do tempo',()=>{const d={...base,pops:[{id:'e1',machine_id:'m',executed_on:'2026-01-01',service:'Óleo'},{id:'e2',machine_id:'m',executed_on:'2026-02-01',service:'Inspeção'}] as ClientDetail['pops']};expect(clientTimeline(d).map(i=>i.id)).toEqual(['e2','e1']);expect(clientTimeline(d,'óleo','pop').map(i=>i.id)).toEqual(['e1']);});
});
