# Piloto do Palio

A branch reúne a demo do catálogo e a base para testar o acesso real a uma aula. O catálogo estático continua usando a conta simulada. A API do piloto exige a sessão de um aluno do Supabase e usa as regras do banco para limitar o acesso.

| Rota | Resultado |
| --- | --- |
| `GET /api/me/courses` | Slugs publicados com acesso ativo na conta. |
| `GET /api/courses/palio/lessons/<slug>/player` | URL do player de uma aula publicada quando a conta tem acesso ativo ao curso. |

As chamadas usam `Authorization: Bearer <token da sessão do aluno>`. Sem sessão, a API responde com 401. O acesso restrito ou uma aula inexistente resulta em 404. As respostas da API não entram no cache.

## Homologação

1. Vincule um projeto Supabase de homologação da Academia e aplique a migração. Ela cadastra o Palio como primeiro curso.
2. Cadastre uma aula publicada em `academia_lessons` com o ID da mídia de teste do SafeVideo. Crie duas contas de teste com e-mail confirmado. Conceda acesso ao Palio a uma delas em `academia_entitlements`, com `source = 'pilot'` e um identificador de item único. Rode o mesmo teste com a concessão revogada.
3. Configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `SAFEVIDEO_ACCESS_TOKEN` no ambiente de prévia do Worker. O token da Eduzz deve ter o escopo `safevideo_contents_read` e ficar em um segredo do Cloudflare. O token configurado manualmente serve ao piloto. A renovação de credenciais para produção será definida na homologação.
4. Valide o player com as duas contas e teste o link copiado em janela anônima. O controle de acesso da Academia governa a entrega do link ao aluno. A reprodução de um link copiado depende das configurações do SafeVideo.

## Tela de teste

Abra `/piloto.html` no domínio de homologação autorizado no SafeVideo. Use uma chave de publicação do Supabase com prefixo `sb_publishable_` na configuração do Worker. Em **Authentication → URL Configuration → Redirect URLs**, autorize a URL exata da tela, sem alterar a Site URL do Funil. O login por link usa PKCE e precisa ser concluído no mesmo navegador em que o link foi solicitado. Use contas de teste já cadastradas. Use `primeira-aula` como slug da aula. Cadastre o identificador da mídia diretamente no Supabase.

A tela guarda a sessão na aba durante o teste. O piloto consulta a aula no Supabase com a sessão do aluno e usa a URL de incorporação do SafeVideo a partir do identificador cadastrado. A API da Eduzz fica disponível para a integração de outras aulas.


## Login e primeiro acesso

Na página `/piloto.html`, use **Criar minha senha** para receber o link do primeiro acesso ou **Esqueci minha senha** para recuperar a conta. Abra o link no mesmo navegador em que ele foi solicitado. O retorno usa PKCE na URL de prévia já autorizada no Supabase. Depois de salvar a senha, o aluno pode entrar com e-mail e senha. A sessão fica na aba, e sair revoga a sessão local.

O primeiro acesso está disponível para contas já cadastradas. A criação de contas a partir do pagamento continua dependente da integração wBuy.

## Catálogo e progresso

O piloto abre um curso liberado após o login e mostra os demais em **Todos os cursos**. **Meus cursos** contém apenas cursos publicados que têm uma concessão ativa para a sessão. Use **Marcar como concluída** para salvar a conclusão da aula. Ao reabrir o curso com a mesma conta, a página seleciona a última aula registrada no Supabase.

## Produto de teste na wBuy

- Produto informado para o Palio: `5994009`, avulso por R$ 89.
- Pacote fechado: os dez cursos por R$ 497. O identificador e o link de checkout ainda precisam ser cadastrados.
- As concessões vencem após um ano. A área do aluno mantém os cursos vencidos visíveis para renovação.
- [Página do produto na System Auto Parts](https://www.systemautoparts.com.br/treinamento-de-direcao-hidraulica-palio-fire/)

A conciliação no Supabase recebe o pedido já confirmado pelo servidor, associa o e-mail a uma conta verificada e concede um ano de acesso a cada curso mapeado, a partir da data do pagamento. A oferta do Palio usa o identificador informado acima. Cada produto de pacote terá uma linha de mapeamento por curso incluído.

A chamada interna `academia_reconcile_wbuy_order` aceita identificador do pedido, e-mail, estado normalizado (`pending`, `paid` ou `revoked`), lista de produtos elegíveis, instante da última atualização da wBuy e, para pedidos pagos, a data do pagamento. Somente o servidor pode chamá-la. Use um retrato completo dos itens que devem dar acesso. Para reprocessar um pedido aguardando conta, consulte novamente a wBuy e envie o retrato confirmado.

Antes de ligar as notificações da loja, confirme na documentação do painel a rota de consulta, a autenticação, o campo de identificação do produto e os estados do gateway. Ainda falta implementar o adaptador e homologar um pedido real. O identificador do pacote e seu checkout continuam pendentes.

- [Roadmap](ROADMAP.md)
- [API de incorporação do SafeVideo](https://developers.eduzz.com/reference/api/get-safevideo-v1-medias-id-embed)
