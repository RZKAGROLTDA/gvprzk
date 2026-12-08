# Desempenho comercial — implementação preparada

- 205 testes do aplicativo aprovados, incluindo limites, pesos, média individual, exclusão de quem não tem meta, deduplicação e filtros isolados/combinados.
- 15 verificações SQL de metas aprovadas contra a configuração real: RAC, CSA, Consultor, CPA, Televendas, semana anterior e mês atual.
- Metas semanais integrais na visão semanal; no mês, semanas de fronteira são distribuídas por dias do calendário aplicável, evitando atribuir a mesma meta inteira a dois meses. Em dezembro de 2026 até dia 8, o Consultor tem 2,4 visitas atribuídas à parte de dezembro da semana 30/11–06/12 + 3 da semana atual = 5,4, e 18 ligações (6 dias úteis × 3).
- A proposta calcula os três períodos em uma única agregação sobre atividades, depois do resumo autorizado existente. Alternar períodos/filtros não refaz consultas nem consultas individuais de treinamento.
- O aplicativo mantém as consultas antigas como alternativa enquanto a nova função não existir; novos percentuais não aparecem sem os dados da migração.

## Bloqueio antes da execução

A nova exigência exclui pendentes, canceladas e agendadas. O Meu Dia atual não filtra status nas quantidades comerciais. Na amostra de dezembro: ligações closed=49/pending=755; prospection pending=93; visitas closed=8. A decisão entre preservar o critério atual, filtrar somente os novos percentuais ou corrigir também as contagens comerciais existentes foi apresentada ao usuário.

**Nenhuma migração executada e nenhuma publicação realizada nesta etapa.** A solicitação de migração foi cancelada antes da execução quando chegou a exigência adicional.

## Validações pendentes

- Definir critério de atividade realizada e ajustar a proposta conforme a resposta.
- Validar consulta completa e igualdade de quantidades/percentuais com colaboradores reais.
- Medir desempenho e comprovar escopo individual/supervisores/gerentes da função nova após disponibilização para testes.
- Conferir telas com sessão real: indisponível para Supabase externo (a ferramenta não emite sessões).
