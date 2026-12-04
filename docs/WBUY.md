# Integração de pedidos wBuy

A rota `/api/webhooks/wbuy` do Cloudflare Worker recebe os eventos wBuy. O Worker consulta o pedido na API wBuy com uma chave de leitura, identifica os produtos cadastrados na Academia e pede ao Supabase para conciliar o acesso. O curso piloto é o Palio, produto `5994009`.

## Configuração da prévia

1. Na wBuy, abra **Plataforma → API e webhooks → Opções → Integração REST API**. Crie uma chave com permissão **GET em Pedidos / Consultar pedidos**. Anote o LID da loja e a data de vencimento da chave.
2. No arquivo `wrangler.jsonc`, adicione `WBUY_LID` em `previews.vars` ou cadastre o LID como Secret específico da prévia `implementacao/piloto-palio`. Se a loja usar um horário diferente de Brasília para os registros da API, configure `WBUY_UTC_OFFSET` com o deslocamento informado pela loja (padrão `-03:00`). Confirme o horário com o primeiro pedido real.
3. Cadastre os valores abaixo como **Secrets** do ambiente que executa a prévia. O endpoint responde 503 enquanto a configuração estiver incompleta.

| Secret | Valor |
| --- | --- |
| `WBUY_API_TOKEN` | Base64 de `usuário_api:senha_api`, sem o prefixo `Bearer`. |
| `WBUY_WEBHOOK_SECRET` | Valor aleatório com ao menos 32 caracteres, compartilhado entre o Worker e os dois webhooks da loja. Gere, por exemplo, com `openssl rand -hex 32`. |
| `SUPABASE_WBUY_SECRET_KEY` | Chave dedicada do Supabase no formato `sb_secret_…` do mesmo projeto usado pela prévia. |

   Para configurar um Secret pelo terminal, execute `npx wrangler preview secret put NOME_DO_SECRET --name implementacao/piloto-palio` e cole o valor quando solicitado.

4. No painel wBuy, cadastre os eventos **Pedidos** (`order`, POST) e **Status de pedidos** (`order_status`, PUT) apontando para `https://implementacao-piloto-palio-academia.eficienteoficina.workers.dev/api/webhooks/wbuy`. Nos dois eventos, configure o cabeçalho personalizado `X-Academia-Webhook-Secret` com o valor de `WBUY_WEBHOOK_SECRET`. Configure esse cabeçalho pelo painel, pois a rota da API para cadastrar webhooks ignora esse campo.
5. Homologue com um pedido do Palio em uma conta com e-mail verificado. Confira a entrega do webhook, o ID do produto, a data do pagamento, a liberação por um ano e a revogação após cancelamento total. Verifique também um pedido de produto da loja que não pertence à Academia.

## Regras de processamento

- O evento identifica a loja e o pedido. Dados de comprador, itens e estado vêm da consulta autenticada `GET /api/v1/order/?id=…`.
- O status 3 confirma pagamento. Em estados de expedição ou conclusão, a confirmação vem do histórico do pedido. A validade começa na entrada mais antiga no status 3. Os estados 6 e 10 revogam as concessões daquele pedido. Devoluções parciais e casos sem evidência de pagamento vão para revisão nos logs, preservando o acesso que já havia sido concedido.
- A Academia só grava pedidos com produtos mapeados ou pedidos já registrados. O banco evita concessões duplicadas e mantém compras paralelas do mesmo curso.
- Se o e-mail da compra ainda não tiver conta verificada, o pedido fica reservado. A Academia envia um convite do Supabase ao comprador e vincula a reserva quando ele confirma o e-mail e entra. Compradores com conta verificada recebem o acesso na conta existente. O botão **Criar minha senha** permite recuperar o primeiro acesso se o convite expirar ou não chegar.
- Erros de consulta ou de gravação respondem 503 para que a wBuy reenvie o evento. Confira os logs de envio da loja se o webhook ficar indisponível. A wBuy pode desativá-lo após as tentativas previstas. O endpoint registra apenas o identificador do pedido e a etapa da falha ou revisão.
- O pacote segue a mesma conciliação quando seu ID estiver mapeado aos dez cursos. A renovação depende de um novo pedido confirmado. A revisão de devolução parcial e a reconciliação periódica ainda precisam de fluxo operacional.

## Convites do painel

Em **Painel de aulas → Convites de acesso**, selecione um curso publicado, informe o e-mail do aluno e escolha **Compra externa** ou **Teste** e selecione a validade do acesso. Os prazos disponíveis são 7, 30 e 90 dias, 1 ano ou uma data personalizada. A data personalizada é o último dia de acesso no horário de Brasília. Reenviar para o mesmo e-mail, curso e tipo reaproveita a reserva vigente. Uma nova validade atualiza esse acesso, mantendo a data original de registro como início para prazos relativos. A conta precisa confirmar o mesmo endereço para receber o curso.

Os convites reutilizam o SMTP do Supabase e a URL da Academia em `ACADEMIA_INVITE_URL`, incluída na lista de redirecionamentos permitidos do projeto. Se o envio falhar após uma compra, o acesso continua reservado. O aluno pode solicitar outro link em **Criar minha senha**.

## Referências

- [Autenticação da API wBuy](https://docapi.wbuy.com.br/#autenticacao)
- [Consulta de pedidos](https://docapi.wbuy.com.br/pedidos/#consultar-pedidos)
- [Notificações wBuy](https://docapi.wbuy.com.br/webhooks/)
- [Secrets de uma prévia do Cloudflare Workers](https://developers.cloudflare.com/workers/previews/configuration/#secrets)


## Oferta do pacote depois da captura

Configure o redirecionamento de sucesso em cada formulário AtendeIA para o endereço da respectiva linha. A página usa apenas o código do curso na URL.

| Formulário | Redirecionamento |
| --- | --- |
| Palio | `https://academia.oficinaeficiente.com.br/oferta-pack?curso=palio` |
| Gol | `https://academia.oficinaeficiente.com.br/oferta-pack?curso=gol` |
| Fiesta | `https://academia.oficinaeficiente.com.br/oferta-pack?curso=fiesta` |
| S10 | `https://academia.oficinaeficiente.com.br/oferta-pack?curso=s10` |
| Corsa | `https://academia.oficinaeficiente.com.br/oferta-pack?curso=corsa` |
| Monza | `https://academia.oficinaeficiente.com.br/oferta-pack?curso=monza` |
| Peugeot | `https://academia.oficinaeficiente.com.br/oferta-pack?curso=peugeot` |
| Civic | `https://academia.oficinaeficiente.com.br/oferta-pack?curso=civic` |
| Escort | `https://academia.oficinaeficiente.com.br/oferta-pack?curso=escort` |
| Astra | `https://academia.oficinaeficiente.com.br/oferta-pack?curso=astra` |

O pacote de R$ 497 usa o produto `Curso0012`. O botão **Quero o curso avulso** usa o produto cadastrado para o curso de origem. As URLs atuais são as páginas de produto confirmadas na wBuy. Troque-as por URLs de checkout direto quando a loja disponibilizar links reutilizáveis para os produtos cadastrados. Confirme o item e o preço sem concluir um pagamento de teste.

As entradas diretas para o pacote e para o curso de Diagnóstico (`Curso0013`) podem apontar à página de seus respectivos produtos, sem redirecionar ao funil de oferta do pacote.
