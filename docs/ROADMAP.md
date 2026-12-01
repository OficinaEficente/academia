# Roadmap da Academia da Direção Hidráulica

## Experiência de compra avulsa

Cada compra libera um curso na conta do aluno. O catálogo continua visível por inteiro, inclusive para visitantes. Depois de entrar, o aluno vê primeiro os cursos adquiridos em **Meus cursos** e pode explorar os demais na mesma página.

| Estado | O que aparece | Ação |
| --- | --- | --- |
| Curso adquirido | Capa colorida, rótulo **Liberado** e progresso | **Assistir** ou **Continuar** |
| Curso disponível para compra | Capa em preto e branco, cadeado, rótulo **Bloqueado**, descrição e preço | **Comprar curso**, com checkout wBuy |
| Pedido em processamento | Capa em preto e branco e mensagem **Aguardando confirmação do pagamento** | **Ver pedido** |
| Acesso revogado | Curso volta ao estado bloqueado e deixa de abrir o player | **Comprar curso** ou consultar o pedido |

O botão de compra permanece legível e utilizável com teclado e no celular. A mesma regra vale para qualquer destaque na página inicial. O visitante pode ver a oferta e será orientado a entrar ou criar uma conta antes de seguir para o checkout.

## Ponto de partida

O repositório tem um protótipo estático em HTML, CSS e JavaScript, com capas, catálogo, busca, filtros, favoritos e progresso demonstrativo no navegador. O catálogo atual inclui Palio, Gol, Fiesta, S10/Blazer, Corsa, Monza e Peugeot. As telas ainda anunciam uma assinatura e simulam aulas. A conversão para compra avulsa reaproveita a identidade visual, as capas e a navegação. A inclusão do Civic e a política para compradores antigos entram na revisão de catálogo antes do lançamento.

## Arquitetura proposta

| Responsabilidade | Implementação inicial |
| --- | --- |
| Catálogo e área do aluno | Frontend existente, adaptado para login, estados de acesso e checkout. |
| Autenticação e banco | Supabase Auth com login por link enviado ao e-mail e Postgres para catálogo, pedidos e permissões. Usar SMTP de produção. |
| Processamento de pedidos | Funções de servidor para iniciar a compra, receber notificações, consultar pedidos na wBuy e reconciliar divergências. Supabase Edge Functions é a proposta inicial, sujeita à revisão do outro projeto. |
| Venda | Checkout hospedado pela wBuy e um produto ou variante mapeado por curso. |
| Reprodução | Vídeos no Eduzz SafeVideo. A Academia verifica o acesso à aula no servidor antes de entregar o player. A viabilidade da proteção no provedor é verificada no piloto. |

Dados mínimos:

- **Cursos e aulas** — slug, título, descrição, capa, ordem e publicação. A referência do vídeo fica em tabela privada.
- **Ofertas** — ID do produto ou da variante na wBuy, curso correspondente, preço exibido e destino do checkout. O preço efetivo é o do checkout.
- **Pedidos e itens** — identificador externo, conta vinculada, status, data da última confirmação e itens mapeados.
- **Permissões por item** — vínculo entre conta, curso e origem da concessão. Um estorno revoga a concessão daquele item. Outro pedido válido para o mesmo curso continua dando acesso.
- **Eventos e progresso** — registro de processamento do webhook para retry e auditoria, mais posição ou conclusão por conta e aula.

No banco, cada aluno pode consultar somente seus pedidos, permissões e progresso. Credenciais da wBuy e referências privadas do SafeVideo ficam no servidor. Uma concessão ativa é exigida a cada abertura de aula, inclusive por URL direta. Respostas personalizadas e dados do player ficam fora de caches compartilhados.

## Do checkout à liberação

