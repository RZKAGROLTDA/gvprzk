# Consulta protegida de colaboradores multifiliais

## Regra preservada

O supervisor deve ver nomes, filiais e funções operacionais da equipe das filiais autorizadas, sem receber acesso a e-mails ou outros dados pessoais e sem alterar as políticas de `profiles`.

## Implementação

- `private.get_filtered_consultants(uuid)`: valida `auth.uid()`, aprovação, situação ativa, cargos em `user_roles` e escopo por `effective_filial_ids`.
- `public.get_filtered_consultants(uuid)`: ponto de entrada sem privilégio elevado, que apenas encaminha à função interna.
- Resultado limitado a `user_id`, `name`, `filial_id` e `role`.
- `useFilteredConsultants` passou a ser a única origem desses dados nas telas afetadas; o filtro continua usando UUID e a classificação de Televendas continua baseada na filial Tele Vendas.

## Telas verificadas no código

- CRM do Vendedor: Agenda Semanal, Gestão, Programação de Visitas e formulário de visita.
- Dashboard: Funil de Vendas e visões de clientes relacionadas.
- Análise Gerencial.
- Desempenho por Vendedor.
- Desempenho por Filial.
- Carteira de Clientes.
- Retornos.
- Relatórios.

Todas consomem `useFilteredConsultants`; nenhuma dessas telas mantém uma consulta própria a `profiles` para essa lista. O antigo `useConsultants` em `useTasksOptimized.ts` não possui consumidores.

## Testes

- 13/13 cenários SQL passaram em banco local isolado, com reversão: filiais principal e adicional de Dener e Welbe, filiais não autorizadas, desativação do vínculo, Gerente, Administrador, Consultor, sessão sem identidade, acesso anônimo e ausência de e-mail no resultado.
- Consulta real somente leitura: Dener/Vila Rica teve 118 atividades nos últimos 30 dias, de 2 colaboradores identificados; Welbe/Tele Vendas teve 550 atividades, de 3 colaboradores identificados. Nenhuma atividade dessas equipes ficou sem cadastro ativo/aprovado correspondente.
- Testes específicos da integração e da classificação comercial: 4/4 aprovados.
- Suíte completa: 26 arquivos e 163 testes aprovados; compilação do preview registrada como válida.
- A sessão autenticada real não pôde ser automatizada porque o projeto usa Supabase externo e o ambiente não emite sessões para ele. Não foram solicitadas credenciais.

Nenhum cargo, vínculo, registro comercial ou política de `profiles` foi alterado. Não houve publicação.
