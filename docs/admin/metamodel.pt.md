# Metamodelo

O **Metamodelo** define toda a estrutura de dados da sua plataforma — quais tipos de cards existem, quais campos possuem, como se relacionam entre si e como as páginas de detalhe dos cards são estruturadas. Tudo é **orientado a dados**: você configura o metamodelo através da interface de administração, não alterando código.

![Configuração do Metamodelo](../assets/img/pt/20_admin_metamodelo.png)

Navegue até **Admin > Metamodelo** para acessar o editor do metamodelo. Ele possui sete abas: **Tipos de Card**, **Tipos de Relacionamento**, **Cálculos**, **Tags**, **Grafo do Metamodelo**, **Princípios EA** e **Regulações de Conformidade**.

## Tipos de Card

A aba de Tipos de Card lista todos os tipos no sistema. O Turbo EA vem com 14 tipos incorporados em quatro camadas de arquitetura:

| Camada | Tipos |
|--------|-------|
| **Estratégia e Transformação** | Objetivo, Plataforma, Iniciativa |
| **Arquitetura de Negócio** | Organização, Capacidade de Negócio, Contexto de Negócio, Processo de Negócio |
| **Aplicação e Dados** | Aplicação, Interface, Objeto de Dados |
| **Arquitetura Técnica** | Componente de TI, Categoria Tecnológica, Fornecedor, Sistema |

### Categorias (camadas de arquitetura)

Cada tipo de card pertence a uma **categoria** — a camada de arquitetura em que é agrupado. A ordem das categorias é a ordem das camadas em todo o lado onde são desenhadas: o filtro de tipos do inventário, o **grafo do metamodelo** e as faixas da Layered Dependency View, cada uma na cor da sua categoria e no idioma de quem lê.

- **As quatro camadas nativas estão bloqueadas.** Estratégia e Transformação, Arquitetura de Negócio, Aplicação e Dados e Arquitetura Técnica não podem ser renomeadas, recoloridas nem eliminadas, e estão traduzidas para todos os idiomas suportados.
- **Crie as suas.** No campo **Categoria** do editor de tipos ou de **+ Novo Tipo**, escreva um nome que ainda não exista e escolha **Criar a categoria «…»**. Escolha uma cor, adicione traduções se quiser, e o tipo passa para a nova categoria.
- **Mova qualquer tipo.** Os tipos nativos também podem ser movidos — por exemplo, coloque Interface numa camada própria *Integração*.
- **Gerir categorias.** O botão **Gerir categorias**, ao lado de **+ Novo Tipo**, lista todas as categorias com a sua cor e o número de tipos de card que as usam. As setas alteram a ordem das camadas (uma camada própria pode ficar entre duas nativas), o lápis renomeia, recolore ou traduz uma categoria própria, e o caixote do lixo elimina-a. Uma categoria ainda usada por um tipo de card não pode ser eliminada — mova primeiro os seus tipos para outra categoria.

![Gerir categorias](../assets/img/pt/100_admin_metamodelo_categorias.png)

### Criando um Tipo Personalizado

Clique em **+ Novo Tipo** para criar um tipo de card personalizado. Configure:

