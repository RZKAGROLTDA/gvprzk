# Meu Dia — conferência de 11/12/2026

## Regra e escopo

A seleção de divisional e filiais deve limitar simultaneamente colaboradores, metas, atividades, desempenho, pendências, detalhes e compartilhamento. As filiais selecionadas são intersectadas com as autorizadas no banco. O vínculo principal e os adicionais ativos permitem a inclusão do colaborador, sem multiplicar sua meta.

O CRM do Vendedor lê `task_followups` por filial, colaborador e data, sem filtrar o resultado comercial/status do retorno. O Meu Dia agora utiliza essa mesma origem e classificação, contando `DISTINCT COALESCE(task_id,id)` e excluindo datas futuras e a tabela de agendamentos ainda não realizados. Não houve atualização de status históricos.

**Limitação:** a consulta do CRM não distingue realização física de tarefa ainda pendente. Não existe um campo independente de realização nas tarefas/acompanhamentos que resolva todos os casos. Portanto, igualdade com o CRM não é uma certificação de que toda tarefa pendente tenha sido fisicamente realizada. Não foi inventada uma interpretação de status para resolver essa ambiguidade.

## Lugares conferidos

| Lugar | Conferência e resultado |
|---|---|
| CRM do Vendedor: `CRMManagement` e `useFollowups` | Código lido. Origem, classificação e status do acompanhamento confirmados. Não alterado. |
| Agenda semanal e Retornos | Código lido. Agenda e status de acompanhamento não são um marcador independente de realização. Não alterados. |
| Minha visão | Chamada antiga de `get_my_day_summary` e painel comercial individual executados com identidade de supervisor; funcionam. |
| Minha equipe | Filiais enviadas pela tela; `get_my_day_commercial_panel` e `get_my_day_team_summary` executados. Seleção individual, dupla e vazia verificada. |
| Cartões e desempenho | Mesma seleção de pessoas e atividades. Metas formatadas sem resíduos decimais; fórmulas e pesos preservados. |
| Detalhe do colaborador | `get_my_day_user_summary` usa seleção intersectada com autorização, inclusive vínculo adicional ativo. Chamada antiga funciona. Recebe o período comercial do painel. |
| Listas paginadas | `get_my_day_user_details` usa a mesma seleção e filtros de pendências dos resumos. Totais e resumos comparados nos blocos visitas programadas, retornos e ações. |
| Detalhe final da atividade | `get_my_day_activity_detail` abre atividade real de Mineiros com Mineiros ou ambas, bloqueia Querência isolada e seleção vazia; chamada antiga funciona. |
| Compartilhamento: prévia, PDF e WhatsApp | Código lido e consultas testadas. Pessoas e filiais aplicadas em conjunto aos resultados e clientes distintos; quantidades comerciais vêm do painel. |
| Notificações e conteúdo de e-mail | `private.notification_payload` lido e executado somente para gerar conteúdo. Chamada antiga do painel continua funcionando; nada enviado. |
| Salvamento/retorno ao Meu Dia | `taskEditorRefresh` lido: invalida consultas Meu Dia por prefixo, incluindo novas chaves com filiais. Não alterado. |

## Comparativo de dezembro

Leitura de 11/12, do início do mês até hoje, na equipe ativa/aprovada das filiais Mineiros e Querência, excluindo o próprio supervisor e contas-alias duplicadas:

| Filial | Visitas registradas | Ligações registradas | Visitas com acompanhamento concluído | Ligações com acompanhamento concluído |
|---|---:|---:|---:|---:|
| Mineiros | 7 | 53 | 1 | 18 |
| Querência | 30 | 96 | 3 | 37 |
| Consolidado | 37 | 149 | 4 | 55 |

Os números são uma leitura atual, não os números congelados da primeira mensagem. A diferença entre registrados e acompanhamento concluído explica por que filtrar apenas `concluido` retirava atividades com resultado comercial/retorno pendente.

Além da leitura acima, foram executadas comparações como supervisor entre o painel e a origem do CRM nos três períodos (semana atual, anterior e mês atual), para Mineiros, Querência e ambas. As nove comparações passaram, com os mesmos membros, filiais e datas. Seleção vazia não retorna dados. A primeira verificação dos vínculos adicionais falhou pela visibilidade da consulta de teste e foi corrigida sem mudar permissões. Uma segunda verificação revelou o uso indevido da filial principal nos detalhes sem filial única; esse problema foi corrigido e validado com atividade real.

## Compatibilidade e validação

- Parâmetros adicionais opcionais preservam os chamadores anteriores. Substituições verificadas no SQL e aplicadas atomicamente; sem assinaturas concorrentes finais.
- Minha visão, Minha equipe, conteúdo de notificações e detalhes antigos executados depois das substituições.
- 43 testes pontuais de filtros, consultas, compartilhamento e cálculos passaram.
- Prévia compilando sem erros.
- Login real via navegador indisponível no Supabase externo; a conferência visual autenticada não foi realizada.
- Nenhuma carga histórica, alteração de atividades, publicação, ativação de agendamentos ou envio automático.
- Os 294 avisos preexistentes do banco ficaram fora deste trabalho; os novos avisos introduzidos nas substituições foram resolvidos com os wrappers públicos sem privilégios elevados.