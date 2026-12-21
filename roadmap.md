# Roadmap

## Transferência de Histórico Comercial
- [x] Validar 4 cenários em banco de teste isolado (v3: 15 falhas; v4: 50 de 50)
- [x] Revisão da v4 pedida pelo usuário (v5: 55 de 55 no banco de teste): correção administrativa indica o crédito corrigido (sem atribuição automática quando há vários); retirar reatribuição; fotos de supervisor em filial adicional; testes funcionais objetivos
- [x] Ajustes finais pedidos na v5 (v6, 44/44 testes isolados): alteração administrativa nunca gera venda nova (inclusive sem venda anterior); correção de venda mantém créditos, itens, saldo e situação coerentes
- [x] Etapa 1 — SQL v6 (/mnt/documents/transferencia-historico-etapa1-v6.sql) aplicado em 18/12 sem erros; transferência desabilitada
- [ ] Etapa 2 — SQL dos cálculos (Meu Dia, Funil, CRM, relatórios) aprovado; só então habilitar. Incluir: Funil mostrar vendido pela negociação; exclusão de usuário com histórico transferido
- [ ] Aplicar migration e testes rollback-only (sem registros reais)
- [x] Gestão de Usuários: "Transferir Histórico Comercial" (origem, destino, prévia, confirmação, histórico, conflitos de programação) — no preview, confirmação bloqueada enquanto desabilitada
- [x] CRM: aba "Histórico recebido" (só aparece para quem recebeu; consulta, autor original, fotos, "Tratar esta pendência")
- [ ] Preview para validação; não publicar sem autorização

## Etapa 2 — pontos pedidos pelo usuário (18/12)
- [ ] Vendas por vendedor e data, sem duplicidade (CRM, Funil, Meu Dia, Programação, relatórios)
- [ ] Pendências só do responsável comercial atual
- [ ] Indicadores históricos de produtividade preservados
- [ ] Coerência de valores e situações em atividades com várias negociações
- [ ] Quantidades de referência atualizadas após correção administrativa
- [ ] Tela de transferência na Gestão de Usuários e tela de correção de venda
- [ ] Identificação visual do histórico recebido
- [ ] Validação pelos formulários existentes e pelos perfis de acesso
- [ ] Transferência desabilitada até validação completa; não publicar

### Etapa 2 — andamento
- [x] Parte 1 do SQL (/mnt/documents/transferencia-historico-etapa2-parte1-v4.sql, 45 de 45 no banco de teste) aplicada em 18/12 sem erros; transferência segue desabilitada: Funil, Indicadores, Desempenho por vendedor/filial, Análise Gerencial (vendedor e cliente), Meu Dia (resumo, detalhes, equipe, detalhe da pendência), referência após correção, lista de vendas para correção
- [x] Tela de correção de venda (em Transferências realizadas → Ver vendas das negociações → Corrigir); só exercitável com transferência habilitada
- [x] Parte 2 (código, no preview): indicadores calculados na tela, Retornos e Carteira pelo responsável atual, agenda/gerencial do CRM sem contar histórico recebido, exportação com responsável atual, supervisor pela Filial Ativa na Análise Gerencial, exclusão de usuário com histórico comercial bloqueada (inativar)
- [x] Parte 2 — SQL versão 2 (/mnt/documents/transferencia-historico-etapa2-parte2-v2.sql, 35 de 35 no banco de teste) aplicado em 18/12 sem erros; trava de exclusão de usuário com histórico já em vigor; transferência segue desabilitada
- [x] Telas conferidas no navegador com dados fictícios (transferência, correção, histórico recebido; 942 e 390 px)
- [ ] Validação pelas telas com perfis reais (login não disponível para o agente neste projeto: depende do usuário) e só então habilitar
- [x] Ajustes pedidos na parte 1 (18/12, 10h15; v2 com 39 de 39 no banco de teste): saldo em aberto por negociação para o novo responsável (inclusive parcial confirmada); créditos de todos os vendedores, inclusive o autor, na data da venda (meses diferentes, transferências sucessivas, retorno ao autor); pendências recebidas respeitando filtros do Meu Dia/equipe; filiais principal e adicionais do supervisor; filtros de vendedor, filial, cliente e período
- [x] Ajustes pedidos na parte 1 (18/12, 10h24; v3 com 51 de 51 no banco de teste): Análise Gerencial com filiais principal e adicionais ativas do supervisor; retorno ao autor sem duplicar pendências (Meu Dia, Funil, equipe); negociação vendida por três vendedores = uma concluída no consolidado; testes com filtros de filial, divisional, vendedor, cliente e período
- [x] Ajustes pedidos na parte 1 (18/12, 10h39; v4 com 45 de 45 no banco de teste): contabilizar por negociação (opportunity_id), concluída no período em que fechou; Funil sem contar a mesma negociação como pendência original e recebida após retorno ao autor; 5 testes isolados (3 negociações, 3 vendedores em meses diferentes, A → B → A, supervisor, consistência de filtros)
- [x] Ajustes pedidos na parte 2 (18/12, 11h14; v2 com 35 de 35): Filial de origem/destino na tela de transferência (vínculos principal e adicionais ativos; limpar vendedor ao trocar filial); créditos individuais da consulta do responsável respeitando o scope no servidor; confirmar retorno de parcial ao autor; reapresentar migração

