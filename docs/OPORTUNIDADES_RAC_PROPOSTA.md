# Oportunidades RAC — levantamento e proposta (etapa 1, sem migração)

## Dados reais (08/12/2026)
- POPs: 1 programa, 4 serviços (Análise de Óleo, Arrefecimento, Higienização de Ar, Inspeção).
  5.077 máquinas ativas: 3.872 em "foco" (1.790 clientes, 3.562 vinculadas ao parque) e 1.205 servicadas (461 clientes).
- Checklists: 2.758 fichas (583 clientes, fev–dez/2026); 2.705 com itens; 9.397 itens marcados
  (óleos 3.657, outros 3.211, pneus 1.733, baterias 796); quase nenhum com preço; só 1 virou oportunidade.
- Oportunidades atuais: 3.231 (Venda Total 1.921, Perdida 946, Prospect 272, Parcial 93); só status e valores, sem etapa, origem, responsável ou retorno.

## Arquitetura proposta
- Reaproveitar `opportunities`/`opportunity_items` com colunas novas: origem (pop/checklist/manual), referência de origem, cliente (código), máquina, responsável RAC, etapa, próximo retorno, motivo e valor perdido.
- Funil oficial do CRM continua intacto; etapas RAC só valem nas oportunidades de origem POP/checklist.
- Geração: 1 oportunidade por máquina "foco" do POP e 1 por checklist com itens marcados (itens viram necessidades técnicas), idempotente pela referência de origem, sem valor obrigatório.
- Acesso via RPCs com o escopo multifilial existente; histórico de etapas em tabela própria.
- Telas: menu Oportunidades RAC (5 abas), visão por cliente, card no Meu Dia; tratamento reutiliza o formulário/atividade existente.

## Revisão do levantamento (critérios corrigidos)
- POPs: apenas máquinas servicadas (1.205, 461 clientes). O POP registra só serviço executado + OS; não há resultado de análise, produto, família, necessidade ou valor gravado. Sem resultado de análise, nenhuma oportunidade POP é gerável hoje.
- Checklists: apenas finalizados (status closed) = 14; nenhum tem itens marcados. Os 2.744 restantes estão "pending" (inclui os 9.397 itens).
- Clientes em comum: 0. Oportunidades geráveis hoje pelos critérios: 0 POP, 0 checklist.
- Pendências de decisão: onde registrar o resultado das análises POP; se "pending" de checklist significa ficha incompleta ou apenas não encerrada.
