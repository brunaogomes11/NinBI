# Atualizar para a versão com organizações (fase 1)

Esta versão põe tudo o que existe na organização "Minha organização". Nada muda na tela.

**Faça um backup antes.** A versão anterior não funciona no banco já migrado: voltar a ela só é possível restaurando o backup.

1. No servidor, com o NinBI ainda na versão atual, gere o backup. Troque `<container>` pelo container do PostgreSQL do NinBI:

   ```bash
   docker exec <container> pg_dump -U ninbi -d ninbi -Fc > ninbi-antes-das-organizacoes.dump
   ```

2. Confira que o arquivo não está vazio e guarde uma cópia fora do servidor, junto da `NINBI_ENCRYPTION_KEY`: sem ela as senhas das conexões não abrem.
3. Atualize a imagem. A migração roda na partida. Se falhar, o banco fica como estava e a API não sobe; o motivo fica no log.
4. Entre e confira dashboards, conexões e usuários. As sessões e os aplicativos autorizados continuam valendo.

**Se o log disser que o usuário do banco não pode criar o papel `ninbi_app`**, siga a própria mensagem. Não acontece com o `docker-compose` do projeto, em que o usuário é superusuário.

## Voltar à versão anterior

Pare o NinBI, recrie o banco a partir do backup e só então suba a imagem anterior. O que foi criado depois do backup se perde. Restaurar por cima do banco migrado, sem recriá-lo, falha no meio.

1. Apague o banco migrado:

   ```bash
   docker exec <container> dropdb -U ninbi --force ninbi
   ```

2. Crie um vazio:

   ```bash
   docker exec <container> createdb -U ninbi ninbi
   ```

3. Restaure o backup:

   ```bash
   docker exec -i <container> pg_restore -U ninbi -d ninbi < ninbi-antes-das-organizacoes.dump
   ```

## Fase 1b: liberar os bancos internos

A partir desta versão, conexões para endereços internos são recusadas com "Este endereço não é permitido", salvo as liberadas. **Faça isto antes de atualizar**, ou os dashboards que usam um banco interno param. Os dados não mudam: liberar depois resolve na hora do reinício.

1. No NinBI, abra as conexões em Configurações e copie o host de cada banco interno, sem a porta. No Coolify, é o nome que aparece na URL interna do banco, entre `@` e `:`. Faça o mesmo com a URL do LLM e os servidores MCP, se forem internos.
2. No Coolify, na aplicação do NinBI, crie a variável `NINBI_ALLOWED_PRIVATE_HOSTS` com esses nomes separados por vírgula. Use o `docker-compose.coolify.yml` desta versão: é ele que repassa a variável.
3. Atualize e teste uma conexão.

## Fase 2: organização no endereço

Não precisa de preparo; a migração só acrescenta uma coluna. Os endereços passam a ser `/o/<organização>/...`, e os antigos continuam abrindo.

- Quem estiver com o NinBI aberto durante a atualização precisa recarregar a página.
- Quem define a própria senha no lugar da provisória encerra as outras sessões da conta.
- Aplicativos MCP já autorizados continuam valendo, na organização em que estão.
- Cada pessoa pode criar até 3 organizações. Para mudar, defina `NINBI_USER_MAX_ORGS`.

## Fase 3: cadastro, convites e e-mail

**Crie as variáveis antes de atualizar.** Sem elas a API não sobe, e o log diz qual falta; nada é migrado nesse caso.

