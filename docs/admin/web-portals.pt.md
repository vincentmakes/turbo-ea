# Portais Web

O recurso de **Portais Web** (**Admin > Configurações > Portais Web**) permite criar **visualizações públicas e somente leitura** de dados selecionados de cards — acessíveis sem autenticação através de uma URL única.

![Gestão de portais web](../assets/img/pt/30_admin_config_portais_web.png)

## Caso de Uso

Portais web são úteis para compartilhar informações de arquitetura com partes interessadas que não possuem uma conta no Turbo EA:

- **Catálogo de tecnologia** — Compartilhe o cenário de aplicações com usuários de negócio
- **Diretório de serviços** — Publique serviços de TI e seus proprietários
- **Mapa de capacidades** — Forneça uma visualização pública das capacidades de negócio

## Tipo de portal

Cada portal publica uma de três vistas, escolhida em **Tipo de portal**:

| Tipo | O que os visitantes veem |
|------|--------------------------|
| **Lista de cartões** | Uma grelha de cartões com pesquisa e filtros — o portal clássico, configurado com as propriedades abaixo. |
| **Painel de portfólio PPM** | O [painel de portfólio PPM](../guide/ppm.md) só de leitura — cronograma, indicadores de estado e orçamento face ao real de cada iniciativa ativa. |
| **Navegador de processos** | A [Casa de Processos](../guide/bpm.md) só de leitura — a sua hierarquia de processos de negócio e o fluxo BPMN publicado de cada processo. |

### Portais de portfólio PPM

Escolher **Painel de portfólio PPM** transforma o portal numa vista executiva do seu
portfólio de projetos, acessível através de uma ligação pública **sem conta, sem licença
e sem autenticação**. Pensado para o caso comum em que a direção quer visibilidade sobre
o portfólio mas não vai manter mais credenciais.

O painel refere-se sempre a cartões de **Iniciativa**, pelo que o seletor de tipo de
cartão fica bloqueado. Os filtros por **subtipos** e **etiquetas** continuam a aplicar-se,
que é como se publica um único programa em vez de todo o portfólio.

Os visitantes veem o mesmo painel que a sua equipa usa dentro do Turbo EA: o cronograma
trimestral, os indicadores de prazo/custo/âmbito, as barras de CapEx e OpEx (quando as publica), o agrupamento
por qualquer tipo de cartão relacionado e a vista do relatório de estado que surge ao
passar o rato sobre a data do **Último relatório**. Clicar numa iniciativa leva ao Turbo EA
por trás da autenticação habitual — depois de entrar, aterra na iniciativa que clicou.

Três interruptores controlam o que o painel publicado revela:

| Interruptor | Predefinição | Publica |
|-------------|--------------|---------|
| **Mostrar orçamento e gasto real** | **Desligado** | As barras de CapEx e OpEx e o valor do orçamento total. Desligado por predefinição, porque o painel está aberto a quem tiver a ligação |
| **Mostrar comentários dos relatórios de estado** | Ligado | Resumo, realizações e próximos passos na vista sobreposta. A data do relatório e os indicadores de estado são sempre apresentados |
| **Mostrar nomes dos gestores de projeto** | **Desligado** | Os nomes dos gestores de projeto e dos autores dos relatórios. Desligado por predefinição porque os nomes são dados pessoais |

!!! warning "Portais guardados antes da versão 2.249.1"
    O interruptor do orçamento costumava estar ligado por predefinição. Um portal guardado
    com ele ligado continua a publicar CapEx, OpEx e o orçamento total: abra o portal aqui
    e desligue-o se não era essa a intenção. Um portal criado através da API sem esta
    definição deixa de mostrar orçamentos após a atualização.

O painel abre também com um agrupamento e um subtipo à sua escolha:

| Definição | Predefinição | Efeito |
|-----------|--------------|--------|
| **Abre agrupado por** | Organização | Que agrupamento o painel mostra primeiro |
| **Abre a mostrar o subtipo** | Todos | Que subtipo fica selecionado primeiro |

