# Detalhes do Card

Clicar em qualquer card no inventário abre a **visualização de detalhe** onde você pode ver e editar todas as informações sobre o componente.

![Visualização de Detalhe do Card](../assets/img/pt/04_detalhe_ficha.png)

## Cabeçalho do Card { #card-header }

A parte superior do card mostra:

- **Ícone e rótulo do tipo** — Indicador colorido do tipo de card
- **Nome do card** — Editável inline
- **Alias** — O outro nome do card, exibido sob o título quando definido. O lápis de edição do título permite alterar o nome e o alias em conjunto. Os aliases são considerados por todas as caixas de pesquisa, de modo que um card é encontrado pelo nome que a sua organização realmente usa.
- **Subtipo** — Classificação secundária (se aplicável)
- **Chip de origem** — Exibido quando o card não foi criado na interface web: **MCP** para um card criado por um assistente de IA pelo [servidor MCP](../admin/mcp.md), **API** para um script ou integração, **Extensão** para uma extensão instalada, **Sistema** para uma tarefa em segundo plano. Passe o mouse sobre ele para ver quem criou o card e quando — a pessoa continua sendo o criador; o chip indica qual canal ela usou. Cards criados na interface web, e cards criados antes de o Turbo EA registrar o canal, não exibem chip.
- **Badge de status de aprovação** — Rascunho, Aprovado, Quebrado ou Rejeitado
- **Botão de sugestão IA** — Clique para gerar uma descrição com IA (visível quando a IA está habilitada para este tipo de card e o usuário tem permissão de edição)
- **Anel de qualidade dos dados** — Indicador visual da completude das informações (0-100%). Passe o cursor por cima para ver as três coisas que mais aumentariam a pontuação, cada uma com os pontos que acrescentaria (por exemplo *Preencher Criticidade de negócio +12,5%*). Clique nele (ou foque-o e pressione Enter) para abrir o detalhamento completo num painel à direita da página que permanece aberto enquanto edita: cada item ainda por preencher, ordenado pelo quanto acrescenta, e uma lista **Já contabilizado** com o que já está preenchido. Cada item ainda por preencher é um link: ao clicar, abre-se a seção onde ele é preenchido **em modo de edição**, com esse campo em foco (ou a caixa de diálogo **Adicionar relação** para o tipo de relação, o editor de etiquetas ou o formulário de adição da aba **Partes Interessadas**), e o painel continua aberto. Sem o direito de editar essa parte da ficha, o link apenas abre a seção e a página rola até ela. Enquanto um campo obrigatório estiver vazio, a pontuação permanece em 0%; o detalhamento nomeia esses campos e mostra qual seria a pontuação sem eles. O mesmo vale para um atributo integrado — Descrição, Ciclo de vida ou Subtipo — que o seu administrador tornou obrigatório para o tipo de card (ver [Atributos integrados obrigatórios](../admin/metamodel.md#required-built-in-attributes)), e para um papel de parte interessada que o tipo de card exige enquanto ninguém o detiver no card, indicado por exemplo como *Parte interessada: Business Application Owner* (ver [Papéis de partes interessadas obrigatórios](../admin/metamodel.md#required-stakeholder-roles)). Feche o painel com o botão **Fechar** do seu cabeçalho; o navegador lembra se ele está aberto, por isso continua lá na ficha seguinte. Numa janela com menos de 900 px de largura, abre-se em vez disso como uma gaveta, que se fecha quando segue um dos seus links.

![Painel com o detalhamento da qualidade dos dados](../assets/img/pt/63_ficha_qualidade_dados_detalhamento.png)

Quando um administrador ativa o [modo TurboRPG](../admin/settings.md#turborpg-gamified-data-quality) (qualidade dos dados gamificada), cada gravação que aumenta a pontuação é celebrada como um ganho de vida num jogo: um **+X%** luminoso sai da secção que acabou de gravar, voa até à pontuação e atinge-a — o anel pisca e brilha, o seu preenchimento aumenta até à nova pontuação e o número vai subindo. Assim que se desloca para além do cabeçalho, uma fina barra de pontuação fixada sob a barra superior mantém a pontuação à vista e o ganho aterra nela. Clique na pontuação da barra — o chip com o chevron — para abrir o mesmo detalhe do anel. Atingir a faixa verde (80%) e atingir 100% são marcos com uma breve chuva de confete. Limpar ou remover dados reproduz o inverso atenuado: um **−X%** vermelho sai da pontuação de volta para a secção, e a barra esvazia-se e conta em sentido inverso, sem clarão nem confete. Com a redução de movimento ativada no sistema operativo, nada voa; vê, em vez disso, um **+X%** ou **−X%** estático.
- **Menu de ações** — Arquivar, excluir e ações de aprovação. Também inclui uma ação de um clique **Observar este cartão** (quando o tipo de card define um papel de Observador), permitindo que qualquer usuário com permissão de leitura siga o card sem precisar abrir a aba Partes interessadas.

### Logótipo personalizado

Os cartões de um tipo que o permita podem ter o seu próprio **logótipo** em vez
do ícone genérico do tipo — assim, uma Aplicação para SAP, Kafka ou Jira mostra
a marca do próprio produto. Logótipos reconhecíveis tornam um inventário muito
mais rápido de percorrer, sobretudo para quem o consulta sem o manter.

Passe o rato sobre o ícone no canto superior esquerdo do cartão e clique para
**carregar**, **substituir** ou **remover** a imagem. O ícone do tipo não
desaparece: passa a um pequeno emblema no canto do logótipo, pelo que continua
a perceber-se num relance de que tipo de cartão se trata.

- **Formatos aceites** — PNG, JPEG, WebP ou GIF, até 1 MB. O formato SVG não é
  aceite, porque pode conter scripts.
- **Onde aparece** — no cabeçalho do cartão, na coluna **Logótipo** opcional
  do [Inventário](inventory.md) e em qualquer portal web publicado sobre esse
  tipo de cartão.
- **Sem logótipo** — o cartão volta ao ícone do seu tipo, tal como antes.

Os logótipos estão disponíveis nos tipos de cartão que um administrador tenha
ativado; de origem, são Aplicação e Componente de TI. Consulte
[Metamodelo](../admin/metamodel.md).

Clique no logótipo e escolha **Escolher um ícone de marca…** para selecionar de
um conjunto integrado de vários milhares de marcas: procure o produto pelo nome e
selecione-o; não é preciso qualquer ficheiro de imagem. **Carregar** permite usar
o seu próprio ficheiro. Um assistente de IA ligado por [MCP](../admin/mcp.md)
pode definir logótipos da mesma forma em massa e, se um produto não constar do
conjunto, vai buscar a marca por si.

O mesmo menu está disponível na coluna **Logótipo** do
[Inventário](inventory.md) — passe o rato sobre uma célula de logótipo e clique
—, para que se possam colocar marcas num panorama acabado de importar sem abrir
cada cartão. É cartão a cartão de propósito: o logótipo não é oferecido nem ao
preenchimento para baixo nem à edição em massa.

### Fluxo de Aprovação { #approval-workflow }

Os cards podem passar por um ciclo de aprovação:

| Status | Significado |
|--------|-------------|
| **Rascunho** | Estado padrão, ainda não revisado |
| **Aprovado** | Revisado e aceito por uma parte responsável |
| **Quebrado** | Estava aprovado, mas foi editado desde então — precisa de nova revisão |
| **Rejeitado** | Revisado e rejeitado, precisa de correções |

Quando um card aprovado é editado, seu status muda automaticamente para **Quebrado** para indicar que precisa de nova revisão. Arquivar o card pai tem o mesmo efeito sobre os cards filhos aprovados que são deslocados na hierarquia. Todas as pessoas com um papel de parte interessada no card são notificadas — exceto quem fez a alteração — e a mudança fica registada na aba **Histórico** do card. Uma ação que quebra vários cards, como uma edição em massa, envia a cada pessoa um único resumo em vez de uma notificação por card.

#### O que pode bloquear a aprovação { #what-can-block-approval }

Um card só pode ser aprovado quando está suficientemente completo para o seu tipo de card:

- As **relações obrigatórias** e os **grupos de tags obrigatórios** têm de estar sempre presentes. Uma relação planeada cumpre uma relação obrigatória; uma terminada só num card que tenha ele próprio atingido o seu Fim de Vida (ver [Quando uma relação se aplica](#when-a-relation-applies)).
- Quando o seu administrador as ativou para o tipo de card (ver [Requisitos de aprovação](../admin/metamodel.md#approval-requirements)), todos os **campos obrigatórios** têm de estar preenchidos e a **pontuação de qualidade dos dados** tem de atingir uma percentagem mínima. Um atributo integrado que o tipo de card torna obrigatório — Descrição, Ciclo de vida ou Subtipo (ver [Atributos integrados obrigatórios](../admin/metamodel.md#required-built-in-attributes)) — conta como campo obrigatório, e cada papel de parte interessada que o tipo de card exige tem de ser detido por alguém (ver [Papéis de partes interessadas obrigatórios](../admin/metamodel.md#required-stakeholder-roles)).

Quando falta algo, a ação **Aprovar** no menu do status de aprovação fica desativada e o menu lista o que falta: uma relação, um grupo de tags, um campo obrigatório ou atributo integrado, um papel de parte interessada obrigatório, ou quanto a pontuação está abaixo do mínimo. Cada entrada leva-o ao sítio onde se preenche — o campo em modo de edição, a seção Descrição ou Ciclo de vida, a aba **Partes Interessadas**, a caixa de diálogo **Adicionar relação**, o editor de tags ou o detalhe da qualidade dos dados. Um subtipo em falta escolhe-se no chip de subtipo no cabeçalho do card. Quando tudo estiver preenchido, **Aprovar** volta a estar disponível. **Rejeitar** e **Redefinir para rascunho** nunca são bloqueados.

Quando o tipo de card tem uma pontuação mínima e o card está abaixo dela, o [detalhe da qualidade dos dados](#card-header) mostra uma linha adicional que indica o que a aprovação exige e quantos pontos ainda faltam (por exemplo *A aprovação exige 70% (faltam 12 pontos)*).

Estes requisitos só são verificados no momento da aprovação. Um card aprovado continua aprovado se a sua pontuação descer mais tarde ou se o seu administrador tornar os requisitos mais exigentes. Editar um card aprovado continua a mudá-lo para **Quebrado**, como descrito acima, e ele tem então de cumprir os requisitos para voltar a ser aprovado.

## Aba de Detalhe (Principal)

A aba de detalhe é organizada em **seções** que podem ser reordenadas e configuradas por um administrador por tipo de card (veja [Editor de Layout de Card](../admin/metamodel.md#card-layout-editor)).

Um card aberto mantém-se atualizado sozinho: quando outro utilizador, uma integração ou uma automatização o altera, a página mostra os novos valores num instante, sem atualizar. Isto abrange os campos do próprio card (incluindo as datas derivadas das suas relações) e as secções **Relações**, **Hierarquia** e **Linhagem**. Uma secção que está a editar fica intocada até gravar ou cancelar, e depois atualiza-se. Os separadores — Histórico, Partes interessadas, Comentários e os restantes — mostram o que lá estava quando os abriu; volte ao separador ou atualize a página para ver as alterações posteriores. Quando uma alteração destas muda aquilo que está a ver, uma breve mensagem no fundo da página indica o que mudou e, quando consegue determiná-lo, quem o alterou — por exemplo, *Jane Doe atualizou Ciclo de vida e Custos e propriedade*, *Ciclo de vida foi atualizado* ou *As relações desta ficha foram atualizadas* — e o seu botão **Mostrar** abre a secção alterada e desloca-se até ela. Quando a página se pôs a par de várias alterações de uma só vez (depois de terminar a edição de uma secção, de voltar ao separador do navegador ou de se religar), não nomeia ninguém. As suas próprias alterações nunca a fazem surgir.

### Seção de Descrição

- **Descrição** — Descrição em texto rico do componente. Suporta o recurso de sugestão de IA para geração automática
- **Campos adicionais de descrição** — Um administrador pode atribuir qualquer campo próprio de um tipo de card à seção de descrição, que pode assim conter campos além da própria descrição
- **Links** — Um endereço web (`http://` ou `https://`) digitado na descrição, em qualquer campo de texto, em um comentário ou em uma tarefa torna-se um link que abre em uma nova aba

### Seção de Ciclo de Vida {: #lifecycle-section }

O modelo de ciclo de vida acompanha um componente através de cinco fases:

| Fase | Descrição |
|------|-----------|
| **Planejamento** | Em consideração, ainda não iniciado |
| **Implantação** | Sendo implementado ou implantado |
| **Ativo** | Atualmente operacional |
| **Desativação** | Sendo descomissionado |
| **Fim de Vida** | Não mais em uso ou com suporte |

Cada fase tem um **seletor de data** para que você possa registrar quando o componente entrou ou entrará nessa fase. Uma barra de linha do tempo visual mostra a posição do componente em seu ciclo de vida.

Se uma fase tiver uma data posterior à de uma fase que deveria vir depois dela — por exemplo, **Desativação** após **Fim de Vida** —, um ícone de aviso aparece ao lado dessa data, e o mesmo aviso é exibido abaixo do campo durante a edição. É apenas uma indicação: as datas ainda podem ser salvas como foram inseridas.

Um ícone de informação ao lado de cada fase na linha do tempo explica o que a fase significa – passe o cursor sobre ele para ler a definição. Mostra uma explicação padrão, a menos que o seu administrador a tenha alterado para descrever como a sua organização usa a fase, ou a tenha removido. A linha do tempo, com os seus ícones, continua visível enquanto você edita as datas. Os textos são definidos em **Admin → Metamodelo → Fases do ciclo de vida** (veja [Fases do ciclo de vida](../admin/metamodel.md#lifecycle-phases)).

**Datas definidas automaticamente** — Uma extensão instalada pode manter por si só atualizadas algumas datas do ciclo de vida de um card, por exemplo a partir das datas das relações do card. Uma fase assim tem uma etiqueta **Automático** na linha do tempo; passe o rato por cima para ver que extensão a define. Enquanto edita a secção, o campo de data dessa fase fica esbatido e só as outras fases podem ser alteradas. Os seus seletores de data são mantidos em ordem com as datas automáticas (uma indicação sob o campo di-lo) e, ao guardar, o Turbo EA pode deslocar uma data que escreveu para que fique em ordem com uma automática. Quando todas as fases são definidas automaticamente, a secção não tem botão de edição. Estas mesmas datas também não podem ser alteradas a partir de uma importação de folha de cálculo, da API REST ou de um assistente de IA: uma importação deixa-as como estão e indica quantas ignorou, os restantes são recusados com uma mensagem que indica a extensão. O bloqueio dura apenas enquanto a extensão estiver ativada e licenciada — ver [Datas do ciclo de vida definidas por uma extensão](../admin/extensions.md#lifecycle-dates-set-by-an-extension).

**Ciclos de vida das relações** — Quando algumas relações do card têm datas próprias (ver [Quando uma relação se aplica](#when-a-relation-applies)), a secção de ciclo de vida termina com um bloco **Ciclos de vida das relações**. Coloca-as num único eixo temporal com o próprio card: a linha de cima, **Esta ficha**, desenha as fases do próprio card, e por baixo cada relação é uma fina barra de fases própria, agrupada sob o seu verbo tal como se lê a partir deste card (por exemplo, *é usada por*). Uma linha tracejada **Hoje** atravessa todas as linhas, para que se veja de relance que relações estão planeadas, quais estão em vigor e quais terminaram — e se as relações do card se alinham com as suas próprias fases. O cabeçalho conta as relações em vigor, planeadas e terminadas. Cada linha nomeia o outro card (clique para o abrir) com o mesmo chip que a secção Relações mostra, e um ícone de aviso quando a relação continua em vigor depois do **Fim de vida** deste card. Onde pode gerir relações e o tipo de relação acompanha o ciclo de vida, o relógio junto a uma linha edita as suas datas; uma alteração feita aqui ou na secção Relações aparece logo nos dois sítios. As relações terminadas ficam escondidas atrás de **Mostrar terminadas**, e uma lista longa mostra as primeiras oito linhas com **Mostrar todas**. Um card sem relações com datas não mostra este bloco. O bloco aparece também no painel lateral do card.

![Ciclos de vida das relações na secção de ciclo de vida de um card](../assets/img/pt/106_ficha_ciclos_vida_relacoes.png)

### Seções de Atributos Personalizados

Dependendo do tipo de card, você verá seções adicionais com **campos personalizados** configurados no metamodelo. Os tipos de campo incluem:

- **Texto** — Entrada de texto livre
- **Texto multilinha** — Entrada de texto livre que preserva quebras de linha, exibida como uma área de texto que cresce automaticamente
- **Número** — Valor numérico
- **Custo** — Valor numérico exibido com a moeda configurada na plataforma. Os campos de custo são exibidos para usuários cujo papel possui a permissão `costs.view` (listada em **Costs** no editor de papéis) e para as partes interessadas de um cartão quando o seu [papel de parte interessada](../admin/metamodel.md) o permite. Todos os demais veem *Restrito* no lugar e não podem alterar o valor. Observar um cartão não mostra os seus custos
- **Booleano** — Escolha numa lista Sim / Não, com **Nenhum** para o limpar; exibido como etiqueta verde *Sim* ou azul *Não*, — quando não definido
- **Data** — Seletor de data
- **URL** — Link clicável (validado para http/https/mailto)
- **Seleção única** — Menu suspenso com opções predefinidas
- **Seleção múltipla** — Multi-seleção com exibição de chips

Onde o seu administrador escreveu um **texto de ajuda** para um campo, um ícone de informação aparece ao lado do seu rótulo: passe o cursor sobre ele (ou chegue até ele com a tecla Tab) para ler o que o campo significa. Enquanto você edita a seção, o mesmo ícone fica ao lado do campo. No Inventário, passar o cursor sobre o cabeçalho da coluna do campo também o mostra.

Campos marcados como **calculados** mostram um badge e não podem ser editados manualmente — seus valores são computados por [fórmulas definidas pelo administrador](../admin/calculations.md).

### Seção de Hierarquia

Para tipos de card que suportam hierarquia (ex.: Organização, Capacidade de Negócio, Aplicação):

- **Pai** — O card pai na hierarquia (clique para navegar)
- **Filhos** — Lista de cards filhos (clique em qualquer um para navegar)
- **Abrir em nova aba** — O pai, os filhos e o breadcrumb são links: clique com o botão do meio ou com Ctrl/Cmd (ou clique direito → *Abrir em nova aba*) para abrir esse card em uma nova aba do navegador sem sair deste
- **Agrupar por subtipo** — Quando um card tem muitos filhos de subtipos diferentes (por exemplo unidades de negócio, regiões e equipas sob uma mesma empresa), estes são agrupados automaticamente em secções recolhíveis por subtipo, cada uma com a sua contagem, com uma secção final **Sem subtipo** para os filhos não classificados. O botão agrupar/lista junto à contagem de **filhos** alterna entre a vista agrupada e a lista simples.
- **Breadcrumb de hierarquia** — Mostra o caminho completo da raiz até o card atual
- **Tipo de ligação** — Quando um administrador configurou tipos de ligação para este tipo de card, cada ligação pai-filho pode ser rotulada — por exemplo, uma subsidiária *comercial* e outra de *vendas*. O rótulo pertence ao card filho: o card pai mostra-o ao lado de cada filho, e o card filho ao lado do seu pai. Remover um card ou movê-lo para o nível superior limpa o seu rótulo, e a alteração fica registada na aba **Histórico**.

### Seção de Relacionamentos

Mostra todas as conexões com outros cards, agrupadas por tipo de relacionamento. Para cada relacionamento:

- **Nome do card relacionado** — Clique para navegar até o card relacionado. Clique com o botão do meio ou com Ctrl/Cmd (ou clique direito → *Abrir em nova aba*) para abri-lo em uma nova aba do navegador — o mesmo vale para a lista **+N em subelementos**, para as listas de linhagem e para o hover card de uma parte interessada
- **Tipo de relacionamento** — A natureza da conexão (ex.: "utiliza", "roda em", "depende de")
- **Adicionar relacionamento** — Clique em **+** para abrir a caixa desse relacionamento. Ela lista os cartões correspondentes enquanto você digita (as melhores correspondências primeiro, e mais são carregados ao rolar) e oculta os já ligados, com uma legenda indicando quantos são. Clicar num cartão liga-o de imediato e ele aparece como etiqueta no topo — clique no **×** de uma etiqueta para desfazer essa adição. A caixa permanece aberta para adicionar quantos quiser e no telemóvel abre em ecrã inteiro. Os relacionamentos sem secção própria são alcançados pelo botão **Adicionar relacionamento** no fim da secção. Quando o tipo ligado é hierárquico (capacidade de negócio, organização e afins), a caixa mostra-o como uma árvore indentada em vez de uma lista alfabética, para que possa escolher uma subcapacidade pelo seu ramo. A pesquisa mantém visíveis os pais de cada correspondência como contexto, e os cartões que não pode escolher (já ligados, acabados de adicionar ou o próprio cartão) permanecem no lugar a cinzento, para que os níveis à volta continuem a fazer sentido. Quando o tipo de relação acompanha o ciclo de vida, um bloco recolhido **Datas da relação** na caixa de diálogo permite datar as relações que adiciona: as datas aplicam-se a cada card que adicionar a partir daí, e alterá-las atualiza as relações já adicionadas nessa abertura (datas vazias significam sempre em vigor).
- **Ordenação** — Os cartões relacionados são listados em ordem alfabética por nome
- **Remover relacionamento** — Clique no ícone de exclusão para remover um relacionamento
- **Agrupar por subtipo** — Quando uma seção de relacionamentos tem muitos cards relacionados, eles são agrupados automaticamente em grupos de subtipo recolhíveis (cada um com uma contagem), com um grupo final **Sem subtipo** para os cards não classificados. Use o botão de alternância no cabeçalho da seção para alternar entre a visualização agrupada e a lista simples.
- **Cards ligados a subelementos** — Quando um card tem subelementos, cada grupo de relacionamentos exibe um chip **+N em subelementos** que conta os cards ligados mais abaixo na hierarquia — por exemplo, as aplicações associadas às subcapacidades de uma capacidade. Ao clicar, abre-se uma lista somente leitura em que cada linha indica o subelemento que detém a ligação (um card alcançado por vários subelementos aparece uma única vez, com todos listados). A contagem inclui apenas cards que ainda não constam do grupo acima. Para alterar uma ligação, abra o subelemento que a detém. A lista está organizada em secções de subtipo recolhíveis, pelo que o subtipo é indicado uma vez por secção em vez de em cada linha. Dentro de uma secção surgem primeiro os cards cuja fase do ciclo de vida exige atenção (fim de vida, depois descontinuação), e a fase de cada card é apresentada como um ponto colorido junto ao nome — passe o rato por cima para ver o nome da fase.

![Grupos de relacionamentos com o chip de subelementos](../assets/img/pt/59_ficha_subelementos_chip.png)

![Cards ligados através de subelementos, agrupados por subtipo](../assets/img/pt/60_ficha_subelementos_relacoes.png)

#### Quando uma relação se aplica {: #when-a-relation-applies }

Uma relação pode ter o seu próprio **ciclo de vida** — as mesmas cinco fases de um card (Planejamento, Implantação, Ativo, Desativação, Fim de Vida). Serve para factos que só valem durante um período: uma aplicação global usada por várias organizações, cada uma a partir de uma data diferente, ou uma organização que deixa de usar uma aplicação para o ano enquanto outras continuam. Uma relação sem datas está simplesmente em vigor, como toda a relação estava até agora.

- **Definir as datas** — quando um administrador ativou **Acompanhar o ciclo de vida** para o tipo de relação (ver [Tipos de relação](../admin/metamodel.md#relation-types)), cada linha de relação tem um ícone de **relógio** junto ao botão de remover, para quem puder gerir relações. O ícone fica a cinzento com contorno tracejado enquanto a relação não tem datas. Clique nele para abrir um campo de data por fase; guarde para aplicar, ou use **Limpar datas** para que a relação volte a estar sempre em vigor. Também pode datar as relações ao adicioná-las (o bloco **Datas da relação** da caixa de diálogo de adicionar) e a partir do popover da célula de relação do inventário, que traz o mesmo relógio em cada relação. Os campos avisam — sem impedir a gravação — quando uma fase tem data posterior à de uma que deveria vir depois, tal como no ciclo de vida do card.
- **Planeada** — uma relação cuja data **Ativo** ainda está por chegar (ou que tem data de Planejamento ou Implantação mas ainda não de Ativo) não começou. A sua linha permanece na lista com um chip como *Planeada · a partir de 1 mar 2027*.
- **Até** — uma relação em vigor cuja data de **Fim de Vida** ainda está por chegar mostra *Até …* com essa data.
- **Terminada** — quando chega a data de **Fim de Vida**, a relação terminou. As relações terminadas continuam registadas mas ficam recolhidas: cada grupo oferece **Mostrar terminadas (N)** para as listar, com um chip *Terminada em …*.

Os relatórios, o indicador de órfão, os painéis, os campos calculados e a contagem junto ao título da secção só contam as relações **em vigor hoje**. Uma relação obrigatória é a exceção: é cumprida por uma relação em vigor **ou planeada**, pelo que uma relação planeada não bloqueia a aprovação e conta na pontuação de qualidade dos dados para essa relação obrigatória. Num card que tenha ele próprio atingido o seu Fim de Vida, uma relação terminada também cumpre a relação obrigatória: o seu histórico é o registo completo. Num card ainda em uso, uma relação obrigatória cujas relações terminaram todas é assinalada como em falta — o grupo di-lo. Nada é recalculado à mão: quando chega a data de início ou de fim de uma relação, os cards nas duas pontas são atualizados durante a noite, tal como um card cuja própria data de Fim de Vida chega.

As datas de uma relação são mostradas seja qual for a origem — importação LeanIX, transferência de espaço de trabalho, API, assistente de IA ou extensão — mesmo que o tipo de relação não ofereça o relógio. Um par de cards tem uma relação por tipo de relação, pelo que uma relação tem um único período: uma organização que deixa de usar uma aplicação e a volta a adotar mais tarde não pode ser representada como dois períodos na mesma relação. As alterações às datas de uma relação aparecem no separador **Histórico** de ambos os cards, sob a relação a que pertencem. Para ver as relações com datas de um card num eixo temporal, abra a sua secção **Ciclo de vida** (ver [Seção de Ciclo de Vida](#lifecycle-section)) ou o [Relatório de Ciclo de Vida](reports.md#lifecycle-report), que lista sob cada card as suas relações com datas.

### Seção de Dependências

Uma [Layered Dependency View](reports.md) do card e de tudo o que está a um salto de distância, agrupado nas quatro camadas de arquitetura. Shift-clique em um card para recentralizar a vista e percorrer o panorama sem sair da página.

O ícone **abrir em nova aba** na barra de ferramentas abre o [relatório de dependências](reports.md) completo em uma nova aba, centralizado no card em que a vista estiver centralizada naquele momento — ou seja, o card para o qual você navegou, não necessariamente o de partida. Útil quando você precisa do que o relatório acrescenta em torno da mesma imagem: viagem no tempo, as marcas de transição, a vista de tabela e salvar a vista como relatório.

### Seção de Tags

Aplique tags dos [grupos de tags](../admin/tags.md) configurados. Dependendo do modo do grupo, você pode selecionar uma tag (seleção única) ou múltiplas tags (seleção múltipla).

### Aba de Recursos {: #resources-tab }

A aba de **Recursos** consolida todos os materiais de apoio de um card:

- **Anexos de Arquivos** — Carregue e gerencie arquivos (documentos, folhas de cálculo, apresentações, ficheiros OpenDocument e Office antigos, imagens, arquivos, mensagens do Outlook e e-mail, CSV, Markdown, JSON e XML — até 20 MB). Ao carregar, selecione uma **categoria de documento** entre: Arquitetura, Segurança, Conformidade, Operações, Notas de Reunião, Design ou Outro. Os arquivos são agrupados por categoria. Use o ícone de substituição ao lado de um arquivo para carregar uma nova versão no seu lugar — a entrada passa a ser datada e atribuída como um novo envio, e a versão anterior permanece apenas na aba Histórico do card — e o ícone de lápis para renomeá-lo ou alterar a sua categoria; a extensão deve permanecer a mesma.
- **Links de Documentos** — Referências de documentos baseadas em URL. Ao adicionar um link, selecione um **tipo de link** entre: Documentação, Segurança, Conformidade, Arquitetura, Operações, Suporte ou Outro. Os links são agrupados por tipo de link, e o ícone muda de acordo com o tipo selecionado. Use o ícone de lápis ao lado de um link para alterar o seu nome, URL ou tipo de link; a URL deve começar por `http://`, `https://` ou `mailto:`, e cada alteração fica registada na aba Histórico do card.
- **Diagramas** — Vincule [diagramas](diagrams.pt.md) existentes a este card. Os diagramas vinculados são exibidos como pré-visualizações em miniatura que você pode clicar para abrir no editor de diagramas. Use o botão **Vincular Diagrama** para pesquisar e anexar um diagrama existente, ou clique no ícone de desvincular para remover a associação.

#### Agrupamento e ordenação {: #resource-order }

Os anexos de arquivos e os links de documentos são listados sob um título para cada categoria ou tipo de link, com o número de entradas ao lado. Os grupos seguem a ordem que um administrador define na [configuração do metamodelo](../admin/metamodel.md); as entradas sem categoria ou tipo vêm por último. Quando nenhuma entrada de uma seção tem categoria ou tipo, a seção é uma lista simples sem títulos.

Com duas ou mais entradas em uma seção, o menu **Ordenar** acima da lista ordena as entradas dentro de cada grupo por **Nome**, **Mais recentes primeiro** ou **Mais antigos primeiro**. Cada seção tem a sua própria configuração, e o seu navegador a memoriza para todos os cards. Os links começam ordenados por nome; os arquivos, com os mais recentes primeiro.

Abaixo do nome, cada link mostra o site para o qual aponta, a data em que foi adicionado e quem o adicionou. Cada arquivo mostra o seu tamanho, a data em que foi carregado e quem o carregou.

#### Pré-visualizar ficheiros {: #file-preview }

Clique no nome de um ficheiro, ou no ícone de olho junto a ele, para o ver sem o transferir. A pré-visualização abre-se numa caixa de diálogo com um botão **Transferir**:

- **Imagens** — PNG, JPEG, GIF, WebP e SVG.
- **PDF** — todas as páginas numa só vista com deslocação, com ampliar, reduzir e **Ajustar à largura**. Os PDF protegidos por palavra-passe não podem ser pré-visualizados.
- **Texto** — TXT, Markdown, JSON e XML, apresentados tal como estão escritos (o Markdown não é interpretado; o JSON é novamente indentado). De um ficheiro longo só é apresentado o primeiro megabyte.
- **Folhas de cálculo** — CSV, XLSX, XLS e ODS como uma grelha só de leitura, um separador por folha, limitada às primeiras 1000 linhas e 100 colunas de cada folha.

Qualquer outro formato — Word, PowerPoint, texto OpenDocument, arquivos comprimidos, mensagens de correio eletrónico — não tem ícone de olho, e clicar no seu nome transfere-o. Uma pré-visualização requer a mesma permissão que uma transferência, e o ficheiro nunca sai do Turbo EA: é desenhado no seu navegador.

### Seção EOL

Exibida por padrão em Aplicações e Componentes de TI, e em qualquer outro tipo de card cujo administrador a tenha [ativado](../admin/eol.md#fim-de-vida-em-outros-tipos-de-card). Se o card estiver vinculado a um produto do [endoflife.date](https://endoflife.date/) (via [Administração de EOL](../admin/eol.md)):

- **Nome do produto e versão** — um produto personalizado é designado pelo seu título e marcado como **Personalizado**
- **Status de suporte** — Com código de cores, com a mesma regra do relatório de EOL: Suportado, Aproximando-se do EOL (a menos de seis meses da data de EOL ou depois de terminado o suporte ativo), Fim de Vida
- **Datas importantes** — Data de lançamento, fim do suporte ativo, data de EOL, a última versão e a sua data de lançamento
- **Notas de lançamento** — uma ligação para a página do produto no endoflife.date, ou a **Página do fornecedor** de um produto personalizado

**Vincular**, **Alterar** e **Desvincular** só aparecem se puder editar a ficha. Os utilizadores com a permissão **Gerir EOL** podem definir um [produto EOL personalizado](../admin/eol.md) diretamente a partir desta secção, através da ligação **Defini-lo como produto personalizado…** sob a pesquisa de produto: o formulário abre com o nome da ficha (ou o que escreveu) como nome do produto, e a ficha fica vinculada ao novo produto ao guardar. Dispõem também de um atalho para **Gerir produtos personalizados** nas definições e podem adicionar um ciclo de lançamento em falta a partir da lista de ciclos. Os restantes utilizadores veem uma sugestão para pedir a um gestor de EOL quando o endoflife.date não tem correspondência. Os produtos personalizados comportam-se como os produtos do endoflife.date em todos os outros locais.

## Aba de Comentários

![Seção de Comentários do Card](../assets/img/pt/05_ficha_comentarios.png)

- **Adicionar comentários** — Deixe notas, perguntas ou decisões sobre o componente
- **Timestamps** — Veja quando cada comentário foi postado e por quem. Um comentário publicado por um assistente de IA pelo servidor MCP traz um chip **MCP** ao lado do autor
- **Links** — Um endereço web em um comentário é clicável e abre em uma nova aba
- **Excluir comentários** — Um comentário pode ser excluído pelo seu autor e por qualquer pessoa autorizada a gerenciar comentários, seja pelo seu papel ou por um papel de stakeholder que conceda isso no card. O botão **Excluir** fica à direita do comentário e pede confirmação antes de remover qualquer coisa. Excluir um comentário também exclui as respostas abaixo dele, independentemente de quem as escreveu, e a confirmação informa quantas são. A exclusão é permanente: o comentário, as suas respostas e as notificações no aplicativo que os citavam desaparecem (os e-mails já enviados não podem ser recolhidos), e o **Histórico** do card registra apenas que um comentário foi excluído, não o que ele dizia

## Aba de Tarefas

![Tarefas Associadas a um Card](../assets/img/pt/06_ficha_tarefas.png)

- **Criar tarefas** — Adicione tarefas vinculadas a este card específico
- **Atribuir** — Defina uma pessoa responsável para cada tarefa
- **Data de vencimento** — Defina prazos
- **Status** — Alterne entre Aberto e Concluído
- **Recorrente** — Ative **Repetir** para que uma tarefa se repita conforme um cronograma (a cada N dias, semanas, meses ou anos); ao concluí-la, a próxima ocorrência é criada automaticamente

## Aba de Partes Interessadas

![Partes Interessadas do Card](../assets/img/pt/07_ficha_partes_interessadas.png)

Partes interessadas são pessoas com um **papel** específico neste card. Os papéis disponíveis dependem do tipo de card (configurado no [metamodelo](../admin/metamodel.md)). Papéis comuns incluem:

- **Proprietário da Aplicação** — Responsável por decisões de negócio
- **Proprietário Técnico** — Responsável por decisões técnicas
- **Papéis personalizados** — Papéis adicionais conforme definido pelo seu administrador

Atribuições de partes interessadas afetam **permissões**: as permissões efetivas de um usuário em um card são a combinação do seu papel em nível de aplicação e quaisquer papéis de parte interessada que ele possua naquele card.

Quando um papel tem uma **cor** definida no metamodelo, o seu grupo é marcado com ela, permitindo distinguir um proprietário de um observador num relance.

Os papéis aparecem pela ordem que o seu administrador definiu para o tipo de cartão. Os papéis que não tornam ninguém responsável pelo cartão, como **Observador**, vêm em último lugar em **A seguir este cartão**: as pessoas aí listadas seguem o cartão e são mantidas informadas, mas não contam como responsáveis por ele nem para a sua qualidade dos dados.

Um papel que o tipo de cartão exige é marcado com um asterisco vermelho, tal como um campo obrigatório. Enquanto ninguém o detiver, um chip **Obrigatório** aparece ao lado de *Nenhum … atribuído*: o aviso do cartão indica o papel, a sua pontuação de qualidade dos dados fica em 0% e pode não ser possível aprová-lo até alguém ser atribuído (ver [Papéis de partes interessadas obrigatórios](../admin/metamodel.md#required-stakeholder-roles)).

Onde um papel tem uma **descrição**, um ícone de informação aparece ao lado do seu nome: passe o cursor sobre ele para ler o que o papel significa. A descrição também aparece sob o nome do papel no seletor de papéis ao adicionar uma parte interessada.

### Pesquisar e convidar

Escolha uma parte interessada via o **autocompletar pesquisável** — comece a digitar e o menu suspenso filtra tanto por nome quanto por e-mail (o e-mail aparece como linha secundária, para que dois usuários com o mesmo nome possam ser distinguidos num relance).

Se o e-mail que você digita não corresponder a um usuário existente, uma opção **«Convidar «email» como novo usuário»** aparece no final do menu suspenso. Selecioná-la expande um mini-formulário inline dentro do próprio seletor — edite opcionalmente o nome exibido e envie. O novo usuário recebe o **papel padrão** definido em [Usuários e Papéis](../admin/users.md#roles). O novo usuário é convidado via o e-mail de convite padrão **e** atribuído ao papel de parte interessada escolhido no card numa única ação, assim você nunca precisa deixar o card para integrar um colaborador.

O caminho de convite requer a permissão **`users.invite`**, uma forma delegada de `admin.users` que administradores podem conceder a membros confiáveis. Uma proteção contra escalada de privilégios impede que não-admins convidem usuários para qualquer outro papel: sem `admin.users`, um usuário convidado só pode receber o papel padrão, Membro ou Visualizador.

## Aba de Histórico

![Histórico de Alterações do Card](../assets/img/pt/08_ficha_historico.png)

Uma alteração que não veio da interface web traz um chip ao lado do nome da pessoa: **MCP** quando um assistente de IA a fez pelo [servidor MCP](../admin/mcp.md) em nome dessa pessoa, ou **API**, **Extensão** ou **Sistema** nos demais casos.

Uma alteração feita por uma extensão quando alguém a usou — por exemplo, ao clicar num botão de uma página da extensão — pode ser registada em nome dessa pessoa, com o chip **Extensão** ao lado. As alterações que uma extensão faz por si própria, como uma sincronização agendada, mostram **Sistema** como autor.

Mostra a **trilha de auditoria completa** das alterações feitas no card: **quem** fez a alteração, **quando** foi feita e **o que** foi modificado (valor anterior vs. novo valor). Isso permite total rastreabilidade de todas as modificações ao longo do tempo.

Tudo o que move a data **Modificado** do card aparece aqui: uma edição manual, uma importação de planilha, uma migração de plataforma ou sincronização com o ServiceNow, uma alteração de etiqueta, uma edição em massa, ou uma movimentação hierárquica que arrastou este card. A manutenção do sistema não altera nenhum dos dois: recalcular as pontuações de qualidade dos dados, reexecutar os campos calculados e preencher níveis hierárquicos ou identificadores de card deixam o histórico e a data **Modificado** intactos.

## Aba de ADR

Cada card possui uma aba **ADR** que lista as [decisões de arquitetura](delivery.md) vinculadas a ele — a revisão atual de cada decisão, mais qualquer revisão em redação — exibindo a referência, o título, a vigência (ou o status, enquanto ainda não está assinada), todos os cards vinculados e a data da última modificação. Clique em uma linha para abrir a decisão; as revisões anteriores são acessíveis a partir dela.

Se você tiver permissão para gerenciar vínculos de ADR, a aba também oferece **Vincular ADR** para anexar uma decisão existente e **Criar ADR** para criar uma nova já vinculada a este card, além de uma ação de desvinculação em cada linha. Em cards sem decisões vinculadas a aba fica oculta, a menos que você tenha essa permissão, de modo que usuários somente leitura nunca veem uma aba vazia.

Abaixo da lista, **Mencionado em** lista as decisões e os Statements of Architecture Work cujo texto menciona este card, e aqueles cuja discussão o menciona (assinalados *na discussão*), com a referência ou revisão de cada documento e a sua vigência ou status. Uma menção não vincula o card à decisão; apenas aparece aqui. A lista mostra apenas os documentos que você pode abrir e não aparece quando não há nenhum. Ver [Menções](grc.md#decision-mentions).

## Aba de Riscos (GRC habilitado, quando presente)

Quando o [módulo GRC](grc.md) está habilitado **e** o card tem pelo menos um risco vinculado, aparece uma aba **Riscos** que lista cada risco vinculado ao card com um caminho de um clique de volta ao [Registro de Riscos](risks.md). A aba é auto-ocultada quando não há risco vinculado, de modo que cards sem atividade GRC não carregam uma aba vazia.

## Aba de Conformidade (GRC habilitado, quando presente)

Quando o [módulo GRC](grc.md) está habilitado **e** o card tem pelo menos uma descoberta de conformidade vinculada, aparece uma aba **Conformidade** que lista cada descoberta atualmente vinculada ao card. As mesmas ações Reconhecer / Aceitar / **Criar risco** / **Abrir risco** que na [grade de Conformidade GRC](compliance.md) estão disponíveis, de modo que o proprietário do card possa triar suas próprias descobertas sem deixar o card. Auto-ocultada quando não há descoberta vinculada.

## Aba de Fluxo de Processo (apenas cards de Processo de Negócio)

Para cards de **Processo de Negócio**, uma aba adicional de **Fluxo de Processo** aparece com um visualizador/editor de diagrama BPMN integrado. Veja [BPM](bpm.md) para detalhes sobre gerenciamento de fluxos de processo.

## Aba PPM (apenas cards de Iniciativa)

Quando o [módulo PPM](ppm.md) está ativado, os cards de **Iniciativa** exibem uma aba **PPM** adicional como última aba. Ao clicar nesta aba, você é direcionado à visualização detalhada PPM da iniciativa, onde pode gerenciar relatórios de status, orçamentos, riscos, tarefas e cronogramas Gantt.

## Arquivamento

Cards podem ser **arquivados** (exclusão temporária) através do menu de ações. Cards arquivados:

- São ocultados da visualização padrão do inventário (visíveis apenas com o filtro "Mostrar arquivados")
- São automaticamente **excluídos permanentemente após 30 dias**
- Podem ser restaurados antes que a janela de 30 dias expire
