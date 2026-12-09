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

## Aprofundamento (POPs e checklists)
- POPs: o módulo (carteira, metas, resultados por executor, Excel/PDF de servicadas, importação) não possui análise de oportunidade, produto, família nem valor; nenhuma função do banco ligada a POPs calcula oportunidade. Importação traz só cliente, série, modelo, plataforma, ano, local.
- Análise comercial existente: "Oportunidades de Serviços" (Análise Gerencial, aba Serviços) — get_service_opportunities_summary/details; itens de checklist com response_status atencao (média) ou nao_conforme (alta), classificados por map_checklist_item_to_service (Limpeza Geral excluída). Sem valor.
- Status do checklist: todo checklist nasce "pending" na criação (CreateTask/useTasksOptimized); só vira "closed" ao salvar o resultado comercial pelo TaskEditModal. Logo "pendente" = resultado comercial não tratado, não formulário incompleto. A própria análise existente ignora o status.
- Volume aproveitável hoje: 1.310 necessidades (113 alta), 829 checklists, 372 clientes, 816 máquinas; 401 dessas máquinas são servicadas no POP (cruzamento por série).

## Ajuste de regras (prioridade e revisitas)
- Sem prioridade comercial; todas as oportunidades obrigatórias; classificação técnica só informativa.
- POP servicadas por serviço: Análise de Óleo 817 (341 clientes), Inspeção 187 (89), Higienização de Ar 173 (72), Arrefecimento 28 (21).
- Revisita: cliente/máquina revisitado quando houver visita vinculada após a geração; uma visita vincula N oportunidades.

## Fluxo operacional proposto (aguardando aprovação)
- Oportunidade RAC (nova tabela de pipeline) ≠ oportunidade CRM (`opportunities`, 1 por atividade). A RAC aponta para a origem (checklist+item / máquina POP) e, quando houver negócio, para a oportunidade CRM.
- Iniciar visita: abre o formulário de Visita existente com cliente/filial preenchidos e uma seção "Oportunidades vinculadas" (as selecionadas), cada uma com resultado: não trabalhada / em atendimento / prospect / venda / perdida.
- Salvar a visita: 1 atividade (1 visita na meta); só as oportunidades com resultado diferente de "não trabalhada" contam como trabalhadas; máquinas/clientes dessas contam como revisitados.
- Prospect/venda/perda: usa a oportunidade CRM da própria visita (produtos, valores, status existentes); várias RAC no mesmo negócio apontam para a mesma oportunidade CRM, valor contado uma vez.
- Continuidade: "Atualizar negociação" abre o TaskEditModal da atividade dona da oportunidade CRM (fluxo Tratar pendência); ligação/retorno/nova visita pelos fluxos existentes, sem nova visita obrigatória.
- Geração automática não cria atividade nem venda. Revisita e conclusão comercial são indicadores separados.

## Etapa: vários negócios por atividade — impactos no CRM atual (levantamento, nada alterado)

Situação real: 3.240 atividades com oportunidade, nenhuma com mais de uma; o banco já não impede várias (só a chave própria é única).

Pontos que hoje assumem uma oportunidade por atividade:
- Abrir/editar atividade (`useTaskEditData`: busca única por atividade) → formulário original, Tratar pendência, PDFs.
- Gravação (`useOpportunityManager`, `ensureOpportunityForTask`): atualiza "a" oportunidade da atividade.
- Funil/CRM em tela (`SalesFunnel`, `useInfiniteSalesData`): mapa por atividade, a última sobrescreve.
- Relatórios e exportação de atividades (`get_reports_dataset_v2`, `get_management_activity_export`): pegam 1 oportunidade por atividade.
- Análise Gerencial e Dashboard (`get_management_seller_summary`, `get_management_client_details`, `get_management_product_analysis`, `get_clients_overview_v2`): juntam direto → com várias, a atividade se repetiria e contaria visitas a mais.
- `get_funnel_metrics_v2` (Meu Dia, resumos, Funil): conta atividades e valores; precisa separar contagem de atividade (uma) da soma de negócios (cada um).

Solução proposta: oportunidade "principal" = a mais antiga da atividade (comportamento atual idêntico para os registros antigos); negócios adicionais marcados com origem RAC; atividades sempre contadas por `DISTINCT task_id`; valores somados por oportunidade; telas de edição mostram a lista de negócios da visita. Metas e score inalterados (contam atividades). Nenhum registro histórico alterado.

Acesso ao menu: RAC/CPA/CSA, supervisor, gerente e administrador (regra em `canAccessRacPipeline`); escopo de dados por filial será aplicado no servidor na implementação definitiva.