### Escopos da transferência (18/12, 11h44)
- [x] SQL versão 1 (/mnt/documents/transferencia-historico-escopos-v1.sql, 35 de 35 no banco de teste): cargo (período sugerido pelo registro de trocas), período e filial combináveis; resumo e transferência só do escopo; programações pela data de criação; sem tabelas novas
- [x] Tela: bloco "O que transferir" na janela de transferência (no preview; funciona como hoje enquanto a migração não for aplicada)
- [x] Migração dos escopos (versão 2) aplicada em 18/12 sem erros; transferência segue desabilitada
- [x] Transferência habilitada em 18/12/2026 pelo controle existente, após validação e autorização final; nenhuma transferência automática
- [x] Proteções pedidas (18/12, 12h17): escopo por cargo exige período informado e confirmado pelo gestor (tela e servidor); períodos por cargo sem sobreposição na data da troca — SQL versão 2 (/mnt/documents/transferencia-historico-escopos-v2.sql)

## Meus Clientes e One Page do Cliente com IA (18/12, 13h18)
- [x] Proposta objetiva apresentada (reaproveitamento, banco, custo da IA)
- [x] Proposta atualizada em 21/12 com o pedido completo (RAC e POPs do cliente no resumo e na linha do tempo; filtros por assunto, tipo e período no histórico); nenhum arquivo ou banco alterado
- [ ] Aguardando aprovação do usuário para implementar; migração apresentada antes de aplicar; não publicar
- [x] Três etapas aprovadas em 21/12; SQL da etapa 1 versão 1 (56 de 56 no banco de teste) não aplicado
- [ ] Ajustes pedidos antes de aplicar (21/12, 16h03): filtros de período, divisional, filial e vendedor em lista, detalhe, indicadores e negociações; filiais adicionais; todo POP executado, mesmo sem oportunidade RAC e para cliente só com POP; identificação oficial do cliente; histórico recebido conforme o vendedor escolhido pelo gestor; abrir atividade original com checklist, fotos e documentos; pendências atuais separadas dos resultados do período — reapresentar SQL (versão 2), testar só os ajustes
- [x] SQL versão 2 (/mnt/documents/meus-clientes-etapa1-v2.sql; 56 anteriores + 53 dos ajustes no banco de teste) aprovado conceitualmente, não aplicado
- [ ] Três pontos pedidos (21/12, 16h22) para o SQL final: todas as execuções de POP (sem limitar à última por máquina); supervisor sempre restrito às filiais autorizadas, inclusive em atividades próprias e recebidas; vendido no período pelas datas comerciais (regras existentes de vendas e créditos), separado do acumulado das negociações originadas no período — testar só esses pontos
- [x] SQL versão 3 (/mnt/documents/meus-clientes-etapa1-v3.sql; 25 de 25 nos três pontos) aprovado em 21/12, 16h56
- [x] SQL versão 3 aplicado em 21/12 sem erros; funções públicas confirmadas no banco real (somente leitura)
- [x] Etapa 1 no preview: aba Meus Clientes, filtros, detalhe em três abas, cálculos compartilhados; 4 testes do código e tela com dados fictícios (943 e 390 px)
- [ ] Conferência com login real e abertura da atividade original, fotos e documentos — depende da validação do usuário (sessão de teste não disponível neste Supabase externo)
- [ ] Etapa 2: código da IA preparado, botão desativado até aprovação do SQL novo (/mnt/documents/meus-clientes-ia-v1.sql); cache por usuário e conteúdo autorizado, 7 testes isolados; modelo disponível confirmado, sem geração real
- [x] Etapa 3 no preview: três PDFs (One Page, Histórico, Relatório completo), identidade GVPS/RZK; downloads e conteúdo conferidos com dados fictícios
- [ ] Incluir e conferir resultado real da IA nos PDFs após aprovação do SQL da etapa 2; nada publicado

