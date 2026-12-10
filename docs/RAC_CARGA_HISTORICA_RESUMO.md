# Pipeline RAC — carga histórica e conclusão

**Carga concluída em 10/12/2026, às 13:34 (UTC−3).**

- Elegíveis confirmados antes da carga: **2.514** (1.205 POP + 1.309 Checklist), em vez da previsão inicial de 2.515.
- Oportunidades existentes antes da carga: **0**. Novas carregadas: **2.514**.
- Clientes distintos: **383**; máquinas distintas: **1.619**.
- Com RAC atribuído: **1.704**; sem RAC: **810**.
- Origens duplicadas: **0**; eventos de geração: **2.514**; registros de teste: **0**.

## Por divisional

| Divisional | Clientes distintos | Máquinas distintas | POP | Checklist | Total | Com RAC | Sem RAC |
|---|---:|---:|---:|---:|---:|---:|---:|
| GO | 207 | 854 | 637 | 644 | 1.281 | 734 | 547 |
| MT | 187 | 757 | 558 | 665 | 1.223 | 970 | 253 |
| Sem divisional | 2 | 10 | 10 | 0 | 10 | 0 | 10 |
| **Consolidado** | **383** | **1.619** | **1.205** | **1.309** | **2.514** | **1.704** | **810** |

## Por filial

| Divisional | Filial | Clientes distintos | Máquinas distintas | POP | Checklist | Total | Com RAC | Sem RAC |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| GO | Alto Taquari | 66 | 227 | 136 | 182 | 318 | 318 | 0 |
| GO | Barra do Garças | 65 | 234 | 201 | 215 | 416 | 416 | 0 |
| GO | Caiapônia | 55 | 154 | 8 | 193 | 201 | 0 | 201 |
| GO | Mineiros | 28 | 167 | 161 | 54 | 215 | 0 | 215 |
| GO | Planalto Verde | 3 | 131 | 131 | 0 | 131 | 0 | 131 |
| MT | Água Boa | 64 | 134 | 105 | 263 | 368 | 368 | 0 |
| MT | Canarana | 81 | 244 | 126 | 303 | 429 | 429 | 0 |
| MT | Espigão do Leste | 3 | 17 | 17 | 0 | 17 | 17 | 0 |
| MT | Porto Alegre do Norte | 19 | 110 | 79 | 39 | 118 | 118 | 0 |
| MT | Querência | 24 | 222 | 193 | 60 | 253 | 0 | 253 |
| MT | São José do Xingu | 2 | 38 | 38 | 0 | 38 | 38 | 0 |
| Sem divisional | Tele Vendas | 1 | 9 | 9 | 0 | 9 | 0 | 9 |
| Sem divisional | Sem filial na origem POP | 1 | 1 | 1 | 0 | 1 | 0 | 1 |

Clientes e máquinas são contados por suas identidades normalizadas, não pela soma das filiais; por isso os totais distintos consolidados podem ser menores que a soma das linhas.

## Funcionalidades concluídas

- **Gestão:** seleção individual ou de todas as oportunidades filtradas, distribuição para RAC e opção Sem responsável. Os candidatos são somente RACs ativos autorizados em todas as filiais da seleção; a autorização final continua no banco.
- **Offline:** os IDs das oportunidades selecionadas acompanham a atividade na fila local. Após salvar a atividade na sincronização, o vínculo é confirmado antes de remover a fila. Em falhas, a fila RAC é preservada, inclusive após três tentativas; a retomada reutiliza o mesmo identificador de salvamento e não exige registrar outra atividade.
- Layout, filtros, formulários existentes e regras comerciais mantidos. Nenhuma função de indicadores do CRM, Meu Dia, metas, dashboards, relatórios ou funil foi alterada.

## Conferências e limite operacional

- **7 novos testes aprovados**, exclusivamente sobre distribuição e vínculo offline/recuperação. Os oito grupos anteriormente aprovados não foram repetidos.
- Compilação sem erros.
- Primeira tentativa de carga excedeu o tempo permitido e foi integralmente revertida. A execução em conjunto concluiu a carga com os mesmos critérios, sem alterar dados de origem.
- **1 oportunidade POP não tem filial na origem**: foi preservada sem inventar vínculo ou ampliar permissões. Sua distribuição a um RAC e o atendimento pelo Pipeline dependem da definição da filial correta na origem.
- A validação com login real não pôde ser realizada por esta sessão: o Supabase externo não permite gerar a sessão do usuário. A ferramenta está preparada para sua validação operacional com oportunidades reais no GVPS, na pré-visualização atual.
- Os 297 avisos anteriores do banco não foram revisados nem alterados; a carga não introduziu novos avisos.
- **Nada publicado. Envios automáticos desligados:** zero agendas de notificações ativas e e-mail desabilitado.