**Abre agrupado por** também aceita um subtipo de iniciativa, abrindo o painel com um grupo por cada iniciativa desse subtipo (consulte [Gestão de portfólio de projetos](../guide/ppm.md)). Um subtipo que o próprio filtro de subtipos do portal exclui não é oferecido: o portal não publicaria nenhuma dessas iniciativas, e todas as linhas ficariam em «Sem grupo».

Ambos são apenas um ponto de partida: o visitante pode alterar qualquer um dos
controlos e nada é memorizado, pelo que reabrir o portal regressa ao que aqui
configurou. É diferente do **filtro por subtipos** acima, que decide que
iniciativas são publicadas.

!!! note
    Há coisas que nunca são publicadas, seja qual for a sua escolha: os campos de custo
    guardados no próprio cartão de Iniciativa, os endereços de e-mail dos utilizadores e
    tudo o que está na página de detalhe de uma iniciativa — pacotes de trabalho, marcos,
    riscos, tarefas e histórico de relatórios ficam por trás da autenticação.

Um portal de portfólio pode ser protegido por SSO como qualquer outro portal. Desativar
o módulo PPM em **Admin > Definições** torna todos os portais de portfólio imediatamente
inacessíveis, sem ter de os despublicar um a um.

### Portais de navegador de processos

Selecionar **Navegador de processos** transforma o portal numa vista só de leitura da
sua **Casa de Processos**, disponível num link público **sem conta, sem licença e sem
início de sessão**. Existe para quem mais precisa de perceber como a organização
funciona e menos probabilidade tem de ter acesso: novos colaboradores, auditores,
equipas operacionais e parceiros externos.

O portal está sempre limitado a cartões de **Processo de Negócio**, pelo que o seletor
de tipo de cartão fica bloqueado. Os filtros de **subtipos** e **etiquetas** continuam
a aplicar-se — é assim que publica um ramo da casa em vez de toda ela.

Os visitantes obtêm a mesma casa que a sua equipa usa dentro do Turbo EA: a hierarquia
agrupada em linhas por tipo de processo, o controlo de nível, o zoom e a navegação
estruturada, a pesquisa, as colorações, o filtro por organização e o número de colunas.
Ao abrir um processo veem-se a visão geral, os passos e o **fluxo BPMN publicado** — em
ecrã inteiro, com deslocação e zoom, tal como a sua equipa o vê.

Duas definições e dois estados de abertura controlam a casa publicada:

| Definição | Predefinição | Efeito |
|-----------|--------------|--------|
| **Mostrar sistemas ligados em cada passo** | **Desativado** | Os nomes das aplicações, objetos de dados, componentes de TI e organizações ligados a cada passo. Desativado por predefinição porque revela que sistemas executam os seus processos |
| **Abre no nível** | 2 | Que profundidade da hierarquia é mostrada primeiro |
| **Abre colorido por** | Tipo de processo | Que atributo colore as caixas primeiro |

Os dois últimos são apenas um ponto de partida — o visitante pode alterar qualquer um
dos controlos e nada é memorizado, pelo que reabrir o portal regressa ao que configurou
aqui.

!!! note
    Algumas coisas nunca são publicadas, seja qual for a sua escolha: as aplicações,
    objetos de dados e custos por trás de um processo, a matriz Processo × Aplicação e
    a vista de dependências, e qualquer BPMN que não esteja **publicado** — rascunhos,
    versões pendentes, arquivadas e retiradas ficam atrás do início de sessão.

Ao contrário de um portal de carteira, cujas linhas levam ao Turbo EA após o início de
sessão normal, um portal de navegador de processos **não liga a lado nenhum**. É
deliberado: uma casa publicada para leitores sem conta deve responder a «como fazemos
isto» sem apresentar uma porta que não conseguem abrir.

Um portal de navegador de processos pode ser protegido por SSO como qualquer outro
portal. Desativar o módulo BPM em **Admin > Definições** apaga imediatamente todos os
portais de processos; não tem de os despublicar um a um.

## Proteção de acesso

Cada portal tem um **modo de acesso** que controla quem pode abri-lo:

| Modo | Comportamento |
|------|---------------|
| **Qualquer pessoa com o link** | Depois de publicado, o portal fica legível publicamente — qualquer pessoa que conheça a URL pode vê-lo. É o padrão e o comportamento histórico. |
| **Entrar com SSO** | Os visitantes precisam se autenticar com o provedor de identidade da sua organização antes de qualquer dado ser exibido. |

