# Operações e atualizações

Esta página é o guia do operador para executar o Turbo EA em produção: como funcionam as atualizações e as migrações de banco de dados, como fazer backup e reverter, quais ambientes manter e as armadilhas que pegam as equipes em grande escala.

## Imagens de produção e fixação de versão

As imagens publicadas em `ghcr.io/vincentmakes/turbo-ea/*` são a forma recomendada de executar produção — o `docker-compose.yml` padrão as baixa por padrão, e compilar a partir do código-fonte é um fluxo de trabalho de desenvolvimento. Além da conveniência, as imagens publicadas trazem garantias de cadeia de suprimentos que uma compilação local não tem: cada publicação é multiarquitetura (amd64 + arm64), assinada com cosign (OIDC sem chave, verificável contra a identidade do workflow do GitHub Actions) e atestada com proveniência SLSA e um SBOM. As imagens são bloqueadas na publicação diante de CVEs críticos, reescaneadas diariamente depois de publicadas e reconstruídas semanalmente contra repositórios Alpine atualizados, de modo que os patches das imagens base chegam automaticamente. Se a sua organização exige verificação de assinatura de imagens na admissão, as assinaturas cosign se encaixam diretamente — veja [Cadeia de suprimentos](supply-chain.md) para os comandos de verificação.

O hábito mais importante: **fixe a sua versão**. A tag `:latest` é reatribuída nos lançamentos e na reconstrução semanal — não a cada commit — e por isso pode se mover segundo um cronograma que você não controla. Defina uma tag explícita no seu `.env`:

```bash
TURBO_EA_TAG=2.23.1
```

Veja [Fixar uma versão](../getting-started/setup.md) para o básico e [Lançamentos](../reference/releases.md) para a árvore completa de tags e a política de canais de pré-lançamento.

## PostgreSQL gerenciado { #managed-postgresql }

Em ambientes corporativos com acesso a um serviço de PostgreSQL gerenciado — Azure Database for PostgreSQL, Amazon RDS / Aurora, Google Cloud SQL ou similar —, executar o Turbo EA contra esse serviço é a configuração recomendada. O contêiner `db` incluído é um padrão sem dependências, não um requisito: aponte o backend para a sua instância com as variáveis `POSTGRES_*` e dispense o serviço incluído (veja [Usar um PostgreSQL existente](../getting-started/setup.md)).

No Kubernetes, o [chart Helm](kubernetes.md) usa esse mesmo banco gerenciado como único banco de dados suportado — ele nunca executa o PostgreSQL dentro do cluster.

O que o serviço gerenciado tira do seu caminho:

- **Backups e recuperação a um ponto no tempo (PITR)** — automatizados, com retenção gerenciada e restauráveis a qualquer momento; exatamente o que a estratégia de reversão abaixo precisa.
- **Alta disponibilidade e failover** — redundância zonal ou regional sem operar a sua própria replicação.
- **Patches do motor, criptografia em repouso, isolamento de rede** — cuidados conforme a linha de base de conformidade da sua organização (endpoints privados, integração com IAM).

Três coisas que **não** mudam: o backend continua executando as próprias migrações do Alembic na inicialização (o modelo de atualização desta página é idêntico), o volume `backend_data` continua precisando de backup próprio (anexos e extensões não vivem no PostgreSQL), e a guarda do `SECRET_KEY` continua sendo sua. A imagem incluída traz o PostgreSQL 18 — qualquer versão principal recente oferecida pelo seu provedor serve.

### Verifique o limite de conexões { #check-the-connection-limit }

A única definição que vale a pena confirmar antes de mudar é o limite de conexões. O backend é executado como um único processo e abre **até `DB_POOL_SIZE + DB_MAX_OVERFLOW` conexões — 30 por predefinição**. O contentor `db` incluído permite 100, portanto isto nunca aparece na instalação predefinida; os planos geridos de gama de entrada limitam frequentemente a base de dados abaixo disso, e o PostgreSQL responde então `too many connections for database "turboea"`.

```sql
SELECT datname, datconnlimit FROM pg_database WHERE datname = 'turboea';
SELECT rolname, rolconnlimit FROM pg_roles    WHERE rolname = 'turboea';
SHOW max_connections;
```

`-1` significa «sem limite específico». Se o limite efetivo estiver abaixo de 30, aumente-o ou reduza o pool no `.env`, deixando algumas conexões livres para as cópias de segurança e para as sessões administrativas:

```dotenv
DB_POOL_SIZE=8
DB_MAX_OVERFLOW=2
DB_POOL_TIMEOUT=30
```

