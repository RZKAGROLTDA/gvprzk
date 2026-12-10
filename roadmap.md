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

## Pipeline RAC — demonstração simplificada
- [x] Substituir atendimento e negociação paralelos pelas três ações com formulários existentes em modo demonstrativo
- [x] Preencher cliente, filial, máquinas e referências; manter vínculos ao realizar programação simulada
- [x] Testar ligação sem revisita, agendamento sem visita e uma visita para várias oportunidades; 18 testes aprovados; sem carga ou publicação

- [ ] Conferir demonstração RAC com login real — sessão indisponível para o Supabase externo; integração persistente aguarda aprovação das telas

## Pipeline RAC — teste controlado autorizado (09/12/2026)
- [x] Conferir layout solicitado: três blocos, barras de execução, carteira por máquina e preenchimento fictício disponível
- [x] Corrigir busca/filtros da carteira que mantinham clientes fora do recorte; acrescentar testes de regressão
- [x] Confirmar três agendas de notificações pausadas; não habilitar envios, não carregar histórico nem publicar
- [ ] Criar conta/cliente exclusivos TESTE PIPELINE RAC e registrar IDs — criação de sessão de teste indisponível no Supabase externo; nenhum registro criado
- [ ] Conectar persistência RAC e geração contínua de POP/checklist — hoje existe somente demonstração em memória, sem tabelas RAC
- [ ] Garantir exclusão dos testes dos indicadores/metas reais antes de qualquer gravação — isolamento ainda não implementado
- [ ] Validar CRM/Programação/Meu Dia, ligação/visita/relatórios/indicadores, Prospect/venda total/parcial/perdida, carteira automática, N oportunidades por visita, cadastro e permissões — depende da integração persistente e de sessão de teste
- [ ] Apresentar evidências antes da limpeza e conferir resíduos por IDs — nenhum teste real executado ou registro criado

## Oportunidades RAC — filtros
- [ ] Migração revisada do escopo de filiais/divisionais — aguardando aprovação
- [ ] Filtros Divisional, Filiais múltiplas, RAC, Origem, Situações, busca e Limpar filtros nas abas — após aprovação

## Pipeline RAC (10/12/2026)
- [x] Validação técnica da migração em comando único revertido — 8/8 grupos OK, nada persistido
- [ ] Implantação definitiva da migração (aguarda autorização)
- [ ] Isolamento do cliente 999999 nos indicadores de CRM/Meu Dia/relatórios/funil (aguarda decisão)
- [ ] Ligar carteira e formulários às funções reais; roteiro com conta de teste

## Pipeline RAC — conclusão simplificada
- [x] Migração definitiva aplicada (sem mudanças nas funções de indicadores)
- [x] Carteira e indicadores ligados ao banco; ligação/visita/agendamento salvam pelos formulários reais e vinculam
- [ ] Carga histórica autorizada em 10/12: confirmar elegibilidade, carregar sem duplicidade e apresentar resumo por filial/divisional
- [ ] Publicação (aguarda aprovação)
- [ ] Distribuição individual/em lote na Gestão, limitada aos filtros e RACs autorizados
- [ ] Vínculo automático RAC após sincronização offline, sem nova atividade
