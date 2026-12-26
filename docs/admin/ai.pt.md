# Funcionalidades de IA

![Configurações de Sugestão de IA](../assets/img/pt/26_admin_config_ia.png)

O Turbo EA inclui funcionalidades alimentadas por IA que utilizam um **Large Language Model (LLM)** para auxiliar os usuários. Todas as funcionalidades de IA compartilham uma única **configuração de provedor de IA** — configure uma vez, use em todos os lugares.

Funcionalidades de IA disponíveis atualmente:

- **Sugestões de descrição** — Geração automática de descrições de cards usando busca na web + LLM
- **Análises do portfólio** — Análise estratégica sob demanda do portfólio de aplicações

Estas funcionalidades são **opcionais** e **totalmente controladas pelo administrador**. Podem rodar inteiramente na sua própria infraestrutura usando uma instância local do Ollama, ou conectar-se a provedores comerciais de LLM.

---

## Como Funciona

O pipeline de sugestão de IA tem duas etapas:

1. **Busca na web** — O Turbo EA consulta um provedor de busca (DuckDuckGo, Google Custom Search ou SearXNG) usando o nome e tipo do card como contexto. Por exemplo, um card de Aplicação chamado "SAP S/4HANA" gera uma busca por "SAP S/4HANA software application".

2. **Extração por LLM** — Os resultados da busca são enviados ao LLM configurado junto com um prompt de sistema contextualizado por tipo. O modelo produz uma descrição, uma pontuação de confiança (0-100%) e lista as fontes utilizadas.

O resultado é exibido ao usuário com:

- Uma **descrição editável** que pode ser revisada e modificada antes de aplicar
- Um **badge de confiança** mostrando quão confiável a sugestão é
- **Links de fontes** para que o usuário possa verificar as informações

---

## Provedores de LLM Suportados

| Provedor | Tipo | Configuração |
|----------|------|--------------|
| **Ollama** | Auto-hospedado | URL do provedor (ex.: `http://ollama:11434`) + nome do modelo |
| **OpenAI** | Comercial | Chave API + nome do modelo (ex.: `gpt-4o`) |
| **Google Gemini** | Comercial | Chave API + nome do modelo |
| **Azure Hosted OpenAI** | Comercial | Chave API + endpoint do Azure + nome do deployment + versão da API (padrão `2025-01-01`; não usada com um endpoint que termina em `/openai/v1/`) |
| **OpenRouter** | Comercial | Chave API + nome do modelo |
| **Anthropic Claude** | Comercial | Chave API + nome do modelo |
| **Amazon Bedrock** | A sua conta AWS | Região AWS + ID de modelo ou de perfil de inferência; papel IAM, ou uma chave de acesso opcional |

Provedores comerciais requerem uma chave API, que é armazenada criptografada no banco de dados usando criptografia simétrica Fernet. O Amazon Bedrock é a exceção: autentica-se por padrão com o papel IAM do contentor, portanto não há chave a armazenar nem a rodar.

Uma chave guardada só é enviada para o endereço para o qual foi guardada. Quando alterar o **URL do fornecedor** para outro anfitrião, ou escolher outro fornecedor comercial, introduza novamente a chave. Mudar para um fornecedor que não precisa de chave, como o Ollama, faz esquecer a que estava guardada.

### Endpoints do Azure Hosted OpenAI

O Azure mostra dois endpoints diferentes consoante a página de onde copia, e o **URL do fornecedor** aceita ambos:

- **O endpoint do recurso**, como `https://your-resource.openai.azure.com`. O Turbo EA chama o seu deployment com a **versão da API** que introduzir. É a versão da API Azure OpenAI, como `2024-10-21`, e não a versão do modelo (`2025-08-07` para o GPT-5, por exemplo).
- **O endpoint v1**, que termina em `/openai/v1/`. Não aceita versão da API, por isso o campo **Versão da API** fica desativado. O Azure AI Foundry mostra apenas este endpoint para um deployment, e nenhuma versão da API em lado nenhum: cole-o tal como está.

Em ambos os casos, **Modelo** é o nome do seu deployment.

### Servidores e gateways compatíveis com OpenAI