## Fluxo simplificado vigente — demonstração para aprovação (08/12/2026)
Esta seção substitui as propostas anteriores de telas próprias de atendimento/negociação.
- Carteira RAC: ações principais Registrar ligação, Registrar visita e Agendar visita.
- A demonstração renderiza o CreateTask existente (ligação/visita) e o VisitScheduleForm existente, com gravação interceptada em memória. Não existe formulário ou funil RAC paralelo.
- Cliente/código, filial, máquinas/séries, origem, necessidade/serviço, família e referência seguem junto das oportunidades selecionadas. Uma seleção só admite o mesmo cliente e filial.
- Programação simulada preserva os vínculos ao abrir Realizar visita. Não insere nada na agenda, programação ou Meu Dia reais. Na implementação definitiva, esses destinos serão os já existentes.
- Ligação pode gerar negociação sem revisita. Programação não conta visita; uma visita com várias oportunidades soma um atendimento. Revisita e conclusão continuam independentes.
- Resultados da demonstração vêm do funil do formulário original; a carteira reflete a simulação em memória. O botão de funil abre o CRM real existente, sem inserir os dados fictícios. Sincronização persistente e continuidade de negócios no CRM aguardam a implementação definitiva.
- Elegibilidade: checklist Atenção/Não conforme, excluindo Limpeza Geral; POP apenas máquinas serviçadas. Sem prioridade comercial.
- Sem carga histórica, migração, publicação, alterações de metas/score/permissões ou mudanças na central/Resend.

## Proposta de teste controlado (autorizada em 09/12/2026; execução pendente)
Não há ambiente isolado: o GVPS usa um único banco (produção). Nenhuma atividade fictícia foi gravada.
1. Ligar a carteira RAC às funções reais de salvamento (criação de ligação/visita, programação, oportunidade CRM) atrás de um interruptor visível só para um usuário de teste aprovado.
2. Usar um cliente de teste exclusivo (código reservado, ex. 999999) e um usuário de teste sem equipe, para não entrar em metas, score, relatórios ou histórico de clientes reais.
3. Executar o roteiro: ligação → Prospect → funil; agendamento → Programação/Meu Dia → realizar visita com 2 oportunidades → venda total, parcial e perdida; conferir cada tela e registrar as evidências (IDs e prints).
4. Ao final, apagar somente os registros marcados com o cliente/usuário de teste, conferir contagem zero e reverter o interruptor.

## Conferência após autorização — 09/12/2026
- Autorização recebida para usar exclusivamente um cliente e um usuário de teste, identificando todos os registros como TESTE PIPELINE RAC e registrando cada ID. Nenhuma carga histórica ou publicação autorizada.
- A tentativa oficial de criar uma sessão de usuário de teste foi recusada: o Supabase é externo e o acesso disponível não permite gerar essa sessão. Nenhuma conta ou registro de teste foi criado.
- Consulta somente de leitura a information_schema.tables não encontrou tabelas públicas com nome contendo RAC. O código atual usa callbacks em memória: não existe integração persistente RAC para validar geração automática ou atualização real da carteira.
- Não basta criar um cliente/usuário fictício em uma filial real: sem isolamento comprovado, seus registros podem entrar nos consolidados dos gestores. Nenhum teste foi gravado para evitar essa interferência.
- As três agendas gvps-notifications-followup_alert, gvps-notifications-weekly_plan e gvps-notifications-weekly_summary foram consultadas e estão active=false. Nenhuma configuração de envio foi alterada.
- Layout existente conferido no código: três blocos no Início, barras de execução, agrupamento por máquina, origem em cada oportunidade e preenchimento dos dados fictícios disponíveis. Corrigida a carteira que inicializava os grupos com todos os clientes antes dos filtros, impedindo que busca/filial/origem/situação removessem clientes.

| Validação obrigatória | Resultado nesta etapa | Evidência / pendência |
| --- | --- | --- |
| Agendamento no CRM / Programação / Meu Dia | Não executada no banco | VisitScheduleForm usa callback de simulação; falta sessão e persistência RAC |
| Ligação no CRM / histórico / relatórios / indicadores | Não executada no banco | CreateTask em modo demonstration não chama criação real |
| Visita no CRM / histórico / relatórios / indicadores | Não executada no banco | Mesmo bloqueio; teste automático de uma visita continua sendo simulação |
| Prospect no funil e venda total / parcial / perdida | Não executada no banco | Funil real não recebe os negócios em memória |
| Carteira atualiza automaticamente | Apenas simulação | setOpps atualiza estado local, não dados persistidos |
| Uma visita com várias oportunidades, sem duplicar valores | Testes automáticos, não integração real | racPipeline.test.ts e RacPipelineDemo.test.tsx |
| Preenchimento dos dados do cliente | Apenas cadastro fictício | CLIENT_INFO; consulta de cliente real ainda não integrada à carteira |
| Novas oportunidades por POP/checklist | Não implementada na integração real | Elegibilidade pura testada, sem geração persistente |
| Permissões por usuário/filial | Não validada com sessão real | Menu por cargos não comprova autorização de dados |
| Limpeza e resíduos de teste | Não aplicável | Lista de IDs criados vazia; nenhuma escrita no banco nesta etapa |

Próximos requisitos: acesso autorizado para sessão da conta de teste no Supabase externo, isolamento dos indicadores reais e implementação persistente antes de gravar e executar o roteiro. Não apresentar simulações como testes reais aprovados.
