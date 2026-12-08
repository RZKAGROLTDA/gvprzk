# Notificações do GVPS — situação e configuração do Resend

## Entregue
- Central interna com sino, contador, leitura individual/todas, pré-visualização e abertura do Meu Dia.
- Administração em `/admin/notificacoes`: agendas, fuso, tipos, destinatários, critérios, prévia, teste interno, histórico e usuários sem e-mail válido.
- Resumos individuais e gerenciais usam as RPCs existentes do Meu Dia/CRM/Treinamentos. O HTML de e-mail, WhatsApp, PDF e prévia compartilham o mesmo núcleo de relatório.
- Clientes distintos em vários recortes são contados uma única vez no servidor.
- Os três tipos têm agendas e conteúdo próprios. Segunda inclui as metas completas da nova semana e pendências da anterior; quarta usa os critérios de atenção; sexta inclui todos os resultados.
- **Nenhum disparo automático está ativo. Nenhum plano pago foi contratado.**

## Resend: falta a conexão
A conexão solicitada nesta etapa foi recusada; nenhuma credencial foi fornecida. A função de envio e o teste por e-mail ficam bloqueados até a conexão existir. Os demais recursos não dependem dela.

1. Criar uma conta no plano gratuito do Resend.
2. Em **Domains**, adicionar um domínio ou subdomínio da empresa (por exemplo `avisos.empresa.com.br`).
3. No serviço que administra o domínio, adicionar os registros DNS exibidos pelo Resend (DKIM e SPF; DMARC recomendado). Usar os valores mostrados pelo Resend, não inventar valores.
4. Aguardar o domínio aparecer como **Verified**.
5. Em **API Keys**, criar uma chave com permissão de envio para esse domínio. Não colar a chave no chat.
6. Conectar **Resend** nos conectores do projeto; o formulário seguro recebe a chave. Este projeto usa Supabase externo, portanto não usa Lovable Emails.
7. Definir o remetente na tela Notificações, com o domínio verificado. `onboarding@resend.dev` só funciona em testes direcionados ao dono da conta Resend.
8. Após conectar: implementar e implantar a função de envio autenticada, usando o HTML compartilhado e o histórico existente. Testar primeiro para o próprio administrador. Só ativar o envio automático após autorização explícita.

Limites e preços devem ser conferidos no Resend na contratação; esta etapa não contrata nem muda o plano.

## Agendamento preparado, sem execução
`private.notifications_tick()` verifica as agendas configuradas no fuso selecionado e gera cada tipo somente uma vez por semana/destinatário. Não há job ativo chamando essa função. `private.notifications_prepare_schedule()` prepara três jobs semanais **pausados**, sem varredura recorrente; os horários são convertidos para UTC. Chamar novamente após mudar a agenda/fuso e ao alterar o offset de um fuso com horário de verão. Os fusos brasileiros oferecidos não têm horário de verão atualmente.

A futura ativação dos jobs e o envio Resend aguardam autorização. Não depende de usuários conectados. A geração usa os privilégios do próprio destinatário durante a consulta, e restaura o contexto ao terminar.

## Validação
As migrações conferem conteúdos dos três tipos em dados reais, consolidação do administrador, critérios de alerta com metas não aplicáveis e bloqueio de anônimo/inativo/tipo nulo. Uma validação de tipo nulo falhou na primeira tentativa: a transação inteira foi revertida e o erro foi corrigido antes da migração definitiva.
A validação das telas com login real não está disponível: o Supabase é externo e a plataforma não pode gerar uma sessão. Testes de apresentação com dados controlados não substituem essa validação.


## Validação final — aprovada
- Uma notificação foi criada para outro usuário real: não apareceu na lista do administrador, não pôde ser marcada como lida por ele e permaneceu intacta; o dono conseguiu marcá-la.
- Um histórico do administrador deixou de aparecer e de aceitar marcação após a remoção temporária dos seus cargos elevados.
- Um histórico de supervisor deixou de aparecer e de aceitar marcação após a remoção temporária de um vínculo ativo com filial adicional.
- Códigos são normalizados; nomes são normalizados por espaços, caixa e acentos. Um registro sem código é associado ao código quando há uma única correspondência inequívoca de nome. Códigos diferentes nunca são fundidos só por terem o mesmo nome.
- Casos concretos de código/nome, códigos repetidos, nomes repetidos, códigos diferentes e identificação vazia passaram.
- Só a sentinela `ZX901` com a mensagem exata encerra os testes com reversão deliberada; todos os demais erros interrompem a migração. A contagem final confirmou zero registros de teste restantes, com cargos e vínculo restaurados.
- Os três jobs estão pausados; notificações internas e e-mails automáticos permanecem desligados.
- **214 testes do aplicativo aprovados; prévia compilando sem erros.**
- Não houve publicação; aguarda aprovação. A conexão do Resend e a conferência das telas com login real continuam pendentes.

Os avisos de segurança informados pela plataforma preexistem a esta implementação; não foi feita nova auditoria geral nem alterado o escopo para tratá-los.