O tipo de fornecedor **OpenAI** também funciona com qualquer servidor que fale a API Chat Completions da OpenAI — LM Studio, vLLM ou um gateway à frente deles — introduzindo o endereço desse servidor como **URL do fornecedor**.

O Turbo EA pede a cada um desses fornecedores uma resposta JSON (`response_format`) com uma `temperature` baixa. Nem todos os servidores ou modelos aceitam ambos. Quando um fornecedor recusa um deles, o Turbo EA envia o pedido novamente sem esse parâmetro e lê a resposta a partir do texto do modelo, pelo que não há nada a configurar. **Testar ligação** envia o mesmo pedido que uma sugestão e indica qual o parâmetro, se algum, que o fornecedor recusou.

---

## Provedores de Busca

| Provedor | Configuração | Notas |
|----------|--------------|-------|
| **DuckDuckGo** | Nenhuma configuração necessária | Padrão. Scraping HTML sem dependências. Nenhuma chave API necessária. |
| **Google Custom Search** | Requer chave API e ID do Custom Search Engine | Insira como `API_KEY:CX` no campo de URL de busca. Resultados de maior qualidade. |
| **SearXNG** | Requer uma URL de instância SearXNG auto-hospedada | Motor de meta-busca focado em privacidade. API JSON. |

---

## Configuração

### Opção A: Ollama Incluído (Docker Compose)

A maneira mais simples de começar. O Turbo EA inclui um contêiner Ollama opcional na sua configuração Docker Compose.

**1. Inicie com o perfil de IA:**

```bash
docker compose --profile ai up --build -d
```

**2. Habilite a auto-configuração** adicionando estas variáveis ao seu `.env`:

```dotenv
AI_AUTO_CONFIGURE=true
AI_MODEL=gemma3:4b          # ou mistral, llama3:8b, etc.
```

Na inicialização, o backend irá:

- Detectar o contêiner Ollama
- Salvar as configurações de conexão no banco de dados
- Baixar o modelo configurado se ainda não estiver baixado (executa em segundo plano, pode levar alguns minutos)

**3. Verifique** na interface de admin: vá para **Configurações > Sugestões de IA** e confirme que o status mostra como conectado.

### Opção B: Instância Ollama Externa

Se você já executa Ollama em um servidor separado:

1. Vá para **Configurações > Sugestões de IA** na interface de admin.
2. Selecione **Ollama** como o tipo de provedor.
3. Insira a **URL do Provedor** (ex.: `http://your-server:11434`).
4. Clique em **Testar Conexão** — o sistema mostrará os modelos disponíveis.
5. Selecione um **modelo** no dropdown.
6. Clique em **Salvar**.

### Opção C: Provedor Comercial de LLM

1. Vá para **Configurações > Sugestões de IA** na interface de admin.
2. Selecione seu provedor (OpenAI, Google Gemini, Azure OpenAI, OpenRouter ou Anthropic Claude). Para o Amazon Bedrock, veja a opção D abaixo.
3. Insira sua **chave API** — ela será criptografada antes do armazenamento.
4. Insira o **nome do modelo** (ex.: `gpt-4o`, `gemini-pro`, `claude-sonnet-4-20250514`).
5. Clique em **Testar Conexão** para verificar.
6. Clique em **Salvar**.


### Opção D: Amazon Bedrock

Os modelos são executados dentro da sua própria conta AWS, portanto os prompts nunca saem do limite da conta e não há chave API de terceiros a gerir.

**1. Ative o acesso aos modelos** na consola do AWS Bedrock, em **Model access**, para a região que pretende usar. O acesso é concedido por modelo; alguns fornecedores pedem uma descrição única do caso de uso.