| Campo | Descrição |
|-------|-----------|
| **Chave** | Identificador único (uma letra seguida de letras e algarismos, sem espaços nem outros caracteres, por exemplo `myCustomType`) — não pode ser alterado após a criação |
| **Rótulo** | Nome de exibição mostrado na interface |
| **Ícone** | Nome do ícone Google Material Symbol |
| **Cor** | Cor da marca para o tipo (usada no inventário, relatórios e diagramas) |
| **Categoria** | A camada de arquitetura em que o tipo é agrupado — escolha uma categoria existente ou escreva um novo nome para criar uma (consulte [Categorias](#categorias-camadas-de-arquitetura)) |
| **Elemento ArchiMate** | Opcional: o elemento ArchiMate como o qual os cards deste tipo são desenhados nos diagramas ArchiMate (ver [Mapeamento ArchiMate®](#archimate-mapping)) |
| **Possui Hierarquia** | Se cards deste tipo podem ter relacionamentos pai/filho |
| **Permitir logótipos personalizados** | Se os editores podem carregar um logótipo por cartão, apresentado em vez do ícone do tipo (ativo de origem para Aplicação e Componente de TI) |

### Editando um Tipo

Clique em qualquer tipo para abrir o **Painel de Detalhe do Tipo**. Aqui você pode configurar:

#### Cor do tipo

Cada tipo de ficha — incluindo os integrados — tem uma cor personalizável, usada no inventário, nos relatórios, nas vistas de dependências e nos diagramas. Isto permite alinhar o Turbo EA com as convenções visuais da sua organização. Para colorir todos os tipos de ficha mapeados pela respetiva camada ArchiMate® num só passo, use **Aplicar cores ArchiMate** (consulte [Cores ArchiMate](#archimate-colours)).

- Escolha uma cor com a amostra de cor no painel. Um aviso aparece quando a cor escolhida tem contraste muito baixo sobre fundos claros ou escuros.
- Os tipos nativos mostram um botão de **redefinir** ao lado da amostra de cor sempre que a cor difere do padrão do Turbo EA, para que seja sempre possível voltar à paleta padrão.
- O texto exibido sobre as cores do tipo (chips, formas de diagrama) alterna automaticamente entre preto e branco para manter a legibilidade, tanto no modo claro quanto no escuro.
- O seletor mostra uma **pré-visualização ao vivo** ao lado da paleta: o nome do tipo, o chip, o ícone do cartão, o subtipo, a pílula de ID do cartão e um nó da vista de dependências, renderizados uma vez no modo claro e outra no modo escuro, atualizando-se durante a escolha.

#### Campos { #fields }

Campos definem os atributos personalizados disponíveis nos cards deste tipo. Cada campo possui:

| Configuração | Descrição |
|--------------|-----------|
| **Chave** | Identificador único do campo |
| **Rótulo** | Nome de exibição |
| **Tipo** | text, multiline_text, number, cost, percentage, boolean, date, url, single_select ou multiple_select. Uma porcentagem é um número de 0 a 100, exibida como uma barra de progresso e editada com um controle deslizante ou digitada com exatidão. Um booleano é escolhido numa lista Sim / Não, com **Nenhum** para o limpar, e é exibido como etiqueta verde *Sim* ou azul *Não*, ou como — quando não definido, o que o filtro **(vazio)** do inventário encontra |
| **Opções** | Para campos de seleção: as escolhas disponíveis com rótulos e cores opcionais. Reordene-as com as setas para cima e para baixo ao lado de cada opção: os menus e os filtros listam as opções nessa ordem, e os chips de um valor de seleção múltipla a seguem em todos os cards. |
| **Texto de ajuda** | Orientação opcional para o campo. Enquanto um card é lido, aparece como um ícone de informação ao lado do rótulo do campo (passe o cursor ou foque nele para ler o texto) e como dica na linha de cabeçalho da coluna do campo no Inventário; enquanto um card é editado, o mesmo ícone fica ao lado do campo. É escrito por idioma e pode ser definido por qualquer administrador do metamodelo; em um campo fornecido por uma extensão, é somente leitura |
| **Obrigatório** | Se o campo é obrigatório — veja as regras de aplicação abaixo |
| **Qualidade dos dados** | A contribuição de cada campo para a pontuação é gerida no painel **Qualidade dos dados** (ver abaixo) |
| **Somente leitura** | Impede edição manual (útil para campos calculados) |

**Como os campos obrigatórios são aplicados.** Criar um cartão nunca exige esses campos — os cartões podem ser criados rapidamente e completados depois. Enquanto algum campo obrigatório estiver vazio, a pontuação de qualidade dos dados do cartão permanece em **0** e a página de detalhes mostra um aviso listando o que deve ser preenchido. Ao editar uma seção do cartão, um campo obrigatório que ainda esteja vazio é marcado com uma nota, mas não impede o salvamento da seção, de modo que um cartão pode ser completado um campo de cada vez; esvaziar um campo obrigatório que já tem valor é recusado, tanto no editor quanto pela API. Campos booleanos e somente leitura (calculados) estão isentos.

Os atributos integrados Descrição, Ciclo de vida e Subtipo não são campos, mas cada um tem uma linha própria no editor do tipo de card, com um botão de edição, onde pode ser tornado obrigatório (ver [Atributos integrados obrigatórios](#required-built-in-attributes)).

Clique em **+ Adicionar Campo** para criar um novo campo, ou clique em um campo existente para editá-lo no **Diálogo de Editor de Campo**.

#### Seções

Campos são organizados em **seções** na página de detalhe do card. Você pode:

- Criar seções nomeadas para agrupar campos relacionados
- Definir seções com layout de **1 coluna** ou **2 colunas**
- Organizar campos em **grupos** dentro de uma seção (renderizados como sub-cabeçalhos recolhíveis)
- Reordenar campos dentro de uma seção arrastando-os e mover um campo para outra seção pela ação **mover**
- Tirar um campo do seu grupo soltando-o na zona **Solte aqui para tirar um campo do seu grupo**, no final de cada coluna que contém um grupo — o campo vai para o final dessa coluna, sem grupo

O nome de seção especial `__description` adiciona campos à seção de Descrição da página de detalhe do card.

#### ID do cartão

Ative a **geração de ID do cartão** para atribuir aos cartões deste tipo um ID estável e legível (por exemplo `APP-00001`). O ID aparece como uma etiqueta copiável ao lado do tipo do cartão, como coluna opcional (ordenável e filtrável) no inventário, nas exportações para Excel e nas fórmulas de campos calculados (via `data.reference`).

O **número é sempre gerado automaticamente**; você só controla o **prefixo**. Ao ativar, um prefixo sugerido (derivado do nome do tipo, ex. `APP-`) é mostrado como texto — clique no lápis para alterá-lo. Duas definições ajustam o número:

- **Começar em** — o primeiro número da série (padrão `1`).
- **Dígitos mín.** — largura do preenchimento com zeros (padrão `5`), então `1` aparece como `00001`. É um mínimo; os números aumentam ao ultrapassá-lo. Um **Exemplo** mostra ao vivo o primeiro ID.

Os IDs são **globalmente únicos, somente leitura e nunca reutilizados ou alterados**. A sequência numérica é mantida **por prefixo em todo o workspace**, portanto dois tipos que partilham um prefixo formam uma única série contínua e sem colisões. Assim que um cartão deste tipo tem um ID, todo o formato — prefixo, início e dígitos mín. — fica bloqueado (os campos ficam somente leitura); ainda pode desativar a geração. Salvar nunca atribui IDs aos cartões existentes; use o botão dedicado **Gerar IDs** para preencher o backlog sob demanda (com barra de progresso e confirmação).

#### Pontuação de qualidade dos dados { #data-quality-scoring }

A pontuação de **qualidade dos dados** de um card mede de forma ponderada o quão completo ele está. Cada fator que contribui — cada campo e cinco fatores integrados — é gerido em um único lugar: a aba **Qualidade dos dados** do editor de tipo de card. (O editor é organizado em abas — Geral, Relações, Papéis das partes interessadas e Qualidade dos dados — as traduções estão disponíveis no ícone do cabeçalho.)

**Os campos obrigatórios prevalecem sobre a pontuação.** Enquanto algum campo obrigatório de um card estiver vazio, sua pontuação permanece em **0** independentemente dos pesos — o cálculo ponderado só se aplica quando todos os campos obrigatórios estiverem preenchidos (campos booleanos e somente leitura estão isentos; veja a configuração **Obrigatório** acima). O mesmo vale para um [atributo integrado obrigatório](#required-built-in-attributes) ainda vazio, e para um [papel de parte interessada obrigatório](#required-stakeholder-roles) que ninguém detém no card.

Um campo conta como preenchido assim que contém um valor. Num campo Sim / Não contam tanto **Sim** como **Não** — apenas **Nenhum** está vazio — e um campo numérico conta quando contém 0.

A importância de cada fator é definida com um controle deslizante simples de quatro níveis, que também mostra o número subjacente:

- **Ignorar (0)** — excluído totalmente da pontuação.
- **Normal (1)** — conta uma vez (padrão).
- **Importante (2)** — conta o dobro.
- **Crítico (3)** — conta o triplo.

O painel lista os cinco **fatores integrados** — **Descrição**, **Ciclo de vida** (se alguma data de ciclo de vida estiver definida), **Relações obrigatórias**, **Etiquetas obrigatórias** e **Papéis das partes interessadas** (uma única posição, satisfeita assim que alguém é atribuído ao card num papel que conta para a qualidade dos dados) — seguidos de cada campo agrupado pela sua seção, cada um com o mesmo controle deslizante. Por exemplo, defina o **Ciclo de vida** como *Ignorar* para um tipo cujos cards legitimamente nunca têm datas, para que não sejam penalizados. Uma importância *Ignorar* apenas retira um fator da pontuação ponderada: se Descrição ou Ciclo de vida também for um [atributo integrado obrigatório](#required-built-in-attributes), um vazio continua a fixar a pontuação em 0, e o mesmo acontece com um [papel de parte interessada obrigatório](#required-stakeholder-roles) que ninguém detém, seja qual for a importância de **Papéis das partes interessadas**.

Uma barra de **composição da pontuação**, abaixo dos [requisitos de aprovação](#approval-requirements), mostra a parcela de cada fator na pontuação máxima possível, para ver rapidamente quais fatores dominam. No layout do card da aba **Principal**, cada campo — e as seções integradas Descrição, Ciclo de vida e Relações — mostra um pequeno selo com o seu nível atual, para ver a ponderação sem sair dessa aba.

Os usuários veem o resultado fator por fator no próprio card: passar o cursor pelo anel de qualidade dos dados lista os itens que mais aumentariam a pontuação, e um clique abre o detalhamento completo (veja [Detalhe do Card](../guide/card-details.md#card-header)).

Alterar qualquer importância recalcula imediatamente a pontuação de todos os cards existentes desse tipo. Os campos novos são *Normal* por padrão, portanto contam para a pontuação assim que você os adiciona.

#### Requisitos de aprovação { #approval-requirements }

Um card só pode ser aprovado depois de as suas **relações obrigatórias** e os seus **grupos de tags obrigatórios** estarem preenchidos. Podem ser ativadas mais duas regras por tipo de card, no bloco **Requisitos de aprovação** no topo da aba **Qualidade dos dados** do editor do tipo de card. Ambas estão **desativadas por omissão**. Cada alteração é guardada assim que é feita — um interruptor quando o ativa ou desativa, a pontuação mínima quando sai do campo ou prime Enter —, pelo que não há nenhum botão **Salvar** para premir.

- **Os campos obrigatórios têm de estar preenchidos** — um card não pode ser aprovado enquanto algum dos seus campos obrigatórios estiver vazio. Obrigatório refere-se à definição **Obrigatório** do campo (ver [Campos](#fields)); os campos ocultos para o subtipo do card, os campos sim/não e os campos só de leitura nunca contam. Os [atributos integrados obrigatórios](#required-built-in-attributes) e os [papéis de partes interessadas obrigatórios](#required-stakeholder-roles) também contam. Um campo obrigatório ou atributo integrado vazio, ou um papel obrigatório que ninguém detém, já fixa a pontuação de qualidade dos dados do card em **0**, pelo que também falha qualquer pontuação mínima descrita abaixo.
- **Qualidade dos dados mínima** — um card não pode ser aprovado enquanto a sua pontuação estiver abaixo da percentagem definida em **Pontuação mínima** (1–100), o campo que aparece quando o interruptor está ativo. A comparação usa a pontuação tal como os utilizadores a veem no card, arredondada à percentagem inteira: com um mínimo de 70, um card que mostra 70% passa e um que mostra 69% não.

As regras aplicam-se **apenas no momento em que um card é aprovado**:

- Os cards já aprovados continuam aprovados. Ativar uma regra, subir o mínimo ou uma pontuação que desça mais tarde não revoga nenhuma aprovação. Editar um card aprovado continua a mudá-lo para **Quebrado**, como antes, e ele tem então de cumprir as regras para voltar a ser aprovado.
- **Rejeitar** e **Redefinir para rascunho** nunca são bloqueados.
- A mesma verificação aplica-se em todo o lado onde um card pode ser aprovado: a ação **Aprovar** no card, a aprovação de vários cards com a [Edição em massa](../guide/inventory.md#mass-edit), a criação de cards em lote através da API e o [servidor MCP](mcp.md). Quando falta algo, os utilizadores veem a ação **Aprovar** desativada com uma lista do que falta, e cada entrada leva-os ao sítio onde se preenche (ver [Fluxo de aprovação](../guide/card-details.md#approval-workflow)).

**Escolher entre as duas regras.** Use os **campos obrigatórios**, os [atributos integrados obrigatórios](#required-built-in-attributes) e os [papéis de partes interessadas obrigatórios](#required-stakeholder-roles) para as poucas coisas que têm de ser conhecidas antes de alguém aprovar — um responsável, uma descrição, uma criticidade de negócio, um tipo de alojamento. Use uma **pontuação mínima** quando o que importa é que o card esteja completo no geral, sem insistir num campo em particular. Podem ser combinadas. Um mínimo só faz sentido se todos os cards do tipo o puderem atingir: um elemento que não se aplica a alguns cards não deve contar contra eles. Dê-lhe a importância *Ignorar* (ver [Pontuação de qualidade dos dados](#data-quality-scoring)), oculte o campo para os subtipos a que não se aplica, ou marque uma relação obrigatória como não exigida para um subtipo (ver [Subtipos](#subtypes-sub-templates)).

!!! warning "Não torne obrigatório um campo que ninguém pode preencher à mão"
    Um campo que não é só de leitura, mas que só é definido por uma extensão instalada ou pelo módulo PPM, não pode ser preenchido a partir do card. Se um campo assim estiver marcado como **Obrigatório** enquanto **Os campos obrigatórios têm de estar preenchidos** estiver ativo, os cards cujo campo ainda esteja vazio não podem ser aprovados até que a extensão ou o PPM o preencha. Deixe esses campos opcionais.

#### Atributos integrados obrigatórios { #required-built-in-attributes }

Descrição, Ciclo de vida e Subtipo estão integrados em todos os cards em vez de serem definidos como campos, mas o editor do tipo de card mostra cada um deles como uma linha de campo, na mesma caixa que um campo personalizado, onde esse atributo se configura:

| Atributo | Onde fica a sua linha |
|-----------|------------------|
| **Descrição** | Aba **Principal**, layout do card, na seção **Descrição**, abaixo de **Nome** |
| **Ciclo de vida** | Aba **Principal**, layout do card, na seção **Ciclo de vida** |
| **Subtipo** | Aba **Principal**, sob o título **Subtipos**, acima da lista de subtipos |

A linha de um atributo obrigatório tem o mesmo ponto que um campo obrigatório. Passe o cursor sobre a linha, ou coloque nela o foco do teclado, e clique no seu botão **Editar** para abrir **Editar atributo integrado**. Tal como a [caixa de diálogo do editor de campos](#fields), mostra a **Chave**, o **Rótulo** e o **Tipo** do atributo, mas estes são só de leitura: só **Obrigatório** pode ser alterado. Clique em **Guardar** para aplicar a alteração, ou em **Cancelar** para deixar o atributo como estava. Os três estão desativados por omissão.

Um atributo integrado obrigatório comporta-se como um campo obrigatório:

- Enquanto estiver vazio, a pontuação de qualidade dos dados do card fica fixada em **0** e o aviso da página de detalhes do card indica-o, tal como a decomposição da qualidade dos dados.
- Com **Os campos obrigatórios têm de estar preenchidos** ativado (ver [Requisitos de aprovação](#approval-requirements)), um card não pode ser aprovado enquanto estiver vazio, e ele aparece entre o que falta. Uma pontuação mínima de qualidade dos dados também falha, já que a pontuação é 0.

O que conta como preenchido:

| Atributo | Preenchido quando |
|-----------|-------------|
| **Descrição** | A descrição não está em branco |
| **Ciclo de vida** | Pelo menos uma data de ciclo de vida está definida |
| **Subtipo** | Foi escolhido um subtipo |

As partes interessadas não são um atributo integrado: tornam-se obrigatórias papel a papel, com o interruptor **Obrigatório** de cada papel de parte interessada (ver [Papéis de partes interessadas obrigatórios](#required-stakeholder-roles)).

Um requisito que nenhum card conseguiria cumprir não se aplica. **Obrigatório** não pode ser ativado para **Descrição** ou **Ciclo de vida** enquanto essa seção estiver oculta no detalhe do card, nem para **Subtipo** num tipo de card sem subtipos; a caixa de diálogo explica porquê. Um requisito que já estava ativado pode sempre ser desativado e guardado, pelo que não precisa de voltar a mostrar a seção nem de adicionar um subtipo só para o retirar. Enquanto uma seção estiver oculta, a sua linha permanece no layout do card por esse motivo. Definir a importância do fator correspondente como *Ignorar* não levanta um requisito.

Ao contrário de um campo obrigatório, um atributo integrado obrigatório já preenchido pode ainda ser esvaziado — uma descrição apagada, as datas de um ciclo de vida removidas. Editar um card aprovado continua a mudá-lo para **Quebrado**, e ele tem então de voltar a cumprir as regras para ser aprovado.

Guardar uma alteração volta a pontuar de imediato os cards existentes do tipo. Os cards já aprovados continuam aprovados.

#### Subtipos (Sub-modelos) { #subtypes-sub-templates }

Os subtipos atuam como **sub-modelos** dentro de um tipo de card. Cada subtipo pode controlar quais campos são visíveis para cards desse subtipo, enquanto todos os campos permanecem definidos ao nível do tipo de card.

Por exemplo, o tipo Aplicação possui subtipos: Aplicação de Negócio, Microsserviço, Agente de IA e Implantação. Um administrador poderia ocultar campos relacionados a servidores para o subtipo SaaS, pois não são relevantes.

**Configurar a visibilidade de campos por subtipo:**

1. Abra um tipo de card na administração do metamodelo.
2. Clique em qualquer chip de subtipo para abrir o diálogo **Modelo de subtipo**.
3. Ative ou desative a visibilidade dos campos usando os interruptores — campos desativados serão ocultados para cards desse subtipo.
4. Campos ocultos são excluídos da pontuação de qualidade dos dados, para que os utilizadores não sejam penalizados por campos que não podem ver.

Quando nenhum subtipo é selecionado num card (ou o tipo não possui subtipos), todos os campos são visíveis. Campos ocultos preservam os seus dados — se o subtipo de um card mudar, os valores anteriormente ocultos são mantidos.

**Renomear um subtipo:** clique no lápis ao lado do seu chip, digite o novo rótulo e pressione Enter (ou clique em outro lugar); Escape cancela. Só o rótulo muda: a chave, que os cards armazenam, continua a mesma, e as traduções do subtipo (editadas pelo ícone de traduções do cabeçalho) permanecem como estão.

**Relações não obrigatórias para um subtipo:**

Uma relação marcada como obrigatória no tipo de card aplica-se a todos os cartões desse tipo. Quando não se adequa a um subtipo — por exemplo, uma aplicação SaaS sem componente de TI que a aloje —, abra o diálogo **Modelo de subtipo** e marque-a em **Relações não obrigatórias para este subtipo**. A lista mostra apenas as relações obrigatórias do tipo, cada uma designada pelo seu verbo tal como se lê a partir deste tipo de card. Nos cartões desse subtipo a relação deixa de bloquear a aprovação, deixa de penalizar a pontuação de qualidade dos dados e o detalhe do cartão deixa de a marcar como **Obrigatório**; continua visível se o tipo de relação estiver configurado como visível. Os cartões de outros subtipos, e os que não têm subtipo, continuam a precisar dela. Ao guardar, os cartões existentes do tipo são pontuados de novo de imediato.

#### Papéis de Partes Interessadas

Defina papéis personalizados para este tipo (ex.: "Proprietário da Aplicação", "Proprietário Técnico"). Cada papel carrega **permissões em nível de card** que são combinadas com o papel em nível de aplicação do usuário ao acessar um card. Veja [Usuários e Papéis](users.md) para mais informações sobre o modelo de permissões.

Um tipo que você cria começa com dois papéis, **Responsável** e **Observador**, com as mesmas permissões que têm nos tipos integrados. Edite, arquive ou elimine-os como qualquer outro papel. Adicionar os seus próprios papéis mantém-nos.

Use as setas **para cima** e **para baixo** de um papel para mudar o seu lugar na lista. O separador **Partes interessadas** de um cartão e o seletor de papéis mostram os papéis por esta ordem. Os papéis que não contam para a qualidade dos dados (veja **Conta para a qualidade dos dados** mais abaixo) vêm sempre em último lugar num cartão, em **A seguir este cartão**, para que quem apenas segue um cartão nunca seja confundido com um dos seus responsáveis.

Cada papel tem uma **chave** (o identificador armazenado nos cartões, usado pelas colunas de importação/exportação `stakeholder:<chave_do_papel>`) e um **rótulo** (o que os utilizadores veem). A chave segue a mesma convenção de qualquer outra chave do metamodelo: apenas letras e dígitos, começando por uma letra, de 3 a 50 caracteres, por convenção em camelCase como `businessArchitect`. É preenchida automaticamente a partir do rótulo, pelo que raramente precisará de a escrever.

Dê a um papel uma **descrição** para dizer o que ele significa na sua organização – o que assina um *Responsável pelo contrato*, do que responde um *Responsável técnico*. Os usuários a veem como um ícone de informação ao lado do papel na aba **Partes interessadas** de um card, sob o nome do papel no seletor de papéis, como dica no cabeçalho da coluna do papel no Inventário, em **Meus papéis** no painel e no diretório de partes interessadas. A descrição é traduzida por idioma como o rótulo: cada idioma habilitado tem o seu próprio campo de descrição em **Traduções** no editor de papéis, e a **caixa de diálogo de tradução** do tipo também a lista. Um idioma deixado vazio recorre à descrição em inglês. Os papéis integrados (**Responsável**, **Observador**, os dois responsáveis da aplicação, **Gestor de projeto de TI** e **Responsável do processo**) vêm com uma descrição em todos os idiomas que pode editar ou limpar como qualquer outra, e o botão **Guardar** do cabeçalho do painel também guarda um papel que esteja a editar neste separador.

Cada papel tem também um interruptor **Conta para a qualidade dos dados**. A pontuação de qualidade tem uma única posição para partes interessadas, satisfeita assim que alguém é atribuído ao card num papel com este interruptor ativo. Desative-o para papéis puramente passivos — o **Observador** integrado vem desativado, para que observar um card nunca equivalha a ser responsável por ele. Um tipo cujos papéis estejam todos desativados não contribui com posição alguma. Alterar o interruptor volta a pontuar de imediato todos os cards do tipo.

As permissões de um papel também determinam se os seus titulares veem os **campos de custo** de um cartão. Os utilizadores cujo papel da aplicação possui `costs.view` veem os custos em todos os cartões. Para todos os outros, marque **card.view_costs** num papel de parte interessada: os seus titulares passam então a ver os custos dos cartões em que detêm esse papel e podem alterá-los se o papel também puder editar. Os papéis integrados são fornecidos com ela ativada, exceto **Observador**: qualquer pessoa que possa ver um cartão pode tornar-se o seu Observador com **Observar este cartão**, pelo que tudo o que o papel Observador permite fica aberto a todos, e o editor de papéis assinala-o nesse papel. Um papel que criar começa com ela desativada. Tenha presente quem pode atribuir um papel: um utilizador que possa gerir as partes interessadas (a permissão `stakeholders.manage`, ou um papel de parte interessada com **card.manage_stakeholders**) pode atribuir a qualquer pessoa, incluindo a si próprio, um papel que mostre os custos. Quando os custos tiverem de permanecer fechados para esses utilizadores, retire-lhes essa permissão ou desmarque **card.view_costs** nos papéis que podem atribuir. A mesma regra decide que custos aparecem nos [relatórios](../guide/reports.md#costs-in-reports), no [PPM](../guide/ppm.md#permissions) e nos números do TurboLens.

Os papéis podem ser removidos de duas formas:

- **Arquivar** — o papel permanece nos cartões que já o utilizam, mas deixa de poder ser atribuído e deixa de conceder as suas permissões ao nível do cartão. Os papéis arquivados aparecem atrás do interruptor **Mostrar arquivados** e podem ser restaurados a qualquer momento. É a escolha certa para um papel que foi realmente utilizado.
- **Excluir** — permanente, e só é oferecido enquanto o papel não estiver em uso. O Turbo EA recusa excluir um papel que alguém detenha num cartão deste tipo, que um inquérito utilize, ou que seja o último papel ativo do tipo; a caixa de confirmação indica o motivo e propõe arquivá-lo em alternativa. É assim que se limpa um papel criado por engano.

A chave de um papel pode ser corrigida enquanto **ninguém detiver o papel** — os inquéritos que o utilizam acompanham a mudança de nome automaticamente, e renomear o único papel de um tipo não é problema, pois o papel sobrevive. Assim que alguém o detém, a chave fica bloqueada e o campo explica porquê. Os papéis criados antes desta convenção mantêm a chave que já tinham e continuam a funcionar; só é verificada uma chave nova ou alterada.

##### Papéis de partes interessadas obrigatórios { #required-stakeholder-roles }

Cada papel tem também um interruptor **Obrigatório**, no formulário de edição do papel e no formulário **Novo papel de parte interessada**, abaixo de **Conta para a qualidade dos dados**. Está desativado por omissão. Ative-o quando todos os cards do tipo tiverem de ter alguém nesse papel — por exemplo, um *Business Application Owner* para cada aplicação. Na lista de papéis, um papel obrigatório mostra um chip **Obrigatório**.

Falta a um card um papel obrigatório enquanto ninguém detiver esse papel nele. Nesse caso, tal como para um campo obrigatório vazio:

- o aviso da página de detalhes do card indica-o (por exemplo *Parte interessada: Business Application Owner*), tal como a decomposição da qualidade dos dados;
- a pontuação de qualidade dos dados do card fica fixada em **0**;
- com **Os campos obrigatórios têm de estar preenchidos** ativado (ver [Requisitos de aprovação](#approval-requirements)), o card não pode ser aprovado, e o menu de aprovação lista o papel; clicar nele abre a aba **Partes Interessadas** do card.

Na aba **Partes Interessadas** do card, um papel obrigatório é marcado com o mesmo asterisco vermelho que um campo obrigatório e, enquanto ninguém o detiver, um chip **Obrigatório** aparece ao lado de *Nenhum … atribuído*.

**Obrigatório** é independente de **Conta para a qualidade dos dados**: um papel pode ser obrigatório sem preencher a posição de partes interessadas da qualidade dos dados, e vice-versa. Só os titulares do próprio papel cumprem o seu requisito; alguém noutro papel não. Enquanto um papel estiver arquivado, o seu requisito não se aplica, e a sua linha mostra **Arquivado** em vez de **Obrigatório**; restaurar o papel volta a aplicá-lo. Remover o último titular de um papel obrigatório é permitido; o card volta então a não o ter. Um card já aprovado continua aprovado. Ativar ou desativar **Obrigatório**, arquivar, restaurar ou eliminar um papel obrigatório volta a pontuar de imediato todos os cards do tipo.

#### Permissões { #permissions }

Os tipos de cartão podem restringir o que cada papel da aplicação pode fazer com os seus cartões. Abra o separador **Permissões** no painel do tipo para ver uma matriz de papéis e das cinco ações — **Ver**, **Criar**, **Editar**, **Arquivar** e **Eliminar**.

![Permissões por tipo de cartão](../assets/img/pt/85_admin_permissoes_tipo_card.png)

Cada célula tem três estados:

- **Herdar** (predefinição) — decide a permissão global do papel. O ícone mostra qual é atualmente.
- **Permitir** — o papel pode executar esta ação nos cartões deste tipo, mesmo que não tenha a permissão globalmente.
- **Negar** — o papel não pode executar esta ação nos cartões deste tipo, mesmo que tenha a permissão globalmente.

Isto permite dizer «qualquer pessoa pode criar Aplicações, mas apenas a equipa central cria Organizações e Iniciativas» sem inventar um papel por tipo de cartão. Negar **Criar** num tipo também o retira da caixa de diálogo de criação, do editor de diagramas e do importador de folhas de cálculo.

Algumas regras a conhecer:

- **Os administradores nunca são restringidos.** A linha do administrador está bloqueada.
- **Os papéis de partes interessadas continuam a aplicar-se.** Negar **Editar** a um papel num tipo remove a sua permissão em todo o panorama, não a autoridade que detém como proprietário designado de um cartão específico. Consulte [Utilizadores e papéis](users.md).
- **A edição em massa segue uma negação, não uma permissão.** Um tipo que nega **Editar** também bloqueia edições em massa; uma permissão não concede, por si só, a permissão distinta de edição em massa.
- As alterações produzem efeito para os outros utilizadores no próximo carregamento da aplicação.

##### Ocultar um tipo de cartão a um papel { #hiding-a-card-type-from-a-role }

Negar **Ver** oculta completamente o tipo ao papel. Para os seus utilizadores, os cartões desse tipo não existem: ficam de fora do inventário, da pesquisa, das contagens e das exportações, das relações e da hierarquia de outros cartões, e de todos os relatórios, gráficos, grafos de dependências e painéis, bem como das listas de BPM, PPM, GRC, decisões, diagramas e TurboLens. Abrir um desses cartões a partir de uma ligação mostra **não encontrado** em vez de **acesso negado**, pelo que a página nem sequer revela que o cartão existe.

- **Permitir Ver funciona no sentido inverso.** A um papel que não pode de todo consultar o inventário pode ser permitido **Ver** num único tipo; os seus utilizadores passam então a ver os cartões desse tipo, e apenas desse tipo.
- **Para Ver, Herdar lê-se de duas formas.** No inventário, nas páginas dos cartões, na pesquisa e nas exportações, *herdar* segue a permissão **Ver** do papel em todo o panorama. Nos módulos que têm permissão própria — relatórios, BPM, PPM, riscos, decisões, diagramas, TurboLens — só um **Negar** explícito oculta alguma coisa, pelo que um papel que pode ler relatórios, mas não consultar o inventário, mantém os seus relatórios.
- **Uma negação de Ver bloqueia as outras ações.** Um papel que não pode ver um tipo também não pode criar, editar, arquivar nem eliminar os seus cartões. As outras células da linha mostram um ícone de cadeado e mantêm os valores guardados, que voltam a aplicar-se assim que **Ver** deixar de estar negado.
- **As partes interessadas mantêm os seus cartões.** Quem está atribuído a um cartão através de um papel de parte interessada que concede visualização continua a ver esse cartão — e apenas esse — mesmo quando o seu papel da aplicação não pode ver o respetivo tipo.
- **Uma negação de Ver em Iniciativa também se aplica ao PPM.** A permissão de PPM não faz reaparecer as iniciativas ocultas; o papel vê apenas aquelas em que é parte interessada.
- **As ligações que não pode ver são mantidas.** Quando alguém edita os cartões ligados a uma decisão, a um diagrama ou a um passo de processo, as ligações a cartões que não pode ver permanecem no lugar.
- **A IA de Arquitetura precisa de todo o panorama.** A IA de Arquitetura do TurboLens raciocina sobre todos os cartões, pelo que fica indisponível para um papel ao qual esteja oculto qualquer tipo de cartão.

Algumas coisas não são filtradas propositadamente, porque se trata de publicações ou de administração, e não de consulta:

- os portais web publicados e os diagramas publicados;
- o desenho de um diagrama e o texto escrito numa decisão ou num Statement of Architecture Work (os cartões ligados a eles são filtrados);
- os valores produzidos por campos calculados, que são apurados sobre todo o panorama;
- o registo de eventos e o fluxo de eventos em tempo real para administradores, e a exportação do espaço de trabalho;
- os inquéritos que um administrador enviou ao utilizador;
- as extensões, que atuam em nome do sistema e não de um utilizador.

#### Traduções

Clique no botão **Traduzir** na barra de ferramentas do drawer do tipo para abrir o **Diálogo de Traduções**. Aqui você pode fornecer traduções para todos os rótulos do metamodelo em cada idioma suportado:

- **Rótulo do tipo** — O nome de exibição do tipo de card
- **Subtipos** — Rótulos para cada subtipo
- **Tipos de ligação hierárquica** — Rótulos para cada tipo de ligação hierárquica
- **Seções** — Cabeçalhos de seção na página de detalhe do card
- **Campos** — Rótulos de campos e rótulos de opções de seleção
- **Texto de ajuda** — O texto de ajuda de um campo, listado sob o campo depois de ter sido inserido no editor de campos. Editá-lo em inglês também atualiza o texto de ajuda padrão do campo
- **Papéis de stakeholder** — Nomes e descrições dos papéis. A descrição de um papel é listada sob o seu nome assim que o papel tem uma descrição em algum idioma; editá-la em inglês também atualiza a descrição padrão do papel

As traduções são armazenadas junto com cada tipo de card e são resolvidas no momento da renderização de acordo com o idioma selecionado pelo usuário. Rótulos não traduzidos recorrem ao padrão em inglês.

### Excluindo um Tipo

- **Tipos incorporados** são excluídos temporariamente (ocultos) e podem ser restaurados. O botão de excluir no editor de tipos fica bloqueado para eles — use **Ocultar tipo** em vez disso.
- **Tipos personalizados** — os que você criou — podem ser **excluídos permanentemente**. Abra o tipo, clique em **Excluir tipo** no cabeçalho e o Turbo EA mostra tudo o que a exclusão levará junto: os cards do tipo (com seus relacionamentos, stakeholders, comentários e anexos), os tipos de relacionamento que o ligam a outros tipos, os cálculos direcionados a ele e seus papéis de stakeholder. Digite a chave do tipo para liberar **Excluir permanentemente**. A exclusão não pode ser desfeita; os cards arquivados do tipo também são excluídos, e cada card excluído fica registrado no log de segurança e administração e no histórico de eventos.

## Tipos de Relacionamento {: #relation-types }

Tipos de relacionamento definem as conexões permitidas entre tipos de card. Cada tipo de relacionamento especifica:

| Campo | Descrição |
|-------|-----------|
| **Chave** | Identificador único — sugerido a partir do seu verbo, editável durante a criação e fixo depois. A caixa de diálogo de edição do tipo de relacionamento mostra-a, porque é o nome que o Excel usa: a coluna `rel:<key>` e o valor `relation_type` na planilha `Relations` (consulte [Importação / exportação Excel](../guide/inventory.md#excel-import)) |
| **Rótulo** | Rótulo da direção direta (ex.: "utiliza") |
| **Rótulo Inverso** | Rótulo da direção inversa (ex.: "é utilizado por") |
| **Tipo de Origem** | O tipo de card no lado "de" |
| **Tipo de Destino** | O tipo de card no lado "para" |
| **Cardinalidade** | n:m (muitos-para-muitos) ou 1:n (um-para-muitos) |

Clique em **+ Novo Tipo de Relacionamento** para criar um relacionamento, ou clique em um existente para editar seus rótulos e atributos.

Cada linha de relação tem ainda os interruptores **Visível** e **Obrigatório** para *cada* uma das suas duas extremidades, indicando o tipo de card a que se aplicam: Visível decide se a relação aparece na página de detalhe desse tipo, Obrigatório se tem de ser preenchida. Um tipo de relação cujas duas extremidades são o mesmo card recebe um par de interruptores por direção, pelo que o lado de entrada se configura separadamente do de saída.

Ative **Acompanhar o ciclo de vida** na linha do tipo de relação na lista, ou na sua caixa de diálogo de criação ou edição — incluindo os tipos integrados — para dar às relações desse tipo o seu próprio ciclo de vida — as cinco fases do ciclo de vida de um card — para que uma relação possa estar planeada, ativa ou terminada independentemente dos dois cards que liga. No detalhe do card, um relógio em cada relação desse tipo define ou limpa as suas datas. É assim que se modela, por exemplo, a mesma aplicação usada por várias organizações a partir de datas diferentes: uma relação por organização, cada uma com o seu próprio período. Uma relação planeada ou terminada deixa de contar nos relatórios, nos indicadores e nos campos calculados, mas continua listada no card; uma relação planeada continua a cumprir uma relação obrigatória (e, por isso, conta na pontuação de qualidade dos dados), uma terminada só depois de o próprio card ter atingido o seu Fim de vida (ver [Quando uma relação se aplica](../guide/card-details.md#when-a-relation-applies)). O interruptor está em todas as linhas da lista de relações — o separador **Relações** e o separador Relações próprio de um tipo de card — depois dos interruptores Visível e Obrigatório, para que veja que tipos o acompanham e o possa alterar sem abrir a caixa de diálogo. É uma única definição para todo o tipo de relação: as duas linhas de um tipo cujas duas extremidades são o mesmo tipo de card mostram e alteram o mesmo valor. O interruptor só decide se o ciclo de vida pode ser editado no card: as datas que uma relação já tem — de uma importação, da API ou de uma extensão — são mostradas e contadas independentemente dele, e desativá-lo não apaga nenhuma data. Um par de cards tem uma relação por tipo de relação, pelo que cada relação tem um único período. A alteração do interruptor fica registada no registo de segurança e administração.

![Lista de relações com o interruptor Acompanhar o ciclo de vida num tipo de relação](../assets/img/pt/104_admin_relacao_acompanhar_ciclo_vida.png)

Os campos **Rótulo** e **Rótulo Inverso** são escritos no idioma que está a utilizar no momento — a legenda do campo indica qual (por exemplo, *Rótulo (Português)*). Renomear uma relação atualiza esse idioma em todos os locais onde o verbo aparece: a secção **Relações** de um card, as colunas de relação do inventário, os relatórios, os portais e os diagramas. Os restantes idiomas mantêm a sua própria redação até que os traduza.

Use **Gerir traduções** no topo do separador Relações, acima dos seus subseparadores, para traduzir os verbos de todas as relações para cada idioma ativado de uma só vez. Escolha um separador de idioma, escreva a redação ao lado do original em inglês e guarde — o contador em cada separador mostra quantos verbos faltam ainda nesse idioma. O inglês não aparece aqui porque é a redação da própria relação; um verbo não traduzido recorre a ela. A mesma caixa de diálogo inclui uma secção separada, **Tipos de ligação hierárquica**, com o vocabulário de cada tipo de cartão hierárquico, pelo que os verbos e os tipos de ligação são traduzidos numa só passagem.

### Tipos de ligação hierárquica

Para um tipo de card com hierarquia ativada, pode definir **tipos de ligação** — um vocabulário curto que rotula cada ligação pai-filho. Numa árvore de organizações, por exemplo, permite marcar uma subsidiária como *comercial* e outra como de *vendas*, sem inventar um segundo tipo de relacionamento.

1. No separador **Relações**, abra o subseparador **Tipos de ligação hierárquica** — nele consta cada tipo de card com hierarquia ativada. (O primeiro subseparador, **Tipos de relação**, é a lista de relações habitual.) O separador **Relações** de um tipo de card mostra o mesmo numa única linha no topo, limitado a esse tipo.
2. Clique em **Editar tipos de ligação** e adicione uma entrada por rótulo, com chave, nome e cor.
3. Traduza os nomes com o botão **Traduzir**, como qualquer outro rótulo do metamodelo.

Os editores escolhem depois um tipo de ligação na seção **Hierarquia** do card, ou na coluna **Tipo de ligação** do inventário. O rótulo pertence ao card filho, pelo que é limpo automaticamente quando esse card passa para o nível superior.

Remover um tipo de ligação **não** reescreve os cards que já o usam: mantêm o valor armazenado e mostram-no como tipo de ligação desconhecido até alguém o alterar, de modo que uma remoção acidental não perde nada. A caixa de diálogo indica quantos cards são afetados antes de confirmar.

### Atributos de relação

Algumas relações incluem atributos adicionais que define em cada ligação individual em vez de no tipo de relação. Por exemplo, a relação integrada **Organização → Aplicação** («utiliza») tem um atributo **Tipo de utilização** — defina-o como **Proprietário**, **Utilizador** ou **Parte interessada** em cada ligação. Assim, pode modelar uma aplicação *propriedade de* uma organização e *utilizada por* outras através de um único tipo de relação. O valor escolhido aparece como um marcador colorido na secção **Relações** da carta; defina-o ao adicionar a relação ou mais tarde através do ícone de edição na linha da relação.

Também pode criar **vários tipos de relação entre o mesmo par de tipos de carta** — por exemplo, uma organização que *detém* uma aplicação a par de outra que a *utiliza*. Prefira um atributo quando estiver a descrever variantes de uma mesma relação (mantém uma só coluna no inventário e uma só linha num diagrama); crie um segundo tipo de relação quando as relações forem genuinamente diferentes e merecerem verbos, atributos ou filtros próprios. Quando um par tem mais do que um tipo de relação, o inventário mostra uma coluna por tipo de relação, encabeçada pelo seu verbo e pelo tipo de carta relacionado (*possui Aplicação*, *utiliza Aplicação*). Num cartão, cada tipo de relação mantém a sua própria secção: as secções que apontam para o mesmo tipo de cartão são apresentadas juntas, e um cartão que tenha ligado através de mais do que uma delas fica marcado com *Também …* em cada uma das suas secções. Um tipo de relação cujas duas extremidades são o mesmo tipo de cartão — uma organização que *tem como local* outra organização — mostra *ambos* os verbos num cartão, como duas secções, e no inventário como duas colunas e duas linhas de filtro; dê a esse tipo um rótulo inverso, ou ambas as secções se lerão da mesma forma.

Quando um par tem mais do que um tipo de relação, relatórios, portais e questionários podem visar um específico: o relatório de Portefólio oferece um eixo de agrupamento e um filtro por relação, o Mapa de capacidades acrescenta um filtro por relação, os filtros e secções de relação do portal são identificados com o seu verbo, e o filtro **relacionado com** de um questionário ganha um seletor **Através da relação**. Não escolher nada continua a significar «relacionado por qualquer uma delas».

### Gerir valores de relação

Clique no ícone **Gerir valores de relação** (etiqueta) numa linha de relação para editar os valores dos seus atributos de «tipo». Pode:

- **Adicionar os seus próprios valores** a um seletor existente — por exemplo, um novo Tipo de utilização para além de Proprietário / Utilizador / Parte interessada.
- **Adicionar um seletor de tipo totalmente novo** a uma relação que não tenha nenhum, através de **Adicionar tipo** — incluindo em relações integradas.

Os valores integrados (Proprietário, Utilizador, Parte interessada, os valores de direção do fluxo…) estão **bloqueados**: não podem ser renomeados, recoloridos nem eliminados. No entanto, pode **ocultar** um valor integrado para que deixe de aparecer no seletor nas cartas — um valor já definido permanece visível. Os seus próprios valores são totalmente editáveis e removíveis.

## Cálculos

Campos calculados usam fórmulas definidas pelo administrador para computar automaticamente valores quando cards são salvos. Veja [Cálculos](calculations.md) para o guia completo.

## Mapeamento ArchiMate® {: #archimate-mapping }

O Turbo EA pode desenhar diagramas em [notação ArchiMate](../guide/diagrams.md#archimate-notation), e a vista de dependências pode ser mostrada no ecrã em [notação ArchiMate](../guide/reports.md#archimate-notation). O que decide como um card ou uma relação é aí desenhado é o **mapeamento** que mantém no metamodelo: cada tipo de card (e, se quiser, cada subtipo) indica o elemento ArchiMate 4 como o qual é desenhado, e cada tipo de relação indica a relação ArchiMate como a qual é desenhado. Os tipos integrados vêm mapeados; qualquer valor pode ser alterado ou limpo, e os tipos personalizados mapeiam-se da mesma forma. Um tipo deixado sem mapeamento mantém a forma ou a seta padrão do Turbo EA num diagrama ArchiMate.

### Tipos de card e subtipos

O elemento de um tipo de card é definido dentro do próprio tipo de card, em três locais, todos com o mesmo seletor **Elemento ArchiMate**. A lista está agrupada por camada ArchiMate (Motivação, Estratégia, Negócio, Aplicação, Tecnologia, Implementação e migração, Comum) e é pesquisável por nome; junto a cada elemento, um pequeno desenho mostra o seu aspeto num diagrama ArchiMate, na cor da sua camada. Limpe o campo para deixar o tipo sem mapeamento.

**Ao criar o tipo.** A caixa de diálogo **Criar tipo de ficha** aberta por **+ Novo tipo** tem um campo **Elemento ArchiMate** logo abaixo da cor. É opcional: deixe-o vazio e defina-o mais tarde.
**No painel de detalhes do tipo.** Abra um tipo de card: o campo **Elemento ArchiMate** fica em **Propriedades do tipo**, logo abaixo de **Cor** e acima de **Suporta hierarquia (pai / filho)**, e é guardado com o resto do tipo.
**Por subtipo.** Um subtipo pode ser desenhado como um elemento diferente do do seu tipo de card — um componente de TI *Hardware* como Dispositivo, um *SaaS* como Serviço de tecnologia. Quando adiciona um subtipo com **Adicionar subtipo** no painel, um campo **Elemento ArchiMate** sob a chave e a etiqueta permite escolhê-lo logo. Para um subtipo existente, clique no seu chip para abrir a caixa de diálogo **Modelo de subtipo** e escolha-o no campo **Elemento ArchiMate** no topo. Se ficar vazio (o campo indica *Igual ao tipo de card*), o subtipo é desenhado como o elemento do tipo de card.

Se um valor chegou com um espaço de trabalho importado e esta versão do Turbo EA não o conhece, o campo mostra-o em **Não existe nesta versão do ArchiMate**; é tratado como não mapeado até escolher outro elemento.

### Tipos de relação

As caixas de diálogo de criação e edição de um tipo de relação têm uma lista **Relação ArchiMate** (escolha **Não mapeado** para a limpar) e um interruptor **Vai do destino para a origem**.

Uma relação ArchiMate tem a sua própria direção, que nem sempre é aquela em que o verbo da sua relação se lê. O interruptor indica como as duas encaixam: desligado, a relação ArchiMate vai do tipo de card de origem da relação para o seu destino; ligado, vai do destino para a origem. A frase sob o interruptor descreve o resultado por palavras suas, para que o possa verificar antes de guardar.

Por exemplo, a relação integrada **Organização *usa* Aplicação** está mapeada para **Serviço** com o interruptor ligado: em ArchiMate é a aplicação que serve a organização, pelo que a linha é desenhada como *Aplicação serve Organização* — a ponta da seta do Serviço aponta para a Organização. **Aplicação *suporta* Capacidade de negócio**, mapeada para **Realização** com o interruptor desligado, é desenhada como *Aplicação realiza Capacidade de negócio*.

O interruptor só tem significado depois de escolhida uma relação; limpar a relação limpa-o também.

### O mapeamento predefinido

Os tipos de card integrados estão mapeados como se segue. Um subtipo que não conste é desenhado como o elemento do seu tipo de card.

| Tipo de card | Elemento ArchiMate | Subtipos com elemento próprio |
|--------------|--------------------|-------------------------------|
| Objetivo | Objetivo | – |
| Plataforma | Agrupamento | – |
| Iniciativa | Pacote de trabalho | – |
| Organização | Ator de negócio | Região → Localização |
| Capacidade de negócio | Capacidade | – |
| Contexto de negócio | Função de negócio | Processo → Processo de negócio; Cadeia de valor e Jornada do cliente → Cadeia de valor; Produto de negócio → Produto; Capacidade ESG → Capacidade |
| Processo de negócio | Processo de negócio | – |
| Aplicação | Componente de aplicação | – |
| Interface | Interface de aplicação | – |
| Objeto de dados | Objeto de dados | – |
| Componente de TI | Nó | Software → Software de sistema; Hardware → Dispositivo; SaaS, PaaS e Serviço → Serviço de tecnologia; Modelo de IA → Artefacto |
| Categoria técnica | Agrupamento | – |
| Fornecedor | Ator de negócio | – |

Os tipos de relação integrados também estão mapeados — para Realização, Serviço, Acesso, Atribuição, Agregação, Fluxo, Acionamento, Influência ou Associação, cada um com a sua direção definida — tal como os tipos de relação de linhagem (predecessor / sucessor), desenhados como Acionamento do predecessor para o sucessor. Abra qualquer tipo de relação para ver ou alterar o seu mapeamento. As alterações ao mapeamento são registadas no registo de Segurança e administração.

### Cores ArchiMate {: #archimate-colours }

Duas ações no menu **Mais ações** (o botão **⋮** no fim da barra do separador **Tipos de ficha**, depois de **+ Novo tipo**) alteram as cores dos tipos de card num só passo:

- **Aplicar cores ArchiMate** dá a cada tipo de card mapeado para um elemento ArchiMate a cor da camada desse elemento — uma cor para os tipos de negócio, outra para os de aplicação, e assim por diante. Os tipos de card sem elemento mantêm a sua cor. Marque **Variar o tom dos tipos que partilham uma camada** para dar a cada tipo de uma camada o seu próprio tom, mais claro ou mais escuro, da cor da camada, de modo que, por exemplo, Organização e Processo de negócio continuem distinguíveis.
- **Restaurar cores padrão** devolve cada tipo de card integrado à cor com que foi fornecido. Os tipos de card personalizados mantêm a sua cor; se precisar, reponha um à mão no respetivo painel.

Cada ação abre primeiro uma caixa de diálogo que lista cada tipo de card que mudaria, com a cor atual e a nova lado a lado, e não faz nada até clicar em **Aplicar a N tipos** (ou **Restaurar N tipos**). Se todos os tipos já tiverem a cor, a caixa de diálogo indica que não há nada a alterar. Os tipos de card ocultos estão incluídos.

Estas ações alteram as **próprias cores dos tipos de card**, pelo que as novas cores aparecem em todo o lado onde se usa a cor de um tipo — o inventário, os relatórios, a Vista de Dependências em Camadas e os diagramas em notação padrão — para todos os utilizadores. As cores das camadas são tons distintos e mais escuros dos mesmos matizes dos preenchimentos claros que os diagramas ArchiMate usam, para que os ícones e o texto se mantenham legíveis numa página branca; os diagramas desenhados em notação ArchiMate usam sempre os preenchimentos de camada próprios da biblioteca ArchiMate 4 (as cores que a biblioteca ArchiMate 4 do DrawIO dá a cada camada), sejam quais forem as cores dos tipos de card. Cada alteração de cor é registada no registo de Segurança e administração, e um tipo integrado individual continua a poder ser reposto com o botão de repor junto à sua amostra de cor.

ArchiMate® é uma marca registada da The Open Group.

## Tags

Grupos de tags e tags podem ser gerenciados a partir desta aba. Veja [Tags](tags.md) para o guia completo.

## Princípios EA

O separador **Princípios EA** permite definir os princípios de arquitetura que governam o panorama de TI da sua organização. Estes princípios servem como guardrails estratégicos — por exemplo, «Reutilizar antes de comprar antes de construir» ou «Se compramos, compramos SaaS».

Cada princípio tem quatro campos:

| Campo | Descrição |
|-------|-----------|
| **Título** | Um nome conciso para o princípio |
| **Enunciado** | O que o princípio estabelece |
| **Justificação** | Porque é que este princípio é importante |
| **Implicações** | Consequências práticas de seguir o princípio |

Os princípios podem ser **ativados** ou **desativados** individualmente através do interruptor em cada cartão.

Cada princípio tem um **número de referência** (`P-001`, `P-002`, …), atribuído quando é criado e apresentado junto ao título. As referências são numeradas por instância: um princípio trazido através da [transferência do espaço de trabalho](workspace-transfer.md) recebe o próximo número livre no destino.

### Exportar e importar princípios {: #principles-import }

**Exportar** (junto a **Novo princípio**) transfere todos os princípios como um ficheiro `.xlsx` com as colunas `reference_number`, `title`, `description`, `rationale`, `implications`, `is_active` e `sort_order`. A exportação é um ficheiro de importação válido, pelo que pode editar os princípios no Excel e carregá-los de volta.

**Importar** carrega princípios em massa a partir de um ficheiro `.xlsx`. Clique em **Transferir modelo** para obter um livro inicial, preencha um princípio por linha e carregue-o. Cada linha é associada a um princípio existente primeiro pela sua `reference_number` e depois pelo título (sem distinguir maiúsculas de minúsculas):

- Um princípio associado é **atualizado** com os valores que diferem; se nada diferir, a linha é **ignorada**. A pré-visualização lista cada linha atualizada com os campos que altera.
- Qualquer outra linha **cria** um novo princípio com a próxima referência livre. Uma referência que não existe nesta instância não é reutilizada; a pré-visualização avisa sobre isso.
- Uma linha sem referência cujo título corresponde a dois princípios é recusada por ser ambígua: adicione a referência para indicar qual pretende.
- Uma coluna ausente da folha deixa o campo inalterado. Uma célula vazia em `description`, `rationale` ou `implications` limpa esse texto; uma célula vazia em `is_active` ou `sort_order` deixa o valor como está. `title` é a única coluna obrigatória.
- `is_active` aceita `true` / `false` (também `yes` / `no`, `1` / `0`); `sort_order` tem de ser um número inteiro. Os novos princípios sem `sort_order` são adicionados no fim da lista.
- Um título ou uma referência que apareça duas vezes no ficheiro, ou uma mudança de nome para o título de outro princípio, faz essa linha falhar.

Antes de se escrever o que quer que seja, obtém uma pré-visualização de quantas linhas serão criadas, atualizadas, ignoradas e quantas falharão, com cada erro e aviso listado por linha; nada muda até confirmar. A importação requer a permissão `admin.metamodel` e fica registada no [registo de segurança e administração](audit-log.md).

### Importar do Catálogo de princípios

O Turbo EA é fornecido com um **catálogo de referência curado com 10 princípios EA padrão do setor** para que não tenha de começar com uma página em branco. Abra o menu do avatar no canto superior direito e selecione **Catálogos de referência → Catálogo de princípios**. A partir daí pode:

- Pesquisar e explorar os princípios incluídos (título, descrição, justificação, implicações).
- Selecionar várias entradas e clicar em **Importar** — os princípios selecionados aparecem no separador «Princípios EA» como entradas padrão totalmente editáveis.
- Reimportar em segurança: os princípios que já existem (identificados pelo seu ID de catálogo estável) são ignorados, mesmo que os tenha renomeado localmente. O catálogo mostra um distintivo verde «Já importado» para estas entradas.

Use o catálogo como ponto de partida e, em seguida, adapte o título, a declaração, a justificação e as implicações de cada princípio à sua organização.

### Como os princípios influenciam os insights de IA

Quando gera **Insights IA do portfólio** no [Relatório de portfólio](../guide/reports.md#ai-portfolio-insights), todos os princípios ativos são incluídos na análise. A IA avalia os dados do seu portfólio em relação a cada princípio e reporta:

- Se o portfólio **está alinhado** ou **viola** o princípio
- Pontos de dados específicos como evidência
- Ações corretivas recomendadas

Por exemplo, um princípio «Comprar SaaS» faria com que a IA sinalize aplicações alojadas on-premise ou em IaaS e sugira prioridades de migração para a cloud.

## Grafo do Metamodelo

![Grafo do Metamodelo](../assets/img/pt/38_grafo_metamodelo.png)

A aba **Grafo do Metamodelo** mostra um diagrama visual SVG de todos os tipos de card e seus tipos de relacionamento. Esta é uma visualização somente leitura que ajuda você a entender as conexões no seu metamodelo de forma rápida.

## Regulações de Conformidade { #compliance-regulations }

A aba **Regulações de Conformidade** gerencia os frameworks regulatórios contra os quais o [scanner de Conformidade do GRC](../guide/grc.md#compliance) executa. Seis frameworks vêm habilitados por padrão:

| Regulação | Escopo |
|-----------|--------|
| **Lei da IA da UE** | Requisitos para sistemas de IA / ML colocados no mercado da UE |
| **GDPR** | Regulamento Geral de Proteção de Dados da UE |
| **NIS2** | Diretiva 2 da UE sobre segurança de redes e sistemas de informação |
| **DORA** | Regulamento europeu de resiliência operacional digital para entidades financeiras |
| **SOC 2** | Critérios AICPA Service Organization Controls Trust Services |
| **ISO/IEC 27001** | Norma para sistemas de gestão da segurança da informação |

Em cada linha você pode:

- **Habilitar / desabilitar** a regulação com o seletor — frameworks desabilitados são ignorados em cada varredura subsequente e seus achados excluídos dos painéis. Os achados existentes são preservados (não eliminados) caso você reabilite mais tarde.
- **Editar** o título, descrição do escopo e o contexto de prompt fornecido ao LLM.
- **Adicionar uma regulação personalizada** com **+ Nova Regulação** — por exemplo HIPAA, políticas internas ou frameworks setoriais. As regulações personalizadas são de primeira classe: aparecem na aba dedicada, contribuem para a pontuação global de conformidade e suportam as mesmas ações em achados (reconhecer, aceitar, promover para Risco).
- **Excluir** uma regulação personalizada — as regulações integradas não podem ser excluídas, apenas desabilitadas.

O scanner de conformidade e o fluxo de promoção para Risco funcionam **mesmo sem um provedor de IA configurado** — a entrada manual de achados, transições de status e o caminho de promoção para Risco continuam disponíveis. A IA só é necessária quando você efetivamente dispara uma nova varredura.

## Fases do ciclo de vida {: #lifecycle-phases }

A seção **Ciclo de vida** de cada card percorre cinco fases fixas: Planejamento, Entrada, Ativo, Saída e Fim de vida. O que cada fase significa difere entre organizações – por exemplo, se a *Saída* ainda admite novos usuários, ou quando um componente conta como *Fim de vida*. A aba **Fases do ciclo de vida** permite registrar isso uma vez para todo o espaço de trabalho.

A aba mostra um campo de texto por fase e uma linha de abas de idioma (primeiro o inglês, depois cada idioma habilitado). Em um espaço de trabalho novo, os campos vêm preenchidos com uma explicação padrão de cada fase em todos os idiomas, de modo que a ajuda existe desde o início; edite qualquer texto para refletir como a sua organização trabalha. Um idioma deixado vazio mostra o texto em inglês. Deixe uma fase vazia para não mostrar ajuda nela – esvaziar as cinco fases e salvar remove a ajuda por completo. Clique em **Salvar** para aplicar os textos.

Os usuários veem a ajuda de uma fase como um ícone de informação ao lado da fase na linha do tempo do ciclo de vida de cada card, que continua visível enquanto o ciclo de vida é editado. Os textos valem para todos os tipos de card. O salvamento é registrado no **Registo de segurança e administração**.

## Editor de Layout de Card { #card-layout-editor }

Para cada tipo de card, a seção **Layout** no painel do tipo controla como a página de detalhe do card é estruturada:

- **Ordem das seções** — Arraste seções (Descrição, EOL, Ciclo de Vida, Hierarquia, Etiquetas, Relacionamentos e seções personalizadas) para reordená-las
- **Visibilidade** — Oculte seções que não são relevantes para um tipo. A seção **Fim de vida** é a exceção a «exibida, a menos que oculta»: por padrão, ela é exibida apenas em Aplicações e Componentes de TI e fica oculta em todos os outros tipos, inclusive os personalizados, até que você a ative. Seu interruptor também decide se o tipo participa dos relatórios de fim de vida — veja [Fim de vida em outros tipos de card](eol.md#fim-de-vida-em-outros-tipos-de-card)
- **Expansão padrão** — Escolha se cada seção começa expandida ou recolhida
- **Oculto dos filtros** — Numa seção personalizada, e na seção Descrição quando contém campos próprios, este interruptor mantém os campos da seção fora dos blocos de filtros dos relatórios, do quadro PPM e da caixa de diálogo de filtros dos portais web. Não são mostrados por predefinição, mas qualquer pessoa pode adicioná-los com **Adicionar filtro** (ver [Filtrar os cards de um relatório](../guide/reports.md#add-filter)). Use-o em seções com muitos campos pelos quais raramente se filtra, como as que uma extensão fornece. Só altera as linhas de filtro mostradas: os campos continuam a poder colorir e agrupar um relatório
- **Layout de colunas** — Defina 1 ou 2 colunas por seção personalizada
- **Mover campos entre seções** — Usar a ação **mover** de um campo (ao lado dos botões de editar e excluir) para realocá-lo em outra seção, mantendo a sua configuração

## Recursos

O separador **Recursos** faz a gestão das duas listas oferecidas no separador **Recursos** de cada cartão:

- **Tipos de ligação** — a categoria de uma ligação de documento (p. ex. *Documentação*, *Contrato*, *Segurança*). Cada tipo de ligação inclui também um **ícone** apresentado ao lado da ligação.
- **Categorias de ficheiro** — a categoria atribuída a um ficheiro anexado carregado.

Para cada lista pode:

- **Adicionar uma entrada** — com uma chave (um identificador em minúsculas armazenado nos cartões, fixo após a criação), uma etiqueta apresentada e — para os tipos de ligação — um ícone.
- **Editar** a etiqueta, o ícone, a ordem e as traduções por idioma de qualquer entrada, incluindo as integradas. A ordem é também a ordem pela qual os grupos aparecem no separador **Recursos** de um cartão.
- **Ativar / desativar** uma entrada com o interruptor — as entradas desativadas desaparecem do seletor, mas os valores existentes nos cartões são preservados.
- **Eliminar** uma entrada personalizada — as entradas integradas não podem ser eliminadas, apenas desativadas.

Um tipo de ligação **Contrato** integrado vem ativado por predefinição. Ambas as listas são incluídas na **Transferência de área de trabalho**, pelo que as suas personalizações se clonam entre instâncias.