Para ver o que está realmente ligado em cada momento:

```sql
SELECT state, count(*) FROM pg_stat_activity WHERE datname = 'turboea' GROUP BY state;
```

## Como funcionam as atualizações: migrações do Alembic { #how-upgrades-work-alembic-migrations }

A compatibilidade do esquema do banco de dados é tratada automaticamente via [Alembic](https://alembic.sqlalchemy.org/). Na inicialização, o backend executa `alembic upgrade head`, de modo que cada migração pendente entre o seu esquema atual e a nova versão é aplicada — em ordem — antes de a aplicação servir tráfego.

As migrações são numeradas sequencialmente e cumulativas, o que torna os saltos de versão seguros: se você atualizar, por exemplo, da 2.10 para a 2.23, todas as migrações intermediárias são executadas em sequência. Não é preciso passar por cada versão menor.

Alguns comportamentos que vale conhecer:

| Situação | O que acontece na inicialização |
|---|---|
| Banco de dados novo | As tabelas são criadas diretamente e o banco é marcado em head — sem reexecução de migrações. |
| Banco de dados existente | As migrações pendentes são executadas automaticamente antes de a API ficar disponível. |
| `RESET_DB=true` | Todas as tabelas são removidas, recriadas e repovoadas. Nunca ative em produção. |

Dentro de uma mesma linha de versão principal, as migrações permanecem aditivas e retrocompatíveis na atualização — veja a [Política de compatibilidade](../reference/compatibility.md) para o contrato completo.

!!! warning "Nunca execute um backend antigo contra um esquema mais novo"
    O Alembic só migra para frente na inicialização. Código antigo contra um esquema mais novo é comportamento indefinido — essa é a restrição-chave da reversão (veja abaixo).

## O procedimento de atualização { #the-upgrade-procedure }

1. **Leia o changelog.** Revise as entradas do `CHANGELOG.md` entre a sua versão atual e a de destino. Mudanças incompatíveis incrementam a versão principal.
2. **Faça backup** do banco de dados e do volume de dados (veja abaixo).
3. **Suba a tag e baixe as imagens:**

    ```bash
    TURBO_EA_TAG=2.24.0 docker compose pull
    docker compose up -d
    ```

4. **Acompanhe os logs de inicialização** e confirme que as migrações terminam sem erros antes de a API servir tráfego:

    ```bash
    docker compose logs -f backend
    ```

!!! note "Janelas de manutenção"
    As migrações costumam ser rápidas, mas em inventários grandes algumas migrações de dados podem levar alguns minutos, durante os quais o backend não responde. Agende as atualizações em uma janela de manutenção.

### Saber quando há uma atualização disponível

Em vez de vigiar o repositório, deixe a instância avisá-lo: o Turbo EA verifica diariamente se existe uma versão mais recente e avisa os administradores no sino de notificações, com o número da versão e as notas de lançamento. Nunca descarrega nem instala nada — o passo 1 acima continua a começar pela leitura do changelog. A verificação está ativa por predefinição e pode ser desativada em [Administração → Definições → Geral](settings.md#update-notifications), o que elimina também o pedido de saída em instalações isoladas. Assim que a atualização fica concluída, todos os utilizadores são avisados no sino de notificações de que a aplicação foi atualizada e podem ler o changelog das versões percorridas. Cada notificação continua a mostrar a versão que anunciou — as notas vêm do changelog incluído na imagem —, pelo que um aviso antigo nunca é acompanhado pelas notas da versão mais recente.

## Backups

Faça um backup **antes de cada atualização**, e automatize um backup noturno de qualquer forma:

```bash
docker compose exec db pg_dump -U turboea turboea > backup-$(date +%F).sql
```

Ajuste o usuário e o nome do banco se você alterou `POSTGRES_USER` / `POSTGRES_DB`. Um snapshot do volume `postgres_data` é uma alternativa equivalente. Em um [serviço de PostgreSQL gerenciado](#managed-postgresql), prefira os backups automatizados e a recuperação a um ponto no tempo do provedor aos dumps manuais — um `pg_dump` ocasional continua valendo a pena como cópia portátil e independente do provedor.

Faça backup também do volume **`backend_data`** — ele guarda os anexos de arquivo, as extensões instaladas e os bundles de transferência de espaço de trabalho que não residem no PostgreSQL.

Mais dois pontos sobre a postura de recuperação:

- **Teste as suas restaurações periodicamente.** Um backup que nunca foi restaurado é uma esperança, não um plano.
- **Cartões arquivados são excluídos de forma reversível** com uma janela de 30 dias antes da remoção definitiva — essa é a sua rede de segurança para erros de dados, distinta da recuperação de infraestrutura.

## Reversão e recuperação { #rollback-and-recovery }

As migrações de esquema são, na prática, **apenas para frente em produção**: embora o Alembic tecnicamente suporte downgrades, migrações que carregam dados nem sempre podem ser revertidas sem perdas, e a aplicação nunca executa downgrades automaticamente. A estratégia de reversão confiável é:

1. Pare a pilha.
2. Restaure o backup do banco de dados feito antes da atualização (no PostgreSQL gerenciado: restauração a um ponto no tempo imediatamente anterior à atualização).
3. Volte o `TURBO_EA_TAG` para a versão anterior.
4. `docker compose up -d` — o banco restaurado corresponde ao esquema do código antigo, então tudo fica consistente.

!!! warning "Nunca reverta apenas a imagem"
    Reverter a imagem mantendo o banco de dados migrado é a única combinação da qual o sistema de migração automática não pode protegê-lo. O backup do banco e a tag da imagem se movem juntos.

## Recuperar o acesso de administrador { #recovering-administrator-access }

O Turbo EA recusa as duas alterações que mais costumam deixar um administrador de fora: você não pode mudar a sua própria função para uma que não seja Administrador, nem desativar a sua própria conta (veja [Usuários e funções](users.md)). Resta o caso comum — uma senha esquecida, ou uma instância cujo único administrador saiu da empresa. Percorra esta lista na ordem; apenas o último passo toca o banco de dados.

1. **Peça a outro administrador.** Em **Admin → Usuários → ícone de edição → Senha** é possível definir uma nova senha para qualquer conta local. É o caminho normal e não exige acesso ao servidor.
2. **Use a redefinição de autoatendimento.** O link **Esqueceu a senha** na página de login envia por e-mail um link de redefinição. Funciona apenas para contas locais e somente quando o [SMTP está configurado](settings.md) — uma instância sem servidor de e-mail não tem redefinição de autoatendimento. Contas SSO não têm senha a redefinir; corrija-as no provedor de identidade.
3. **Redefina no banco de dados.** Somente quando ninguém mais conseguir entrar como administrador.

### Redefinir uma senha diretamente no banco de dados

Gere o hash com a própria função de hash da aplicação, para que o valor armazenado seja exatamente o que a verificação de login espera. Não improvise com `htpasswd` ou `openssl`:

```bash
docker compose exec -it backend python -c \
  "from app.core.security import hash_password; print(hash_password(input('New password: ')))"
```

Digitar a senha no prompt a mantém fora do histórico do shell. Copie a linha `$2b$…` exibida e, em seguida:

```bash
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U turboea -d turboea -c \
  "UPDATE users
      SET password_hash = '<cole o hash aqui>',
          auth_provider = 'local',
          is_active = true,
          password_setup_token = NULL,
          sessions_valid_after = now()
    WHERE lower(email) = lower('admin@example.com');"
```

Cada cláusula tem o seu motivo, porque o login verifica todas elas:

| Cláusula | Por que está ali |
|---|---|
| `password_hash` | A nova credencial. Mantenha entre aspas simples — hashes bcrypt contêm `$`, que o shell expandiria de outra forma. |
| `auth_provider = 'local'` | Uma senha nunca autentica uma conta marcada como SSO. |
| `is_active = true` | Uma conta inativa é recusada *depois* da verificação da senha, o que se parece exatamente com uma senha errada. |
| `password_setup_token = NULL` | Invalida qualquer link de convite pendente, para que ele não sobrescreva mais tarde a senha que você acabou de definir. |
| `sessions_valid_after = now()` | Termina a sessão da conta em todo o lado: uma sessão iniciada antes deste momento é recusada. |

Se a conta também tiver sido rebaixada, restaure a função na mesma instrução acrescentando `role = 'admin'`.

Espere `UPDATE 1`. `UPDATE 0` significa que nenhuma linha correspondeu — os endereços de e-mail são armazenados como foram digitados, e é o `lower()` dos dois lados que torna a comparação indiferente a maiúsculas e minúsculas. Para localizar antes a linha certa:

```bash
docker compose exec -T db psql -U turboea -d turboea -c \
  "SELECT email, role, is_active, auth_provider FROM users ORDER BY email;"
```

Mais duas coisas que vale saber:

- **Ajuste a conexão.** Use os seus próprios `POSTGRES_USER` / `POSTGRES_DB` se os alterou. Num serviço de PostgreSQL gerenciado não existe o contêiner `db` — conecte-se diretamente com `psql`.
- **As ferramentas de IA continuam ligadas.** A instrução acima termina as sessões de navegador da conta, não as ligações das suas ferramentas de IA, que se renovam sozinhas. Se a conta puder ter sido usada indevidamente, revogue-as em [Ligações ativas](mcp.md#active-connections). Uma palavra-passe alterada na aplicação termina ambas por si (ver [Quanto tempo dura uma sessão](#how-long-a-session-lasts)).

!!! note "A exceção autorizada a «não edite o banco de dados»"
    Editar o banco de dados diretamente é, de resto, uma armadilha, e com razão. Este procedimento é seguro porque atualiza algumas colunas de uma única linha de `users`: não altera esquema algum, portanto não pode colidir com uma migração futura, e é o único estado que a interface e a API não conseguem reparar por definição — é preciso acesso para restaurar o acesso.

## Quanto tempo dura uma sessão { #how-long-a-session-lasts }

Um token de sessão é válido durante 24 horas (`ACCESS_TOKEN_EXPIRE_MINUTES`). A aplicação web renova-o enquanto está em uso, no máximo durante **30 dias** após o início de sessão (`SESSION_MAX_AGE_DAYS`, pelo menos 1); depois a pessoa inicia sessão novamente. A ligação de uma ferramenta de IA tem [limites próprios](mcp.md#connection-lifetime).

Uma sessão termina antes disso quando:

- a **palavra-passe** da conta é alterada ou reposta, pelo titular ou por um administrador;
- o **método de início de sessão** da conta é alterado entre Local e SSO;
- a conta é **desativada**, ou o seu acesso por tempo limitado termina.

A sessão da pessoa é então terminada em todos os navegadores, e os três primeiros casos desligam também as suas ferramentas de IA. O navegador em que alguém altera a própria palavra-passe mantém a sessão iniciada.

## Logs e fluxo de auditoria { #logging-and-the-audit-stream }

Cada contêiner do Turbo EA registra na saída padrão e não grava arquivos de log próprios, então é em `docker compose logs <serviço>` — ou `kubectl logs`, ou no visualizador de logs da sua plataforma — que se deve olhar. Três fluxos importam:

| Fluxo | Contêiner | O que contém |
|-------|-----------|--------------|
| **Log da aplicação** | `backend` | Inicialização, migrações, tarefas em segundo plano, avisos e erros. Fora do desenvolvimento (`ENVIRONMENT` com qualquer valor diferente de `development`), cada linha é um objeto JSON com `timestamp`, `level`, `logger` e `message`, pronto para um agregador de logs; em desenvolvimento as linhas são legíveis por pessoas. O backend não registra cada requisição — isso fica a cargo do nginx de borda |
| **Fluxo de auditoria** | `backend` | Cada entrada da subaba **Segurança e administração** do [Registro de auditoria](audit-log.md), gravada como uma linha JSON no logger `turbo_ea.audit` no momento em que é armazenada. Filtre por esse nome de logger para separá-lo do resto |
| **Log de acesso** | `nginx` | Uma linha por requisição HTTP no formato padrão `combined` do nginx — endereço do cliente, hora, linha da requisição, status, tamanho da resposta, referenciador e agente de usuário —, além do log de erros do nginx |

```bash
docker compose logs -f backend | grep turbo_ea.audit   # apenas o fluxo de auditoria
docker compose logs -f nginx                            # cada requisição HTTP
```

### Enviar os logs para um SIEM

O Turbo EA não tem um conector SIEM embutido, e não precisa de um: colete a saída dos contêineres como a de qualquer outra carga de trabalho, e filtre ou encaminhe as linhas `turbo_ea.audit` do lado de quem recebe.

- **Docker Compose.** Execute o coletor fornecido pelo seu SIEM (Fluent Bit, Vector ou o agente da Elastic, Splunk ou Datadog) sobre os arquivos de log do Docker, ou atribua aos serviços `backend` e `nginx` um [driver de logging](https://docs.docker.com/engine/logging/configure/) em um override do Compose:

    ```yaml
    services:
      backend:
        logging:
          driver: syslog
          options:
            syslog-address: "tcp://siem.example.internal:514"
            tag: "turbo-ea-backend"
    ```

- **Kubernetes.** O coletor de logs do cluster (um DaemonSet como o Fluent Bit) já lê a saída dos pods; não é preciso mudar nada no [chart Helm](kubernetes.md).
- **Serviços de contêineres gerenciados.** O Azure Container Apps envia a saída dos contêineres para o Log Analytics, o Cloud Run para o Cloud Logging e o ECS no Fargate para o CloudWatch Logs (veja [Serviços de contêineres gerenciados](managed-containers.md)); encaminhe a partir de lá.

O driver padrão do Docker, `json-file`, guarda os logs de um contêiner só até eles serem rotacionados ou o contêiner ser removido, então a cópia durável é a do seu SIEM. O banco de dados mantém a sua própria cópia das entradas de auditoria durante o [período de retenção](audit-log.md#retention) (365 dias por padrão).

## Ambientes e governança de lançamentos

Para a maioria das organizações, **dois ambientes** (Staging + Produção) bastam, porque as atualizações são imagens lançadas pelo fornecedor, não builds personalizados — você valida, não desenvolve. Uma cadeia completa Dev/SIT/UAT/Prod agrega valor principalmente se você constrói extensões próprias ou integrações pesadas.

| Ambiente | Propósito | Observações |
|---|---|---|
| Dev / sandbox (opcional) | Experimentar mudanças de metamodelo, demonstrações | `SEED_DEMO=true` para o conjunto de dados de demonstração; `RESET_DB=true` recomeça do zero. |
| Staging | Validar primeiro as novas versões | Dados semelhantes aos de produção; recebe as novas tags primeiro. |
| Produção | Tag fixada, backups, atualizações em janela de manutenção | Nunca `latest`, nunca `RESET_DB`. |

Duas boas formas de levar dados realistas para o staging:

- **[Transferência de espaço de trabalho](workspace-transfer.md)**: exporte o espaço de trabalho de produção como um bundle `.zip` e importe-o no staging. O staging mantém o seu próprio início de sessão (SSO), o seu fornecedor de IA e as suas definições de correio: estes, e todas as palavras-passe e chaves, nunca fazem parte de um bundle.
- **Restauração de banco de dados**: restaure um `pg_dump` de produção no banco de staging (em um serviço gerenciado, um clone ou uma restauração a um ponto no tempo da instância de produção também funciona bem). Os segredos criptografados no banco derivam do `SECRET_KEY`, então o staging precisa do mesmo `SECRET_KEY`, ou você reinsere lá as credenciais de integração.

Quanto à governança:

- Trate o arquivo `.env` e o `TURBO_EA_TAG` fixado como configuração como código — mantenha-os no seu Git interno e faça das atualizações uma mudança revisada (uma pull request que sobe a tag).
- Como staging e produção baixam a mesma tag GHCR fixada, você valida o artefato idêntico byte a byte que vai promover.
- Atualize o staging → deixe assentar por alguns dias → promova a mesma tag para produção.

## Armadilhas comuns

1. **Executar `latest` sem fixação** — um `docker compose pull` de rotina vira uma atualização não planejada com migrações não planejadas, no cronograma dos lançamentos e não no seu.
2. **Atualizar sem backup** — as migrações são apenas para frente; o backup *é* a sua reversão.
3. **Perder ou alterar o `SECRET_KEY`** — ele assina os JWTs *e* deriva a chave de criptografia dos segredos armazenados (credenciais SMTP, SSO, ServiceNow). Alterá-lo torna os segredos armazenados indecifráveis, e é preciso voltar a confiar nos publicadores de extensões em que se confiou na página Extensões (veja [Onde é guardada a lista de publicadores de confiança](extensions.md#where-the-list-of-trusted-publishers-is-kept)). Trate-o como uma credencial de banco de dados: em cofre, estável, com backup.
4. **`RESET_DB=true` esquecido em um arquivo de ambiente** — ele faz exatamente o que diz, a cada inicialização.
5. **Editar o banco de dados diretamente** — o estado do esquema pertence ao Alembic, e DDL manual colidirá com migrações futuras. O mesmo vale para os dados: use a API ou a interface para que permissões, eventos de auditoria e o recálculo da qualidade dos dados permaneçam corretos. A única exceção autorizada é a [recuperação do acesso de administrador](#recovering-administrator-access), para o caso em que ninguém consegue mais entrar para usar a API ou a interface.
6. **Não persistir os volumes** — `postgres_data` e `backend_data` precisam sobreviver à recriação dos contêineres; verifique se as suas ferramentas de snapshot e backup cobrem os dois.
7. **Reverter a imagem sem restaurar o banco de dados** — veja [Reversão e recuperação](#rollback-and-recovery).
8. **Apontar para um PostgreSQL gerido sem verificar o seu limite de conexões** — o backend precisa de até 30 conexões por predefinição. Um limite inferior manifesta-se como `too many connections for database "turboea"` durante o uso normal; veja a secção «Verifique o limite de conexões» acima.
