# Roadmap da Academia Oficina Eficiente

## Experiência de compra avulsa

O curso avulso custa **R$ 89** e libera um curso. O pacote completo custa **R$ 497** e libera os dez cursos do lançamento. Nesta etapa, o comprador escolhe um avulso ou o pacote integral. Quando houver mais cursos, a oferta poderá permitir escolha dos títulos antes da compra. O catálogo continua visível por inteiro, inclusive para visitantes. Depois de entrar, o aluno vê primeiro os cursos adquiridos em **Meus cursos**. Abaixo, **Todos os cursos** exibe os dez cursos, incluindo os adquiridos. Só os cursos adquiridos dão acesso às aulas. Cada curso bloqueado continua visível como oferta e tem seu próprio botão **Comprar curso**, para o aluno iniciar outra compra diretamente pelo catálogo.

| Estado | O que aparece | Ação |
| --- | --- | --- |
| Curso adquirido | Capa colorida, rótulo **Liberado** e progresso | **Assistir** ou **Continuar** |
| Curso disponível para compra | Capa em preto e branco, cadeado, rótulo **Bloqueado**, descrição e preço | **Comprar curso**, que abre a página de vendas do curso |
| Pedido em processamento | Capa em preto e branco e mensagem **Aguardando confirmação do pagamento** | **Ver pedido** |
| Acesso vencido | O curso permanece em **Meus cursos** com indicação de vencimento. Aulas e downloads ficam bloqueados. | **Renovar acesso** |
| Acesso revogado | Curso volta ao estado bloqueado e deixa de abrir o player | **Comprar curso** ou consultar o pedido |

