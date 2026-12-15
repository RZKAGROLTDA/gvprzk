# Roadmap
- [x] Preparar Meu Dia e CRM com metas por atribuição, equipe multifilial, filtros, cartões e importação Excel
- [x] Preparar SQL v2 com ciclo fiscal, função operacional, backups e arquivamento sem mudar o histórico
- [ ] Executar e validar a migração v2 e o fluxo real de importação — aguardando autorização e nova planilha; não publicar
- [x] Corrigir nomes e filtros multifiliais dos supervisores pela consulta protegida, validar Dener/Welbe e demais perfis, sem publicar
- [x] Corrigir e integrar os filtros da Análise Gerencial, com seleção múltipla, função comercial e validação no banco
- [x] Apresentar o diagnóstico das vendas parciais sem valor, sem alterar dados ou cálculos históricos
- [ ] Correção histórica de status inconsistentes e oportunidades ausentes — aguardando decisão
- [ ] Cargo do Gabriel — regularizar pelo painel administrativo após confirmar função
- Treinamentos: migração executada; aguardando a planilha oficial pelo CRM.

## Meu Dia > Minha equipe — performance
- [x] Otimizar get_my_day_team_summary (agregação única) e validar tempos/indicadores (gerente, supervisores)
- [x] Corrigir "Nenhuma funções" no filtro de funções comerciais
- [x] Medir treinamentos por colaborador e simular base importada em ambiente isolado
- [x] Publicar se tudo aprovado

## Metas comerciais por função operacional
- [x] Complementar validação de valores esperados por função, metas efetivas das demais funções, equipe mista e performance antes de executar
- [x] Ajustar configuração existente e cálculos individuais/equipe sem alterar permissões ou treinamentos
- [x] Validar valores, periodicidades, dias úteis e pendências com dados reais dentro da transação
- [ ] Conferir as telas com login real — sessão de navegador indisponível para o Supabase externo
- [x] Solicitar publicação após aprovação das validações — publicação agendada em https://gvprzk.lovable.app
- [x] Testar valores explícitos por função, metas efetivas das demais funções e equipe com periodicidades mistas em banco isolado (29 verificações)

## Percentuais de desempenho comercial
- [x] Centralizar percentuais limitados por atividade e média individual/equipe sem alterar metas
- [x] Preparar semana atual/anterior e mês atual nos filtros e cartões; habilitação depende da migração
- [x] Validar filtros combinados e metas por período (205 testes do app e 15 verificações SQL de metas)
- [x] Critério de realizadas: somente concluídas, em todas as contagens de realizadas (pendências preservadas)
- [x] Migração atômica executada com validação real (equipe, Minha visão, 3 períodos, RAC/CSA/CPA/Consultor/Televendas)
- [ ] Conferência visual com login real — indisponível no Supabase externo
- [x] Resumo comercial padronizado (pré-visualização, PDF, WhatsApp, copiar) no Meu Dia
- [ ] E-mails Resend — conexão recusada; chave e domínio verificado pendentes, disparos desligados
- [x] Central de notificações (sino) e tela Notificações na administração

## Complemento da central de notificações
- [x] Filtros por vínculos ativos/divisional/função/colaborador, consolidados por gestor e segurança ativa/aprovada
- [x] Conteúdos distintos, critérios de desempenho/pendências e treinamentos anuais
- [x] Corrigir clientes distintos em resumos multifiliais e validar duplicidades/permissões
- [x] Preparar agendamento desligado e Resend sem contratação

## Validação final solicitada
- [x] Testar notificação real de outro usuário: leitura e alteração bloqueadas
- [x] Testar histórico após perda de função de gestor ou remoção de filial
- [x] Unificar identidade de clientes por código/nome sem duplicar
- [x] Reverter registros de teste com sentinela exclusiva; erros inesperados devem falhar
- [x] Confirmar agendas pausadas e e-mails desligados; apresentar para aprovação sem publicar

- [ ] Conferir central e administração com login real — sessão indisponível no Supabase externo

## Tratar pendências pelo formulário original
- [x] Histórico do cliente clicável, botão Tratar pendência no CRM, retornos vencidos e Meu Dia (Minha visão/Minha equipe)
- [ ] Notificações com atividade específica — hoje só há resumos, sem atividade vinculada
- [ ] Conferência com login real

## Pipeline RAC — conclusão funcional
- [x] Escopo autorizado e filtros multifiliais/divisionais preservados nas abas
- [x] Validação técnica aprovada — oito grupos revertidos; nenhuma repetição nesta conclusão
- [x] Migração definitiva aplicada (sem mudanças nas funções de indicadores)
- [x] Carteira e indicadores ligados ao banco; ligação/visita/agendamento salvam pelos formulários reais e vinculam
- [x] Carga histórica autorizada: 2.514 oportunidades (1.205 POP + 1.309 Checklist), zero duplicidades; resumo por filial/divisional
- [x] Distribuição individual/em lote na Gestão, limitada aos filtros e RACs autorizados
- [x] Vínculo automático RAC após sincronização offline, sem nova atividade; sete novos testes aprovados
- [x] Envios automáticos mantidos desligados; indicadores antigos e avisos anteriores não alterados
- [x] Validação operacional pelo usuário com oportunidades reais — sete testes concluídos com sucesso
- [ ] Uma origem POP sem filial — depende da definição da filial correta, sem atribuição inventada
- [x] Publicação solicitada em https://gvprzk.lovable.app
- [x] 46 oportunidades com pendência cadastral — regularização pelos responsáveis na aba Gestão