### Carteira RAC na transferência e Histórico Recebido para o gestor (18/12, 13h34)
- [x] SQL versão 1 (/mnt/documents/transferencia-historico-rac-recebido-v1.sql, 47 de 47 no banco de teste isolado)
- [x] Telas no preview: opção "Incluir carteira de oportunidades RAC" e seleção de vendedor em Histórico recebido (só aparecem após a migração)
- [x] Migração (versão 2) aplicada em 18/12 sem erros e conferida no banco real, sem repetir a transferência
- [ ] Validação pelas telas com perfis reais (depende do usuário) e publicação só com autorização
- [x] Ajustes pedidos (18/12, 13h46): transferência permitida só com oportunidades RAC elegíveis; resumo do Histórico Recebido (origens, contagens, valores) limitado às filiais do supervisor — SQL versão 2 (/mnt/documents/transferencia-historico-rac-recebido-v2.sql, 67 de 67 no banco de teste)

### Ajustes da IA antes de aplicar (21/12, 17h23)
- [x] SQL revisado da IA (/mnt/documents/meus-clientes-ia-v2.sql): reserva/finalização só por service_role, acesso/conteúdo revalidados antes de gravar; tentativa manual após falha confirmada, resultado desconhecido bloqueado; 12 testes somente dos ajustes, sem repetir os anteriores
- [x] Contrato da IA com fatos, interpretações e recomendações separados; fontes obrigatórias; 3 testes novos de validação
- [x] Modelo econômico proposto: openai/gpt-5.4-mini disponível no workspace (conferido pelo servidor), 0,003 crédito/1k entrada e 0,018/1k saída; histórico completo sem corte silencioso
- [ ] Aprovação do SQL versão 2 e da configuração da credencial privada do Supabase externo (service role não configurada); só depois atualizar processamento e ativar IA
- [ ] Escolha do usuário para resultado desconhecido após 15 minutos: aguardar confirmação (em uso) ou nova chamada com aviso de possível cobrança; não abortar nem repetir automaticamente

- Meus Clientes IA: credencial privada já disponível no servidor (sem formulário); processamento e painel alinhados ao SQL v2 (modelo gpt-5.4-mini, gravação só pelo servidor, nova tentativa manual). Aguarda aprovação do SQL v2 para aplicar, ativar o botão e testar; sem publicar.
- Meus Clientes IA: geração em segundo plano com status na tela (leitura do estado guardado a cada 8 s enquanto aberta, sem nova chamada à IA).
- Meus Clientes IA: corrigir em mc_ai_finish a reconstrução das filiais (NULL x lista vazia) — feito no arquivo SQL v2, aguarda aprovação.
- Meus Clientes IA: SQL v2 com correção de filiais APLICADO; botão ativado no preview; falta conferir no ar e aprovação final para publicar.

### Meus Clientes sem IA e novo layout (21/12, 18h33)
- [x] IA desligada: painel e botão removidos; processamento no servidor responde "desativado" sem chamar IA (conferido, 410); tabela e funções de resumo preservadas, sem SQL
- [x] Novo Resumo Executivo (cabeçalho compacto, 4 cards, 4 financeiros, barra de distribuição, assuntos em barras clicáveis, pontos de atenção, linha do tempo), Histórico com filtro por assunto, Produtos e Negociações em tabela; 7 testes das regras novas; tela e 3 PDFs conferidos com dados fictícios (1280 e 390 px)
- [ ] Validação do usuário no preview com clientes reais e ajuste da lista de palavras-chave; publicação só com aprovação final