**2. Conceda as permissões.** O Turbo EA usa o papel IAM do contentor (um papel de tarefa ECS, uma conta de serviço EKS ou um perfil de instância EC2). Anexe-lhe esta política:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "bedrock:InvokeModel",
        "bedrock:InvokeModelWithResponseStream",
        "bedrock:ListFoundationModels",
        "bedrock:ListInferenceProfiles"
      ],
      "Resource": "*"
    }
  ]
}
```

**3. Configure o Turbo EA:**

1. Vá para **Configurações > IA** na interface de admin.
2. Selecione **Amazon Bedrock** como provedor.
3. Insira a **Região AWS** — por exemplo `eu-central-1`. Este campo espera uma região, não um URL.
4. Deixe o campo **Chave API** vazio para usar o papel IAM. Fora da AWS, insira `ACCESS_KEY_ID:SECRET_ACCESS_KEY`; é criptografada antes do armazenamento como qualquer outra chave de provedor.
5. Clique em **Testar Conexão**. São listados todos os modelos e perfis de inferência que a região oferece.
6. Escolha o **modelo** na lista e clique em **Salvar**.

!!! warning "Os modelos mais recentes precisam de um ID de perfil de inferência"
    Os modelos recentes — incluindo o Claude Sonnet 4 — não podem ser invocados pelo seu ID de modelo simples. O Bedrock responde com uma `ValidationException` a dizer que o throughput on-demand não é suportado. Use o **ID de perfil de inferência** regional, que leva um prefixo geográfico como `eu.`, `us.` ou `apac.`: `eu.anthropic.claude-sonnet-4-20250514-v1:0`. É por isso que o teste de ligação lista primeiro os ID de perfil.
---

## Opções de Configuração

Uma vez conectado, você pode ajustar o recurso em **Configurações > Sugestões de IA**:

### Habilitar/Desabilitar por Tipo de Card

Nem todo tipo de card se beneficia igualmente de sugestões de IA. Você pode habilitar ou desabilitar a IA para cada tipo individualmente. Por exemplo, você pode habilitá-la para cards de Aplicação e Componente de TI, mas desabilitá-la para cards de Organização onde as descrições são específicas da empresa.

Deixar **todos** os tipos de card desmarcados não é o mesmo que desativar o recurso: significa *nenhuma restrição por tipo*, portanto o botão de sugestão aparece em todos os tipos de card.

### Provedor de Busca

Escolha qual provedor de busca web usar para coletar contexto antes de enviar ao LLM. O DuckDuckGo funciona sem nenhuma configuração. Google Custom Search e SearXNG requerem configuração adicional (veja a tabela de Provedores de Busca acima).

### Seleção de Modelo

Para Ollama, a interface de admin mostra todos os modelos atualmente baixados na instância Ollama. Para provedores comerciais, insira o identificador do modelo diretamente.

---

## Usando Sugestões de IA

![Painel de Sugestão de IA no Detalhe do Card](../assets/img/pt/27_painel_sugestao_ia.png)

Uma vez configurado por um admin, usuários com a permissão `ai.suggest` (concedida aos papéis Admin, BPM Admin e Membro por padrão) verão um botão de brilho nas páginas de detalhe de cards e no diálogo de criação de card.

A descrição é escrita no idioma que o utilizador escolheu para o Turbo EA. Os nomes de produtos, fornecedores e tecnologias são mantidos tal como estão.

### Em um Card Existente

1. Abra a visualização de detalhe de qualquer card.
2. Clique no **botão de brilho** (visível ao lado da seção de descrição quando a IA está habilitada para aquele tipo de card).
3. Aguarde alguns segundos para o processamento da busca web e do LLM.
4. Revise a sugestão: leia a descrição gerada, verifique a pontuação de confiança e valide os links de fontes.
5. **Edite** o texto se necessário — a sugestão é totalmente editável antes de aplicar.
6. Clique em **Aplicar** para definir a descrição, ou **Descartar** para ignorá-la.

Se a gravação for recusada, o painel permanece aberto com o motivo e o seu texto editado, para que possa tentar novamente. Se a IA não encontrar nada para sugerir, o painel indica-o; dispense-o para tentar de novo.

### Ao Criar um Novo Card

1. Abra o diálogo **Criar Card**.
2. Após inserir o nome do card, o botão de sugestão de IA fica disponível.
3. Clique nele para pré-preencher a descrição antes de salvar.

### Sugestões Específicas de Aplicação

Para cards de **Aplicação**, a IA também pode sugerir campos adicionais quando encontra evidências nos resultados de busca na web:

- **Aplicação Comercial** — ativado se páginas de preços, informações de licença ou contato de vendas forem encontradas
- **Tipo de Hospedagem** — sugerido a partir das opções de Tipo de hospedagem do seu tipo de card Application (por predefinição On-Premise, Cloud (SaaS), Cloud (PaaS), Cloud (IaaS) ou Híbrido), com base no modelo de implantação do produto

Esses campos só são sugeridos quando a IA encontra evidências claras — não são especulados. O usuário pode revisar e ajustar os valores antes de aplicar.

As sugestões seguem o seu metamodelo. As opções de Tipo de hospedagem são entregues à IA com os respetivos rótulos, e a sugestão é sempre uma das suas chaves. Se um administrador removeu um destes campos, alterou o seu tipo, o tornou calculado ou removeu uma opção, ou se o subtipo do card oculta o campo, essa sugestão é ignorada e a descrição continua a ser oferecida. Se um valor sugerido for recusado ao aplicar, a descrição é guardada isoladamente e uma mensagem indica qual valor não pôde ser guardado.

!!! note
    Além dos campos específicos de Aplicação, as sugestões de IA geram principalmente o campo **descrição**. Campos personalizados para outros tipos de cards ainda não são cobertos.

### Produtos EOL personalizados

O mesmo botão aparece nas caixas de diálogo **Criar um produto EOL personalizado** e **Editar produto EOL personalizado** ([Administração de EOL](eol.md)), assim que o produto tem um nome. A sugestão é redigida a partir do nome do produto e da sua ligação do fornecedor, com uma pesquisa do ciclo de vida de suporte do produto. Um produto personalizado não é um tipo de ficha, pelo que o interruptor por tipo acima não se aplica: a funcionalidade só precisa de que as sugestões de IA estejam ativadas e configuradas, além da permissão `ai.suggest`.

---

## Análises do portfólio

Quando habilitada, o relatório de portfólio de aplicações exibe um botão **Análises IA**. Ao clicar, um resumo da visualização atual do portfólio — agrupamento, distribuições de atributos e dados de ciclo de vida — é enviado ao LLM configurado, que retorna de 3 a 5 análises acionáveis.

As análises se concentram em:

- **Riscos de concentração** — muitas aplicações em um grupo ou estado
- **Oportunidades de modernização** — baseadas em dados de ciclo de vida e hospedagem
- **Equilíbrio do portfólio** — diversidade entre subtipos, grupos e atributos
- **Preocupações com ciclo de vida** — aplicações se aproximando do fim de vida
- **Fatores de custo ou complexidade** — baseados nas distribuições de atributos

### Habilitar análises do portfólio

1. Vá para **Configurações > IA > Análises do portfólio**.
2. Ative **Análises do portfólio**.
3. Clique em **Salvar**.

---

## Permissões

| Papel | Acesso |
|-------|--------|
| **Admin** | Acesso total: gerenciar configurações de IA, usar sugestões e análises do portfólio |
| **BPM Admin** | Usar sugestões e análises do portfólio |
| **Membro** | Usar sugestões e análises do portfólio |
| **Visualizador** | Sem acesso a funcionalidades de IA |

As chaves de permissão são `ai.suggest` e `ai.portfolio_insights`. Papéis personalizados podem receber estas permissões através da página de administração de Papéis.

---

## Privacidade e Segurança

- **Opção auto-hospedada**: Ao usar Ollama, todo o processamento de IA acontece na sua própria infraestrutura. Nenhum dado sai da sua rede.
- **Chaves API criptografadas**: Chaves API de provedores comerciais são criptografadas com criptografia simétrica Fernet antes de serem armazenadas no banco de dados.
- **Contexto apenas de busca**: O LLM recebe resultados de busca web e o nome/tipo do card — não seus dados internos de cards, relacionamentos ou outros metadados sensíveis.
- **Controle do usuário**: Toda sugestão deve ser revisada e explicitamente aplicada por um usuário. A IA nunca modifica cards automaticamente.
- **A sua própria conta AWS**: Com o Amazon Bedrock, a inferência é executada dentro da sua conta AWS. Os prompts permanecem dentro do limite da conta e são regidos pelas suas próprias service control policies.

---

## Solução de Problemas

| Problema | Solução |
|----------|---------|
| Botão de sugestão de IA não visível | Verifique se a IA está habilitada para o tipo de card em Configurações > Sugestões de IA, e se o usuário tem a permissão `ai.suggest`. |
| Status "IA não configurada" | Vá para Configurações > Sugestões de IA e complete a configuração do provedor. Clique em Testar Conexão para verificar. |
| Modelo não aparece no dropdown | Para Ollama: certifique-se de que o modelo está baixado (`ollama pull model-name`). Para provedores comerciais: insira o nome do modelo manualmente. |
| Sugestões lentas | A velocidade de inferência do LLM depende do hardware (para Ollama) ou da latência de rede (para provedores comerciais). Modelos menores como `gemma3:4b` são mais rápidos que modelos maiores. |
| Pontuações de confiança baixas | O LLM pode não encontrar informações relevantes suficientes via busca web. Tente um nome de card mais específico, ou considere usar Google Custom Search para melhores resultados. |
| Aplicar guarda a descrição mas indica que os outros valores não puderam ser guardados | O tipo de card deixou de aceitar um dos valores sugeridos, por exemplo porque uma opção de Tipo de hospedagem foi removida no metamodelo. A descrição fica guardada; defina os outros campos manualmente. |
| Teste de conexão falha | Verifique se a URL do provedor é acessível a partir do contêiner do backend. Para configurações Docker, certifique-se de que ambos os contêineres estão na mesma rede. |
| Testar ligação indica que o fornecedor não aceita `response_format` ou `temperature` | Nada a corrigir: o fornecedor está a funcionar. O Turbo EA omite esse parâmetro de todos os pedidos que lhe envia. Sem `response_format`, a resposta depende de o modelo seguir a instrução de responder em JSON; se as sugestões vierem vazias, experimente um modelo mais capaz. |
| O teste de ligação do Azure responde 404 | O Azure responde 404 para três erros diferentes. «Deployment not found» significa que o campo **Modelo** não corresponde a nenhum nome de deployment. Caso contrário, a mensagem indica o caminho chamado: verifique se o **URL do fornecedor** é o endpoint do seu recurso ou termina em `/openai/v1/`, e se a **versão da API** contém uma versão da API Azure OpenAI e não a versão do modelo. Se o seu portal não mostrar nenhuma versão da API, utilize o endpoint que termina em `/openai/v1/`, que não precisa de nenhuma. |
| «O fornecedor de IA rejeitou o pedido» | O fornecedor foi contactado mas recusou o pedido, e a mensagem indica o motivo (com um 401 ou 403, verifique a chave de API e o acesso ao modelo). Corrija o nome do modelo ou a definição do fornecedor indicada e clique em Testar Conexão: envia o mesmo pedido que uma sugestão, pelo que agora falha ou passa da mesma forma. |
| O Bedrock devolve «AccessDeniedException» | Duas causas possíveis: falta ao papel IAM a permissão `bedrock:InvokeModel`, ou o acesso àquele modelo não foi ativado na consola do Bedrock. Verifique ambas. |
| O Bedrock diz que o throughput on-demand não é suportado | O modelo só é acessível através de um perfil de inferência regional. Execute o teste de ligação e escolha um ID com prefixo `eu.`, `us.` ou `apac.`. |
| A OpenAI recusa um modelo com 403 | A chave é válida, mas o projeto OpenAI não pode chamar esse modelo. O teste de ligação envia um pedido curto ao modelo configurado e mostra o motivo indicado pela OpenAI. Conceda ao projeto acesso ao modelo (ou conclua a verificação da organização) no painel da OpenAI, ou escolha outro modelo. |

---

## Variáveis de Ambiente

Estas variáveis de ambiente fornecem configuração inicial de IA. Uma vez salvas pela interface de admin, as configurações do banco de dados têm precedência.

| Variável | Padrão | Descrição |
|----------|--------|-----------|
| `AI_PROVIDER_URL` | *(vazio)* | URL do provedor de LLM compatível com Ollama |
| `AI_MODEL` | *(vazio)* | Nome do modelo LLM (ex.: `gemma3:4b`, `mistral`) |
| `AI_SEARCH_PROVIDER` | `duckduckgo` | Provedor de busca web: `duckduckgo`, `google` ou `searxng` |
| `AI_SEARCH_URL` | *(vazio)* | URL do provedor de busca ou credenciais de API |
| `AI_AUTO_CONFIGURE` | `false` | Auto-habilitar IA na inicialização se o provedor estiver acessível |