O botão de compra permanece legível e utilizável com teclado e no celular. A mesma regra vale para qualquer destaque na página inicial. O visitante pode abrir a página de vendas e comprar sem criar conta na Academia. Exemplo: [página do Palio](https://palio.oficinaeficiente.com.br/) → checkout wBuy → pagamento confirmado → acesso na Academia.

## Ponto de partida

O repositório tem um protótipo estático em HTML, CSS e JavaScript, com capas, catálogo, busca, filtros, favoritos e progresso demonstrativo no navegador. O catálogo atual inclui Palio, Gol, Fiesta, S10/Blazer, Corsa, Monza e Peugeot. As telas ainda anunciam uma assinatura e simulam aulas. A conversão para compra avulsa reaproveita a identidade visual, as capas e a navegação. O lançamento prevê **dez cursos**: Palio, Gol, Fiesta, S10/Blazer, Corsa, Monza, Peugeot, Civic, Escort e Astra. O piloto técnico usa um curso em homologação. A estreia pública exige os dez cursos com capa, oferta, trilha e reprodução validadas.

### Layout de referência

Usar o próprio site da Academia como base visual. Preservar cabeçalho, destaque principal, identidade escura com dourado, capas, grade, busca e filtros. Usar a grade existente para organizar os dez cursos, inserir **Meus cursos** acima do catálogo e aplicar preto e branco somente à imagem das capas bloqueadas. Substituir os blocos de assinatura por ofertas avulsas dentro dos componentes existentes. Adaptar o diálogo de aulas para a trilha real e o player protegido.

### O que aproveitar do Rio Web Starter

O kit histórico do site Kari do Canto usa Next.js com Cloudflare/OpenNext, Supabase Auth no painel e, na versão 1.6.8, cursos publicados a partir de um CMS no Supabase. Vale reaproveitar os padrões de publicação de conteúdo, migrações SQL e separação de ambientes. Para a Academia, o frontend atual pode continuar estático com Supabase e funções de servidor. Isso preserva o layout e evita uma migração de framework para o lançamento.

A integração de pagamento, permissões por compra e reprodução protegida será desenvolvida na Academia. As políticas do CMS histórico precisam de adaptação antes de qualquer reaproveitamento, com escrita editorial limitada a administradores e permissões de aluno limitadas à própria conta. A Academia terá configuração e credenciais próprias.

## Arquitetura proposta

| Responsabilidade | Implementação inicial |
| --- | --- |
| Catálogo e área do aluno | Frontend existente, adaptado para login, estados de acesso e links para as páginas de vendas. |
| Autenticação e banco | Supabase Auth com login por link enviado ao e-mail e Postgres para catálogo, pedidos e permissões. Usar SMTP de produção. |
| Processamento de pedidos | O Cloudflare Worker recebe notificações e consulta a API wBuy. O Supabase registra o pedido e concilia as permissões de acesso. |
| Venda | Cada página de vendas encaminha ao checkout hospedado pela wBuy. Cada produto ou variante é mapeado ao curso avulso ou aos dez cursos do pacote. |
| Reprodução | Vídeos no Eduzz SafeVideo. A Academia verifica o acesso à aula no servidor antes de entregar o player. A viabilidade da proteção no provedor é verificada no piloto. |

Dados mínimos:

- **Cursos e aulas** — slug, título, descrição, capa, ordem e publicação. A referência do vídeo fica em tabela privada.
- **Ofertas** — ID do produto ou da variante na wBuy, curso correspondente, preço exibido, URL da página de vendas e destino do checkout. O preço efetivo é o do checkout.
- **Pedidos e itens** — identificador externo, conta vinculada, status, data da última confirmação e itens mapeados.
- **Permissões por item** — vínculo entre conta, curso e origem da concessão. Um estorno revoga a concessão daquele item. Outro pedido válido para o mesmo curso continua dando acesso.
- **Eventos e progresso** — registro de processamento do webhook para retry e auditoria, mais posição ou conclusão por conta e aula.

No banco, cada aluno pode consultar somente seus pedidos, permissões e progresso. Credenciais da wBuy e referências privadas do SafeVideo ficam no servidor. Uma concessão ativa é exigida a cada abertura de aula, inclusive por URL direta. Respostas personalizadas e dados do player ficam fora de caches compartilhados.

## Prazo e renovação

Cada concessão paga dura **um ano** a partir da confirmação do pagamento. A compra do pacote cria uma concessão por curso para os dez títulos incluídos na oferta. No vencimento, o aluno mantém a conta e o progresso, e pode renovar pela oferta disponível. A renovação depende de um novo pagamento confirmado. O checkout e o preço da renovação serão configurados com as ofertas da wBuy.

## Do checkout à liberação

A compra pode começar pela página de vendas ou pelo botão no catálogo da Academia. O botão abre a página de vendas específica do curso, de onde o aluno segue para o checkout wBuy. Se usar o mesmo e-mail da conta, o novo curso aparece em **Meus cursos** assim que o pagamento for confirmado.

1. A pessoa visita a página de vendas do curso, como `palio.oficinaeficiente.com.br`, e segue para o checkout da wBuy. A compra é de um avulso ou do pacote fechado e dispensa cadastro prévio na Academia.
2. A wBuy envia a notificação do pedido à Academia. Após consultar o pedido na API, o servidor vincula os itens ao e-mail informado no checkout. Se já houver conta com esse e-mail verificado, os cursos aparecem em **Meus cursos**. Se ainda não houver, o acesso fica reservado até a pessoa confirmar o mesmo e-mail pelo link de primeiro acesso. Divergências seguem para atendimento com verificação da identidade do comprador.
3. Ao receber um pedido (POST) ou uma mudança de status (PUT), validar o cabeçalho compartilhado e o LID da loja. Consultar a wBuy no servidor e registrar a conciliação no Supabase antes de confirmar o recebimento de pedidos da Academia. Usar a retentativa da wBuy em caso de falha.
4. Atualizar pedido, itens e permissões em uma transação idempotente. Liberar todos os cursos correspondentes aos itens pagos e mapeados do pedido, com validade anual por concessão. Itens sem mapeamento ficam registrados para atendimento. Eventos duplicados e atrasados precisam convergir para o estado atual confirmado, sem reativar uma permissão com uma notificação antiga. Pedidos pendentes continuam bloqueados. Confirmar os estados efetivos de pagamento, cancelamento, estorno, estorno parcial e contestação com o gateway da loja.
5. Quando a wBuy permitir configurar o retorno, direcionar o comprador à Academia para consultar o pedido. Para compras confirmadas, enviar o link de primeiro acesso ao e-mail da compra quando necessário. Se o pedido ainda estiver pendente, mostrar **Aguardando confirmação do pagamento** ao comprador identificado. Rodar reconciliação periódica e alertar quando eventos falharem repetidamente. A wBuy documenta que pode desativar um webhook após falhas consecutivas.

## Hospedagem das aulas

O catálogo usa **Eduzz SafeVideo**. Aulas acima de 20 minutos são divididas em partes sequenciais abaixo do limite de incorporação da conta. Escolha um ponto de transição ou de pausa na fala, preserve o original, confira a duração dos arquivos e teste os players na prévia. Mantenha os textos e os materiais complementares na trilha. O mesmo vídeo de teste de bancada do Palio integra nove das dez trilhas de lançamento. A S10/Blazer tem trilha própria.

O painel também aceita **Cloudflare Stream** para casos específicos. Nesse provedor, use **Require signed URLs**, autorize o domínio da prévia e informe o ID do vídeo. O Worker valida o acesso à aula no Supabase antes de gerar o link temporário.

## Validação do SafeVideo

Testar uma aula em domínio próprio da Academia. Confirmar com a Eduzz e no painel da conta se o plano aceita incorporação externa, restrição de domínios e credenciais temporárias ou outra forma de vincular a reprodução à sessão do aluno. A documentação pública descreve incorporação e erros de domínio, mas a proteção por aluno em portal externo precisa ser comprovada.

O piloto deve cobrir reprodução autorizada, tentativa de abrir a aula com outra conta, uso do link copiado fora do portal e acesso após revogação. Se houver apenas incorporação estática com restrição por domínio, documentar o risco residual, validar o comportamento real do link copiado e decidir com a Oficina Eficiente se a proteção atende ao lançamento ou se é necessário ajustar o plano ou o mecanismo de reprodução.

## Etapas e critérios de aceite

| Etapa | Entrega | Critério de aceite |
| --- | --- | --- |
| 0. Descoberta e piloto técnico | Aplicar os padrões selecionados do kit de referência. Escolher um curso piloto, cadastrar oferta wBuy, mapear estados do gateway e testar uma aula SafeVideo no domínio previsto. | Pedido de teste consultável com item e status corretos. Vínculo com a conta e proteção do player demonstrados ou limitação registrada para decisão. |
| 1. Conta e catálogo | Login, **Meus cursos**, catálogo completo, detalhes das ofertas e capas bloqueadas em preto e branco. Atualizar a comunicação de assinatura para compra avulsa. | Visitante, aluno sem compra e aluno com um curso veem os dez títulos e seus estados no celular e no desktop. O aluno consegue assistir ao curso adquirido e iniciar a compra de outro a partir do respectivo card. Abrir URL direta exige permissão de acesso. |
| 2. Compra e liberação | Links das páginas de vendas para os checkouts wBuy, notificações, consulta autenticada, primeiro acesso e recuperação de compras. | Testar compra a partir de uma página de vendas, pedido com um curso e com vários cursos, comprador novo e recorrente, pagamento aprovado e pendente, duplicidade, eventos fora de ordem, cancelamento, estorno, divergência de e-mail, webhook indisponível e recompra. |
| 3. Aulas e progresso | Trilha real com vídeo, texto e downloads privados por aula, editor no painel e progresso persistido por aluno. | O comprador assiste e retoma em outro dispositivo. Conta sem acesso não recebe o player. A revogação bloqueia novas aberturas e segue a política de expiração validada no piloto. |
| 4. Lançamento | Preparar os dez cursos para a estreia, incluindo capas, ofertas, trilhas, alertas e atendimento. | Validar os dez cursos em homologação, da oferta à abertura da aula, antes de publicar o catálogo de lançamento. Suporte consegue localizar um pedido, explicar o bloqueio e reprocessar a concessão com registro de auditoria. |

## Situação da homologação

- **Acesso** — login por senha, primeiro acesso por convite e recuperação de senha. A equipe pode convidar alunos pelo painel e conceder uma validade de 7, 30 ou 90 dias, um ano ou até uma data escolhida para compras externas e testes.
- **Meus cursos** — oito trilhas publicadas em homologação, com 62 aulas ou partes: Palio, Gol, Fiesta, S10/Blazer, Corsa, Monza, Peugeot e Civic. As oito ofertas têm capa e resumo. O produto do Palio é o único vinculado à wBuy nesta etapa. Vincule os produtos restantes antes de validar a liberação automática para essas compras.
- **Acesso administrativo** — a equipe pode abrir os dez cursos planejados em homologação, incluindo os rascunhos com vídeo, pelo papel de administrador.
- **Escort** — a trilha tem nove aulas com players, incluindo o teste do Palio, e está em rascunho. Falta o link de venda para publicar.
- **Astra** — a trilha tem sete aulas próprias e o teste do Palio. Os sete arquivos do Drive foram conferidos abaixo de 20 minutos e enviados ao SafeVideo. Falta o link de venda para publicar.
- **Trilha e progresso** — o painel edita módulo, vídeo, texto e downloads por aula. A prévia salva a última aula aberta e a conclusão manual por aluno no Supabase. O progresso indica a aula, sem registrar o minuto do vídeo.
- **Validade** — a prévia mostra vencimento e opção de renovar no avulso. O pacote aguarda o cadastro de checkout.
- **Compra** — conciliação, validade anual e revogação de pedidos estão implementadas e testadas no Supabase com pedidos simulados. O produto Palio está pré-mapeado. O [webhook do Worker](WBUY.md) valida a notificação e consulta o pedido na API. O fluxo foi testado com respostas simuladas. Os Secrets estão ativos na prévia e os dois webhooks foram cadastrados na wBuy. Um pedido Pix real do Palio foi recebido pelo webhook após reenvio em 2 de dezembro de 2026. A wBuy registrou HTTP 200, o Supabase registrou o pedido como pendente e nenhuma concessão foi criada. A validação com pagamento aprovado permanece pendente. O primeiro acesso automático por e-mail e o resgate de compras pelo endereço verificado estão implementados. Restam o teste de entrega do e-mail no piloto e a reconciliação periódica.

## Produção e curso de Diagnóstico

- O domínio oficial abre o login da Academia. A integração de pedidos configurada na wBuy continua apontando para o webhook da prévia durante as verificações.
- **Diagnóstico e reparo de direção hidráulica** é uma oferta independente de R$ 497. O produto wBuy `Curso0013` (ID `5999544`) está mapeado ao curso `diagnostico` e a página de apresentação está em `/diagnostico`. A trilha da Turma 21 tem 29 blocos e 6 h 43 min de vídeo editado. Os 29 MP4 foram verificados, todos abaixo de 20 minutos. Os 29 players do SafeVideo estão vinculados às aulas publicadas. A reprodução foi testada no domínio oficial na abertura, na aula de máquina de teste e no encerramento. O produto está disponível para venda na wBuy. O pacote existente continua composto pelos dez cursos de lançamento.
- Antes de divulgar a produção, verifique em uma conta de teste o login, o redirecionamento dos e-mails do Supabase para o domínio oficial, a reprodução SafeVideo nesse domínio e a entrega automática após uma compra aprovada.

## Decisões em aberto

- **Catálogo inicial** — confirmar os links de venda do Escort e do Astra e vincular os produtos da wBuy aos cursos e ao pacote.
- **Compras anteriores** — decidir se os compradores da Eduzz entram na Academia e em quais condições. Se houver migração, importar apenas permissões verificadas, com origem registrada e tratamento de duplicidades e divergências de identidade.
- **Operação** — definir domínio, duração do acesso, fluxo de suporte, retenção de registros e regras de estorno quando a integração expuser informações parciais.

## Referências oficiais

- [wBuy — API e webhooks](https://ajuda.wbuy.com.br/configuracoes-gerais/api-e-webhooks)
- [Eduzz — Incorporação de vídeos pelo SafeVideo](https://ajuda.eduzz.com/hc/pt-br/articles/5806973802267)
- [Eduzz — Central de solução de erros do SafeVideo](https://ajuda.eduzz.com/hc/pt-br/articles/27288783948187)


## Páginas dos cursos avulsos

Os dez cursos do catálogo e o Diagnóstico têm os arquivos da oferta em `cursos/<slug>/`, no Worker `academia`. As páginas dos dez cursos usam `cursos.oficinaeficiente.com.br` para manter os scripts de formulário e de marketing em uma origem separada do login. Os atalhos `academia.oficinaeficiente.com.br/<slug>` levam à página correspondente e preservam os parâmetros de campanha. O Diagnóstico é servido diretamente em `/diagnostico`.

Antes de direcionar o catálogo e os endereços antigos para o novo domínio, validar a exibição do AtendeIA, a reprodução das mídias públicas autorizadas e a configuração do Worker para as conversões que hoje são enviadas pelo servidor. As páginas migradas oferecem o formulário no endereço antigo como alternativa durante essa etapa. Retirar essa alternativa antes de ligar o redirecionamento dos endereços antigos, para evitar ciclos.