1. Crie a conta de e-mail que vai enviar. No Gmail, ligue a verificação em duas etapas e gere uma [senha de app](https://myaccount.google.com/apppasswords).
2. No Coolify, na aplicação do NinBI, use o `docker-compose.coolify.yml` desta versão e defina:

   | Variável | Valor |
   | -------- | ----- |
   | `NINBI_PUBLIC_URL` | O endereço do NinBI, sem barra no fim, como `https://bi.empresa.com` |
   | `NINBI_SMTP_URL` | No Gmail, `smtps://conta%40gmail.com:senha-de-app@smtp.gmail.com:465`, com a senha sem espaços |
   | `NINBI_MAIL_FROM` | `NinBI <conta@gmail.com>` |
   | `NINBI_SIGNUP_ENABLED` | `false`, até a fase 4 ficar pronta |
   | `NINBI_PLATFORM_ADMINS` | O seu e-mail |

3. Atualize e recarregue o NinBI nos navegadores abertos.
4. Convide um e-mail seu em Configurações, aba Membros, para conferir que as mensagens chegam. Olhe também o spam.

O que muda:

- Somem o primeiro acesso, "Novo usuário", a senha provisória e a aprovação de cadastros. Pessoas novas entram por convite.
- Cadastros que esperavam aprovação viram convites vencidos na lista: use Reenviar.
- Contas e senhas atuais continuam valendo. Quem ainda tem senha provisória define a nova no próximo login.
- O servidor MCP fica ligado, porque depende da mesma `NINBI_PUBLIC_URL`.

**Se os e-mails não saírem**, procure `email failed` no log da API: a linha traz o código do erro, sem o endereço inteiro nem o link.

## Fase 4: limites por organização

Não precisa de preparo, e não há migração. Os limites iniciais são 25 membros (contando os convites pendentes), 10 conexões (bancos e servidores MCP somados), 100 dashboards e 10 consultas ao mesmo tempo.

- Quem já passa de um limite não perde nada: só não consegue criar mais.
- Para mudar, defina `NINBI_ORG_MAX_MEMBERS`, `NINBI_ORG_MAX_CONNECTIONS`, `NINBI_ORG_MAX_DASHBOARDS` ou `NINBI_ORG_MAX_CONCURRENT_QUERIES`, com o `docker-compose.coolify.yml` desta versão. Valem para todas as organizações.
- O limite de consultas vale por processo da API.

**Antes de abrir o cadastro ao público** com `NINBI_SIGNUP_ENABLED=true`, revise `NINBI_ALLOWED_PRIVATE_HOSTS`: qualquer organização pode criar conexões para os hosts dessa lista, se souber o usuário e a senha do banco.

## Fase 5a: subdomínio de cada organização

Atualizar não muda nada: os subdomínios nascem desligados. Para ligar, nesta ordem:

1. **DNS**: crie um registro A `*.ninbi` com o IP do servidor.
2. **Certificado**: o `docker-compose.coolify.yml` usa o emissor `bebrave-dns`, que precisa existir no proxy do servidor (Coolify, Servers, Proxy) com desafio DNS e acesso à zona do domínio. Se o seu tem outro nome ou o domínio é outro, mude os labels do arquivo.
3. Atualize com o `docker-compose.coolify.yml` desta versão e abra `https://teste.ninbi.gomesdev.tech`. O navegador precisa mostrar o NinBI sem aviso de certificado.
4. Só então crie `NINBI_TENANT_SUBDOMAINS=true` e atualize de novo.

O que muda ao ligar:

- Todos entram de novo uma vez.
- `/o/<organização>/...` e os links mais antigos levam ao subdomínio.
- `NINBI_PUBLIC_URL`, os links dos e-mails e os aplicativos MCP continuam no endereço principal.
- Não publique outro sistema em um subdomínio do NinBI: ele receberia a sessão das pessoas.

**Se algo falhar**, volte a variável para `false` e atualize: os endereços `/o/<organização>` voltam a valer, e todos entram de novo.

Ligar ou desligar encerra a sessão anterior quando a pessoa abre o endereço principal. Quem só abriu subdomínios pode ainda ter uma sessão antiga nesse navegador, que vence após 7 dias sem uso.

## Fase 5b: painel do operador

Não precisa de preparo. A migração acrescenta duas colunas.

1. Confira se `NINBI_PLATFORM_ADMINS` tem o seu e-mail e se você tem conta com ele.
2. Atualize, entre e abra o menu do seu nome, opção Plataforma. O endereço é `/plataforma` ou, com subdomínios, `https://admin.ninbi.gomesdev.tech`.
3. Em Nova organização, informe o nome, o endereço e o e-mail do primeiro Admin. Ele recebe o convite, e você não entra na organização.

- Com `NINBI_SIGNUP_ENABLED=false`, só o operador cria organizações, e "Nova organização" some para os clientes. As que já existem continuam.
- Suspender fecha a organização para os membros, a IA e os aplicativos. Nada é apagado.
- O Admin de cada organização muda o nome e pede a exclusão em Configurações, aba Organização. Ela fecha na hora e é apagada após 7 dias. **Depois disso, só um backup do banco a traz de volta.**
- Uma organização com endereço reservado, como `admin`, ganha um número no endereço.
