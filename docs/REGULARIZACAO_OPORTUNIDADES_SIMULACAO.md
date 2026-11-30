# Regularização de oportunidades históricas — simulação (somente leitura, 30/11/2026)

Nada foi gravado. Universo: tarefas com sales_value > 0, exceto task_type='checklist', sem linha em opportunities.task_id.

Status (mesma regra de opportunitySalesType): confirmada=true & tipo ganho/vazio → Venda Total; true & parcial → Venda Parcial;
false & perdido/vazio → Venda Perdida; null & prospect/vazio → Prospect; demais combinações → revisão (status inconsistente).

Revisão manual: status inconsistente; parcial sem valor parcial válido; cliente/filial/vendedor/data ausentes;
possível duplicata (mesmo vendedor, cliente e valor em até 7 dias).

Proposta de gravação (não executada): opportunities(task_id, cliente_nome=client, filial, status,
valor_total_oportunidade=sales_value, valor_venda_fechada=sales_value|partial_sales_value|0,
data_criacao=start_date, data_fechamento=start_date só para Total/Parcial), com NOT EXISTS por task_id
na mesma transação. Vendedor, tipo de atividade e produtos ficam pelo vínculo com a tarefa (products por task_id).

Resultado: 10.312 automáticas (Total 5.652 / R$ 38,89 mi; Parcial 7; Perdida 516; Prospect 4.137) e 824 em revisão.
