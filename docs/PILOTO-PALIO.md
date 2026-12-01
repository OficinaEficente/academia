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

A próxima integração usa a URL da loja wBuy, o ID do produto ou da variante Palio, e os formatos reais do webhook e da consulta do pedido. O processamento precisa confirmar o pagamento e registrar uma concessão por item. A integração de login na interface, vinculação da compra ao e-mail verificado e uso do player no portal ficam para a sequência do piloto.

- [Roadmap](ROADMAP.md)
- [API de incorporação do SafeVideo](https://developers.eduzz.com/reference/api/get-safevideo-v1-medias-id-embed)