1. O aluno entra na Academia com e-mail verificado e seleciona **Comprar curso**. O backend registra a intenção de compra e abre a oferta correspondente na wBuy.
2. Preferir uma referência opaca da intenção se ela for preservada no pedido pela wBuy. Se o checkout não oferecer esse vínculo, conciliar com o e-mail verificado da conta e o e-mail do pedido confirmado pela API. Divergências vão para recuperação com verificação do e-mail do comprador ou revisão pelo suporte. O número do pedido sozinho não comprova a identidade.
3. Ao receber pedidos ou mudanças de status, registrar a notificação de forma durável e responder com sucesso após o registro. Confirmar no piloto os métodos HTTP, o formato e a autenticação disponíveis. Tratar a notificação como gatilho e consultar a wBuy no servidor para confirmar loja, pedido, itens e status antes de conceder ou revogar acesso.
4. Atualizar pedido, itens e permissões em uma transação idempotente. Eventos duplicados e atrasados precisam convergir para o estado atual confirmado, sem reativar uma permissão com uma notificação antiga. Pedidos pendentes continuam bloqueados. Confirmar os estados efetivos de pagamento, cancelamento, estorno, estorno parcial e contestação com o gateway da loja.
5. No retorno do checkout, mostrar **Aguardando confirmação do pagamento** até o backend confirmar a compra. Rodar reconciliação periódica e alertar quando eventos falharem repetidamente. A wBuy documenta que pode desativar um webhook após falhas consecutivas.

## Validação do SafeVideo

Testar uma aula em domínio próprio da Academia. Confirmar com a Eduzz e no painel da conta se o plano aceita incorporação externa, restrição de domínios e credenciais temporárias ou outra forma de vincular a reprodução à sessão do aluno. A documentação pública descreve incorporação e erros de domínio, mas a proteção por aluno em portal externo precisa ser comprovada.

O piloto deve cobrir reprodução autorizada, tentativa de abrir a aula com outra conta, uso do link copiado fora do portal e acesso após revogação. Se houver apenas incorporação estática com restrição por domínio, documentar o risco residual, validar o comportamento real do link copiado e decidir com a Oficina Eficiente se a proteção atende ao lançamento ou se é necessário ajustar o plano ou o mecanismo de reprodução.

## Etapas e critérios de aceite

| Etapa | Entrega | Critério de aceite |
| --- | --- | --- |
| 0. Descoberta e piloto técnico | Revisar o site de referência quando o contexto chegar. Escolher um curso piloto, cadastrar oferta wBuy, mapear estados do gateway e testar uma aula SafeVideo no domínio previsto. | Pedido de teste consultável com item e status corretos. Vínculo com a conta e proteção do player demonstrados ou limitação registrada para decisão. |
| 1. Conta e catálogo | Login, **Meus cursos**, catálogo completo, detalhes das ofertas e capas bloqueadas em preto e branco. Atualizar a comunicação de assinatura para compra avulsa. | Visitante, aluno sem compra e aluno com um curso veem os estados corretos no celular e no desktop. Abrir URL direta exige permissão de acesso. |
| 2. Compra e liberação | Checkout, notificações, consulta autenticada, conciliação e recuperação de compras. | Testar pagamento aprovado e pendente, duplicidade, eventos fora de ordem, cancelamento, estorno, divergência de e-mail, webhook indisponível e recompra. |
| 3. Aulas e progresso | Trilha real, player protegido e progresso persistido por aluno. | O comprador assiste e retoma em outro dispositivo. Conta sem acesso não recebe o player. A revogação bloqueia novas aberturas e segue a política de expiração validada no piloto. |
| 4. Lançamento | Revisar todo o catálogo, mapear as ofertas, cadastrar as aulas, configurar alertas e preparar atendimento. | Fazer um teste ponta a ponta por oferta antes de publicar seu botão de compra. Suporte consegue localizar um pedido, explicar o bloqueio e reprocessar a concessão com registro de auditoria. |

## Decisões em aberto

- **Referência do outro site** — revisar checkout, autenticação, modelo de permissões, hospedagem e código reutilizável quando o contexto for recebido.
- **Catálogo inicial** — confirmar Civic, preços, SKUs ou variantes da wBuy e IDs privados das aulas.
- **Compras anteriores** — decidir se os compradores da Eduzz entram na Academia e em quais condições. Se houver migração, importar apenas permissões verificadas, com origem registrada e tratamento de duplicidades e divergências de identidade.
- **Operação** — definir domínio, duração do acesso, fluxo de suporte, retenção de registros e regras de estorno quando a integração expuser informações parciais.

## Referências oficiais

- [wBuy — API e webhooks](https://ajuda.wbuy.com.br/configuracoes-gerais/api-e-webhooks)
- [Eduzz — Incorporação de vídeos pelo SafeVideo](https://ajuda.eduzz.com/hc/pt-br/articles/5806973802267)
- [Eduzz — Central de solução de erros do SafeVideo](https://ajuda.eduzz.com/hc/pt-br/articles/27288783948187)
