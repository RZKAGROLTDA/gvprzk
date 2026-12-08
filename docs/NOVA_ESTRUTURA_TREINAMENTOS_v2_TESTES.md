# Nova estrutura de treinamentos — validação pendente

A migração `NOVA_ESTRUTURA_TREINAMENTOS_v2.sql` **não foi executada**.

## Verificações já concluídas no frontend

- 13 testes automatizados aprovados para filtros operacionais, consolidação sem duplicidade e leitura da planilha.
- Importação aceita Função, Filial e Colaborador; deduplica repetições idênticas e bloqueia nomes ambíguos ou definições conflitantes.
- Televendas segue o vínculo operacional com a filial Tele Vendas; CEP faz parte das funções operacionais disponíveis.

## Testes obrigatórios após autorização, em transação com rollback antes da aplicação

1. Comparar hashes e contagens de todos os treinamentos antigos antes e depois: status, datas, horas e demais campos devem permanecer iguais; apenas `archived_at` pode mudar.
2. Confirmar correspondência integral dos backups de treinamentos e catálogo.
3. Confirmar o ciclo inicial de 01/11/2026 a 31/10/2027 e impedir mais de um ciclo ativo.
4. Validar atribuição por função operacional, filial e colaborador, rejeitando ausência ou combinação de destinos.
5. Confirmar Televendas por filial principal e por vínculo adicional, independentemente do cargo de permissão.
6. Confirmar atribuição de RAC, CEP e demais funções sem consultar `user_roles` para a classificação operacional.
7. Atribuir o mesmo curso simultaneamente por função, filial e indivíduo: a meta deve somar suas horas uma única vez.
8. Criar agendamentos realizados repetidos: as horas realizadas devem contar uma única vez por curso atribuído.
9. Sem atribuições: meta zero, situação “Meta ainda não definida” e `below_expected = false`.
10. Curso sem agendamento: `training_date = NULL`, situação “Não agendado”, fora dos blocos de atraso do Meu Dia.
11. Agendamento pendente futuro: contado como agendado, nunca como atrasado.
12. Agendamento pendente com data passada: contado uma vez como atrasado.
13. Comparar um mesmo colaborador no CRM, Minha visão e Minha equipe: todos os campos de evolução devem ser idênticos.
14. Validar que a sugestão semanal usa as semanas restantes até o encerramento do ciclo.
15. Validar bloqueio de importação e configuração para usuários sem papel de Administrador ou Gerente.
16. Validar supervisores na filial principal e adicionais autorizadas, sem acesso a outras filiais.
17. Importar planilha inválida em rollback: nenhuma linha ou lote parcial pode permanecer.
18. Importar planilha válida em rollback: catálogo, atribuições e lote devem ser gravados atomicamente.

## Limitação atual

Nenhum teste de banco ou fluxo real de importação foi executado, pois a migração aguarda autorização. Nenhum dado de produção foi alterado e nada foi publicado.
