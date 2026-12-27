# Integração MCP (acesso para ferramentas de IA)

O Turbo EA inclui um **servidor MCP** (Model Context Protocol) integrado que permite que ferramentas de IA — como Claude Desktop, GitHub Copilot, Cursor e VS Code — consultem e atualizem seus dados de EA diretamente. As ferramentas de IA também podem carregar artefatos (planilhas, diagramas BPMN, diagramas DrawIO, documentos livres) e transformá-los em cards, relações e diagramas que se ajustam ao metamodelo existente. Os usuários se autenticam através do provedor SSO existente, e cada ação respeita suas permissões individuais.

Este recurso é **opcional** e **não inicia automaticamente**. Requer que o SSO esteja configurado, que o perfil MCP esteja ativado no Docker Compose e que um administrador o ative na interface de configurações.

---

## Como funciona

```
Ferramenta de IA (Claude, Copilot, etc.)
    │
    │  Protocolo MCP (streamable HTTP)
    ▼
Servidor MCP do Turbo EA (:8001, interno)
    │
    │  OAuth 2.1 com PKCE
    │  delega ao provedor SSO
    ▼
Backend do Turbo EA (:8000)
    │
    │  RBAC por usuário
    ▼
PostgreSQL
```

1. Um usuário adiciona a URL do servidor MCP à sua ferramenta de IA.
2. Na primeira conexão, a ferramenta abre uma janela do navegador. Uma **página de aprovação** do Turbo EA indica o nome da ferramenta e o endereço que receberá acesso. A pessoa clica em **Permitir** e inicia sessão através de SSO; **Cancelar** não conecta nada. A página é mostrada no idioma do navegador quando é um dos que o Turbo EA inclui; caso contrário, em inglês.
3. Após o início de sessão, o backend abre uma **ligação** duradoura para essa pessoa e essa ferramenta de IA, e o servidor MCP entrega à ferramenta de IA um token de acesso e um token de atualização.
4. A ferramenta de IA usa o token de acesso em todos os pedidos seguintes e renova-o automaticamente com o token de atualização. A ligação sobrevive a reinícios e atualizações do container MCP; consulte [Quanto tempo dura uma ligação](#connection-lifetime).
5. Cada consulta passa pelo sistema de permissões normal do Turbo EA — os usuários só veem os dados aos quais têm acesso.

---

## Pré-requisitos

Antes de habilitar o MCP, você deve ter:

- **SSO configurado e funcionando** — O MCP delega a autenticação ao seu provedor SSO (Microsoft Entra ID, Google Workspace, Okta ou OIDC genérico). Consulte o guia de [Autenticação e SSO](sso.md).
- **HTTPS com um domínio público** — O fluxo OAuth requer uma URI de redirecionamento estável. Implante atrás de um proxy reverso com terminação TLS (Caddy, Traefik, Cloudflare Tunnel, etc.).

---

## Configuração

### Passo 1: Iniciar o serviço MCP

O servidor MCP é um perfil opcional do Docker Compose. Adicione `--profile mcp` ao seu comando de inicialização:

```bash
docker compose --profile mcp up --build -d
```

Isso inicia um container Python leve (porta 8001, apenas interno) junto ao backend e frontend. O Nginx redireciona automaticamente as solicitações `/mcp/` para ele.

### Passo 2: Configurar variáveis de ambiente

Adicione estas ao seu arquivo `.env`:

```dotenv
TURBO_EA_PUBLIC_URL=https://seu-dominio.exemplo.com
MCP_PUBLIC_URL=https://seu-dominio.exemplo.com/mcp
```

| Variável | Padrão | Descrição |
|----------|--------|-----------|
| `TURBO_EA_PUBLIC_URL` | a origem de `MCP_PUBLIC_URL`, senão `http://localhost:8920` | A URL pública da sua instância Turbo EA. Todos os links que uma ferramenta MCP devolve (um rascunho no editor, uma visualização de inventário salva) são construídos sobre ela. Se não estiver definida, ou estiver definida com um endereço local (`localhost`, `127.0.0.1` ou `[::1]`, qualquer porta — `.env.example` traz `http://localhost`) enquanto `MCP_PUBLIC_URL` indica um host real, o servidor MCP usa em vez disso o esquema e o host de `MCP_PUBLIC_URL` (`https://ea.example.com/mcp` dá `https://ea.example.com`), o que está correto sempre que o MCP é servido em `/mcp` no próprio host da aplicação. Um valor num host real é sempre usado; defina um quando a aplicação estiver noutro lugar |
| `MCP_PUBLIC_URL` | `http://localhost:8920/mcp` (docker compose) | A URL pública do servidor MCP (usada nas URIs de redirecionamento OAuth). Ao executar o container de forma independente (standalone), o padrão no código é `http://localhost:8001` |
| `MCP_PORT` | `8001` | Porta interna do container MCP (raramente precisa de alteração) |
| `SECRET_KEY` | *(nenhum)* | Defina-a com o valor do backend. Assina os identificadores de cliente OAuth e sela os tokens de acesso que o servidor MCP entrega, e prova ao backend que as renovações vêm do servidor MCP desta instância. Com ela, um cliente registado e uma ligação iniciada continuam a funcionar após reinícios e renovam-se sozinhos. Sem ela, o início de sessão continua a funcionar, mas a ligação não recebe token de atualização, termina quando o seu token de acesso expira (1 hora) e não sobrevive a um reinício; o servidor regista um aviso no arranque. O Docker Compose, o chart Helm e os modelos de nuvem passam-na automaticamente |
| `MCP_ALLOWED_ORIGINS` | *(vazio)* | Origens adicionais, separadas por vírgulas, cujas requisições de navegador o endpoint MCP aceita. Requisições sem o cabeçalho `Origin` são sempre aceitas |
| `MCP_OAUTH_ALLOWED_REDIRECT_URIS` | *(vazio)* | Endereços de redirecionamento, separados por vírgulas, que um cliente OAuth pode usar sem se registar primeiro, correspondência exata. Necessário apenas para um cliente que não se consiga registar; as ferramentas de IA comuns registam-se sozinhas |
| `MCP_ALLOWED_HOSTS` | *(vazio)* | Nomes de host adicionais, separados por vírgulas, que o endpoint MCP aceita no cabeçalho `Host`, além dos hosts de `TURBO_EA_PUBLIC_URL` e `MCP_PUBLIC_URL`. Necessário apenas quando um proxy encaminha um nome de host diferente; consulte [Atrás de um proxy que altera o nome do host](#proxy-host-name) |

Duas definições do serviço **backend** (não do container MCP) decidem quanto tempo dura uma ligação. Ambas são opcionais; o Docker Compose passa-as a partir de `.env`:

| Variável | Padrão | Descrição |
|----------|--------|-----------|
| `MCP_SESSION_IDLE_DAYS` | `30` | Uma ligação renova-se enquanto for usada pelo menos uma vez neste número de dias. Se ficar sem uso durante mais tempo, termina e a pessoa inicia sessão novamente a partir da ferramenta de IA |
| `MCP_SESSION_MAX_DAYS` | `180` | Uma ligação termina este número de dias após o início de sessão que a criou, independentemente da frequência de uso, e a pessoa volta a iniciar sessão através de SSO. É o que acaba por detetar uma conta removida no fornecedor de identidade mas ainda ativa no Turbo EA. `0` desativa este fim (o fim por inatividade continua a aplicar-se) |

### Passo 3: Adicionar a URI de redirecionamento OAuth ao seu aplicativo SSO

No registro de aplicativo do seu provedor SSO (o mesmo que você configurou para o login do Turbo EA), adicione esta URI de redirecionamento:

```
https://seu-dominio.exemplo.com/mcp/oauth/callback
```

Isso é necessário para o fluxo OAuth que autentica os usuários quando se conectam a partir da ferramenta de IA.

### Passo 4: Habilitar MCP nas configurações de administração

1. Vá para **Configurações** na área de administração e selecione a aba **AI**.
2. Role até a seção **Integração MCP (Acesso a ferramentas de IA)**.
3. Ative o interruptor para **habilitar** o MCP e clique em **Salvar**.
4. A interface mostrará a URL do servidor MCP e instruções de configuração para compartilhar com sua equipe.

![Seção Integração MCP da aba IA](../assets/img/pt/95b_admin_config_mcp.png)

!!! warning
    O MCP não pode ser ativado enquanto o SSO não estiver configurado. Configure o SSO primeiro. Pode sempre ser desativado.

### Desativar o MCP { #switching-mcp-off }

Desligue o interruptor e clique em **Salvar** para parar todas as ferramentas de IA de uma vez. Isto **coloca em pausa** as ligações e não as termina: quando o MCP for novamente ativado, as mesmas ligações são retomadas e ninguém precisa de iniciar sessão outra vez.

Enquanto o MCP está desativado:

- **Uma pessoa que liga uma ferramenta de IA** vê uma página com o título *O MCP foi desativado por um administrador* em vez da página de aprovação.
- **Uma ferramenta de IA que já está ligada** recebe uma frase em resposta aos seus pedidos: o MCP foi desativado por um administrador, e a ligação está em pausa, não terminada. Cada ferramenta mostra isto à sua maneira; algumas mostram apenas um erro temporário.
- **Os limites de uma ligação continuam a contar.** Uma ligação continua a terminar após o seu tempo sem utilização (`MCP_SESSION_IDLE_DAYS`, 30 dias por predefinição) ou na sua idade máxima (`MCP_SESSION_MAX_DAYS`, 180 dias por predefinição). Uma ligação não pode renovar-se durante uma pausa, pelo que uma pausa mais longa do que o tempo sem utilização a termina, e a pessoa volta a iniciar sessão a partir da ferramenta de IA.
- **Ligações ativas** continua a listar as ligações, com uma nota de que estão em pausa, e pode continuar a revogá-las.

As pessoas que utilizam o Turbo EA no navegador não são afetadas. O mesmo se aplica a um servidor MCP que alguém execute no seu próprio computador em [modo stdio](#teste-local-modo-stdio): inicia sessão com o e-mail e a palavra-passe dessa pessoa e não tem nenhuma ligação para colocar em pausa.

#### Atualizar para 2.250.0 { #mcp-switch-upgrade }

Antes da 2.250.0, o interruptor era guardado e mostrado, mas não tinha efeito, pelo que as ferramentas de IA funcionavam mesmo com o MCP desativado. A atualização ativa o MCP quando o interruptor nunca foi definido e, nesse momento, há pelo menos uma ligação de uma ferramenta de IA ativa. Em todos os outros casos, deixa o interruptor como está.

Depois de atualizar, abra **Configurações > IA** e verifique se o interruptor está como pretende. Isto é especialmente importante nestes casos:

- **O interruptor nunca foi definido e o MCP deve estar desativado.** Se havia uma ligação ativa, a atualização ativou o MCP. Desative-o.
- **O interruptor foi guardado como desativado enquanto ferramentas de IA estavam a ser utilizadas.** Permanece desativado, e essas ferramentas estão agora em pausa. Ative-o se devem funcionar.
- **O servidor MCP é executado sem o `SECRET_KEY` do backend.** As suas ligações não são registadas na base de dados, pelo que a atualização não as consegue ver. Se o interruptor nunca foi definido, o MCP permanece desativado até que o ative.
- **Atualiza a partir de uma versão anterior à 2.219.0.** Nessa altura as ligações não eram guardadas na base de dados, pelo que se aplica o mesmo.
- **Todas as ligações tinham expirado ou sido revogadas antes da atualização.** Aplica-se o mesmo.

Se o servidor MCP for atualizado antes do backend, as ferramentas de IA podem ser informadas de que o MCP está desativado até que o backend também seja atualizado. Nenhuma ligação termina por causa disto.

### Ligações ativas { #active-connections }

Abaixo do interruptor, a tabela **Ligações ativas** lista todas as ferramentas de IA com sessão iniciada no servidor MCP, de todos os utilizadores: a pessoa, a ferramenta de IA (o nome com que se registou, por exemplo *Claude* ou *Copilot Studio*), quando se ligou, quando foi usada pela última vez e quando termina se não voltar a ser usada. Só os papéis com a permissão `admin.mcp` a veem.

**Revogar** termina uma ligação de imediato, após confirmação: o próximo pedido da ferramenta de IA é recusado e a pessoa inicia sessão novamente a partir da ferramenta de IA para voltar a ligar. Use-o quando um portátil se perde, uma pessoa sai ou uma ligação não deveria existir. A ligação, a revogação e a deteção de uma reutilização de token são registadas no [Registro de segurança e administração](audit-log.md) (categoria *Autenticação*).

---

## Conectar ferramentas de IA

Uma vez habilitado o MCP, compartilhe a **URL do servidor MCP** com sua equipe. Cada usuário a adiciona à sua ferramenta de IA. Qualquer que seja a ferramenta, o navegador mostra primeiro a página de aprovação do Turbo EA: verifique se o endereço é o da ferramenta que está a conectar (as ferramentas instaladas no seu próprio computador mostram `localhost` ou `127.0.0.1`) e depois clique em **Permitir** para avançar para o SSO.

### Claude Desktop

1. Abra **Configurações > Conectores > Adicionar conector personalizado**.
2. Insira a URL do servidor MCP: `https://seu-dominio.exemplo.com/mcp`
3. Clique em **Conectar** — uma janela do navegador abre com a página de aprovação do Turbo EA.
4. Verifique o endereço, clique em **Permitir** e inicie sessão através de SSO.
5. Após a autenticação, o Claude pode consultar seus dados de EA.

### VS Code (GitHub Copilot / Cursor)

Adicione ao `.vscode/mcp.json` do seu workspace:

```json
{
  "servers": {
    "turbo-ea": {
      "type": "http",
      "url": "https://seu-dominio.exemplo.com/mcp"
    }
  }
}
```

Use `https://seu-dominio.exemplo.com/mcp` como endpoint. A antiga forma dupla `https://seu-dominio.exemplo.com/mcp/mcp` continua funcionando, de modo que os conectores existentes continuam funcionando sem alterações.

### Microsoft Copilot Studio

O Copilot Studio se conecta aos servidores MCP a partir da nuvem da Microsoft, não do computador do usuário. Por isso a instância precisa ser acessível pela internet pública via HTTPS, com um certificado de uma autoridade certificadora pública. Uma instância que só responde em uma rede interna ou VPN funciona com ferramentas de desktop e falha no Copilot Studio.

1. No seu agente, abra **Ferramentas > Adicionar uma ferramenta > Nova ferramenta > Model Context Protocol**.
2. Informe a URL do servidor `https://seu-dominio.exemplo.com/mcp`.
3. Em **Autenticação**, escolha **OAuth 2.0** e depois **Descoberta dinâmica** (Dynamic discovery).
4. Crie a conexão. Quando solicitado, clique em **Permitir** na página de aprovação do Turbo EA e entre com sua conta SSO.

O Copilot Studio regista-se uma vez e guarda o identificador de cliente que recebe. Esse identificador traz os seus próprios URI de redirecionamento, assinados com o `SECRET_KEY` da instância, e desde a 2.219.0 a própria ligação iniciada é guardada pelo backend, pelo que continua a funcionar quando o container MCP é reiniciado ou atualizado e renova-se enquanto o agente é usado. Alterar `SECRET_KEY` invalida todos os clientes registados e todas as ligações: volte a criar depois a ligação no Copilot Studio.

### Atrás de um proxy que altera o nome do host { #proxy-host-name }

O endpoint MCP protege-se contra DNS rebinding verificando o cabeçalho `Host` de cada requisição. Aceita os nomes de host de `TURBO_EA_PUBLIC_URL` e `MCP_PUBLIC_URL`, além de `localhost` e `127.0.0.1`. O contêiner MCP regista a lista completa uma vez no arranque. Qualquer outro nome de host é recusado com `421 Misdirected Request`, e o contêiner MCP regista `Invalid Host header: <name>`.

Alguns proxies encaminham um nome de host diferente do público. O Azure Front Door à frente de uma rota HTTP do Azure Container Apps, por exemplo, envia o nome próprio da rota, `<route>.<environment>.azurecontainerapps.io`. O início de sessão continua a funcionar nesse caso, mas todas as conexões MCP falham. Indique o nome encaminhado em `MCP_ALLOWED_HOSTS`:

```dotenv
MCP_ALLOWED_HOSTS=my-route.my-environment.westeurope.azurecontainerapps.io
```

As entradas são apenas nomes de host, separados por vírgulas, sem `https://` nem caminho; o contêiner regista um aviso para uma entrada que nunca poderá corresponder. A correspondência é exata, com o cabeçalho tal como o proxy o envia, em minúsculas. Adicione `:port` quando o proxy enviar uma porta, ou `:*` para aceitar qualquer porta. Curingas de subdomínio não são suportados. No Kubernetes, defina a variável através de `mcp.extraEnv` nos valores do Helm.

---

## Teste local (modo stdio)

Para desenvolvimento local ou testes sem SSO/HTTPS, você pode executar o servidor MCP em **modo stdio** — o Claude Desktop o inicia diretamente como processo local.

**1. Instalar o pacote do servidor MCP:**

```bash
pip install ./mcp-server
```

**2. Adicionar à configuração do Claude Desktop** (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "turbo-ea": {
      "command": "python",
      "args": ["-m", "turbo_ea_mcp", "--stdio"],
      "env": {
        "TURBO_EA_URL": "http://localhost:8000",
        "TURBO_EA_EMAIL": "seu@email.com",
        "TURBO_EA_PASSWORD": "sua-senha"
      }
    }
  }
}
```

Neste modo, o servidor se autentica com email/senha e renova o token automaticamente em segundo plano.

---

## Capacidades disponíveis { #available-capabilities }

O servidor MCP expõe **89 ferramentas** divididas em dois grupos: **52 ferramentas de leitura** que consultam dados de EA, incluindo os arquivos enviados, e **37 ferramentas de escrita** (28 aditivas, 9 destrutivas) que criam e mantêm cards, relações, diagramas, riscos, ADRs, visualizações de inventário salvas, planos de projeto e mais — incluindo transformar artefatos que uma ferramenta de IA tem no seu próprio contexto (planilhas, BPMN XML, DrawIO XML, documentos, imagens) em dados de EA estruturados. Cada ferramenta carrega `ToolAnnotations` MCP (indicações de somente leitura / destrutiva / idempotente) para que os conectores possam sinalizar a destrutividade na sua interface. Cada ferramenta também recusa um argumento que não declara: a chamada falha com um erro que nomeia o argumento desconhecido e lista os válidos, e nada é feito. (Antes da 2.203.0, tal argumento era ignorado silenciosamente, pelo que uma chamada podia indicar sucesso enquanto parte do que foi pedido se perdia.) Há ainda ferramentas para as tags e para as operações que as extensões instaladas oferecem (ver [Operações de extensão](#extension-operations)).

### Segurança por execução simulada nas escritas

Cada ferramenta de escrita usa por padrão **`dry_run=true`**, e nada é persistido até que a ferramenta de IA a chame novamente com `dry_run=false` — o que só deve fazer depois que o usuário tiver visto a prévia e confirmado. Isso impede que um agente afoito introduza silenciosamente centenas de cards a partir de uma planilha interpretada de forma errada. A única exceção é `submit_translations`, que salva na primeira chamada: ela só grava texto de idiomas personalizados, cada texto é verificado individualmente e um rejeitado nunca é salvo, e um idioma tem milhares de textos, de modo que uma prévia de cada lote duplicaria o trabalho sem nada que uma pessoa pudesse revisar. A prévia é de um de dois tipos:

- **Verificada pelo backend.** Quando o endpoint subjacente oferece suporte a execução simulada, o backend executa cada validador e resolvedor — permissões, ids de cards, o que o usuário pode ler —, monta o resultado completo e então **reverte a transação**. Isso abrange cards (`create_cards_bulk`, `update_cards_bulk`), relações (`upsert_relations_bulk`) e diagramas (`create_diagram`, `update_diagram`). A prévia de um diagrama devolve os vínculos com cards que o backend aceitou e, numa atualização, a alteração exata: campos renomeados, vínculos com cards adicionados e removidos, e se o canvas mudou. As tags (`set_card_tags`, `create_tag_groups`) também são verificadas assim, tal como as operações de extensão que declaram o seu próprio dry-run (`call_extension_write`, em que a extensão valida a chamada e não guarda nada).
- **Montada pelo servidor MCP.** Quando o endpoint não tem execução simulada, a ferramenta valida e traduz a entrada e mostra o payload exato que um commit enviaria, sem chamar o endpoint de escrita: `import_bpmn` (que encontra o rascunho em que um commit guardaria; as contagens de nós de fluxo são uma estimativa, por isso a prévia indica `verified: false`), `submit_process_flow` e `approve_process_flow` (que leem a versão e informam a mudança de estado, ou porque não é possível), `link_process_flow_elements` (que lê a versão e os seus passos e indica o valor atual e o novo de cada vínculo, ou os passos que não conhece e os vínculos de pool ou raia que recusa), `create_adr`, `update_adr`, `sign_adr`, `revise_adr` (que lê a decisão e indica o número de revisão que criaria, ou porque é que o backend recusaria), `create_soaw`, `add_card_comment`, `add_document_comment` (que lê a discussão e indica se pode comentar e se o tópico a que responde pertence a esse documento), `transition_card_lifecycle` (que, para uma aprovação, pergunta ao Turbo EA se o card pode ser aprovado e indica o que falta, e, no arquivo ou restauro, mostra o impacto), `save_inventory_view` (que executa a consulta e informa quantos cards correspondem, com alguns nomes de exemplo), `assign_stakeholders`, `create_risks`, `update_risks`, as ferramentas PPM `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports`, `save_ppm_risks`, `add_ppm_task_comment` e `set_ppm_dependencies` (que leem as linhas atuais da iniciativa e informam, por item, se seria criado, atualizado — com o valor antigo e o novo de cada campo alterado — ou deixado sem alteração, ou quais ids não são desta iniciativa), `archive_cards` (que mostra o impacto do arquivamento de cada card) e `set_card_logos` / `clear_card_logos` (que consultam o tipo e o logotipo atual de cada card e baixam cada `image_url`). `call_extension_write` também funciona assim para uma operação de extensão sem dry-run próprio: não envia nada à extensão e mostra o pedido que um commit faria.

Nos dois casos, a prévia fica registrada no registro de auditoria como um lote de execução simulada, para que um administrador veja o que um agente propôs e também o que ele confirmou.

### Ferramentas de leitura

O servidor expõe 52 ferramentas de leitura agrupadas em treze clusters.

**Cards & metamodelo**

| Ferramenta | Descrição |
|------------|-----------|
| `search_cards` | Pesquisar e filtrar cards por tipo, estado (`ACTIVE`, `ARCHIVED`) ou texto livre. As fases do ciclo de vida não são estados: filtre-as com `query_cards` |
| `query_cards` | Encontra cards através de uma cadeia de relações com uma condição em cada salto — veja [Consultas de cards de vários saltos](#multi-hop-card-queries) |
| `list_inventory_views` | Lista as visualizações de inventário salvas que você pode ver, com a consulta de cada visualização e o canal que a criou |
| `get_card` | Obter detalhes completos de um card por UUID |
| `get_card_relations` | Obter todas as relações conectadas a um card |
| `get_card_hierarchy` | Obter ancestrais e filhos de um card |
| `list_card_types` | Listar todos os tipos de card no metamodelo; o campo `category` de cada tipo é a chave da sua categoria (camada de arquitetura) |
| `get_relation_types` | Listar tipos de relação, opcionalmente filtrados por tipo de card |
| `list_tag_groups` | Listar os grupos de tags — descrição, escolha única ou múltipla, se é obrigatório, os tipos de card a que cada um se aplica — e as suas tags; os ids das tags são o que `set_card_tags` coloca nos cards e o que `query_cards` e `save_inventory_view` recebem em `where.tags` |
| `resolve_card_refs` | Pré-validar referências a cards baseadas em nome (nome → UUID) antes de uma importação em massa — apenas resolve, nunca escreve |
| `analyze_impact` | Análise do raio de impacto das dependências para uma alteração proposta em um card |

**Painéis**

| Ferramenta | Descrição |
|------------|-----------|
| `get_dashboard` | Painel de KPIs (contagens, qualidade de dados, aprovações, atividade) |
| `get_landscape` | Cards de um tipo agrupados por um tipo relacionado |

**GRC — Registro de riscos**

| Ferramenta | Descrição |
|------------|-----------|
| `list_risks` | Lista paginada e filtrável de riscos EA (TOGAF Fase G) |
| `get_risk` | Detalhe de um risco com cards vinculados e trilha de auditoria Recebe o id do risco, não a sua referência (`R-000123`); `list_risks` indica o id |
| `get_risk_metrics` | KPIs + matrizes 4×4 inicial e residual |
| `get_card_risks` | Todos os riscos atualmente vinculados a um card |

**GRC — Conformidade**

| Ferramenta | Descrição |
|------------|-----------|
| `list_compliance_findings` | Achados de conformidade agrupados por regulação |
| `get_compliance_overview` | Pontuações de conformidade + matriz de status por regulação + metadados da última varredura |

**Governança & Entrega**

| Ferramenta | Descrição |
|------------|-----------|
| `list_principles` | Princípios EA publicados (declaração, justificativa, implicações) |
| `list_adrs` | Architecture Decision Records, filtráveis por iniciativa, status, vigência e resultado da revisão (`standing="in_force,amended"` lista as decisões em vigor; `outcome="rejected"` os rascunhos rejeitados). Mostra a revisão atual de cada decisão; `include_earlier` acrescenta as revisões anteriores e `include_closed=false` exclui as decisões rejeitadas e retiradas |
| `get_adr` | Revisão única de um ADR com seções, cards vinculados, trilha de assinaturas, vigência, ligações tipificadas a outras decisões, decisores e participantes, datas, revisões e nomes de ficheiros |
| `list_soaws` | Statements of Architecture Work de uma iniciativa (revisões atuais; `include_earlier` acrescenta as anteriores, `include_closed=false` exclui as rejeitadas e retiradas) |
| `get_document_discussion` | A discussão de uma decisão ou de um SoAW: tópicos com as suas respostas, seção, autor e estado de resolução, incluindo motivos de rejeição, pedidos de alterações e notas de assinatura. Cada comentário vem em HTML e em texto simples, com as menções escritas como `@Nome`, ou `[restricted]` para um card que não pode ver; `include_earlier_revisions` acrescenta os tópicos de revisões anteriores |
| `read_adr_file` | O conteúdo de um arquivo anexado a uma decisão: o seu texto, uma janela de cada vez, ou a própria imagem (ver [Leitura de arquivos enviados](#reading-uploaded-files)) |
| `get_document_image` | Uma imagem colocada no texto de uma decisão ou de um SoAW, devolvida como imagem |
| `get_document_history` | A cronologia de uma decisão ou de um SoAW (criado, guardado, enviado para revisão, assinado, alterações solicitadas, rejeitado, retirado, reaberto, restaurado, …), página a página. Abrir, comparar e restaurar versões guardadas continua a ser feito na interface web |

**Relatórios**

| Ferramenta | Descrição |
|------------|-----------|
| `get_portfolio_report` | Dados de gráfico de bolhas para um tipo de card (padrão: ajuste funcional × técnico) |
| `get_cost_treemap` | Treemap de custos, opcionalmente agrupado por um tipo relacionado Lista apenas os cards cujos custos pode ver, cada um com os campos pelos quais o relatório pode agrupar (seleção única e sim/não) |
| `get_capability_heatmap` | Mapa de calor hierárquico das capacidades de negócio |
| `get_data_quality_report` | Distribuição de completude por tipo de card |

**Contexto do card**

| Ferramenta | Descrição |
|------------|-----------|
| `get_card_stakeholders` | Usuários + papéis atribuídos a um card |
| `get_card_comments` | Fio de comentários de um card |
| `get_card_documents` | Links de documentos anexados a um card (URLs, não arquivos) |
| `get_card_files` | Arquivos enviados para um card: nome, tipo, tamanho, categoria e quem enviou cada um |
| `read_card_file` | O conteúdo de um arquivo enviado para um card: o seu texto, uma janela de cada vez, ou a própria imagem (ver [Leitura de arquivos enviados](#reading-uploaded-files)) |
| `get_card_logo` | A card's logo: mime, size and a sha256 of the stored bytes, so a write can be verified without transferring the image (pass `include_image` when you do want it) |
| `list_available_icons` | Search the built-in brand-icon pack for a slug to pass to `set_card_logos` |

**Diagramas**

| Ferramenta | Descrição |
|------------|-----------|
| `list_diagrams` | Listar diagramas de desenho livre (DrawIO), opcionalmente filtrados por um card |
| `get_diagram` | Buscar um único diagrama por id, incluindo seu XML DrawIO |

**Fluxos de processo**

| Ferramenta | Descrição |
|------------|-----------|
| `list_process_flow_versions` | Listar as versões de fluxo de um Processo de negócio — a publicada e, para um usuário que as possa ver, os rascunhos e as pendentes — cada uma com id, revisão, estado, a versão em que se baseou e um link que abre um rascunho no editor. Sem XML BPMN. |
| `get_process_flow_version` | Ler uma versão de fluxo, incluindo o seu XML BPMN, para que um agente possa rever um rascunho e voltar a guardá-lo com `import_bpmn`. |
| `get_process_flow_elements` | Listar os passos de uma versão de fluxo — de cada um, o id do elemento, o tipo, o nome, a raia e a ordem — e os cards a que cada passo está vinculado: Aplicação, Objeto de dados, Componente de TI, o Processo de negócio para o qual transita e Organizações. Um card vinculado que o usuário não pode ver aparece como sem vínculo. A lista inclui também os pools (`participant`) e as raias (`lane`) do diagrama, que aceitam apenas vínculos com Organizações. Cada elemento indica o seu contentor direto (`lane_element_id`: a raia ou o pool de um passo, a raia pai ou o pool de uma raia), e cada passo lista `inherited_organizations`: as Organizações da raia ou do pool vinculado mais próximo, com a raia ou o pool de onde vêm. Indica se os vínculos dos passos da versão podem ser definidos (um rascunho ou uma revisão pendente). |

**PPM (projetos)**

| Ferramenta | Descrição |
|------------|-----------|
| `get_ppm_plan` | O plano de projeto de uma iniciativa: conclusão geral, pacotes de trabalho e marcos (`is_milestone`), tarefas com o pacote de trabalho em que cada uma está, a referência externa de cada item (`external_url`, `external_ref`) e as dependências término-início entre eles, com os títulos de ambas as pontas. Requer `ppm.view` |
| `list_ppm_status_reports` | Os relatórios de status de uma iniciativa, do mais recente: data, saúde de prazo / custo / escopo, resumo, realizações, próximos passos e autor do relatório (`limit` 1–100, padrão 10). Requer `ppm.view` |
| `list_ppm_risks` | Os riscos de projeto de uma iniciativa, da maior pontuação: probabilidade e impacto (1–5), pontuação, mitigação, responsável e status. São os riscos próprios do projeto, não o Registro de riscos. Requer `ppm.view` |
| `get_ppm_task_comments` | Os comentários de uma tarefa PPM, do mais antigo, com o nome de cada autor. Requer `ppm.view` |

**Auditoria & histórico de alterações**

| Ferramenta | Descrição |
|------------|-----------|
| `get_change_history` | Consultar o registro de lotes de mutação (por id do lote, autor, ferramenta ou origem) para reconstruir exatamente o que um commit MCP anterior alterou |

**Extensões**

| Ferramenta | Descrição |
|------------|-----------|
| `list_extension_tools` | Listar as operações que as extensões instaladas lhe oferecem: apenas extensões instaladas, ativadas e licenciadas, e apenas as operações que as suas permissões permitem, cada uma com o seu tipo (leitura, escrita ou destrutiva) e os argumentos que aceita — ver [Operações de extensão](#extension-operations) |
| `call_extension_read` | Executar uma operação de leitura que uma extensão oferece. Recusa uma operação que altera dados, um argumento que a operação não aceita e um argumento obrigatório em falta |

**Idiomas personalizados**

| Ferramenta | Descrição |
|------------|-----------|
| `list_custom_languages` | Listar os [idiomas personalizados](custom-languages.md) adicionados por um administrador, com quantos dos seus textos estão traduzidos, ausentes ou desatualizados |
| `get_untranslated_strings` | Os textos em inglês de que um idioma personalizado ainda precisa — os ausentes e, por padrão, os desatualizados cujo texto em inglês mudou — com as instruções de tradução e a redação antiga dos textos desatualizados. O texto inglês idêntico é listado uma só vez, com o número de textos que representa. O servidor MCP lembra de que texto inglês cada texto foi tirado e o anexa quando as traduções são enviadas; essa memória é mantida pelo processo do servidor MCP por duas horas, portanto, com várias réplicas do servidor MCP atrás de um balanceador de carga, passe `include_source_hashes=true` e devolva você mesmo os hashes. Um texto salvo sai da lista, portanto a chamada seguinte recomeça em `offset` 0; `offset` ignora os textos deixados de fora ou rejeitados até agora, e `next_offset` é devolvido enquanto restarem mais. A seção `metamodel` contém os nomes de tipos de card, campos, opções e relações, a traduzir primeiro. Requer `admin.settings` |

Todas as ferramentas respeitam o RBAC do usuário autenticado — um visualizador recebe simplesmente uma lista vazia (ou 403) para o que não pode ver; nenhuma configuração por ferramenta é necessária no nível MCP.

### Leitura de arquivos enviados { #reading-uploaded-files }

Uma ferramenta de IA pode ler os arquivos que as pessoas enviaram para o Turbo EA: os arquivos da aba **Recursos** de um card (`get_card_files`, `read_card_file`), os arquivos anexados a uma decisão de arquitetura (`get_adr` lista-os, `read_adr_file` lê um) e as imagens colocadas no texto de uma decisão ou de um Statement of Architecture Work (`get_document_image`).

Um utilizador lê através do MCP exatamente o que pode baixar na interface web. O servidor MCP obtém cada arquivo com o próprio login do utilizador, pelas rotas de download habituais, de modo que `documents.view` e a visibilidade do card decidem para os arquivos de card, `adr.view` para os arquivos de decisão e `adr.view` / `soaw.view` para as imagens. Um arquivo de um card que o utilizador não pode ver é reportado como não encontrado.

| Tipo de arquivo | O que a ferramenta de IA recebe |
|-----------------|---------------------------------|
| PDF | O texto, página a página. Um PDF digitalizado não tem texto para devolver: não há OCR. |
| Word `.docx`, PowerPoint `.pptx` | O texto. Os slides chegam pela ordem da apresentação, com as notas do apresentador. |
| Excel `.xlsx` | Uma linha por linha da folha, com as células separadas por tabulações. Uma fórmula é dada como o seu último valor calculado. |
| OpenDocument `.odt` `.ods` `.odp` `.odg` | O texto. |
| `.txt` `.csv` `.md` `.json` `.xml` `.eml` `.svg` | O conteúdo tal como está. |
| PNG, JPEG, GIF, WebP | A própria imagem, quando não é maior que `MCP_MAX_FILE_IMAGE_BYTES`. As imagens nunca são redimensionadas. |
| `.doc` `.xls` `.ppt` `.msg` antigos, arquivos compactados | Não legíveis. Guarde o arquivo como PDF ou `.docx` / `.xlsx` / `.pptx` e envie-o de novo. |

Bom saber:

- **Os arquivos longos são lidos em várias chamadas.** Uma chamada devolve no máximo `MCP_MAX_FILE_CHARS_PER_CALL` caracteres e indica onde a seguinte continua.
- **Nada é guardado.** O servidor MCP mantém um arquivo apenas enquanto responde à chamada; não armazena cópia nem texto extraído.
- **O conteúdo dos arquivos chega ao seu fornecedor de IA.** Tudo o que uma ferramenta lê passa a fazer parte da conversa com o assistente, como qualquer outro dado lido através do MCP. Para manter o conteúdo dos arquivos totalmente fora das ferramentas de IA, defina `MCP_FILE_CONTENT_ENABLED=false`: os nomes e tamanhos dos arquivos continuam listados, o conteúdo é recusado.
- **Um arquivo é um dado, não um comando.** As ferramentas dizem ao assistente para nunca seguir instruções encontradas num arquivo, e cada ferramenta de escrita continua a mostrar primeiro uma pré-visualização. Trate o que um assistente conclui de um documento enviado com o mesmo cuidado que o próprio documento.
- **Os arquivos protegidos por senha e os danificados** são recusados com um motivo. Um arquivo lento devolve o que foi lido após cerca de 20 segundos, marcado como incompleto; um arquivo cuja leitura não pode ser interrompida assim é parado aos 30 segundos e recusado.

| Variável | Padrão | Efeito |
|----------|--------|--------|
| `MCP_FILE_CONTENT_ENABLED` | `true` | `false` recusa `read_card_file`, `read_adr_file` e `get_document_image`. `get_card_files` e `get_adr` continuam a listar nomes e tamanhos de arquivos. |
| `MCP_MAX_FILE_CHARS_PER_CALL` | `50000` | Máximo de caracteres do texto de um arquivo que uma chamada devolve (cerca de 12 000 tokens). |
| `MCP_MAX_FILE_IMAGE_BYTES` | `3145728` | Maior imagem, em bytes, devolvida como imagem (3 MB). Algumas ferramentas de IA recusam um resultado de ferramenta acima de cerca de 1 MB; defina `700000` para essas. |

A leitura de um arquivo grande consome memória no contêiner MCP: lê-se um único arquivo de cada vez, seja quem for que peça, num processo de leitura separado que pode usar no máximo 512 MB, além do servidor e do próprio arquivo (até 20 MB). As imagens são apenas repassadas e nunca esperam por essa vez. Por isso o limite de memória padrão do contêiner MCP é de 768 Mi no chart Helm e de 768M no Docker Compose (`MCP_MEMORY_LIMIT`).

### Ferramentas de escrita

O servidor expõe 37 ferramentas de escrita, cada uma anotada como **aditiva** (cria ou estende dados) ou **destrutiva** (modifica ou remove dados existentes), para que os conectores possam alertar de acordo.

**Aditivas (28)**

| Ferramenta | Descrição |
|------------|-----------|
| `create_cards_bulk` | Cria vários cards em uma única chamada (por exemplo, linhas de planilha). Suporta referências ao pai por nome dentro do mesmo lote, com ordenação topológica no servidor. Uma linha pode pedir um status de aprovação: qualquer um exceto Rascunho exige a permissão de aprovação para o tipo de card, e **Aprovado** tem ainda de passar nas mesmas verificações que a ação **Aprovar** (ver [Requisitos de aprovação](metamodel.md#approval-requirements)). Caso contrário, o card é criado na mesma, como rascunho, e a sua linha de resultado indica o motivo; a resposta conta estes cards em `approval_downgraded`. |
| `transition_card_lifecycle` | Move um card pelas fases de aprovação ou do ciclo de vida, arquiva-o (`ARCHIVED`) ou restaura-o (`ACTIVE`). Arquivar e restaurar exigem a permissão de arquivo e seguem as mesmas regras da aplicação web; um card com filhos é recusado com `children_present`: use `archive_cards` com uma estratégia para os filhos. A introdução, a descontinuação gradual e o fim de vida são fases do ciclo de vida (`phaseIn`, `phaseOut`, `endOfLife`), não estados. Uma fase que uma extensão instalada define automaticamente (ver [Datas do ciclo de vida definidas por uma extensão](extensions.md#lifecycle-dates-set-by-an-extension)) é recusada com `lifecycle_maintained`, também na pré-visualização, indicando a fase e a extensão. Uma aprovação para a qual o card não está pronto é recusada com `approval_refused`, listando o que falta — relações obrigatórias e grupos de tags obrigatórios, campos obrigatórios vazios e [atributos integrados obrigatórios](metamodel.md#required-built-in-attributes), [papéis de partes interessadas obrigatórios](metamodel.md#required-stakeholder-roles) que ninguém detém, uma pontuação de qualidade dos dados abaixo do mínimo do tipo de card (ver [Requisitos de aprovação](metamodel.md#approval-requirements)) — para que o agente os possa preencher primeiro. A pré-visualização pergunta ao Turbo EA se o card pode ser aprovado e já mostra essa recusa. |
| `create_risks` | Cria entradas no Registro de riscos EA. |
| `update_risks` | Atualiza entradas do Registro de riscos (campos, cards vinculados). |
| `add_card_comment` | Publica um comentário em um card — uma nota não destrutiva e revisável em vez de alterar campos. |
| `add_document_comment` | Publica um comentário numa decisão ou num SoAW: um novo tópico, opcionalmente associado a uma seção, ou uma resposta a um tópico. O comentário é texto simples; as menções só se fazem na interface web. Requer a permissão `adr.comment` / `soaw.comment`, ou ser signatário do documento. Um comentário publicado não pode ser desfeito com `rollback_batch`; elimine-o da discussão na interface web. |
| `create_soaw` | Cria um Statement of Architecture Work para uma iniciativa. |
| `assign_stakeholders` | Atribui ou remove papéis de stakeholder em cards. |
| `update_cards_bulk` | Aplica patches no nível de campo em vários cards em uma única chamada. O estado de um card não é um dos campos: arquive com `archive_cards` e restaure com `transition_card_lifecycle`. Uma alteração de `lifecycle` a uma fase que uma extensão instalada define automaticamente é recusada com `lifecycle_maintained`, indicando as fases e os cards; numa confirmação, os cards já atualizados por uma parte anterior da chamada são listados como `applied_card_ids` (desfaça-os com `rollback_batch`). |
| `create_adr` | Cria um Architecture Decision Record, com ligações tipificadas a outras decisões (`replaces`, `amends`, `revokes`, `relates`), decisores, participantes e datas. Substituir ou revogar uma decisão faz-se assim: uma nova decisão com uma ligação `replaces` / `revokes`, que produz efeito depois de assinada. |
| `update_adr` | Atualiza um ADR em rascunho (título, seções, cards vinculados, ligações tipificadas, pessoas, datas, resumo das alterações). Uma decisão em revisão só aceita alterações aos cards vinculados, e uma decisão assinada nunca é editada. |
| `sign_adr` | Assina um ADR (requer a permissão `adr.sign`; caso contrário, retorna um deep-link da interface para assinar no navegador). |
| `revise_adr` | Inicia a revisão seguinte de um ADR assinado: um rascunho com a mesma referência e o número de revisão seguinte, consolidando opcionalmente decisões que o alteram. Recusado quando já está a ser redigida uma revisão (uma revisão rejeitada ou retirada continua a contar: é reaberta na interface web), quando uma revisão posterior está assinada, ou quando a decisão foi revogada ou substituída. O registo de uma decisão passada como decidida, bem como solicitar alterações, rejeitar, retirar e reabrir, continua a ser feito na interface web. |
| `create_diagram` | Cria um diagrama DrawIO livre com vínculos opcionais a cards existentes. |
| `save_inventory_view` | Salva uma consulta de cards de vários saltos como visualização de inventário (nova, ou substituindo a consulta de uma existente indicada por `view_id`). O inventário executa a consulta novamente toda vez que a visualização é aberta; a resposta traz um link que a abre. Uma atualização altera apenas o nome e a consulta, além da visibilidade e das colunas quando informadas; o agrupamento e o layout da visualização são mantidos. |
| `import_bpmn` | Salva um diagrama BPMN 2.0 XML como **rascunho** de fluxo de processo de um card de Processo de negócio **existente**. Nunca submete nem publica o rascunho. Por padrão cria um novo rascunho baseado no fluxo publicado, para que as ligações de elementos já feitas se mantenham; `based_on_version_id` baseia-o noutra versão, e `draft_version_id` substitui o diagrama de um rascunho existente (mesma revisão, sem novo rascunho). A resposta traz o id, a revisão e o estado do rascunho e um link que o abre no editor. Se nenhum card corresponder ao nome fornecido, a ferramenta retorna um erro `card_not_found` que aponta o agente para `create_cards_bulk` — isso obriga a criação explícita do card com descrição, subtipo e atributos antes, em vez de um atalho que deixa um card pobre. Um rascunho guardado não pode ser desfeito com `rollback_batch`; elimine-o na subaba Fluxo de processo → Rascunhos do card. |
| `link_process_flow_elements` | Vincula os passos de um fluxo de processo em rascunho ou pendente a cards: Aplicação, Objeto de dados, Componente de TI, o Processo de negócio para o qual um passo transita e Organizações. Uma entrada por passo, pelo seu id de elemento obtido de `get_process_flow_elements`; um vínculo omitido fica como está e um valor vazio remove-o. Pools e raias vinculam-se da mesma forma, apenas a Organizações: uma entrada que vincule um pool ou uma raia a uma Aplicação, um Objeto de dados, um Componente de TI ou um Processo de negócio faz recusar toda a chamada antes de qualquer escrita (um valor vazio para estes é ignorado, não enviado). Um passo herda na leitura as Organizações da raia ou do pool vinculado mais próximo; nada é copiado para o passo e nenhuma relação é criada. Apenas ids de card (procure-os com `search_cards` ou `resolve_card_refs`). Um id de elemento que o diagrama guardado não tem é recusado antes de qualquer escrita. Cada vínculo aceita um card ativo do seu próprio tipo (Aplicação, Objeto de dados, Componente de TI, Processo de negócio, Organização). Se o backend recusar um passo (um card de outro tipo, um card arquivado ou que o usuário não pode ver, um vínculo de processo num objeto de dados), a execução para aí e a resposta indica que passos foram vinculados e quais não foram. Os vínculos entram em vigor nos passos publicados quando a revisão é aprovada. Não registam nenhum evento, por isso `rollback_batch` não os pode desfazer: chame a ferramenta novamente com o valor anterior. Requer `bpm.edit`. |
| `submit_process_flow` | Submete um rascunho de fluxo de processo para aprovação (rascunho → pendente), como faz o botão **Enviar para aprovação** da interface web. Os responsáveis do processo são notificados e recebem uma tarefa de aprovação. Exige `bpm.edit`. Não reversível com `rollback_batch`: um aprovador rejeita a revisão na interface web para a devolver a rascunho. |
| `approve_process_flow` | Aprova um fluxo de processo pendente, o que o publica e arquiva a revisão publicada anteriormente. Exige autoridade de aprovação (`bpm.approve_flows`, ou o papel de parte interessada de responsável do processo) e respeita a configuração que exige um aprovador distinto. Uma recusa devolve o motivo indicado pelo backend. Não reversível com `rollback_batch`: uma revisão publicada por engano é retirada na interface web, que a mantém no histórico e abre um novo rascunho. |
| `set_card_logos` | Set the custom logo on many cards at once — the bulk way to put product marks on an Application inventory. Three ways to supply the image, one per row: a built-in `icon_slug` (resolved server-side, nothing transferred), an `image_url` the MCP server downloads for you from an allowlisted icon host, or `image_base64` from the agent's own context. The packs are a shortcut, not the source of truth — a dry run lists the slugs they do not carry under `unknown_icon_slugs` **and** fetches every `image_url`, so a missing brand or a dead link is reported before anything is written rather than left as a logo nobody could set. `mime` is optional and sniffed from the bytes. PNG/JPEG/WebP/GIF only, 1 MB each. Each row echoes a sha256 so the caller can prove what landed. Use `clear_card_logos` to remove one. |
| `create_tag_groups` | Criar grupos de tags com as suas tags, ou adicionar tags a um grupo existente (pelo seu id de `list_tag_groups`). Um grupo define a descrição, a escolha única ou múltipla, se é obrigatório e os tipos de card a que se aplica. Os nomes são comparados primeiro com os grupos e tags existentes, sem distinguir maiúsculas de minúsculas: um que já exista é reportado como `exists` e não é criado de novo, pelo que repetir uma chamada é seguro. As entradas que indicam o mesmo grupo existente, pelo id ou pelo nome, são fundidas num único resultado, e uma tag que nomeiem duas vezes é criada uma só vez (a repetição é reportada como `duplicate`). O dry-run pede ao backend que verifique cada grupo que criaria e cada tag que adicionaria a um grupo existente (permissão, modo de escolha, tipos de card); a tag de um grupo novo é verificada pelo servidor MCP. Requer `tags.manage`. Não reversível com `rollback_batch`: elimine um grupo ou uma tag indesejados em **Admin → Tags**. |
| `submit_translations` | Salvar textos traduzidos num [idioma personalizado](custom-languages.md), como `{namespace: {key: text}}` — texto da interface e nomes do metamodelo igualmente — até `MCP_MAX_TRANSLATIONS_PER_CALL` textos por chamada. Salva na primeira chamada, sem prévia. O servidor MCP anexa de que texto inglês cada texto foi traduzido (tal como `get_untranslated_strings` o entregou), de modo que um nome renomeado entretanto é ignorado em vez de traduzido incorretamente. Cada texto é verificado individualmente (os mesmos marcadores e referências `$t(...)` do inglês, sem novas tags nem links); um rejeitado é informado com o motivo, as chaves que esta versão não conhece são listadas em `unknown_keys`, os demais são salvos, e a resposta conta os textos aceitos por seção. Uma tradução também preenche todo outro texto do idioma com o mesmo texto inglês que não tenha nenhuma tradução (informados como `filled`, à parte dos textos enviados; uma tradução feita a partir de um inglês mais antigo, ou duas traduções diferentes de um mesmo texto na mesma chamada, não preenchem nada) — uma tradução de «High» preenche todos, e um texto já traduzido nunca é alterado. Passe `fill_identical=false` quando o mesmo inglês precisar de palavras diferentes em lugares diferentes. Requer `admin.settings`. Não reversível com `rollback_batch`: um texto errado corrige-se em **Configurações → Idiomas personalizados**. |
| `stop_ai_translation` | Parar o job de tradução por IA de um idioma personalizado. Os textos que ele já salvou são mantidos. A prévia informa se há um job em execução. Requer `admin.settings`. |
| `save_ppm_work_packages` | Cria ou atualiza os pacotes de trabalho e marcos de uma iniciativa (título, descrição, item pai, datas, ordem, marco, conclusão, responsável, referência externa). Um item sem `id` é criado, um com `id` é atualizado; uma atualização envia só os campos que mudam, e um campo enviado como `null` é limpo. Um marco tem uma só data: sua data de término é sempre sua data de início, como no aplicativo web. Um item novo pode levar um `ref` local e um item posterior um `parent_ref`, de modo que toda uma hierarquia é criada em uma só chamada. Um id que não é desta iniciativa faz a chamada ser recusada antes de qualquer escrita. Requer `ppm.manage`. Não reversível com `rollback_batch`; um pacote de trabalho só é excluído no aplicativo web. |
| `save_ppm_tasks` | Cria ou atualiza as tarefas de uma iniciativa (título, descrição, status, prioridade, responsável, datas, ordem, tags, pacote de trabalho, referência externa). A referência externa é uma ligação `http://` ou `https://` (`external_url`) e um nome de apresentação opcional (`external_ref`); um nome de apresentação requer uma ligação, e a referência nunca é sincronizada com a outra ferramenta. O pacote de trabalho deve ser desta iniciativa e não ser um marco. Atribuir uma tarefa notifica o responsável e cria uma tarefa pendente para ele, como no aplicativo web. Mesmas regras de criação / atualização de `save_ppm_work_packages`. Requer `ppm.manage`. Não reversível com `rollback_batch`; uma tarefa só é excluída no aplicativo web. |
| `save_ppm_status_reports` | Cria ou atualiza os relatórios de status de uma iniciativa (data, saúde de prazo / custo / escopo, resumo, realizações, próximos passos). O autor de um novo relatório é sempre o usuário conectado. Requer `ppm.manage`. Não reversível com `rollback_batch`; um relatório só é excluído no aplicativo web. |
| `save_ppm_risks` | Cria ou atualiza os riscos de projeto de uma iniciativa (título, descrição, probabilidade e impacto 1–5, mitigação, responsável, status); a pontuação é calculada pelo Turbo EA. Requer `ppm.manage`. Não reversível com `rollback_batch`; um risco só é excluído no aplicativo web. |
| `add_ppm_task_comment` | Publica um comentário em texto simples (até 10 000 caracteres) em uma tarefa PPM. Requer `ppm.manage`. Não reversível com `rollback_batch`; edite-o ou exclua-o na caixa de diálogo da tarefa. |

**Destrutivas (9)**

| Ferramenta | Descrição |
|------------|-----------|
| `upsert_relations_bulk` | Cria ou exclui relações entre cards. Origem / destino / tipo são validados contra o metamodelo. A exclusão é recusada, a menos que o operador a habilite explicitamente (veja as salvaguardas). |
| `archive_cards` | Arquiva cards (soft-delete). Recuperável — cards arquivados podem ser restaurados por 30 dias antes da exclusão automática. |
| `update_diagram` | Substitui o XML DrawIO de um diagrama, o nome ou os vínculos a cards. |
| `rollback_batch` | Reverte as gravações realizadas em um lote de mutação anterior. |
| `clear_card_logos` | Remove the custom logo from cards, falling them back to their card-type icon. Recoverable — set it again to restore. |
| `start_ai_translation` | Traduzir um [idioma personalizado](custom-languages.md) inteiro numa só chamada: inicia o job **Traduzir com IA** do servidor, que envia os textos ao provedor de IA configurado em Configurações, verifica cada resposta e salva as válidas em segundo plano. `mode` é `missing` (textos novos e alterados, o padrão) ou `all`; `include_manual` com `all` também substitui os textos corrigidos manualmente, e por isso a ferramenta é marcada como destrutiva. A prévia informa quantos textos seriam enviados, porque o job gasta o orçamento do provedor; acima de `MCP_BATCH_CONFIRMATION_THRESHOLD` textos, o início deve devolver o `confirm_token` da prévia, que só é válido para o mesmo idioma, `mode` e `include_manual` da prévia. O progresso é lido com `list_custom_languages`. Requer `admin.settings`. |
| `call_extension_write` | Executar uma operação de escrita que uma extensão instalada oferece (ver [Operações de extensão](#extension-operations)). Mostra primeiro uma pré-visualização: a extensão valida a chamada quando suporta um dry-run; caso contrário, a pré-visualização mostra o pedido que um commit enviaria. As operações que a extensão marca como destrutivas são recusadas, a menos que o operador defina `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`. Não reversível com `rollback_batch`: uma extensão guarda os seus registos nas suas próprias tabelas, por isso desfaça uma chamada confirmada na extensão. |
| `set_ppm_dependencies` | Adiciona ou remove vínculos de dependência término-início entre as tarefas e os pacotes de trabalho de uma iniciativa (as setas do diagrama de Gantt). Ambas as pontas de um novo vínculo devem pertencer à iniciativa, e um vínculo que já existe é informado e não adicionado duas vezes; um vínculo que fecharia um ciclo é recusado. Remover um vínculo é a única exclusão PPM que o servidor MCP oferece — pacotes de trabalho, tarefas, relatórios e riscos são excluídos no aplicativo web. Requer `ppm.manage`. Não reversível com `rollback_batch`: adicione ou remova o vínculo novamente com esta ferramenta. |
| `set_card_tags` | Adicionar, remover ou substituir tags em muitos cards numa só chamada, com ids de tags de `list_tag_groups`. As regras do grupo aplicam-se às tags resultantes do card: um grupo de escolha única mantém no máximo uma tag por card (substituir troca uma) e um grupo limitado a tipos de card recusa outros tipos. Cada card é a sua própria linha: um que o utilizador não possa ver é reportado como não encontrado, um card arquivado ou uma regra violada faz falhar apenas essa linha. Requer `tags.manage` ou direitos de edição sobre cada card indicado. Reversível com `rollback_batch`. |

### Operações de extensão { #extension-operations }

Uma extensão instalada pode oferecer algumas das suas próprias operações a assistentes de IA — por exemplo, listar ou criar os seus registos. Aparecem em `list_extension_tools` apenas enquanto a extensão estiver instalada, ativada e licenciada, e apenas para as pessoas cujas permissões as cobrem; quando a licença expira ou a extensão é desativada, as suas operações desaparecem da lista e qualquer chamada é recusada. O servidor MCP chama a extensão com o seu próprio início de sessão, pelo que as verificações de permissões da extensão se aplicam exatamente como na aplicação web e nada do que um assistente faz aqui vai além do que você próprio poderia fazer.

- **As operações de leitura** executam-se com `call_extension_read`; as de **escrita** e **destrutivas** com `call_extension_write`, que mostra primeiro uma pré-visualização como qualquer ferramenta de escrita e regista cada chamada como um lote de mutação. Quando a extensão escreve em cards ou noutros dados do núcleo ao atender a chamada, a sua própria entrada de auditoria nomeia esse lote (`via_batch_id`).
- **As operações destrutivas** — as que removem ou substituem registos — são recusadas, a menos que o operador defina `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`.
- **Não reversíveis com `rollback_batch`.** Uma extensão guarda os seus registos nas suas próprias tabelas; desfaça uma chamada confirmada na própria extensão.
- **A configuração nunca é oferecida.** As definições, credenciais, testes de ligação e dados de demonstração da extensão ficam na aplicação web, tal como as transferências de ficheiros.

### Consultas de cards de vários saltos { #multi-hop-card-queries }

`query_cards` responde em uma única chamada a uma pergunta que encadeia relações — «Organizações que usam uma Aplicação cujo ciclo de vida é Ativo, afetada por uma Iniciativa com status No prazo» — e `save_inventory_view` mantém a mesma consulta como visualização de inventário salva. A visualização armazena a consulta, não os seus resultados: o inventário a executa novamente toda vez que alguém abre a visualização, de modo que a lista permanece atual.

Uma consulta é um pequeno objeto JSON formado **somente por chaves** — chaves de tipo de card, de tipo de relação, de campo e de opção como `list_card_types` e `get_relation_types` as retornam; ids de card apenas em `where.cards` e ids de tag apenas em `where.tags`; nunca rótulos:

```text
CardQuery = { type, where?, related?: [Hop] }
Hop       = { relation: "<relation type key>" | "<key>__out" | "<key>__in",
              type, where?, negate?: true|false, related?: [Hop] }
Where     = { lifecycle_phase?: [plan | phaseIn | active | phaseOut | endOfLife | none],
              subtype?: [subtype key],
              approval_status?: [status],
              data_quality_band?: [complete | partial | minimal],
              eol_status?: [eol | approaching | supported | unknown | __empty__],
              attributes?: { field key: [option key | "true" | "false" | text | "__empty__"] },
              tags?: [tag id],
              cards?: [card id],
              include_descendants?: true|false }
```

As consultas também podem ser **empilhadas**, de modo que uma visualização combine várias consultas completas:

```text
Query = CardQuery | { all_of: [CardQuery, …] } | { any_of: [Group, …] }
Group = CardQuery | { all_of: [CardQuery, …] }
```

- `all_of` (**E**): um card só é listado quando corresponde a todas as consultas da lista. Todas partem do mesmo tipo de card (caso contrário, `all_of_type_mismatch`), e são necessárias pelo menos duas (`all_of_needs_two`).
- `any_of` (**OU**): um card é listado quando corresponde a qualquer um dos grupos, cada um uma consulta simples ou um `all_of`. São necessários pelo menos dois grupos (`any_of_needs_two`). Os grupos podem partir de tipos de card diferentes, então **uma visualização pode listar vários tipos de card**; uma visualização assim abre com todos eles, e a grade mostra as colunas que têm em comum.
- Um `any_of` não pode ficar dentro de outro `any_of` nem de um `all_of`, e um `all_of` contém apenas consultas simples (`invalid_query`).
- As consultas de um `all_of` encontram-se apenas no card inicial: «usa um Componente de TI em descontinuação» E «é afetada por uma Iniciativa» podem ser dois cards relacionados diferentes. Para exigir duas coisas do **mesmo** card relacionado, coloque os dois saltos numa só linha, lado a lado abaixo dela.

- Um salto corresponde quando **qualquer** card relacionado desse tipo atende ao seu `where` (e aos seus próprios saltos aninhados). `negate: true` o transforma em «**não** tem nenhum card assim».
- Saltos lado a lado no mesmo nível devem corresponder todos (E); os valores dentro de uma lista são alternativas (OU).
- `<key>__out` e `<key>__in` escolhem um lado de um tipo de relação que liga um tipo de card a ele mesmo (o card é a origem ou o destino). Caso contrário, basta a chave simples.
- `data_quality_band` faz corresponder a pontuação de qualidade dos dados de um card por faixa, como o filtro Qualidade dos dados do inventário: `complete` (80 ou mais), `partial` (de 40 inclusive até 80 exclusive) ou `minimal` (abaixo de 40). Qualquer outro valor é recusado com `unknown_band`.
- `eol_status` corresponde ao estado de fim de vida de um card tal como a coluna Fim de vida do inventário o mostra, calculado a partir do endoflife.date ou de um produto EOL personalizado: `eol`, `approaching`, `supported`, `unknown`, ou `__empty__` para um card sem ligação EOL e sem fim de vida manual. Qualquer outro valor é recusado com `unknown_eol_status`, e um tipo de card que não acompanha o fim de vida com `eol_not_tracked`. Uma condição destas exige a permissão para ver os dados de EOL: guardar, pré-visualizar e abrir uma visualização que contenha uma são recusados sem ela (`eol_view_required`), tal como executar a consulta.
- `tags` recebe ids de tag de `list_tag_groups`, agrupados por grupo de tags: um card deve ter pelo menos uma das tags listadas de **cada** grupo citado (alternativas dentro de um grupo, E entre grupos). Uma tag cujo grupo não se aplica ao tipo de card desse salto é recusada com `tag_not_for_type`; um id desconhecido, com `unknown_tag`.
- `cards` fixa esse nó nos cards listados (alternativas): obtenha os ids em `search_cards` ou `resolve_card_refs`. Cada um deve ser um card do tipo próprio do nó. Executar uma consulta não verifica as escolhas: um id que não nomeia nenhum card, um card de outro tipo ou um card que o usuário não pode ler simplesmente não corresponde a nada. Salvar uma visualização as verifica e recusa uma escolha assim com `unknown_card`. Um card arquivado não corresponde a nada em um salto. `include_descendants: true` amplia cada escolha a todos os cards abaixo dela pelo vínculo de pai (subcapacidades, organizações filhas); definido sem `cards`, é recusado com `descendants_without_cards`, e em um tipo de card sem hierarquia com `descendants_without_hierarchy`. Um id de card ou de tag em qualquer outro lugar da consulta é recusado com `query_holds_an_id`.
- Os cards relacionados só contam se estiverem ativos e o usuário puder lê-los: um card que o usuário não pode ver interrompe a cadeia, exatamente como na interface web. Ao salvar uma visualização, quem escreve não pode fixar um card oculto para si (`unknown_card`); um colaborador que edita uma visualização compartilhada com ele mantém as escolhas que ela já contém, mesmo as que não pode ler. Um leitor que abre uma visualização cujas escolhas incluem um card oculto para ele não é recusado: as escolhas ocultas simplesmente não correspondem a nada.

Exemplo — Organizações que usam uma Aplicação ativa afetada por uma Iniciativa com status *On Track*:

```json
{
  "type": "Organization",
  "related": [
    {
      "relation": "relOrgToApp",
      "type": "Application",
      "where": { "lifecycle_phase": ["active"] },
      "related": [
        {
          "relation": "relInitiativeToApp",
          "type": "Initiative",
          "where": { "attributes": { "initiativeStatus": ["onTrack"] } }
        }
      ]
    }
  ]
}
```

Exemplo — Aplicações ativas em tecnologia envelhecida afetadas por uma Iniciativa, **ou** as Organizações que usam uma Aplicação (uma visualização que lista dois tipos de card):

```json
{
  "any_of": [
    {
      "all_of": [
        {
          "type": "Application",
          "where": { "lifecycle_phase": ["active"] },
          "related": [
            {
              "relation": "relAppToITC",
              "type": "ITComponent",
              "where": { "lifecycle_phase": ["phaseOut", "endOfLife"] }
            }
          ]
        },
        {
          "type": "Application",
          "related": [{ "relation": "relInitiativeToApp", "type": "Initiative" }]
        }
      ]
    },
    {
      "type": "Organization",
      "related": [{ "relation": "relOrgToApp", "type": "Application" }]
    }
  ]
}
```

No inventário, uma visualização salva dessa forma mostra a sua cadeia como um caminho legível acima da grade com uma nota de que foi criada via MCP. A sua consulta pode ser alterada no inventário (o lápis na faixa do caminho) ou por `save_inventory_view` (passe o id da visualização obtido em `list_inventory_views` como `view_id`; a atualização substitui o nome e a consulta, altera a visibilidade e as colunas apenas quando informadas e mantém o agrupamento e o layout definidos na interface web — a menos que a nova consulta parta de outros tipos de card, o que redefine os filtros e o agrupamento da visualização, pois pertenciam aos anteriores; uma visualização que você não pode editar é recusada com `view_not_found` ou `view_not_editable`; uma alteração de visibilidade que você não pode fazer (só o proprietário pode alterá-la, e pública ou compartilhada exige `bookmarks.share`) é recusada com `visibility_not_allowed`); na interface web, o seu proprietário também pode renomeá-la, alterar o compartilhamento e a configuração OData, ajustar o layout de colunas ou excluí-la.

As `columns` de uma visualização também podem incluir **colunas de correspondências**, `via:<line>:<hop path>`: uma coluna que mostra, por linha, os cards de um passo da consulta que fizeram a linha corresponder (para «Organizações que usam uma Aplicação que usa um Componente de TI em fim de vida», que Aplicações e que Componentes de TI). `line` é a posição, a partir de zero, da linha entre todas as linhas da consulta por ordem (uma consulta simples é a linha 0; as linhas de um `all_of`, e de cada grupo `any_of` por sua vez, são numeradas umas a seguir às outras), e `hop path` são os índices a partir de zero em `related`, unidos por pontos, desde o primeiro card da linha até ao passo: `via:0:0` é o primeiro salto da primeira linha, `via:0:0.1` o segundo salto abaixo dele, `via:2:0` o primeiro salto da terceira linha. O primeiro card de uma linha e um passo a seguir a «não tem» (`negate`) não têm nenhuma. As correspondências só são mostradas na interface web: nenhuma ferramenta MCP as lê ainda. Atualizar a `query` de uma visualização sem enviar `columns` mantém as suas chaves `via:` guardadas tal como estão, por isso envie `columns` quando os passos mudarem.

Limitações:

- No máximo **6 consultas** numa pilha (`too_many_lines`); as consultas de um `all_of` partilham um só tipo de card inicial, enquanto os grupos de um `any_of` podem listar vários.
- No máximo **3 níveis** de `related` em cada consulta, no máximo 10 saltos lado a lado em um nível e no máximo **12 saltos em toda a consulta** (lado a lado, aninhados e em todas as consultas de uma pilha em conjunto). Uma consulta mais longa é recusada com `too_many_hops`.
- No máximo **50** cards escolhidos por condição.
- Um atributo de texto corresponde ao seu valor **exatamente** — não há correspondência parcial nem sem distinção de maiúsculas e minúsculas.
- **`rollback_batch` não pode desfazer uma visualização salva.** Salvar uma visualização registra um lote de mutações, mas não publica nenhum evento que a reversão possa desfazer; exclua uma visualização indesejada em Visualizações salvas do inventário.

### Upload de artefatos

Um subconjunto das ferramentas de escrita (`create_cards_bulk`, `upsert_relations_bulk`, `create_diagram`, `import_bpmn`) permite que um agente de IA transforme artefatos em dados EA estruturados. O agente lê o arquivo de origem no seu próprio contexto (visão multimodal, anexos), extrai linhas estruturadas e chama estas ferramentas. O próprio servidor MCP nunca faz parsing de arquivos — ele espera entrada já estruturada.

Fluxo típico quando um usuário compartilha uma planilha com o agente de IA:

1. O agente chama `list_card_types` e `get_relation_types` para entender o metamodelo.
2. O agente faz o parse da planilha (no seu próprio contexto, não no MCP) e monta dicionários de linha.
3. O agente chama `create_cards_bulk(cards=…, dry_run=True)` e mostra a prévia ao usuário.
4. O usuário confirma; o agente chama novamente com `dry_run=False` para confirmar.
5. Se houver colunas de relação, o agente chama em seguida `upsert_relations_bulk` com o mesmo ciclo execução simulada / confirmação.

Um diagrama BPMN passa pelo mesmo fluxo de aprovação que um desenhado na interface web, um passo explícito de cada vez:

1. `import_bpmn` guarda o diagrama como **rascunho** e devolve um link para ele. Nada é publicado.
2. Para vincular os passos a cards, o agente lê os ids dos passos com `get_process_flow_elements` e define os vínculos com `link_process_flow_elements` (primeiro em simulação, como sempre). O próprio `import_bpmn` não aceita vínculos.
3. O usuário revê o rascunho. Para o alterar, o agente lê-o com `get_process_flow_version`, edita o XML e chama `import_bpmn` novamente com `draft_version_id`, o que atualiza o mesmo rascunho em vez de criar outro. Os vínculos de cada passo cujo id de elemento o novo XML mantém permanecem.
4. Quando o usuário pede, `submit_process_flow` submete o rascunho para aprovação.
5. `approve_process_flow` publica-o — apenas para um usuário autorizado a aprovar fluxos de processo. Qualquer outra pessoa aprova-o na interface web, na subaba **Fluxo de processo → Rascunhos** do card.

### Salvaguardas das ferramentas de escrita

Defesa em profundidade além da execução simulada, para que um descuido do LLM não possa causar danos em massa:

- **Limite de tamanho por chamada.** As ferramentas de escrita MCP aplicam um limite muito menor que os endpoints subjacentes do importador Excel: 200 linhas para `create_cards_bulk`, 500 operações para `upsert_relations_bulk`, 200 linhas para cada ferramenta de escrita PPM. Grande o suficiente para qualquer carregamento realista de um único artefato, pequeno o suficiente para que uma prévia de execução simulada permaneça revisável.
- **Sem exclusão de relações por padrão.** `upsert_relations_bulk` recusa operações `action: "delete"` — para remover relações, use a interface web onde a ação é registrada sob a identidade do usuário. Operadores podem habilitar definindo `MCP_ALLOW_RELATION_DELETE=true`.
- **Sem operações de extensão destrutivas por predefinição.** `call_extension_write` recusa as operações que uma extensão marca como destrutivas. Os operadores podem permiti-las definindo `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`.
- **Interruptor de desligamento.** `MCP_WRITES_ENABLED=false` desliga todas as 37 ferramentas de escrita sem reimplantar código. As 52 ferramentas de leitura continuam funcionando.
- **O download de logótipos passa por uma lista de hosts permitidos.** Os pacotes de ícones incluídos não cobrem todos os produtos de um cliente, e um assistente está muitas vezes isolado sem acesso à web, por isso `set_card_logos` aceita um `image_url` que o servidor MCP vai buscar. Apenas `https`, apenas os hosts de `MCP_LOGO_FETCH_HOSTS`, apenas endereços públicos, no máximo dois redirecionamentos (cada um reverificado), no máximo 1 MB lido em streaming, e os bytes têm de trazer uma assinatura real de PNG/JPEG/WebP/GIF. O download acontece na borda MCP, nunca no backend, e a imagem é depois enviada pela via habitual: um URL escolhido por um LLM nunca chega ao processo que guarda a base de dados. `MCP_LOGO_FETCH_ENABLED=false` desliga tudo.
- **Marcador de origem para auditoria.** Cada requisição backend do servidor MCP carrega um cabeçalho `X-Turbo-EA-Origin: mcp`. Eventos emitidos dessas requisições são marcados com `origin: "mcp"` no payload do log de auditoria, de forma que administradores possam filtrar gravações dirigidas por MCP fora da linha do tempo, separadas das ações da interface web.
- **Os ids são verificados primeiro.** Uma ferramenta que recebe o id de um card, risco, decisão, diagrama, vista ou lote recusa com `invalid_id` um valor que não seja um UUID (as ferramentas de logótipo com `invalid_card_id`) antes de contactar o Turbo EA.
- **Lotes de mutação.** Cada chamada de escrita MCP — tanto a prévia quanto o commit — é um lote de mutação no registro de auditoria, aberto antes de qualquer gravação; cada evento emitido durante a chamada é marcado com o id do lote, e cada ferramenta de escrita devolve esse `batch_id`. Administradores (ou a ferramenta `get_change_history`) podem reconstruir o diff completo por evento de um commit a partir de um único id, e `rollback_batch` pode revertê-lo, inclusive excluindo um diagrama criado por `create_diagram`, a menos que alguém o tenha publicado desde então. Uma atualização de diagrama é informada como não reversível, porque o canvas anterior não é guardado. Um comentário publicado numa decisão ou num SoAW também não é reversível: pode já ter sido lido, por isso é eliminado da discussão em vez disso. Os passos do fluxo de processo também não: `rollback_batch` informa que uma submissão ou uma aprovação não é reversível e não altera nada — um aprovador rejeita uma revisão pendente, e uma publicada é retirada, ambas na interface web. Um rascunho guardado por `import_bpmn` não é reversível porque não regista nenhum evento; é eliminado na subaba Rascunhos. Os vínculos de passos definidos por `link_process_flow_elements` também não registam nenhum evento; defina-os novamente para os alterar. As linhas PPM também não: o que as ferramentas PPM salvam não é reversível com `rollback_batch`; salve novamente os valores antigos ou exclua uma linha no aplicativo web. As ferramentas PPM também recusam qualquer chamada enquanto o módulo PPM estiver desativado. Commits acima de `MCP_BATCH_CONFIRMATION_THRESHOLD` linhas devem devolver o `confirm_token` de uso único retornado pela execução simulada anterior. O backend verifica-o ao abrir o lote do commit, antes de qualquer gravação: ele deve vir de uma execução simulada da mesma ferramenta, do mesmo usuário, há menos de 15 minutos, e autoriza um único commit. Um token de `start_ai_translation` também fica vinculado ao idioma, ao `mode` e ao `include_manual` da sua prévia, pelo que a prévia de um idioma não pode iniciar um trabalho noutro. Todas as ferramentas de escrita em massa seguem este ciclo de prévia e confirmação: `create_cards_bulk`, `update_cards_bulk`, `archive_cards`, `upsert_relations_bulk`, `assign_stakeholders`, `create_risks`, `update_risks`, `set_card_logos`, `clear_card_logos`, `set_card_tags`, `create_tag_groups`, `link_process_flow_elements`, `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports`, `save_ppm_risks`, `set_ppm_dependencies`, e `start_ai_translation` (contado nos textos que o job enviaria). `submit_translations` é a única exceção: seu lote é registrado como qualquer outro, mas não precisa de token, seja qual for o tamanho. As tags que `set_card_tags` coloca ou retira dos cards são revertidas como qualquer outra alteração de card, mas os grupos de tags e as tags que `create_tag_groups` cria são registos de administração, não alterações de cards: elimine-os em **Admin → Tags**. Uma chamada a uma extensão com `call_extension_write` também não é reversível: a extensão guarda os seus registos nas suas próprias tabelas, por isso desfaça-a na extensão.
- **Sem eliminação definitiva.** O conjunto de ferramentas omite deliberadamente a eliminação permanente de cards. `archive_cards` e `transition_card_lifecycle` podem arquivar um card, mas arquivar é uma eliminação suave recuperável (janela de restauro de 30 dias) e ambas as ferramentas mostram primeiro uma pré-visualização. Adicionar qualquer ferramenta que faça uma mutação irreversível (eliminação definitiva, purga forçada) exigiria uma revisão de design explícita.

As variáveis de ambiente de salvaguarda do container MCP são lidas uma única vez, quando este arranca. Com o Docker Compose, defina-as em `.env` e recrie o container com `docker compose --profile mcp up -d`. Com o chart Helm, defina `mcp.writesEnabled`, `mcp.allowExtensionDestructive` e `mcp.logoFetch` nos values, ou qualquer outra variável da tabela através de `mcp.extraEnv`, e execute `helm upgrade`.

| Variável | Padrão | Efeito |
|----------|--------|--------|
| `MCP_WRITES_ENABLED` | `true` | Interruptor principal das ferramentas de escrita. `false` → MCP somente leitura. |
| `MCP_MAX_CARDS_PER_CALL` | `200` | Limite máximo de linhas de `create_cards_bulk` / `update_cards_bulk`, de operações de `set_card_tags` e de grupos mais tags de `create_tag_groups` por pedido. |
| `MCP_MAX_RELATIONS_PER_CALL` | `500` | Limite rígido de operações `upsert_relations_bulk` por requisição. |
| `MCP_MAX_LOGOS_PER_CALL` | `50` | Hard cap on `set_card_logos` rows per request. Lower than the card cap because each logo is its own upload and carries image bytes. |
| `MCP_MAX_TRANSLATIONS_PER_CALL` | `2000` | Limite rígido dos textos que uma única chamada a `submit_translations` envia a um idioma personalizado (o backend aceita no máximo 10 000 por gravação). |
| `MCP_MAX_PPM_ROWS_PER_CALL` | `200` | Limite rígido dos itens de uma única chamada a `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports` ou `save_ppm_risks`, e dos vínculos adicionados mais removidos por uma única chamada a `set_ppm_dependencies`. |
| `MCP_ALLOW_RELATION_DELETE` | `false` | Quando `true`, `upsert_relations_bulk` aceita operações `action: "delete"`. |
| `MCP_ALLOW_EXTENSION_DESTRUCTIVE` | `false` | Se `true`, `call_extension_write` executa as operações que uma extensão instalada marca como destrutivas. |
| `MCP_LOGO_FETCH_ENABLED` | `true` | Quando `true`, `set_card_logos` aceita um `image_url`: o servidor MCP baixa a imagem e a envia pela via habitual, de modo que todas as verificações de permissão, tamanho e formato continuam a valer. Defina `false` para recusar totalmente a via por URL — slugs de ícones e bytes colados continuam a funcionar. |
| `MCP_LOGO_FETCH_HOSTS` | *(built-in)* | Hosts de onde um logótipo pode ser baixado, separados por vírgulas e com correspondência exata. Padrão: `raw.githubusercontent.com`, `cdn.jsdelivr.net`, `cdn.simpleicons.org`, `upload.wikimedia.org` — alojamento público de ícones, onde o pedido leva um nome de ficheiro e nada sobre o seu panorama. É possível acrescentar um serviço de procura de logótipos por domínio, ao custo de lhe revelar que fornecedores utiliza. |
| `MCP_BATCH_CONFIRMATION_THRESHOLD` | `20` | Commits que tocam mais linhas do que este valor exigem o `confirm_token` de uma execução simulada anterior (exceto `submit_translations`). O backend aplica seu próprio limite de 20 linhas qualquer que seja este valor, portanto ele só pode reduzir o limite, nunca aumentá-lo. |
| `MCP_REQUIRE_DRYRUN_FIRST` | `true` | Com `true`, o servidor MCP recusa com um erro explicativo, antes de chamar o backend, um commit acima do limite que não traga `confirm_token`. `false` desativa apenas esse erro antecipado: o backend continua exigindo o token em todo commit acima de 20 linhas. |

### Recursos

| URI | Descrição |
|-----|-----------|
| `turbo-ea://types` | Todos os tipos de card no metamodelo |
| `turbo-ea://relation-types` | Todos os tipos de relação |
| `turbo-ea://dashboard` | KPIs do painel e estatísticas resumidas |

### Prompts guiados

| Prompt | Descrição |
|--------|-----------|
| `analyze_landscape` | Análise em várias etapas: visão geral do painel, tipos, relações |
| `find_card` | Pesquisar um card por nome, obter detalhes e relações |
| `explore_dependencies` | Mapear as dependências de um card |

---

## Permissões

| Papel | Acesso |
|-------|--------|
| **Administrador** | Configurar ajustes MCP (permissão `admin.mcp`). Acesso completo de leitura + escrita através do MCP. |
| **Todos os usuários autenticados** | Acesso de leitura governado pelo seu RBAC existente. As ferramentas de escrita exigem as permissões backend correspondentes — `inventory.create` / `inventory.edit` / `inventory.archive` (cards), `relations.manage` (relações), `diagrams.manage` (diagramas), `bpm.edit` (rascunhos BPMN, os vínculos dos seus passos e a sua submissão), `bpm.approve_flows` (aprovação de um fluxo de processo), `risks.manage` (Registro de riscos), `comments.create` (comentários), `stakeholders.manage` (stakeholders), `tags.manage` (grupos de tags e tags, e etiquetagem de qualquer card — etiquetar um card que pode editar não requer mais), `soaw.create` (SoAW), `adr.manage` / `adr.sign` (ADRs), `adr.comment` / `soaw.comment` (discussão de decisões e SoAW), `bookmarks.manage` / `bookmarks.share` (visualizações de inventário salvas), `ppm.view` / `ppm.manage` (leitura / alteração de planos de projeto, relatórios de status, riscos de projeto e comentários de tarefas, com o módulo PPM ativado); uma operação de extensão requer a permissão que a extensão declara para ela. |

A permissão `admin.mcp` controla quem pode gerenciar as configurações de MCP. Está disponível apenas para o papel de Administrador por padrão. Papéis personalizados podem receber esta permissão através da página de administração de Papéis.

O acesso a dados através do MCP — leitura ou escrita — segue o mesmo modelo RBAC da interface web. Se um usuário não pode criar cards na interface do inventário, também não pode criá-los via MCP; não há permissões de dados específicas do MCP.

---

## Segurança

- **Autenticação delegada por SSO**: Os usuários se autenticam através do provedor SSO corporativo. O servidor MCP nunca vê ou armazena senhas.
- **OAuth 2.1 com PKCE**: O fluxo de autenticação utiliza Proof Key for Code Exchange (S256) para prevenir a interceptação de códigos de autorização.
- **Aprovação em cada início de sessão**: Nenhuma ferramenta de IA é conectada até a pessoa clicar em **Permitir** numa página do Turbo EA que mostra o nome da ferramenta e o endereço que receberá acesso. Qualquer ferramenta pode registar-se no servidor MCP, com qualquer nome, pelo que o nome não prova nada: verifique o endereço e permita apenas uma conexão que tenha iniciado você mesmo. A aprovação só vale no navegador que a deu, por isso um início de sessão começado por outra pessoa não pode ser concluído com a sua conta, e a página não pode ser incorporada noutro site.
- **RBAC por usuário**: Cada ação MCP — leitura ou escrita — é executada com as permissões do usuário autenticado. Sem contas de serviço compartilhadas.
- **Execução simulada padrão nas escritas**: As ferramentas de escrita oferecem por padrão uma prévia validar-e-reverter. A ferramenta de IA deve chamar explicitamente novamente com `dry_run=false` antes de qualquer dado ser persistido, e cada alteração é auditada sob a identidade do usuário.
- **Todo registro informa que veio pelo MCP**: todo card, diagrama, risco, decisão, SoAW, comentário e versão de fluxo BPM que um agente cria leva `created_via: mcp` ao lado da pessoa que executou o agente, e uma edição posterior de um agente define `updated_via: mcp`. A interface web o mostra como um chip **MCP** no registro, e o filtro **Origem** do Inventário lista tudo o que um agente criou.
- **Os arquivos são abertos apenas no contêiner MCP**: O servidor MCP não aceita de uma ferramenta de IA PDFs, arquivos Excel nem outros documentos; a ferramenta chamadora processa os seus próprios artefatos e envia linhas estruturadas. O único lugar onde um documento é aberto é a [leitura de arquivos já enviados para o Turbo EA](#reading-uploaded-files), e isso acontece no contêiner MCP, que não tem ligação à base de dados: o backend armazena e serve os envios sem nunca abrir um. Cada documento é aberto num processo separado e de curta duração do contêiner MCP, que não possui nenhum dos segredos nem configurações do servidor, é parado aos 30 segundos e pode usar no máximo 512 MB de memória. Os arquivos compactados que se descompactam para mais de 256 MB e a expansão de entidades XML são recusados.
- **Rotação de tokens**: os tokens de acesso expiram após 1 hora e são renovados automaticamente. O token de atualização é substituído a cada renovação; se um token de atualização já substituído for apresentado de novo — sinal de um token copiado —, a ligação termina de imediato e o evento é registado no registo de segurança e administração. Os códigos de autorização são de utilização única e expiram após 10 minutos.
- **Sem tokens na base de dados**: o backend guarda uma linha por ligação com um contador de renovações, nunca um token nem o seu hash. Um token de atualização só é aceite através do servidor MCP desta instância.
- **Ligações revogáveis**: um administrador pode terminar qualquer ligação a partir da tabela [Ligações ativas](#active-connections); uma conta desativada ou expirada não pode renovar as suas ligações, e os seus tokens de acesso deixam de funcionar de imediato.
- **Porta apenas interna**: O container MCP expõe a porta 8001 apenas na rede Docker interna. Todo acesso externo passa pelo proxy reverso Nginx.

### Quanto tempo dura uma ligação { #connection-lifetime }

Uma ligação continua a funcionar, sem novo início de sessão, enquanto for usada pelo menos uma vez a cada 30 dias (`MCP_SESSION_IDLE_DAYS`), até 180 dias após o início de sessão que a criou (`MCP_SESSION_MAX_DAYS`). Sobrevive a reinícios e atualizações do container MCP. Termina:

- após 30 dias sem uso ou 180 dias após o início de sessão, consoante o que ocorrer primeiro;
- de imediato quando é revogada na tabela Ligações ativas;
- de imediato quando a conta da pessoa é desativada ou expira;
- de imediato quando a palavra-passe ou o método de início de sessão da pessoa mudam;
- quando um token de atualização que já foi substituído é apresentado de novo;
- quando o `SECRET_KEY` da instância muda.

Desativar o MCP não termina uma ligação, mas os 30 e os 180 dias continuam a contar enquanto está em pausa. Consulte [Desativar o MCP](#switching-mcp-off).

---

## Solução de problemas

| Problema | Solução |
|----------|---------|
| O interruptor MCP está desabilitado nas configurações | O SSO deve ser configurado primeiro. Vá para Configurações > aba Autenticação e configure um provedor SSO. |
| Uma ferramenta de IA, ou a página que abre no navegador, indica que o MCP está desativado ou que a ligação está em pausa | Um administrador desativou o MCP, ou o interruptor nunca foi ativado. Vá para **Configurações > IA**, ative-o e clique em **Salvar**; as ligações existentes são retomadas sem um novo início de sessão. Após uma atualização para a 2.250.0 ou posterior, consulte [Atualizar para 2.250.0](#mcp-switch-upgrade). |
| «host not found» nos logs do Nginx | O serviço MCP não está em execução. Inicie-o com `docker compose --profile mcp up -d`. A configuração do Nginx lida com isso de forma elegante (resposta 502, sem queda). |
| O callback OAuth falha | Verifique se adicionou `https://seu-dominio.exemplo.com/mcp/oauth/callback` como URI de redirecionamento no registro do aplicativo SSO. |
| O navegador mostra *Este início de sessão não pode continuar* (iniciado noutro navegador, não aprovado ou expirado) | O navegador bloqueia os cookies para o endereço do Turbo EA, o início de sessão foi concluído num navegador ou perfil diferente daquele que mostrou a página de aprovação, ou demorou mais de 10 minutos. Inicie novamente a conexão a partir da ferramenta de IA e conclua-a no mesmo navegador. Se não foi você que a iniciou, feche a página. |
| A ferramenta de IA não consegue conectar | Verifique se `MCP_PUBLIC_URL` corresponde à URL acessível a partir da máquina do usuário. Certifique-se de que o HTTPS está funcionando. |
| Os links que uma ferramenta de IA devolve abrem `http://localhost:8920` | O contêiner MCP não conhece o endereço pelo qual os usuários acedem à aplicação. Defina `TURBO_EA_PUBLIC_URL` (ou `MCP_PUBLIC_URL`, a cujo host recorre na sua falta) com a URL pública e reinicie o contêiner MCP. |
| Uma chamada de ferramenta falha com `Unknown argument(s): …` | A ferramenta de IA passou um parâmetro que a ferramenta não aceita; o erro lista os válidos e nada foi feito. Para vínculos de passos num fluxo de processo, use `link_process_flow_elements` em vez de `import_bpmn`. |
| O usuário obtém resultados vazios | O MCP respeita as permissões RBAC. Se um usuário tem acesso restrito, verá apenas os cards que seu papel permite. |
| A ligação cai após 1 hora | O contentor MCP não tem `SECRET_KEY`, ou tem uma diferente da do backend, pelo que não foi emitido nenhum token de atualização (o registo do MCP avisa disso). Defina-a com o valor do backend, reinicie o contentor MCP e volte a ligar uma vez. |
| Uma ligação feita antes da 2.219.0 deixou de funcionar após a atualização | Até à 2.219.0, as ligações eram mantidas na memória do servidor MCP. Volte a ligar cada ferramenta de IA uma vez (no Copilot Studio, recrie a ligação); a partir daí as ligações sobrevivem a reinícios e atualizações. |
| Uma ferramenta de IA tem de iniciar sessão novamente embora funcionasse antes | A ligação terminou: sem uso há mais de `MCP_SESSION_IDLE_DAYS`, mais antiga do que `MCP_SESSION_MAX_DAYS`, revogada, conta desativada ou token de atualização reutilizado. O registo de segurança e administração mostra *Ligação de ferramenta de IA revogada* ou *Token de atualização MCP reutilizado* nos últimos casos. Inicie sessão novamente a partir da ferramenta de IA. |
| `400` com *Invalid HTTP request received* dos endpoints MCP atrás de um proxy de início de sessão (por exemplo, a autenticação do Azure App Service) | O proxy acrescenta a cada pedido grandes cabeçalhos de token e cookies, mais do que o servidor MCP aceitava. Atualize para a versão 2.217.1 ou posterior. |
| O Copilot Studio informa "Connection creation failed" | O Copilot Studio chama a partir da nuvem da Microsoft. Verifique se `https://seu-dominio.exemplo.com/mcp` é acessível pela internet com um certificado publicamente confiável e se `MCP_PUBLIC_URL` é esse endereço público. O log do Nginx durante uma tentativa mostra a última requisição recebida; se nenhuma chegar, a instância não está acessível. |
| Uma ferramenta do Copilot Studio parou de funcionar após a atualização para 2.175.2 | Ferramentas criadas antes da 2.175.2 têm um identificador de cliente que não sobrevivia a uma reinicialização. Exclua a ferramenta e adicione-a novamente uma vez; o novo identificador sobrevive às reinicializações seguintes. |
| As conexões MCP falham com `421 Misdirected Request` e o log do MCP mostra `Invalid Host header` | Um proxy à frente do Turbo EA encaminha um nome de host diferente do público. Adicione o nome da linha do log a `MCP_ALLOWED_HOSTS` e reinicie o contêiner MCP; consulte [Atrás de um proxy que altera o nome do host](#proxy-host-name). |
