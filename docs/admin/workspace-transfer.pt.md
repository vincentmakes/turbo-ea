# Transferência de workspace

A Transferência de workspace (**Administração → Configurações → Migração → Transferência de workspace**) move um workspace inteiro do Turbo EA de uma instância para outra como um único pacote autocontido. O caso de uso principal: você constrói um workspace numa instância **local** e precisa promover tudo para **Produção**.

![Transferência de workspace](../assets/img/pt/58_transferencia_workspace.png)

## O que está incluído

A exportação captura o workspace completo como um pacote `.zip` contendo uma planilha Excel (todos os dados estruturados, uma aba por domínio) e, quando relevante, uma pasta `assets/` para arquivos não estruturados:

- **Metamodelo** — tipos de card e tipos de relação, incluindo todos os campos personalizados, subtipos, seções e traduções.
- **Configuração** — papéis, papéis de partes interessadas por tipo, grupos de tags e tags, campos calculados, princípios de EA e regulamentos de conformidade.
- **Configurações** — moeda, formato de data, feature flags, branding de login, locales habilitados, períodos de retenção, que tipos de ficha oferecem sugestões de IA e as demais preferências do espaço de trabalho. Não as definições que ligam uma instância ao exterior: veja [O que nunca está incluído](#o-que-nunca-esta-incluido).
- **Usuários** — e-mail, nome de exibição, papel e flag de ativo (usados para revincular propriedade e atribuições no destino). Sem senhas ou identidades SSO.
- **Inventário** — cada card (com sua hierarquia, ciclo de vida e atributos), tags de card e relações.
- **Contexto do card** — partes interessadas, links de documentos, comentários, tarefas e anexos de arquivo.
- **Dados de módulos** — BPM (diagramas de processo, elementos, versões de fluxo, avaliações), PPM (relatórios de status, custos, orçamentos, riscos, tarefas, WBS, dependências), o registro de riscos do GRC (riscos, tarefas de mitigação e ocorrências, vínculos de card), as descobertas de conformidade do GRC (com as execuções de análise que elas referenciam), decisões de arquitetura (com as suas ligações a diagramas de desenho livre) e Statements of Architecture Work (com as imagens do seu texto), diagramas de desenho livre, relatórios salvos, marcadores (visualizações salvas do inventário, incluindo seus compartilhamentos), portais web e pesquisas.
- **Assets** — anexos de arquivo binários, imagens no texto de decisões e SoAW, XML de diagramas e BPMN, e o logo/favicon viajam como arquivos separados dentro da pasta `assets/` do pacote.

## O que nunca está incluído

**A forma como uma instância inicia sessão, acede ao seu fornecedor de IA e envia correio pertence a essa instância.** Nada disto é escrito num bundle, e uma importação nunca o altera no destino:

- **Início de sessão único (SSO)** — toda a configuração: fornecedor, ID de cliente, tenant ou domínio, os endpoints OIDC, se o SSO está ativo e o mapeamento de funções do diretório.
- **Fornecedor de IA** — se a IA está ativa, o fornecedor, o seu URL, o modelo e a versão da API. (Que tipos de ficha oferecem sugestões e o interruptor dos insights de portefólio são preferências do espaço de trabalho e são transferidos.)
- **E-mail** — toda a configuração: método de envio, anfitrião SMTP, porta, utilizador e remetente, o tenant e o cliente OAuth, e o **URL base público** usado nas ligações enviadas pelo Turbo EA.
- **Interruptores de acesso** — o autorregisto e o interruptor da integração MCP.
- **Todas as palavras-passe e chaves** — a palavra-passe SMTP, o segredo de cliente SSO, a chave de API do fornecedor de IA, os segredos OAuth do correio e os segredos das extensões.
- **ServiceNow** — ligações, credenciais e mapeamentos.

Assim, uma instância de produção continua a iniciar sessão no seu próprio fornecedor de identidade e a enviar correio pelo seu próprio servidor depois de importar um bundle de uma instância de teste, e um bundle nada diz sobre onde a origem inicia sessão. Um destino novo é configurado à mão em **Admin → Configurações**; as palavras-passe e chaves não poderiam, de qualquer forma, ser transferidas, porque os valores encriptados estão ligados ao `SECRET_KEY` da instância de origem.

!!! note "Bundles da versão 2.239.0 ou anterior"
    Um bundle exportado antes da 2.239.1 ainda contém as definições de SSO, IA e correio da origem (sem palavras-passe e chaves). Importá-lo na 2.239.1 ou posterior ignora-as. Para as manter também fora do próprio ficheiro, exporte novamente a partir de uma origem atualizada.

Algumas outras coisas ficam para trás por design:

- **Estado dos avisos** — o que a instância verificou e anunciou por último sobre atualizações e novas extensões.
- **Os resultados de análise do TurboLens** (análise de fornecedores, clusters de duplicatas, avaliações de modernização, avaliações de arquitetura salvas) e o histórico de KPIs do dashboard são locais à instância — execute novamente as análises no destino. As descobertas de conformidade são a exceção e são transferidas.
- **O histórico de versões dos diagramas.** Cada diagrama é transferido como está agora; as suas versões anteriores ficam na origem, pois tornariam o pacote até vinte vezes maior por diagrama. No destino, o histórico começa com a próxima gravação do diagrama.
- **Extensões instaladas e a licença de extensão.** O que uma extensão acrescentou ao seu workspace viaja — os seus campos e secções nos tipos de cartão, os valores nos cartões e os seus cálculos —, mas a própria extensão instalada não. Instale-a novamente no destino em **Admin → Extensões** e, para uma extensão paga, cole novamente a licença; o ID da instância viaja com o bundle, pelo que a licença continua válida. A pré-visualização da importação e o seu resultado listam cada extensão usada pelo workspace que não está instalada no destino, com uma ligação para **Admin → Extensões**.
- **O estado local do navegador** nunca é transferido: a ordenação ad hoc de colunas da grade do inventário vive no armazenamento local do seu navegador, não no banco de dados. O layout de colunas que você salvou **dentro de uma Visualização Salva** é transferido junto com a visualização.

## Exportando

1. Abra **Administração → Configurações → Migração → Transferência de workspace**.
2. (Opcional) marque **Incluir cards arquivados** para adicionar o inventário arquivado ao pacote.
3. Clique em **Exportar pacote**. Seu navegador baixa `workspace_export_<timestamp>.zip`.

## Importando

1. Na instância de **destino**, abra **Administração → Configurações → Migração → Transferência de workspace**.
2. Em **Importar workspace**, clique em **Escolher pacote…** e selecione o `.zip` que você exportou.
3. O Turbo EA analisa o pacote e exibe uma **pré-visualização em dry-run** — uma tabela por seção mostrando quantas entidades seriam criadas, atualizadas, ignoradas ou estão em conflito. Nada é gravado ainda.
4. Revise a pré-visualização e então clique em **Aplicar importação**.

A importação é **idempotente**: metamodelo e configuração são correspondidos por chave, cards por external id ou por tipo + caminho de hierarquia, e usuários por e-mail. Reimportar o mesmo pacote é seguro — entidades já presentes são ignoradas em vez de duplicadas. Tipos de metamodelo built-in existentes mantêm sua identidade; apenas seu schema editável é mesclado. Isso também vale para os cards arquivados incluídos no pacote: eles são reconhecidos em vez de criados novamente.

### Lendo a pré-visualização

- **Ignorado significa «já presente — nenhuma ação necessária».** Em uma instalação nova você normalmente verá itens ignorados para o conteúdo que acompanha o Turbo EA (papéis de partes interessadas, tipos de recurso, configurações padrão), porque a cópia do pacote é idêntica ao que o destino já tem. Expanda uma linha de seção (a seta à esquerda) para ver o detalhamento por motivo e quaisquer mensagens de conflito ou falha.
- **Deixado de fora por falta de permissão.** As funções, as permissões, os novos utilizadores, as atribuições de partes interessadas e os portais web exigem [permissões adicionais](#permissions). O que não pode importar é contado como conflito, com uma mensagem a indicar a permissão em falta; o resto do pacote é importado.
- **As imagens são verificadas.** Um logótipo, favicon ou logótipo de cartão que não seja realmente uma imagem PNG, JPEG, GIF ou WebP é deixado de fora e comunicado.
- **Aviso de versão.** A pré-visualização mostra de qual versão do Turbo EA o pacote foi exportado e avisa quando ela difere da instância que está importando. O aviso é apenas informativo — a importação é executada mesmo assim — mas exportar e importar na mesma versão é o caminho mais seguro.
- **As referências acompanham os cards.** Cards, relações e etiquetas recebem novos IDs internos no destino. Tudo o que os referencia — os cards e relações desenhados num diagrama, os cards vinculados e os processos chamados de um fluxo de processo, o escopo e os filtros de um relatório salvo, os destinatários e respostas de uma pesquisa, o filtro de etiquetas de um portal ou de uma visualização salva, o link de uma tarefa — é traduzido para os IDs do destino. Expanda uma seção para ver o detalhamento **Referências**. Uma entrada contada como *não incluída no pacote* aponta para um card arquivado ou excluído na origem e é mantida como estava; marque **Incluir cards arquivados** ao exportar para levar os cards arquivados e tudo o que está vinculado a eles.
- **Pacotes de uma versão anterior.** Um pacote exportado antes do Turbo EA 2.158.13 não contém IDs internos. Seus diagramas são religados por tipo de card e nome, usando os cards vinculados a cada diagrama para distinguir dois cards com o mesmo nome; uma forma que ainda corresponde a vários cards é mantida inalterada e citada nas mensagens. As demais referências de um pacote assim não podem ser traduzidas: se possível, exporte novamente de uma origem com a 2.158.13 ou posterior.
- **Reparar uma importação anterior.** Se você importou um pacote com uma versão anterior e os diagramas agora mostram seus cards como excluídos, importe o mesmo pacote novamente. As linhas que continuam exatamente como a primeira importação as deixou são reparadas e contadas como *Linhas de uma importação anterior reparadas*; o que foi editado desde então não é alterado.

## Após importar

- Num destino **novo**, configure o início de sessão único, o fornecedor de IA e o correio nos respetivos separadores de definições, e decida se o autorregisto e o MCP estão ativos. Um destino que já os tinha mantém-nos; não há nada a reintroduzir.
- Os usuários que o destino ainda não tem são criados **desativados**, porque as senhas nunca são transferidas. A pré-visualização e o resultado da importação indicam quantos são; ative-os em **Administração → Usuários** conforme necessário.
- **Dados pertencentes ao usuário seguem o usuário, correspondido por e-mail.** Tarefas, visualizações salvas, favoritos e outros dados pessoais pertencem à conta cujo e-mail corresponde ao do pacote. Se você entrar no destino com um e-mail diferente do que usou na origem, seus itens pessoais parecerão estar faltando — eles estão vinculados à conta correspondente (possivelmente desativada). Entre com o mesmo e-mail, ou ative a conta correspondente em **Administração → Usuários**.
- Visualizações salvas privadas são visíveis apenas para o proprietário; visualizações compartilhadas e públicas seguem suas configurações de visibilidade.

## Começando do zero

Não há um «desfazer importação» embutido. Para redefinir uma instância de destino e reimportar do zero, reinicie-a uma vez com `RESET_DB=true` (apaga e recria todas as tabelas e depois refaz o seed), e então volte para `RESET_DB=false` **antes** da próxima reinicialização para não apagar os dados recém-importados.

## Permissões { #permissions }

A Transferência de workspace é controlada por duas permissões dedicadas, ambas concedidas aos administradores:

- `admin.export_workspace` — exportar o pacote.
- `admin.import_workspace` — pré-visualizar e aplicar uma importação.

Uma importação não faz nada que quem importa não pudesse fazer na aplicação: o que decide quem pode fazer o quê, ou quem pode ler o espaço de trabalho, exige a permissão da página onde isso é definido. Só contam os direitos detidos antes da importação, não os que o pacote traz. Os administradores têm-nos todos; para uma função personalizada que pode importar:

| Parte do pacote | Exige também | Sem ela |
|--------------------|------------|------------|
| Funções | `admin.roles` | Nenhuma função é criada ou alterada |
| Permissões por função sobre tipos de cartão, permissões de papéis de partes interessadas | `admin.metamodel` | Ficam como estão no destino. Um novo tipo de cartão não tem exceções, um novo papel de parte interessada não concede nada e um papel de parte interessada arquivado continua arquivado |
| Utilizadores que o destino não tem | `admin.users` | Não são criados. Os utilizadores existentes continuam a ser correspondidos |
| Partes interessadas em cartões | `stakeholders.manage`, ou um papel de parte interessada nesse cartão que possa gerir as suas partes interessadas | A atribuição é ignorada |
| Atribuições a um papel de parte interessada arquivado ou desconhecido | `admin.metamodel` | A atribuição é ignorada |
| Novos portais web | `web_portals.manage` | Chegam como rascunhos fechados, ver abaixo |
| Os filtros de partes interessadas de um novo portal web | `stakeholders.view` sobre o tipo de cartão do portal | O portal chega sem a predefinição de partes interessadas e sem o filtro de partes interessadas para visitantes, e não publicado se a predefinição limitava os cartões que mostra |

Um **rascunho fechado** não está publicado, pede aos visitantes que iniciem sessão e tem desligados o orçamento, as pessoas, as ligações dos elementos de processo e o filtro de partes interessadas para visitantes. Antes de publicar um, abra-o em [Portais web](web-portals.md) e reveja o que mostra: os seus campos, partes interessadas e relações.

Seja quem for que a execute, uma importação nunca:

- concede nem retira o acesso administrativo total;
- altera a função de um utilizador que já existe;
- altera ou remove uma atribuição de parte interessada já existente;
- altera se um portal existente está publicado, quem o pode abrir ou o que mostra.