O **modo SSO** reutiliza o logon único já configurado em **Admin > Configurações > Autenticação** e protege os portais **sem** gerenciar usuários adicionais:

- Os visitantes entram com o seu provedor de identidade, mas **nunca são criados como usuários do Turbo EA** — sem conta, sem função e sem licença.
- O visitante recebe uma sessão de curta duração, específica do portal: 8 horas por padrão, definidas em minutos com a variável de ambiente `PORTAL_TOKEN_EXPIRE_MINUTES` do backend. Nada é exibido até o login ser concluído.
- Opcionalmente, defina uma lista de **domínios de e-mail permitidos** para restringir o acesso a domínios específicos (ex.: `empresa.com`). Deixe vazio para permitir qualquer usuário autenticado pelo seu provedor de identidade.

!!! note
    **Entrar com SSO** só pode ser selecionado quando o logon único está configurado. Reutiliza a mesma URI de redirecionamento do login normal (`/auth/callback`) no seu provedor de identidade, portanto **nenhuma configuração adicional é necessária** — se o login funciona, o SSO do portal funciona. Visitantes com uma sessão ativa no provedor de identidade entram automaticamente, sem clique. Cancelar a publicação de um portal revoga o acesso imediatamente em todos os modos.

### Boa prática: limitar quem pode acessar um portal