## Vínculo RAC — correção
- [x] Visita (prospection) conta como visita; vínculo por cadastro de clientes, bloqueado se ambíguo; mensagem específica
- [x] Recuperar vínculo da visita — Marcos Neis vinculado ao código 55667; José Herminio sem vínculo por decisão do usuário
- [x] Regularização do cliente oficial nas oportunidades RAC (situação cadastral, bloqueio de vínculo, regularização na Gestão)

## Correções pós-validação — 10/12/2026
- [x] Diagnosticar e corrigir os indicadores realizados do Meu Dia, mantendo metas, pesos, limites, filtros e demais módulos
- [x] Contabilizar somente acompanhamentos concluídos; excluir pendentes, agendados e cancelados mesmo quando vencidos ou do dia
- [x] Preservar a janela original das ligações dos consultores e comparar CRM x Meu Dia por situação
- [x] Completar os cartões de Visitas e Ligações com hoje, período, meta, atingimento, restante e pendências previstas
- [x] Comparar Meu Dia e CRM com dados reais de 10/12/2026, sem alterar atividades históricas nem publicar
- [x] Permitir transferência individual/em lote de oportunidades RAC entre filiais/divisionais e RACs, com escopo e histórico
- [x] Validar regras, estrutura e ausência de duplicidades; operação com login real indisponível no Supabase externo, sem publicar

## Meu Dia — consistência e filtros (11/12/2026)
- [x] Reutilizar a origem/classificação do CRM, independente do resultado comercial ou retorno; não alterar status históricos
- [x] Integrar seleção combinada de filiais ao Meu Dia inteiro, sem duplicar colaboradores, metas ou atividades
- [x] Corrigir apresentação decimal das metas, períodos e resumo compartilhado sem alterar cálculos
- [x] Validar filtros e comparar números reais no mesmo escopo; não publicar nem ativar envios
- [x] Preservar e executar chamadas antigas de Minha visão, Minha equipe, notificações e detalhes; parâmetros novos são opcionais
- [ ] Certificar realização física versus tarefa pendente — bloqueado: o CRM não guarda um indicador independente de realização para todos os acompanhamentos
- [ ] Conferência visual com login real — sessão indisponível no Supabase externo

## Meu Dia — integração visual (11/12/2026)
- [x] Filial do cabeçalho e filtros combinados aplicados em Minha visão e Minha equipe
- [x] Períodos: Hoje, Ontem, semanas, meses, Últimos 30 dias e Personalizado validado
- [x] Quatro cards compactos, score da equipe e tabela de desempenho individual clicável
- [ ] Conferência visual com login real pelo usuário

## RAC — resultados comerciais e indicadores clicáveis (11/12/2026)
- [x] Vínculo da negociação salva depois da atividade (mesmo cliente, mesma atividade, sem duplicar valor; várias negociações vão para a lista de falhas)
- [x] Caso Claudino Signorini (50031) vinculado: Venda realizada
- [x] Visualização e PDF usam os valores da negociação, sem trocar por zero
- [x] Indicadores dos três blocos clicáveis; atividades paginadas, uma linha por atividade
- [x] Correção pontual das 2 atividades (12 oportunidades)
- [x] Filtros de RAC, situação e revisita também nas atividades; agendamento abre a programação
- [ ] Validação na tela pelo usuário
- Comunicados: aguardando autorização do SQL (docs/COMUNICADOS_MIGRACAO_PROPOSTA.sql) e definição de gerente com abrangência limitada; depois bucket, tela, menu e card no Meu Dia.

## Comunicados dentro do Meu Dia
- [x] Migração, autoria imutável e acesso de anexos por comunicado; bucket privado criado.
- [x] Painel recolhível até três comunicados, mural e gestão sem novo item no menu.
- [x] 15 testes direcionados e 22 verificações de RLS em transação revertida; build aprovado.
- [ ] Conferência visual e envio real com login — sessão de teste indisponível neste Supabase externo; validação operacional do usuário.
- [x] Publicar — aprovado pelo usuário; publicação solicitada em 15/12/2026.
- [x] Reforçar leitura dos anexos com sessão ativa/aprovada e a mesma abrangência/vigência do comunicado; oito verificações revertidas, bucket privado e alerta crítico ausente na nova revisão.
- [ ] Republicar a correção dos anexos — autorizado pelo usuário em 15/12/2026.
