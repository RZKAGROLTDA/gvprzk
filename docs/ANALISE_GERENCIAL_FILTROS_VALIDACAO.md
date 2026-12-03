# Análise Gerencial — filtros e validação

Data da validação: 03/12/2026. Nenhum dado comercial, cargo, permissão ou RLS foi alterado. A regularização histórica de oportunidades não foi executada.

## Causas identificadas

1. `get_activity_metrics_v2` aceita período, uma filial, um usuário e cliente, mas não aceita Atividade, Filial Atendida, seleção múltipla ou função comercial. Por isso os cartões podiam ignorar filtros que as listagens aplicavam.
2. Visão Geral/Funil, Relatório e Detalhes dos Clientes usavam consultas e recortes diferentes. Detalhes também fazia uma paginação própria.
3. “Todos os períodos” aplicava um corte oculto de 90 dias na listagem.
4. Oportunidades associadas a tarefas fora do período podiam entrar como registros adicionais no Relatório/Funil.
5. Uma seleção vazia precisava significar zero registros, e não voltar ao resultado geral.

## Correções

- Uma única seleção completa de tarefas, sob as regras de acesso já existentes, alimenta as quatro visões.
- As fórmulas e os status comerciais foram preservados em `metricsFromTasks`; os cálculos passam a ocorrer depois de todos os filtros.
- Período, Divisional, Filial, Função, Usuário, Filial Atendida, Atividade e Cliente funcionam em conjunto.
- Filial e Filial Atendida aceitam múltipla seleção, pesquisa, seleção individual, selecionar todas, limpar e contador.
- Função aceita múltipla seleção e usa o cadastro operacional; Televendas é identificada pela filial Tele Vendas, sem usar o cargo de permissão.
- Usuário é filtrado por UUID e suas opções acompanham filiais/funções.
- “Exibir” limita somente as linhas renderizadas, não os indicadores.
- Filiais não globais continuam restritas à Filial Ativa autorizada. Nenhuma permissão foi ampliada.

## Comparações com o banco — últimos 7 dias

| Combinação | Resultado esperado no banco | Conferência |
|---|---:|---|
| Somente Visitas | 72 visitas; 0 ligações; 0 checklists | OK |
| Divisional GO | 135 registros; 29 visitas; 106 ligações; 0 fora de GO | OK |
| Filial Alto Taquari + usuário RONIEVERTON | 17 registros; 2 visitas; 15 ligações; 0 de outro usuário/filial | OK |
| Função Televendas (filial Tele Vendas) | 143 registros; Gabriel 76; Guilherme 65; 143 ligações | OK |
| Filial Atendida Tele Vendas | 97 registros; 0 de outra Filial Atendida | OK |
| Todos os filtros combinados em uma tarefa de referência | 1 registro; 0 divergências de usuário, filial, atendida, atividade e cliente | OK |

## Diagnóstico das vendas parciais — últimos 30 dias

- 28 tarefas com `sales_type = 'parcial'` e venda confirmada.
- As 28 têm `partial_sales_value` nulo ou zero; por isso o indicador atual apresenta R$ 0,00.
- Seis têm oportunidade vinculada; apenas duas têm `valor_venda_fechada` maior que zero, totalizando R$ 13.161,87.
- Nenhum valor ou regra foi alterado. Uma eventual priorização do valor da oportunidade exige decisão separada.

## Verificações técnicas

- 161 testes automáticos aprovados em 25 arquivos.
- Typecheck e build do preview aprovados.
- Não foi possível testar a tela autenticada com a conta real: o Supabase é gerenciado pelo usuário e o ambiente não consegue emitir uma sessão. As consultas acima foram feitas diretamente no banco, em modo de leitura.
- Nada foi publicado.