Um portal publica dados do seu repositório de arquitetura, por isso decida quem pode acessá-lo da mesma forma que para o próprio Turbo EA (veja [Exposição na rede](../getting-started/setup.md#exposicao-na-rede)).

- **Mantenha na sua rede interna um portal com conteúdo interno.** Permita o acesso apenas a dispositivos corporativos aprovados, pela sua VPN ou por um gateway de acesso zero trust, com regras de rede na frente do Turbo EA.
- **Escolha “Entrar com SSO” para tudo o que não se destina a todos.** As regras de rede e o SSO se complementam; nenhum substitui o outro.
- **Abra um portal à internet no modo “Qualquer pessoa com o link” somente para conteúdo que você publicaria no seu site.** Nesse modo, o link é a única proteção: quem o tiver pode ler o portal.

## Criando um Portal

1. Navegue até **Admin > Configurações > Portais Web**
2. Clique em **+ Novo Portal**
3. Configure o portal:

| Campo | Descrição |
|-------|-----------|
| **Nome** | Nome de exibição para o portal |
| **Slug** | Identificador amigável para URL (gerado automaticamente a partir do nome, editável). O portal será acessível em `/portal/{slug}` |
| **Tipo de Card** | Qual tipo de card exibir |
| **Subtipos** | Opcionalmente restringir a subtipos específicos |
| **Mostrar Logo** | Se deve exibir o logotipo da plataforma no portal |

### Filtros de cartões

Num portal do tipo **Lista de cartões**, a secção **Filtros de cartões** restringe o portal aos cartões correspondentes. É o mesmo conjunto de filtros do [relatório de portefólio de aplicações](../guide/reports.md):

![Filtros de cartões na caixa de diálogo do portal](../assets/img/pt/102_admin_portal_web_filtros_cartoes.png)

| Linha | Mostra apenas os cartões… |
|-------|---------------------------|
| **Relacionado por** | relacionados com um dos cartões escolhidos: um controlo por tipo de cartão relacionado, mais um por relação quando várias relações chegam ao mesmo tipo. **Incluir subcartões** conta também um cartão relacionado com qualquer elemento abaixo de uma seleção |
| **Etiquetas** | que têm uma etiqueta escolhida: qualquer etiqueta dentro de um grupo, e uma de cada grupo de onde escolhe |
| **Campos** | com um subtipo escolhido, ou um valor escolhido num dos campos de seleção ou sim/não do cartão Os campos de texto, número e data podem ser adicionados através de **Adicionar filtro**: um campo de texto mantém os cards cujo valor contém o que escrever (sem distinguir maiúsculas de minúsculas), um campo de número ou percentagem os cards entre um mínimo e um máximo, um campo de data os cards entre dois dias |
| **Subtipos de relação** | com uma relação cujo atributo (por exemplo *Tipo de utilização*) tem um valor escolhido |
| **Partes interessadas** | em que uma das pessoas escolhidas ocupa o papel: um controlo por cada papel de parte interessada do tipo de cartão, com as pessoas que ocupam esse papel nos seus cartões. As escolhas dentro de um papel são alternativas; as escolhas em dois papéis têm de se verificar ambas. **(vazio)** mantém os cartões em que ninguém ocupa o papel |

Cada controlo de seleção oferece também **(vazio)**, para os cards sem valor, sem relação ou sem subtipo; um filtro de texto, número ou data mantém apenas os cards que têm um valor. Um portal nunca filtra por campos de custo: a caixa de diálogo não os oferece, sejam quais forem as suas próprias permissões. Os visitantes só veem os cards correspondentes: os filtros que escolhem no portal restringem ainda mais a lista, nunca a alargam, e as definições de filtro nunca são enviadas ao navegador do visitante.

!!! note
    Um portal criado antes da versão 2.178.0 mantém os seus filtros de subtipos e etiquetas tal como estavam até o voltar a guardar. A partir daí, etiquetas escolhidas de dois grupos diferentes têm de estar ambas num cartão, como no relatório de portefólio.

A linha **Partes interessadas** só é mostrada a um administrador que possa ver quem está atribuído aos cartões do tipo do portal (**Ver partes interessadas**). Um administrador sem essa permissão pode continuar a editar o portal, e um filtro de partes interessadas definido por outra pessoa mantém-se exatamente como estava quando guarda, mas não o pode definir, alterar nem remover: enviar um filtro de partes interessadas, ou alterar a vista ou o tipo de cartão de um portal que tenha um, é recusado. Pode continuar a despublicar ou eliminar o portal. A caixa de diálogo indica-lhe quando um filtro desses se aplica e quantos papéis abrange, sem mostrar quem escolhe, e, num portal assim, bloqueia o **Tipo de portal** e o tipo de cartão.

Quando um filtro de partes interessadas escolhe pessoas para um papel que já não está ativo no tipo de cartão, a página publicada continua a aplicá-lo. A caixa de diálogo indica-o acima das linhas de filtro e, para um administrador com **Ver partes interessadas**, oferece **Remover** para descartar essas escolhas; **Limpar tudo** mantém-nas.

!!! warning
    Qualquer pessoa que possa ver um cartão pode tornar-se seu **Observador**. Um filtro que escolhe pessoas para o papel Observador permite, por isso, que essas pessoas adicionem cartões à página publicada, e a caixa de diálogo indica-o.

Os portais de portefólio PPM e de navegador de processos mantêm os seus próprios seletores de **Subtipos** e **Etiquetas**.

## Configurando Visibilidade

Para cada portal, você controla exatamente quais informações são visíveis.

A tabela de exibição lista as linhas em grupos: **Geral** (as propriedades incorporadas), depois cada seção do layout do tipo de card com seus campos, em **Campos personalizados**, e por fim **Itens relacionados**. A linha de cabeçalho de cada grupo tem uma caixa de seleção em cada coluna que marca ou desmarca de uma só vez todas as linhas do grupo; ela fica meio preenchida enquanto apenas algumas estão marcadas. A seta no início de uma linha de cabeçalho recolhe o grupo, e as caixas continuam funcionando com ele recolhido, de modo que uma seção longa, como a que uma extensão adiciona, pode ser ativada ou desativada sem abri-la.

Há dois contextos:

### Propriedades da Visualização em Lista

Quais colunas/propriedades aparecem na lista de cards:

- **Propriedades incorporadas**: descrição, ciclo de vida, tags, qualidade dos dados, status de aprovação
- **Campos personalizados**: Cada campo do esquema do tipo de card, agrupado por seção, pode ser alternado um a um ou uma seção inteira de cada vez

A barra de **qualidade dos dados** é a pontuação de completude do card — quantos dos seus campos estão preenchidos — e não o progresso do projeto. Para publicar o progresso real de uma Iniciativa, adicione um campo **Porcentagem** ao tipo Iniciativa, preencha-o com um cálculo sobre `ppm.completion` e marque esse campo aqui; a receita está em [Cálculos](calculations.md#show-initiative-progress-on-a-card-or-a-portal).

### Propriedades da Visualização de Detalhe

Quais informações aparecem quando um visitante clica em um card:

- Mesmos controles de alternância que a visualização em lista, mas para o painel de detalhe expandido

### Filtros de visitante

Num portal de **Lista de cards**, a tabela de apresentação tem uma terceira coluna, **Filtro de visitante**. Uma linha assinalada aparece na barra de filtros dos visitantes:

- **Subtipo** (uma linha própria, quando o tipo de card tem subtipos), **Etiquetas**, cada **tipo de relação** e cada campo filtrável: campos de seleção e sim/não (escolher valores, **(vazio)** incluído), campos de texto («contém»), campos de número e percentagem (um intervalo) e campos de data (um intervalo).
- **Um filtro exige que a propriedade seja mostrada.** Uma linha que não é mostrada nem no card de resumo nem no detalhe expandido tem a caixa de filtro esbatida: um visitante nunca pode filtrar por algo que o portal não publica.
- **Os campos de custo nunca são filtráveis num portal** e não têm caixa.
- **Partes interessadas** (a linha em **Geral**) oferece aos visitantes um filtro por cada papel de parte interessada, com os nomes das pessoas que ocupam esse papel nos cartões que o portal mostra. Só é oferecido enquanto o portal mostra as partes interessadas, nunca está assinalado por predefinição, e os visitantes não o podem adicionar através de **Adicionar filtro**: enquanto não o assinalar, o portal ignora qualquer filtro de partes interessadas que lhe seja enviado. Os visitantes filtram pelo nome de apresentação: duas pessoas com o mesmo nome são uma só escolha. Só um administrador com **Ver partes interessadas** no tipo de cartão do portal o pode assinalar; um sem essa permissão pode deixá-lo assinalado ou desassinalá-lo, mas nunca assinalá-lo num portal em que esteja desativado, nem mantê-lo assinalado ao alterar o tipo de cartão.

Enquanto não alterar a coluna, ela segue a predefinição: o subtipo, as etiquetas, cada campo de seleção mostrado com opções e cada tipo de relação mostrado — a barra de filtros que os portais sempre tiveram — menos os campos de uma seção marcada como **Oculto dos filtros** no layout do card. Enquanto a coluna se mantiver na predefinição, nada é guardado, pelo que um campo adicionado mais tarde ao tipo de card segue a mesma regra.

Por baixo da tabela, **Os visitantes podem adicionar mais filtros** (ativado por predefinição) permite aos visitantes adicionar qualquer outro campo mostrado através de um chip **Adicionar filtro** na sua barra de filtros. O navegador deles memoriza os campos adicionados, nunca os valores. Os filtros de subtipo, etiquetas e relação não são oferecidos aí: só aparecem se estiverem assinalados. Desative-o e os visitantes recebem exatamente os filtros assinalados; o portal ignora qualquer outro filtro que lhe seja enviado.

Os filtros de visitante restringem sempre os cards que os filtros de cards do próprio portal mantêm, nunca os alargam. Um filtro de etiquetas corresponde como nos relatórios: qualquer etiqueta dentro de um grupo e uma de cada grupo escolhido.

## Acesso ao Portal

Portais são acessados em:

```
https://your-turbo-ea-domain/portal/{slug}
```

Nenhum login é necessário. Visitantes podem navegar pela lista de cards, pesquisar e ver detalhes dos cards — mas apenas as propriedades que você habilitou são mostradas.

Num portal do tipo **Lista de cartões**, a caixa de pesquisa procura no nome do card, e também na descrição enquanto a linha **Descrição** estiver ativada para o portal. O alias de um card não é incluído na pesquisa de um portal.

!!! note
    Portais são somente leitura. Visitantes não podem editar, comentar ou interagir com cards. Comentários e histórico nunca são expostos nos portais. As partes interessadas só são mostradas enquanto a linha **Partes interessadas** estiver ativada, e apenas como um papel e um nome de apresentação — nunca o ID ou o endereço de e-mail de um utilizador.
