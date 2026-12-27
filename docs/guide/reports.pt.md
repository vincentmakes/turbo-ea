# Relatórios

O Turbo EA inclui um poderoso módulo de **relatórios visuais** que permite analisar a arquitetura empresarial a partir de diferentes perspectivas. Todos os relatórios podem ser [salvos para reutilização](saved-reports.md) com os filtros e as configurações de exibição atuais.

![Menu de Relatórios Disponíveis](../assets/img/pt/09_menu_relatorios.png)

## Custos nos relatórios { #costs-in-reports }

Um relatório mostra os custos de um cartão apenas a quem os pode ver no próprio cartão: os utilizadores cuja função tem `costs.view` e os titulares de um [papel de parte interessada](../admin/metamodel.md) que mostra custos. Para todos os outros, os campos de custo dos cartões e das relações são omitidos dos relatórios de Dependências e Matriz, do mapa de calor de capacidades, do mapa de processos e das matrizes BPM; um total conta apenas os custos que pode ver, e filtrar por um custo não tem efeito.

## Relatório de Portfólio

![Relatório de Portfólio](../assets/img/pt/10_relatorio_portfolio.png)

O **Relatório de Portfólio** (**Relatórios → Portfólio de aplicações**) mostra suas aplicações como chips coloridos, agrupados em caixas. Duas escolhas na barra de ferramentas o determinam:

- **Agrupar por** — qualquer campo de seleção única ou sim/não do tipo de card (ex.: Criticidade de negócio, Modelo TIME), ou um tipo de card relacionado (ex.: Organização, Capacidade de negócio). Cada valor vira uma caixa com uma contagem e uma barra que mostra sua composição de cores; as aplicações sem valor vão para uma caixa *Não atribuído a nenhum …*.
- **Colorir aplicações por** — qualquer campo de seleção, de seleção múltipla ou sim/não (ex.: Modelo TIME), ou *Sem cor*.

Ao lado ficam uma caixa **Pesquisar**, os filtros recolhíveis (**Relacionado por**, **Etiquetas**, **Campos**, **Subtipos de relação**), o seletor de colunas e a alternância **Visualização de gráfico** / **Visualização de tabela**, que lista os mesmos cards numa tabela ordenável.

**Colorir e filtrar por campos sim/não e de seleção múltipla** — Qualquer campo de seleção, de seleção múltipla ou sim/não do tipo de card pode colorir os cards e filtrá-los — aqui, no Portfólio flexível, no Mapa de capacidades (*Colorir aplicações por*), na visão por intervalo de datas do Relatório de ciclo de vida e no menu *Colorir por* de um diagrama. Um campo sim/não aparece como **Sim** e **Não**, um card com vários valores de um campo de seleção múltipla aparece como **Múltiplos**, e uma opção que um administrador deixou sem cor recebe uma cor própria na legenda em vez do cinza de *Não definido*. Os campos sim/não também podem agrupar os cards — aqui, na tabela do Relatório de custos e no [Inventário](inventory.md); um campo de seleção múltipla não, porque um card com dois valores pertenceria a dois grupos.

**Filtrar por subtipo** — Quando o tipo de cartão tem subtipos, a linha de filtros **Campos** começa com um filtro **Subtipo**. Escolha um ou mais subtipos, ou *(vazio)* para os cartões que não têm nenhum. O filtro é guardado com o relatório e transportado por **Ver no inventário**.

Um uso típico: agrupe por **Criticidade de negócio** e escolha **Modelo TIME** em **Colorir aplicações por**. As aplicações críticas marcadas como *Migrar* são suas primeiras prioridades de modernização, e as aplicações administrativas marcadas como *Eliminar* ou *Migrar* são suas candidatas à desativação e à consolidação. O [Guia para iniciantes EA](../beginners-guide/your-first-analysis.md) mostra como derivar o Modelo TIME das avaliações de adequação com um cálculo.

### Análises IA do portfólio { #ai-portfolio-insights }

Quando a IA está configurada e as análises de portfólio estão habilitadas por um administrador, o relatório de portfólio exibe um botão **Análises IA**. Ao clicar, um resumo da visualização atual é enviado ao provedor de IA, que retorna análises estratégicas sobre riscos de concentração, oportunidades de modernização, preocupações com ciclo de vida e equilíbrio do portfólio. O painel de análises é recolhível e pode ser regenerado após alterar filtros ou agrupamentos.

### Do relatório para o inventário

Clicar num grupo abre um painel com os cartões desse grupo. O seu botão **Ver no inventário** abre o inventário exatamente nessa fatia. Quando o relatório está agrupado por um campo próprio do tipo de cartão, o inventário chega agrupado pelo mesmo campo: o grupo clicado aparece expandido e todos os outros recolhidos (as contagens continuam visíveis), e a pesquisa e os filtros de subtipo, atributos, relações, etiquetas e partes interessadas do relatório são transportados — pronto para «selecionar tudo» e a [edição em massa](inventory.md#mass-edit). Não são transportados os filtros de subtipo de relação, as condições de texto, número e data nem a data da linha temporal, tal como não o é uma escolha de partes interessadas quando não pode ver quem está atribuído aos cartões. Ao agrupar por um tipo de cartão relacionado (por exemplo, Organização), o inventário chega filtrado para esse cartão relacionado. O botão fica oculto quando os *grupos aninhados* estão ativos: uma subárvore agregada não corresponde a um único filtro do inventário.

### Recolher os filtros

A linha **Filtros** pode ser fechada: clique no seu cabeçalho para ocultar os controlos de filtro e devolver ao gráfico o espaço vertical. A definição é memorizada com o resto da configuração do relatório, pelo que um relatório reabre tal como o deixou. Mesmo recolhido, o cabeçalho continua a indicar quantos filtros estão ativos e **Limpar tudo** permanece acessível — uma secção fechada nunca esconde o facto de os dados estarem filtrados.

### Filtrar por partes interessadas {: #stakeholder-filter }

A linha **Partes interessadas** filtra os cartões por quem ocupa neles um papel de parte interessada, por exemplo «Executive Sponsor é Anna, Ben ou Carla». Tem uma seleção por cada papel do tipo de cartão (as duas primeiras são mostradas, as restantes atrás de um chip **+N mais**); cada uma lista as pessoas que ocupam esse papel em pelo menos um cartão do relatório. Escolha várias pessoas para manter os cartões em que qualquer uma delas ocupa o papel, ou **(vazio)** para manter os cartões em que ninguém o ocupa. As escolhas em papéis diferentes têm de corresponder todas. A linha só é mostrada a quem pode ver quem está atribuído a um cartão, e lê sempre as atribuições de hoje, também quando o relatório de portefólio é movido para trás ou para a frente no tempo com a linha temporal. Uma pessoa escolhida num relatório guardado que já não ocupa o papel permanece na seleção, para que a escolha possa ser vista e removida. O filtro de partes interessadas de um relatório guardado ou de uma ligação partilhada é ignorado para um leitor sem a permissão para ver quem está atribuído aos cartões; se esse leitor guardar o relatório, o filtro mantém-se nele.

### Adicionar campos para filtrar {: #add-filter }

A linha **Campos** mostra os campos de seleção e sim/não do tipo de card. Um administrador pode desativar uma seção de campos com **Oculto dos filtros** no [editor de layout de cards](../admin/metamodel.md), o que é útil quando um tipo tem muitos campos pelos quais raramente se filtra. Esses campos não são mostrados, mas não desapareceram: o chip tracejado **Adicionar filtro** no fim da linha abre uma lista de todos os campos que a linha ainda não mostra, agrupados por seção. Escreva na sua caixa de pesquisa para encontrar um campo pelo seu próprio nome ou pelo nome da sua seção; as melhores correspondências vêm primeiro. Use as setas e Enter, ou clique num campo, para o adicionar à linha.

- Um campo adicionado recebe um pequeno botão **×**. Remove a linha e limpa os valores escolhidos nela.
- **Limpar tudo** limpa os valores, mas mantém os campos que adicionou, para poder escolher novos valores de imediato.
- Os campos adicionados são memorizados com o relatório: voltam ao reabri-lo e ficam guardados num relatório guardado. **Redefinir padrões** e a escolha de outro tipo de card devolvem a linha aos campos predefinidos do tipo.
- Um campo que contém um valor é sempre mostrado, mesmo de uma seção oculta, para que um relatório guardado nunca filtre por algo que não vê.
- O chip só é mostrado quando ainda há um campo por adicionar.

**Adicionar filtro** lista também os campos de texto, número e data do tipo, que nunca são mostrados por predefinição. Cada tipo tem o seu próprio controlo:

| Tipo de campo | Controlo | Mantém os cards… |
|---------------|----------|------------------|
| Texto, texto multilinha, URL | uma caixa de pesquisa | cujo valor contém o que escrever, sem distinguir maiúsculas de minúsculas |
| Número, percentagem, custo | uma caixa **de** e uma caixa **até** | cujo valor está entre os dois números, ambos incluídos; deixe uma vazia para «pelo menos» ou «no máximo» |
| Data | uma data **de** e uma data **até** | cuja data está entre os dois dias, ambos incluídos; deixe uma vazia para «a partir de» ou «até» |

Um card sem valor nesse campo não corresponde a um filtro de texto, número ou data. O relatório restringe-se à medida que escreve; uma data aplica-se quando sai da sua caixa. Estes filtros são contados no cabeçalho, nomeados no cabeçalho de uma impressão ou exportação (por exemplo *Código: contém «ORG-12»*), limpos por **Limpar tudo** e guardados com o relatório como qualquer outro.

Os campos de custo só são oferecidos a quem pode ver custos. Um relatório guardado ou uma ligação partilhada com um filtro de custo não restringe nada para quem não tem essa permissão, e o filtro não lhe é mostrado nem contado. **Ver no inventário** no relatório de portfólio omite os filtros de texto, número e data, tal como os subtipos de relação, porque o inventário não tem equivalente.

Os relatórios Portfólio, Portfólio flexível, Mapa de capacidades e Ciclo de vida, o [quadro PPM](ppm.md) e a caixa de diálogo de filtros dos portais web oferecem todos **Adicionar filtro**.

### Viagem no tempo { #time-travel }

O controle deslizante da linha do tempo traz os mesmos instrumentos de transição do [Relatório de Dependências](#dependencies-report): marcas em cada data em que uma aplicação entra em produção (azul) ou é desativada (vermelho), pílulas que nomeiam as aplicações que mudam enquanto o controle está sobre uma marca, botões de seta que saltam de mudança em mudança e chips que resumem a transformação quando se olha para o futuro («+4 entram · −7 saem» — também incluídos nos cabeçalhos de impressão e exportação). Clicar numa marca ou numa pílula destaca as aplicações que mudam ali — o resto da vista escurece enquanto elas pulsam, e uma aplicação já desaparecida na data selecionada é revelada apenas durante a pulsação, voltando depois a ficar oculta.

As [datas de ciclo de vida](card-details.md#when-a-relation-applies) próprias de uma relação também contam. Sempre que uma aplicação é colocada ou filtrada por um card relacionado — agrupamento por organização ou capacidade, filtros de relação, cor por um valor de relação, a coluna de grupo da tabela —, só são lidas as relações em vigor na data selecionada. Uma aplicação que uma organização começa a usar em 2027 fica sob essa organização a partir de 2027 e, antes disso, permanece no relatório sob os seus outros grupos. Enquanto o relatório está agrupado por um card relacionado, a linha cronológica também é marcada onde essas relações começam (azul) ou terminam (vermelho), contadas como relações e não como aplicações.

## Portfólio flexível

![Portfólio flexível — portfólio de Objetos de Dados agrupado por Aplicação e colorido por Sensibilidade dos Dados](../assets/img/pt/57_relatorio_portfolio_flexivel.png)

O **Portfólio flexível** usa os mesmos controles do Portfólio de Aplicações mas adiciona um seletor de **Tipo de cartão** no topo da barra de ferramentas. Use-o para analisar portfólios de Capacidades de Negócio, Iniciativas, Componentes de TI ou qualquer outro tipo de cartão visível com a mesma experiência de agrupamento, coloração e filtros.

A captura mostra um caso de uso típico: escolha **Objeto de Dados** como tipo de cartão, **Agrupar por → Aplicação** para ver qual aplicação detém quais dados e **Colorir por → Sensibilidade dos Dados** para identificar de relance onde residem os dados confidenciais.

Alterar o tipo de cartão reinicia as seleções de agrupamento, cor e filtros (referenciam chaves de campo que não existem no novo tipo) e o relatório é recarregado com os campos, relações e etiquetas aplicáveis ao tipo escolhido. O relatório compartilha a mesma permissão do Portfólio de Aplicações (`reports.portfolio`) e é salvo de forma independente.

### Subtipos de relação

Quando as relações de um cartão têm um valor de «tipo» — por exemplo o **tipo de utilização** (Proprietário / Utilizador / Parte interessada) nas relações Organização→Aplicação, ou o **tipo de suporte** nas relações Aplicação→Capacidade de negócio — pode colorir os cartões por esse valor e filtrar por ele. **Agrupe o relatório pelo tipo de cartão relacionado** para os usar (por ex. *Agrupar por → Organização* para ativar o *tipo de utilização*): o subtipo aparece então sob o grupo **Subtipos de relação** na lista *Colorir por* e como a sua própria linha de filtros. Como cada cartão é apresentado sob um cartão relacionado, é colorido segundo *essa* relação — uma aplicação que é *Utilizador* de uma organização aparece como Utilizador aí, mesmo que pertença a outra.

### Incluir subcartões

Quando um tipo de cartão relacionado tem hierarquia (como Business Capability ou Organização), a linha **Relacionado por** apresenta um interruptor **Incluir subcartões**. Ativado, uma seleção abrange também tudo o que está abaixo: uma capacidade pai encontra então os cartões ligados a qualquer uma das suas subcapacidades, e os pais sem ligação direta própria também podem ser selecionados. O interruptor é guardado com o relatório e aplica-se também ao relatório de ciclo de vida. Enquanto alarga uma seleção, o botão **Ver no inventário** do painel de grupo fica oculto, porque o inventário filtra apenas por ligações diretas.

### Grupos aninhados

Ao agrupar por um tipo de cartão relacionado que suporta hierarquia (como Capacidade de negócio ou Organização), um interruptor **Grupos aninhados** aparece ao lado do seletor *Agrupar por*. Ative-o para exibir os grupos como caixas aninhadas seguindo a hierarquia pai/filho do tipo relacionado — como no Mapa de Capacidades. O seletor **Profundidade de exibição** controla quantos níveis são expandidos: cada cartão aparece sob o seu grupo visível mais profundo, e os grupos abaixo do limite de profundidade elevam os seus cartões ao ancestral visível mais próximo. Ramos sem cartões são ocultados.

### Escolher o número de colunas

A grelha de cartões dos relatórios **Portefólio**, **Portefólio flexível**, **Mapa de capacidades** e **Mapa de processos** tem um **seletor de colunas** na barra de ferramentas — três botões para uma, duas ou três colunas. Escolha menos colunas quando os cartões forem densos e precisarem de largura suficiente para se lerem; escolha três para ver mais do panorama de uma só vez. A escolha é memorizada por relatório, acompanha um [relatório guardado](saved-reports.md) e é usada ao imprimir ou exportar. Os ecrãs estreitos continuam a reduzir sozinhos para uma ou duas colunas. A escolha propaga-se para baixo: cada nível abaixo do primeiro recebe menos uma coluna. Com uma coluna, o nível 2 fica com três e o nível 3 com duas; com três colunas, tudo o que está abaixo permanece empilhado a toda a largura. Um nível continua a reduzir-se sozinho quando um cartão é realmente demasiado estreito.

## Mapa de Capacidades

Clicar numa capacidade abre um painel lateral com todas as aplicações da sua subárvore. No nível mais baixo, o painel oferece **Ver no inventário**, que leva às aplicações ligadas a ela.


![Mapa de Capacidades de Negócio](../assets/img/pt/11_mapa_capacidades.png)

O **Mapa de Capacidades** mostra um **mapa de calor** hierárquico das capacidades de negócio da organização. Cada bloco representa uma capacidade, com:

- **Hierarquia** — Capacidades principais contêm suas sub-capacidades
- **Coloração por mapa de calor** — Os blocos são coloridos com base em uma métrica selecionada (ex.: número de aplicações de suporte, qualidade média dos dados ou nível de risco)
- **Clique para explorar** — Clique em qualquer capacidade para aprofundar nos detalhes e aplicações de suporte

**Limitar a capacidades específicas** — Por predefinição, o mapa desenha todas as capacidades. Use o chip de capacidade na barra de ferramentas para abrir um seletor e escolher uma ou mais capacidades; o mapa mostra então apenas essas e tudo o que está abaixo delas. As subcapacidades são incluídas automaticamente, pelo que escolher uma capacidade de primeiro nível lhe dá todo o seu ramo. A **Profundidade de visualização** conta a partir das capacidades selecionadas, por isso *Nível 2* significa sempre dois níveis abaixo daquilo que está a ver. O âmbito é guardado com o relatório, para que um relatório guardado reabra no mesmo ramo.

**Viagem no tempo** — O controle deslizante da linha do tempo traz os mesmos instrumentos de transição do [Relatório de Dependências](#dependencies-report): marcas em cada data em que uma aplicação entra em produção (azul) ou é desativada (vermelho), pílulas que nomeiam as aplicações que mudam enquanto o controle está sobre uma marca, botões de seta que saltam de mudança em mudança e chips que resumem a transformação quando se olha para o futuro (também incluídos nos cabeçalhos de impressão e exportação). Clicar numa marca ou numa pílula destaca a mudança: com **Mostrar aplicações** ativo, os chips das aplicações que mudam pulsam enquanto o resto escurece, e uma aplicação já desaparecida na data selecionada é revelada apenas durante a pulsação; com ele desativado, o destaque recai sobre os blocos de capacidade que contêm as aplicações que mudam — azul onde elas apenas entram, vermelho onde apenas são desativadas, roxo onde acontecem as duas coisas. Uma aplicação fica sob uma capacidade apenas enquanto a relação que as liga está em vigor na data selecionada, segundo as [datas de ciclo de vida](card-details.md#when-a-relation-applies) da própria relação: uma aplicação que começa a apoiar uma capacidade em 2027 aparece sob ela a partir de 2027, e uma cuja ligação terminou sai dela, mesmo que a aplicação continue ativa. As contagens e os custos acompanham — **Em partes iguais** reparte o custo de uma aplicação apenas pelas capacidades que ela apoia nessa data — e uma ligação que começa ou termina é marcada na linha cronológica como relação, não como aplicação.

**Atribuição do custo total** — Com a métrica **Custo total**, uma aplicação que suporta várias capacidades conta na íntegra em cada uma delas (**Integral**) ou é dividida em partes iguais entre elas (**Em partes iguais**). As subcapacidades são agregadas nas capacidades-mãe sem contar uma aplicação duas vezes. O seletor **Atribuição** aparece ao lado da Métrica do mapa de calor apenas para Custo total e é guardado com o relatório.

**Recolher os filtros** — A linha **Filtros de aplicação** pode ser fechada; clique no seu cabeçalho para recuperar o espaço. O estado é guardado com o relatório, a contagem de filtros ativos continua visível no cabeçalho recolhido e **Limpar tudo** permanece acessível sem ter de a expandir primeiro.

## Relatório de Ciclo de Vida {: #lifecycle-report }

![Relatório de Ciclo de Vida](../assets/img/pt/12_ciclo_vida.png)

O **Relatório de Ciclo de Vida** mostra uma **visualização de linha do tempo** de quando os componentes tecnológicos foram introduzidos e quando está planejada sua aposentadoria. Essencial para:

- **Planejamento de aposentadoria** — Veja quais componentes estão se aproximando do fim de vida
- **Planejamento de investimento** — Identifique lacunas onde nova tecnologia é necessária
- **Coordenação de migração** — Visualize períodos sobrepostos de implantação e desativação

Os componentes são exibidos como barras horizontais abrangendo suas fases do ciclo de vida: Planejamento, Implantação, Ativo, Desativação e Fim de Vida.

**Ciclos de vida das relações** — Quando um card tem relações com datas próprias (ver [Quando uma relação se aplica](card-details.md#when-a-relation-applies)), aparecem junto ao seu nome uma seta e um número. Clique na seta para listar essas relações sob o card: cada linha começa pelo nome do outro card, com o verbo da relação por baixo, e desenha as fases próprias da relação como uma barra mais fina no mesmo eixo temporal — as relações planeadas à frente de hoje, as terminadas a cinzento. Clicar numa linha de relação abre o outro card. O botão no cabeçalho da coluna de nomes abre ou recolhe todos os cards de uma vez; os cards estão recolhidos por predefinição e os que abriu ficam guardados com o relatório. Funciona com *Todos os tipos* e com um tipo de card escolhido, e um card sem datas próprias é listado quando tem relações com datas, para que possa ver, por exemplo, desde quando cada organização usa uma aplicação. Na vista de tabela, cada card com relações com datas tem a mesma seta, e as relações abertas aparecem como linhas próprias, com o tipo do outro card, se a relação está hoje *Em vigor*, *Planeada* ou *Terminada*, e as suas cinco datas. As impressões e as exportações para diapositivos mostram as linhas abertas; a exportação para Excel da vista de tabela lista cada uma como *outro card · verbo* sob o seu card. O número junto ao nome de um card conta as suas relações com datas — passe o cursor para ver a frase completa. As linhas de relação não são mostradas na vista de intervalo de datas. Só são listadas as relações cujo outro card pode ver.

![Relatório de ciclo de vida com as relações com datas listadas sob os seus cards](../assets/img/pt/105_ciclo_vida_relacoes.png)

**Limitar a cartões específicos** — Depois de escolher um tipo de cartão, o chip ao lado abre um seletor: escolha um ou mais cartões e a linha temporal mostra apenas esses e tudo o que está abaixo deles. Os cartões filhos são incluídos automaticamente. O chip fica desativado enquanto o seletor estiver em *Todos os tipos*, porque um âmbito precisa de uma única hierarquia.

**Filtrar** — Depois de escolher um tipo de cartão, o relatório oferece a mesma linha de **Filtros** do **Portfólio flexível**: cartões relacionados (com *Incluir subcartões*), [partes interessadas](#stakeholder-filter), etiquetas, o subtipo do cartão e os seus campos de seleção, e subtipos de relação, além de uma caixa de pesquisa. Filtros diferentes combinam-se (um cartão tem de cumprir todos), enquanto os valores escolhidos dentro de um filtro são alternativas. Uma legenda mostra quantos cartões correspondem, e **Limpar tudo** remove todos os filtros, mantendo os campos que [adicionou à linha](#add-filter). Os filtros são guardados com o relatório e nomeados um a um no cabeçalho de uma impressão ou exportação, para que o público saiba o que a linha temporal abrange. O filtro de partes interessadas de um relatório guardado ou de uma ligação partilhada é ignorado para um leitor sem a permissão para ver quem está atribuído aos cartões; se esse leitor guardar o relatório, o filtro mantém-se nele. Por exemplo, escolha as suas capacidades operacionais com *Incluir subcartões* ativado e a etiqueta *Desenvolvimento interno* para rever apenas as aplicações próprias por trás das operações principais — uma ferramenta de despesas como o Concur continua no inventário, mas sai desta vista. Em *Todos os tipos* os filtros não estão disponíveis, porque leem os campos, relações e etiquetas de um único tipo de cartão.

**Ordenar** — O menu **Ordenar por** ordena a linha temporal e a tabela da mesma forma: por nome, tipo, subtipo, fase atual, a data de uma fase (Planejamento, Entrada, Ativo, Saída, Fim de vida) ou um dos campos de seleção única do tipo de cartão, como a criticidade de negócio, que segue a ordem das suas opções em vez da alfabética. Na visualização do intervalo de datas oferece, em vez disso, a data de início, a data de fim e o campo de cor. A seta ao lado alterna entre crescente e decrescente; os cartões sem valor ficam sempre no fim, seja qual for o sentido. Clicar no cabeçalho de uma coluna da tabela ordena da mesma forma. A ordenação é guardada com o relatório, e qualquer ordenação que não seja por nome aparece no cabeçalho da exportação.

## Relatório de Dependências { #dependencies-report }

![Relatório de Dependências](../assets/img/pt/13_dependencias.png)

O **Relatório de Dependências** visualiza **conexões entre componentes** como um grafo de rede. Nós representam cards e arestas representam relacionamentos. Recursos:

- **Controle de profundidade** — Limite quantos saltos a partir do nó central são exibidos (limitação de profundidade BFS)
- **Filtragem por tipo** — Mostre apenas tipos específicos de card e, na [Layered Dependency View](#layered-dependency-view), oculte tipos de card ou tipos de relacionamento inteiros
- **Exploração interativa** — Clique em qualquer nó para recentrar o grafo naquele card
- **Análise de impacto** — Entenda o raio de impacto de alterações em um componente específico
- **Viagem no tempo** — Depois de centrar em um card (ou mudar para a vista de tabela), arraste o controle deslizante da linha do tempo para ver o panorama tal como está em qualquer data. Os cards que ainda não entraram em produção ficam ocultos: um card entra no panorama na sua data **Ativo**, portanto se essa data ainda está por vir, ou não existe, o card fica fora da vista padrão. Os cards que **entram** entre hoje e uma data futura são simplesmente parte do panorama nessa data: têm um contorno roxo e nenhum rótulo, porque a viagem no tempo mostra o estado tal como será. Os cards **desativados** permanecem no diagrama — esmaecidos e com o rótulo *DESATIVADO* — em qualquer data após a desativação, de modo que uma transformação mostra tanto o que remove quanto o que deixa. A chave **Manter cards desativados**, na barra de ferramentas, oculta-os para mostrar apenas os cards ativos na data selecionada. Seu espelho, **Pré-visualizar cards planejados**, mostra os cards que ainda não começaram — esmaecidos e com o rótulo *EM BREVE* — em qualquer data anterior ao seu início, de modo que até uma vista presente ou passada mostra o que está por vir. A linha do tempo é marcada com cada data em que os cards do diagrama exibido entram em produção (azul) ou são desativados (vermelho); clique em uma marca para levar o controle deslizante direto para essa mudança, ou avance de mudança em mudança com as setas ao lado do controle. Enquanto o controle deslizante estiver sobre uma marca, os cards que ela conta são listados como pílulas abaixo das marcas, agrupados atrás de um **+** os que entram em produção e de um **−** os que são desativados — cada pílula carrega a cor do seu tipo de card e, ao clicar, apenas esse card é destacado. Cada marca é azul quando ali apenas entram cards em produção, vermelha quando apenas são desativados e roxa quando ocorrem as duas coisas. Quando as mudanças ficam próximas, a linha do tempo funde-as em uma única marca, desenhada mais larga e rotulada com o intervalo que abrange; um card que entra em produção e é desativado dentro desse intervalo é nomeado dos dois lados. As setas tratam uma marca fundida como uma única parada: um toque a ultrapassa por completo em vez de percorrer uma a uma as datas que ela abrange. Quando o controle está sobre uma marca fundida, o panorama é o do **fim** do seu intervalo — tudo o que ela abrange já aconteceu — e a data ao lado do controle nomeia esse intervalo em vez de um único dia. O clique — assim como o salto com as setas — também destaca os cards envolvidos: a tela escurece por um instante enquanto eles pulsam na cor da marca, e um card desativado oculto por **Manter cards desativados** aparece apenas durante a pulsação. Olhando para o futuro, chips acima do controle resumem a transformação (+4 entram · −7 saem). Os relacionamentos com cards desativados aparecem tracejados em vermelho — as dependências que a transformação rompe — e enquanto o controle está sobre uma marca, os cards ali desativados permanecem no diagrama — esmaecidos e com o rótulo *DESATIVADO* — mesmo com **Manter cards desativados** desligado. Os cards que permanecem são marcados onde as suas conexões mudam: um ícone vermelho de vínculo rompido onde um vizinho é desativado, um azul onde um vizinho entra em produção, e ambos quando as duas coisas acontecem. É a marca que os sustenta: ao sair dela desaparecem, de modo que uma desativação já não marca os seus vizinhos em todas as datas posteriores. O controle se aplica a todas as vistas e a data é salva com o relatório.

    Uma relação com as suas próprias [datas de ciclo de vida](card-details.md#when-a-relation-applies) decide se o **card** a que conduz faz parte da vista, vista a partir do card centrado. Um card que a vista só alcança por relações não em vigor na data selecionada é tratado exatamente como um card que está ele próprio planeado ou desativado nessa data: se só é alcançado por relações que ainda não começaram (ou que têm data de Planejamento ou de Entrada mas não de Ativo, e por isso nunca começaram), é um card futuro — oculto, a menos que **Pré-visualizar cards planejados** esteja ativado, e então esmaecido e rotulado *EM BREVE*; se só é alcançado por relações que terminaram — a partir da sua data de Fim de vida —, é um card desativado, oculto, a menos que **Manter cards desativados** esteja ativado, e então esmaecido e rotulado *DESATIVADO*. Um card alcançado por pelo menos uma relação em vigor está simplesmente presente, e uma relação sem datas está sempre em vigor. O princípio é relativo ao card centrado: uma aplicação que uma organização só começará a usar em 2027 fica hoje oculta na vista dessa organização, mas continua visível a partir de qualquer card com que hoje se relacione em vigor. Os cards mais afastados — os vizinhos de um card expandido — não estão mais presentes do que o card por que são alcançados, tanto na Layered Dependency View como na árvore. A linha para um card esmaecido é desenhada esmaecida, na sua própria cor (violeta se ainda não começou, cinzento se terminou) e com o seu próprio tracejado; ao passar o cursor lê-se *Planeada · a partir de …* ou *Terminada em …*. Na linha cronológica, uma relação que traz um card para a vista marca esse card como **a entrar em serviço** na sua data de início — nomeado nas etiquetas da marca, *EM BREVE* antes —, e o fim da última relação que alcança um card marca-o como **a ser desativado**; enquanto estiver nessa marca, o card permanece no diagrama, esmaecido e rotulado *DESATIVADO*, mesmo com **Manter cards desativados** desativado, e sai quando se afastar. Só uma relação que começa ou termina entre dois cards que permanecem ambos na vista é contada como relação e não como card, e dá a esses dois cards o ícone de ligação ganha ou perdida nessa marca.

O card que você coloca no centro determina o quanto vê: por isso o seletor lista primeiro, em cada tipo, os cards mais conectados. Uma capacidade costuma ser a escolha mais reveladora, por ser o único tipo de card que alcança em um único salto os objetivos acima e as aplicações abaixo. O seletor lista **todos os cards do inventário** — exceto os arquivados — seja qual for a data em que a linha do tempo esteja: é aqui que você escolhe o que olhar, e o controle deslizante fica oculto nesta etapa, de modo que um card já desativado, ou que ainda não entrou em produção, continua disponível para ser centralizado. Os cards que atingiram o **fim de vida na data de hoje** (e não na data da linha do tempo) exibem a etiqueta *DESATIVADO* com a respetiva data de fim de vida; o interruptor **Ocultar as de fim de vida**, ao lado dos chips de tipo, filtra-os. Depois de centrar um card, a lista **Centrar em** na barra de ferramentas permite passar a outro: essa lista é **alfabética**, porque a essa altura você já sabe qual card procura — as duas ordens diferem de propósito.

### Layered Dependency View (vista de dependências em camadas) { #layered-dependency-view }

![Layered Dependency View](../assets/img/pt/13b_dependencias_c4.png)

Alterne para a **Layered Dependency View** usando os botões de modo de visualização na barra de ferramentas. É a notação própria do Turbo EA para mostrar dependências entre cartões nas quatro camadas EA — inspirada no princípio de estratificação do ArchiMate e na filosofia de «bons padrões» do modelo C4, mas distinta de ambos. Também pode ser desenhada em [notação ArchiMate](#archimate-notation) a partir do menu **Opções de visualização**. A mesma vista é reutilizada na página de detalhes do cartão (mostrando a vizinhança imediata de dependências do cartão) e no assistente [TurboLens Architect](turbolens.md#architecture-ai), de modo que as dependências aparecem da mesma forma em toda parte.

**Lendo o diagrama**

- **Faixas por camada** — Os cartões são agrupados por camada arquitetural (Estratégia e Transformação, Arquitetura de Negócio, Aplicação e Dados, Arquitetura Técnica) dentro de retângulos de contorno tracejados, em ordem fixa.
- **Nós coloridos por tipo com ícones** — Cada nó é colorido segundo o seu tipo de cartão e mostra o ícone do tipo de cartão no canto superior esquerdo, de modo que os tipos são reconhecíveis de relance mesmo sem cor.
- **Arestas dirigidas e rotuladas** — As arestas seguem a direção da relação do metamodelo (origem → destino) e carregam o rótulo direto da relação (por ex. *usa*, *suporta*, *executa em*). Quando uma relação é qualificada com um valor (como um Tipo de suporte *Principal*), ele aparece entre colchetes após o rótulo — por exemplo *suporta [Principal]*.
- **Cartões propostos** — No assistente TurboLens Architect, os cartões ainda não confirmados têm uma borda tracejada e um selo verde **NOVO**.

**Explorando e navegando**

- **Mover, ampliar, minimapa** — Arraste o canvas para mover, role para ampliar e use o minimapa para navegar em diagramas grandes.
- **Clique para inspecionar** — Clique em qualquer nó para abrir o painel lateral de detalhes do cartão.
- **Recentralizar** — Shift+clique ou pressão longa num cartão para centrar o diagrama nele; os botões **Voltar ao seletor de cartões**, **Cartão anterior** e **Próximo cartão** da barra de ferramentas percorrem o seu histórico de navegação.
- **Modo destaque** — Passe o mouse sobre um cartão para destacar suas conexões; em dispositivos touch, ative o **Modo destaque** no painel de controles para destacar ao tocar.
- **Modo expansão** — Ative o **Modo expansão** no painel de controles e, em seguida, clique num cartão para revelar todas as suas relações sob demanda. O card em que o diagrama está centrado tem uma borda dupla na cor do seu tipo, e cada card que você expande tem uma mais fina, de modo que as suas referências continuam visíveis à medida que o diagrama cresce.
- **Mostrar elemento-pai / Mostrar filhos** — Duas alternativas específicas ao modo expansão. Ative **Mostrar elemento-pai** (seta para cima) ou **Mostrar filhos** (seta para baixo) no painel de controles e, em seguida, clique num cartão para adicionar ao diagrama apenas o seu elemento-pai da hierarquia ou os seus filhos diretos. Os cartões mostrados permanecem no diagrama — para que possa combinar elementos-pai e filhos — e são removidos ao recentrar ou repor a vista.
- **Sem cartão central necessário** — No relatório de Dependências, a Layered Dependency View mostra todos os cartões que correspondem ao filtro de tipo atual, de modo que você não precisa escolher um cartão de partida primeiro.

**Personalizando a vista** (a partir da barra de ferramentas)

- **Mostrar no cartão** — Um botão dedicado da barra de ferramentas (o ícone de olho) lista como **caixas de seleção** tudo o que um cartão pode mostrar: a etiqueta de **tipo**, o **subtipo**, o **alias** (apenas nos cartões que o têm), um **ponto de estado do ciclo de vida** e cada **campo de atributo** disponível, agrupado sob o tipo de cartão a que pertence. As duas primeiras linhas marcadas aparecem no próprio cartão, pela ordem em que o menu as lista — a etiqueta de tipo conta como uma das duas — e o conjunto completo na dica de contexto. Um distintivo no botão conta o que está a ser mostrado. As escolhas são memorizadas entre visitas e acompanham **Criar diagrama**: um diagrama DrawIO gerado a partir deste relatório abre com as mesmas linhas, escolhidas no mesmo menu — aí todas, porque uma forma de diagrama cresce para as acolher e um nó de relatório não. Num telemóvel, a lista abre em ecrã inteiro. **Limpar tudo** desmarca todas as caixas de uma só vez.
- **Filtrar a vista** — O botão em funil abre um único menu que decide o que o diagrama desenha, em duas secções. Um distintivo no botão conta tudo o que está atualmente oculto em ambas. Num telemóvel, o menu abre como uma folha de ecrã inteiro com as duas secções. As escolhas são recordadas entre visitas.
    - **Tipos de cartão** lista cada tipo de cartão presente no diagrama com quantos cartões desse tipo existem. Desmarque um para retirar da vista os seus cartões e todas as relações que lhes tocam — útil para ler como as aplicações dependem dos componentes de TI sem as capacidades que as acompanham. O cartão centrado é sempre mostrado, seja qual for o seu tipo.
    - **Tipos de relacionamento**, por baixo, lista cada tipo de relacionamento desenhado no diagrama, nomeado pelo seu verbo e pelos dois tipos de card que liga (por exemplo *usa · Aplicação → Componente de TI*), com quantas linhas desse tipo existem. Desmarque um para retirar as suas linhas da vista — útil quando quer ler apenas como as aplicações correm sobre os componentes de TI, sem as capacidades que elas suportam. Um card que estava ligado ao card centrado apenas pelas linhas ocultas também sai da vista, juntamente com tudo o que só ele ligava; um card ainda ligado ao card centrado por tipos de relacionamento mantidos permanece, e um card que não estava ligado a ele desde o início (por exemplo porque a secção **Tipos de cartão** ocultou o card intermédio) fica como está. O card centrado é sempre mostrado. A secção só aparece quando o diagrama tem linhas.

    Em ambas as secções, uma entrada oculta permanece na lista para poder ser reposta, o cabeçalho da secção conta o que essa secção oculta, e o **Mostrar tudo** próprio da secção repõe tudo nessa secção sem tocar na outra. Cada secção conta o que está na vista antes de o seu próprio filtro ser aplicado, pelo que uma contagem pode ser superior ao que está desenhado — ocultar um tipo de relacionamento pode retirar cards que **Tipos de cartão** ainda conta, e uma linha cujo card sai da vista com eles continua a ser contada sob o seu tipo de relacionamento. O menu pertence à Layered Dependency View, pelo que se aplica onde quer que a vista apareça: este relatório, a secção Dependências do card, o assistente TurboLens Architect e uma avaliação TurboLens guardada, e qualquer página de extensão que incorpore a vista. As vistas em árvore e em tabela deste relatório não são filtradas. Se os filtros não deixarem nada para desenhar, a vista vazia oferece **Mostrar tudo**, que repõe todos os tipos de card e de relacionamento.
- **Notação** — Escolha como a vista é desenhada: **Notação padrão** (a predefinida), os cartões coloridos e as setas com rótulo próprios do Turbo EA, ou **Notação ArchiMate**, que desenha cada cartão e relação cujo tipo tem um mapeamento ArchiMate® como esse elemento ou relação ArchiMate — consulte [Notação ArchiMate](#archimate-notation) abaixo. A opção está no topo do menu **Opções de visualização**, é memorizada no seu navegador com as outras opções de visualização e aplica-se onde quer que a Layered Dependency View apareça: este relatório, a secção Dependências de um cartão e as vistas do TurboLens Architect. Não é guardada num relatório guardado.
- **Mostrar logótipos dos cartões** — Um cartão que tem o seu próprio logótipo mostra-o no canto superior esquerdo, com o ícone do tipo de cartão como um pequeno emblema por cima, de modo que se percebe tanto o produto como o tipo de cartão. Ativado por predefinição; desative-o no menu **Opções de vista** para um diagrama sem adornos. Os cartões sem logótipo — e todos os cartões de um tipo em que um administrador desativou os logótipos — mantêm-se inalterados em qualquer dos casos. Os logótipos são incluídos nas exportações de imagem.
- **Mostrar cartões em fim de vida** — Os cartões relacionados que atingiram o fim de vida **na data escolhida na linha do tempo** são ocultados por padrão para manter o gráfico focado; ative esta opção (no menu **Opções de visualização**) para trazê-los de volta. O cartão no qual você está centrado é sempre mostrado, mesmo que ele próprio esteja em fim de vida.
- **Agrupar relações** — Num diagrama denso, cada linha traçada isoladamente pode esconder a forma do panorama. Ative esta opção no menu **Opções de visualização** para agrupar os cartões relacionados em caixas e traçar uma única ligação entre duas caixas, com o número de relações que representa: o número fica numa pastilha sobre a linha, e a linha é traçada tanto mais grossa quantas mais relações transporta, pelo que o peso de uma dependência se lê de relance. Escolha o que são as caixas: **Por camada**, **Por tipo de cartão** (uma caixa por tipo, como *Aplicações (8)*) ou **Por subtipo**. As relações entre dois cartões da mesma caixa continuam desenhadas lá dentro, e o cartão centrado fica à parte, pelo que se vê de relance como se relaciona com cada parte do panorama. Enquanto as relações estiverem agrupadas, as quatro faixas de camada são postas de lado e as caixas são colocadas segundo o que ligam, o que mantém as ligações curtas em vez de percorrerem toda a altura do diagrama; **Por camada** devolve-lhe as camadas. Passe o rato sobre uma ligação para listar as relações agrupadas, ou sobre um cartão para iluminar apenas as suas. As caixas podem ser arrastadas como as faixas de camada, e os seus cartões movem-se com elas. **Criar diagrama** também funciona numa vista agrupada, com uma ressalva apresentada primeiro — veja abaixo.
- **Mostrar rótulos de relação** — O verbo de cada relação (*apoia*, *usa*, …) é desenhado na sua linha. Ativado por padrão; desative no menu **Opções de visualização** para uma tela mais limpa em um panorama denso. As linhas e suas pontas de seta continuam mostrando o que se conecta a quê, e em que direção.
- **Mostrar valores de relação** — Muitas relações podem ser qualificadas com um valor (por ex. uma aplicação *suporta* uma capacidade como *Principal*, *Secundário* ou *Sem suporte*). Quando ativado (padrão), esses valores aparecem entre colchetes ao lado do rótulo da relação (*suporta [Principal]*) e são incluídos nas exportações de imagem. Desative-o no menu **Opções de visualização** para uma vista mais limpa; relações sem valor permanecem inalteradas de qualquer forma. Os detalhes sim/não marcados também são listados, pelo que uma relação *CRUD* se lê *CRUD [Criar · Ler]*, apenas com as caixas marcadas. Um rótulo demasiado longo para uma linha continua numa segunda linha, com os valores por baixo do verbo, em vez de ser cortado.
- **Estilo de linha** — Escolha como as linhas de ligação são desenhadas em repouso: **contínua**, **pontilhada**, **tracejada** (predefinição) ou **traço longo**, no menu **Opções de vista**. Ao passar o cursor, a linha é sempre contínua, e uma dependência interrompida mantém os seus próprios traços. Na notação **ArchiMate**, o estilo de linha aplica-se apenas às relações sem mapeamento ArchiMate: uma linha desenhada como relação ArchiMate mantém sempre a linha própria dessa relação.
- **Relações fora de vigor** — Uma relação pode ter as suas próprias [datas de ciclo de vida](card-details.md#when-a-relation-applies). Na data para a qual a vista é desenhada — a data da linha cronológica neste relatório, hoje em todos os outros sítios —, uma relação fora de vigor oculta o **card** a que conduz, vista a partir do card centrado, a menos que outra relação em vigor alcance esse card: o card é tratado como um card planeado ou desativado. A secção Dependências do card mostra o panorama de hoje, pelo que um card assim simplesmente não aparece; este relatório mostra-o esmaecido e rotulado quando o seu interruptor **Pré-visualizar cards planejados** ou **Manter cards desativados** o mantém. A linha para esse card é desenhada esmaecida — em violeta com traço-ponto se a relação ainda não começou, em cinzento com pontos finos se terminou —, seja qual for o estilo de linha, e ao passar o cursor lê-se *Planeada · a partir de …* ou *Terminada em …* antes da sua descrição. **Criar diagrama** usa os cards e as linhas desenhados.
- **Reorganizar** — Arraste um cartão para movê-lo dentro da sua camada, ou arraste uma **caixa de camada** inteira para movê-la com todos os seus cartões. **Repor vista** (na barra de ferramentas à esquerda) restaura a disposição automática e limpa qualquer exploração. Uma caixa de camada cresce sozinha quando arrasta um cartão contra a sua margem, de modo que um cartão pode ser movido para além do ponto onde a caixa terminava inicialmente. Volta a encolher quando traz o cartão de volta, mas nunca abaixo do seu tamanho original. As caixas de **Agrupar relações** crescem e encolhem da mesma forma. **Criar diagrama** usa cada caixa no seu tamanho atual, e **Repor vista** restaura os tamanhos automáticos.
- **Plano de fundo** — Alterne o plano de fundo do canvas entre grade, pontos e nenhum.
- **Exportação e tela cheia** — Exporte o diagrama para **PNG** ou **SVG**, ou abra-o em **tela cheia**.
- **Criar diagrama** — Transforme a visualização atual em um novo diagrama editável no [módulo de Diagramas](diagrams.md). Recria os cartões, os relacionamentos e as quatro faixas de camadas de arquitetura, e cada forma permanece vinculada ao seu cartão de inventário. O encaminhamento das ligações também acompanha: as linhas mantêm as curvas e os pontos de ligação calculados pelo relatório, de modo que o diagrama abre com o aspeto do relatório em vez de ser reencaminhado do zero. O botão oferece duas notações. A **notação padrão** desenha os cards e as linhas como o relatório. A **notação ArchiMate** desenha cada card cujo tipo de card (ou subtipo) está mapeado para um elemento ArchiMate® como a forma ArchiMate 4 desse elemento, na cor da sua camada, e cada linha cujo tipo de relação está mapeado como essa relação ArchiMate, sem o verbo; um card ou tipo de relação sem mapeamento mantém o aspeto padrão, e as faixas de camada, as caixas e os conectores são iguais em ambas. A escolha é independente da **Notação** mostrada no ecrã: qualquer das duas vistas oferece ambas as notações. É solicitado um nome e, em seguida, é levado diretamente ao novo diagrama, que abre na notação escolhida. Disponível para usuários que podem criar diagramas. A partir de uma vista com **Agrupar relações** ativado, cada caixa torna-se no diagrama um contentor com os seus cartões lá dentro — ainda ligados ao inventário —, enquanto as ligações entre caixas são desenhadas como decoração com as contagens de hoje: não acompanham o inventário, não podem ser sincronizadas e não são assinaladas quando as relações mudam. Uma caixa de diálogo avisa disso antes de lhe ser pedido o nome.

![Relações agrupadas por tipo de cartão](../assets/img/pt/13c_dependencias_agregadas.png)

#### Notação ArchiMate {: #archimate-notation }

![A Layered Dependency View em notação ArchiMate](../assets/img/pt/13d_dependencias_archimate.png)

Com **Notação** definida como **Notação ArchiMate** no menu **Opções de visualização**, a Layered Dependency View desenha o panorama como um [diagrama ArchiMate®](diagrams.md#archimate-notation) o faz, onde quer que o metamodelo indique como:

- **Cartões como elementos ArchiMate.** Um cartão cujo tipo de cartão — ou subtipo — está mapeado para um elemento ArchiMate no [metamodelo](../admin/metamodel.md#archimate-mapping) é desenhado como esse elemento ArchiMate 4 na cor da sua camada: a mesma forma e cor que um diagrama ArchiMate usa no módulo de Diagramas. O cartão mantém o seu nome e as linhas de texto escolhidas em **Mostrar no cartão**, mostra o símbolo do elemento no canto superior direito e o ponto de ciclo de vida no canto superior esquerdo (também em idiomas da direita para a esquerda, pois a forma não é espelhada) e não tem logótipo nem ícone de tipo de cartão — é a forma que diz que tipo de coisa o cartão é. As formas mantêm os preenchimentos claros e o texto escuro também no tema escuro.
- **Estados da linha cronológica no contorno.** Na linha cronológica, o próprio contorno do elemento assume a cor do estado: contínuo para um cartão que entra em produção na marca selecionada, de traço longo para um planeado ou desativado; um cartão proposto no assistente TurboLens Architect tem um contorno de traço longo. Os distintivos (*NOVO*, *EM BREVE*, *DESATIVADO*, …) e o esmaecimento mantêm-se como na notação padrão.
- **Relações como relações ArchiMate.** Uma relação cujo tipo de relação está mapeado para uma relação ArchiMate é desenhada com as extremidades e os traços dessa relação (Serviço, Realização, Atribuição, Acesso, Fluxo, Acionamento, …) e não mostra nenhum verbo; passe o cursor sobre a linha para a ler, juntamente com a direção do fluxo da relação quando a tem e a relação não é *Fluxo*. Os traços próprios da relação prevalecem sempre sobre o **Estilo de linha** e sobre os traços de uma relação fora de vigor, pelo que uma relação planeada, terminada ou interrompida continua a reconhecer-se pela cor e pelo esmaecimento. Um tipo de relação mapeado para *Fluxo* aponta no sentido em que corre a direção do fluxo da própria relação.
- **Tudo o resto fica como está.** Um tipo de cartão ou de relação sem mapeamento ArchiMate, as linhas pai / filho, as faixas de camada e, com **Agrupar relações** ativado, as caixas e os conectores agrupados têm exatamente o mesmo aspeto que na notação padrão, verbos incluídos.

Um administrador mapeia os tipos de cartão, os subtipos e os tipos de relação no [mapeamento ArchiMate®](../admin/metamodel.md#archimate-mapping) do metamodelo. **Criar diagrama** continua a oferecer ambas as notações, seja qual for a que está no ecrã.

## Relatório de Custos { #cost-report }

![Relatório de Custos](../assets/img/pt/34_relatorio_custos.png)

O **Relatório de Custos** fornece análise financeira do seu cenário tecnológico:

- **Visualização treemap** — Retângulos aninhados dimensionados por custo, com agrupamento opcional (ex.: por organização ou capacidade)
- **Visualização em gráfico de barras** — Comparação de custos entre componentes
- **Tipo de cartão** — Escolha o tipo de cartão em torno do qual o relatório é construído (Aplicação, Componente de TI, Fornecedor, …).

Só são listados e contados os cartões cujos custos pode ver. Isto importa quando a sua função tem negado **Ver** num tipo de cartão e um papel de parte interessada abre cartões individuais desse tipo: um cartão cujos custos esse papel não mostra fica fora da lista, dos grupos e dos totais.

### Ano fiscal

Os custos são anuais, por isso o relatório mostra-os para **o ano fiscal atual**, indicado por um chip na barra de ferramentas, por exemplo **Ano fiscal atual: AF 2026** (ou *AF 2025–2026* quando o seu ano fiscal não começa em janeiro). O custo anual de um cartão conta **na íntegra** quando o ano fiscal atual se situa entre aquele em que o cartão passa a **Ativo** e aquele em que cai o seu **Fim de vida**, ambos incluídos. Nada é calculado pro rata: uma aplicação desativada em novembro continua a contar com todo o custo anual este ano. Um cartão cujo Fim de vida caiu num ano fiscal anterior não é contabilizado.

As datas de ciclo de vida em falta são interpretadas tal como nos relatórios com viagem no tempo:

- **Sem data Ativo, mas com uma data de Planejamento ou de Entrada** — o cartão continua planeado e não é contabilizado.
- **Sem data de Fim de vida** — o cartão conta a partir do ano em que passa a Ativo.
- **Sem quaisquer datas de ciclo de vida** — o cartão conta.

A regra aplica-se a toda a página — aos totais, ao treemap, à tabela, às agregações por **Origem dos custos** (um Componente de TI desativado deixa de somar ao total da sua Aplicação) e ao detalhamento — e o ano fiscal aparece no cabeçalho impresso. Não há seleção de outros anos: um cartão tem um único valor anual e os custos reais mudam de um ano para o outro, pelo que o mesmo valor mostrado para outro ano induziria em erro. Um administrador define o mês de início do ano fiscal em [Configurações → Geral](../admin/settings.md).

**Iniciativas com linhas de orçamento ou de custo PPM.** Os campos **Orçamento** e **Custo real** de uma iniciativa contêm o total das suas linhas [PPM](ppm.md) de todos os exercícios fiscais, pelo que o relatório não os lê como o custo de um só ano. Quando uma iniciativa tem linhas de orçamento, o seu orçamento conta apenas as linhas do exercício fiscal atual; quando tem linhas de custo, o seu custo real conta apenas as linhas datadas no exercício fiscal atual. Uma linha de custo sem data não pertence a nenhum exercício fiscal e é excluída. A regra aplica-se onde quer que o campo seja lido — a própria iniciativa, uma agregação de **Origem dos custos** sobre capacidades de negócio ou aplicações e **Em partes iguais**, que divide o valor do ano. Quando algumas das suas linhas caem noutros exercícios fiscais, a tabela e a dica do treemap acrescentam uma nota — *De linhas PPM · conta apenas o ano fiscal 2026 · … em todos os anos* — com o ano e o total de todas as suas linhas de todos os anos; com **Em partes iguais** numa análise detalhada, esse total é repartido da mesma forma que o valor do ano. Uma iniciativa sem linhas desse tipo conta tal como está o valor guardado no cartão. Quando o módulo PPM está ativo e o valor foi escrito no cartão, outra nota assinala-o: é um valor de todos os anos contado na íntegra, e adicionar linhas PPM contá-lo-ia por ano fiscal. Um valor escrito por um campo calculado não recebe nota e é tomado tal como está; pode já ser o valor do ano, por exemplo uma fórmula sobre `ppm.byYear` (ver [Cálculos](../admin/calculations.md)). Com o módulo PPM ativo, os dois campos chamam-se **Orçamento (PPM)** e **Custo real (PPM)** nos seletores **Campo de custo** e **Origem dos custos**. Cada ícone de ajuda e cada nota da página abre com um toque, além de ao passar o rato, e um toque numa nota junto ao nome de um cartão não abre o cartão. O próprio cartão continua a mostrar esse total de todos os anos. A regra do ciclo de vida acima continua a decidir se uma iniciativa conta ou não.

### Origem dos custos

Quando o tipo de cartão selecionado tem pelo menos um tipo de relação que aponta para um tipo com um campo de custo, surge um seletor **Origem dos custos** junto a **Tipo de cartão**. Permite escolher de onde vêm os valores:

- **Direto (este tipo de cartão)** — opção padrão; soma o campo de custo nos próprios cartões exibidos. Use ao analisar diretamente *Aplicações* ou *Componentes de TI*.
- **Agregar a partir de cartões relacionados** — marque uma ou mais entradas `Tipo · Campo` (por exemplo `Aplicação · Custo anual total`, `Componente de TI · Custo anual total`). O valor de cada cartão primário passa a ser a soma desse campo nos seus cartões relacionados.

O seletor é de **seleção múltipla**, portanto uma única consolidação pode combinar vários tipos relacionados. Por exemplo, ao visualizar o **Fornecedor** *Microsoft*, marcar simultaneamente `Aplicação · Custo anual total` e `Componente de TI · Custo anual total` mostra a presença completa do fornecedor — Teams, M365, Azure e quaisquer outros componentes fornecidos pela Microsoft — como um único número.

#### Atribuição: Integral ou Em partes iguais

Dentro de um retângulo, nada é contabilizado duas vezes:

- Cada entrada é um par único `(tipo destino, campo de custo)` — a lista oferece cada par exactamente uma vez, mesmo quando vários tipos de relação alcançam o mesmo tipo destino.
- Dentro do mesmo par, um cartão ligado por vários tipos de relação contribui com o seu custo apenas uma vez.

Entre retângulos, um cartão relacionado pode estar ligado a vários dos cartões apresentados — uma iniciativa que melhora duas capacidades, um componente de TI que serve três aplicações. O seletor **Atribuição**, ao lado do seletor de Origem dos custos, decide como esse cartão é contabilizado:

- **Integral** (predefinição) — o custo total do cartão relacionado conta em cada cartão apresentado a que está ligado. É uma vista de impacto: cada retângulo mostra quanto dinheiro depende desse cartão. O valor **Custo total** continua a contar cada cartão relacionado uma só vez, pelo que não é a soma dos retângulos; uma legenda por baixo indica-o. Um retângulo cujas origens são partilhadas com outros cartões indica quantas na sua dica, e a tabela assinala-o com um ícone de ligação.
- **Em partes iguais** — o custo do cartão relacionado é dividido pelo número de cartões em funcionamento do tipo apresentado a que está ligado. Uma iniciativa de 50 000 que melhora duas capacidades acrescenta 25 000 a cada uma, pelo que os retângulos somam o total.

A parcela é uma propriedade do panorama, não da vista: restringir o relatório a alguns cartões ou detalhar um retângulo não a altera. Os cartões que não tem permissão para ver nunca contam, nem como origem de custo nem no número pelo qual um custo é dividido. A escolha é guardada com o relatório.

Um pequeno **ícone de ajuda (?)** ao lado do seletor explica as duas opções de atribuição ao passar o rato.

A lista de opções é gerada a partir do seu metamodelo — os tipos de relação e os campos de custo são descobertos no momento de renderização, pelo que qualquer tipo de cartão ou relação personalizada que adicione passa a ser automaticamente uma Origem dos custos válida.

### Detalhar um retângulo

Sempre que pelo menos uma Origem de custos estiver ativa, os retângulos do mapa de árvore tornam-se **clicáveis**. Ao clicar num deles, o gráfico é substituído pelo detalhamento do custo desse retângulo — os cartões relacionados que contribuíram para a sua consolidação, dimensionados pelo seu custo direto. Acima do gráfico aparece uma trilha de navegação, p. ex. **Todas as Aplicações › NexaCore ERP**; clique em qualquer segmento para voltar.

- **Uma única Origem de custos ativa** — o detalhamento mostra um mapa de árvore dos cartões relacionados (por exemplo, ao clicar em *NexaCore ERP* com `Componente de TI · Custo anual total` marcado são mostrados os Componentes de TI ligados ao NexaCore ERP, dimensionados pelo seu custo anual).
- **Várias Origens de custos ativas** — o detalhamento mostra **um mapa de árvore por origem lado a lado** (1 coluna em ecrãs estreitos, 2 em ecrãs largos). Cada painel tem o seu próprio cabeçalho, o seu próprio total e a sua própria `% do total` na dica de ferramenta — assim os diferentes tipos de cartão mantêm a sua escala em vez de serem comprimidos num único gráfico.

Com **Em partes iguais**, os cartões detalhados mostram a sua parcela no retângulo em que clicou, pelo que o total do painel é igual ao custo desse retângulo.

A seleção de Origem de custos e os restantes filtros são preservados durante o detalhamento, e o nível de detalhamento faz parte da configuração do relatório guardado — guardar um relatório enquanto se está a detalhar reabre-o diretamente nesse nível. Sem uma Origem de custos ativa, um clique num retângulo abre antes o painel lateral do cartão (não há nada a decompor).

**Limitar a cartões específicos** — O chip ao lado do seletor de tipo abre um seletor: escolha um ou mais cartões e o treemap, os totais e a tabela limitam-se a esses e a tudo o que está abaixo deles. O chip fica oculto enquanto estiver dentro de um retângulo, pois esse detalhe já o levou a outro tipo de cartão; saia dele e o âmbito continua lá.

## Relatório de Matriz

![Relatório de Matriz](../assets/img/pt/35_relatorio_matriz.png)

O **Relatório de Matriz** cria uma **grade de referência cruzada** entre dois tipos de card. Por exemplo:

- **Linhas** — Aplicações
- **Colunas** — Capacidades de Negócio
- **Células** — Indicam se um relacionamento existe (e quantos)

Isso é útil para identificar lacunas de cobertura (capacidades sem aplicações de suporte) ou redundâncias (capacidades suportadas por muitas aplicações).

Utilize o botão **Ocultar cartões sem relações** para ocultar linhas e colunas de cards que não têm relações, mantendo apenas os cards que participam em pelo menos uma relação. A visualização completa que mostra todos os cards continua a ser o comportamento predefinido.

### O que cada célula mostra

O controlo **Exibição da célula** oferece quatro opções:

- **Existe (ponto)** — um ponto onde exista uma relação.
- **Contagem (mapa de calor)** — quantas relações existem, sombreadas conforme a densidade.
- **Valores (códigos)** — uma letra colorida por cada valor da relação, com uma legenda acima da grelha. Ideal para uma matriz grande.
- **Valores (rótulos)** — os nomes dos valores por extenso. As colunas alargam-se, pelo que se adequa a uma matriz mais pequena.

As letras e os nomes vêm dos atributos que os seus tipos de relação declaram, no seu próprio idioma. Uma relação CRUD lê-se `C R U D`; uma relação de propriedade mostra os seus próprios valores. Adicione um valor a um tipo de relação no [metamodelo](../admin/metamodel.md) e ele aparece aqui sem mais configuração. Uma célula de grupo recolhido mostra sempre uma contagem, porque pode abranger muitos valores diferentes — expanda um nível para os ver.

Um card com filhos na hierarquia pode também ter relações próprias. Quando tem, recebe uma linha (ou coluna) só sua, com o rótulo **(ele próprio)**, logo abaixo do seu cabeçalho de grupo, para que essas relações tenham onde aparecer em vez de se perderem entre o pai e os filhos. Ao recolher o nível, passam a ser contadas na célula do grupo juntamente com as dos filhos.

### Filtrar por relação

A barra de filtros acima da grelha restringe a matriz às relações que lhe interessam:

- **Tipo de relação** — quando os dois tipos de card estão ligados em ambos os sentidos.
- **Direção** — se o card da linha é a origem ou o destino da relação.
- **Valores** — um filtro por cada atributo declarado pelos tipos de relação, incluindo «(vazio)» para relações cujo valor nunca foi definido.

Ao filtrar, as células dos cards que já não correspondem ficam vazias, pelo que ativar **Ocultar cartões não correspondentes** deixa apenas os que correspondem. Alguns exemplos:

- Aplicação × Objeto de dados, filtrado por *Criar* — que aplicações são o sistema de referência de cada objeto de dados.
- Aplicação × Interface, filtrado por direção — quem publica uma interface e quem a consome.
- Organização × Aplicação, filtrado por *Proprietário* — o mapa de propriedade, sem os utilizadores a sobrecarregá-lo.

### Encontrar lacunas de cobertura

Dois mosaicos contam os cards de cada eixo que não têm qualquer relação. **Mostrar apenas lacunas** reduz a grelha exatamente a esses — as capacidades que ninguém suporta, os objetos de dados que ninguém mantém.

### Orientar-se numa matriz grande

**Procurar linha** e **Procurar coluna** filtram os eixos por nome; um elemento pai permanece visível quando um dos seus filhos corresponde. O botão de troca na barra de título inverte os dois eixos.

### Exportar

A exportação para Excel produz duas folhas: a grelha tal como aparece no ecrã e uma linha por relação com os seus valores distribuídos por colunas — a folha sobre a qual construir uma tabela dinâmica. A exportação para PowerPoint capta a imagem.

**Limitar cada eixo** — Cada eixo tem o seu próprio chip junto ao seletor de tipo, para que possa pedir *estas capacidades × estas aplicações*. Os indicadores acima da grelha seguem o âmbito, pelo que os números descrevem sempre o que está a ver. Mudar o tipo de um eixo limpa o âmbito desse eixo; ao transpor, os dois âmbitos trocam juntamente com os eixos.

## Relatório de Qualidade dos Dados { #data-quality-report }

![Relatório de Qualidade dos Dados](../assets/img/pt/33_relatorio_qualidade_dados.png)

O **Relatório de Qualidade dos Dados** é um **painel de completude** que mostra quão bem seus dados de arquitetura estão preenchidos. Baseado nos níveis de importância configurados na aba **Qualidade dos dados** de cada tipo de card (cada campo mais os fatores integrados Descrição, Ciclo de vida, Relações obrigatórias, Etiquetas obrigatórias e Partes interessadas):

- **Pontuação geral** — Qualidade média dos dados em todos os cards
- **Por tipo** — Detalhamento mostrando quais tipos de card têm melhor/pior completude
- **Cards individuais** — Lista de cards com menor qualidade de dados, priorizados para melhoria

Cards com um **campo obrigatório** ou um atributo integrado obrigatório vazio, ou com um papel de parte interessada obrigatório que ninguém detém, sempre pontuam **0%** — o cálculo ponderado só é retomado quando todos os elementos obrigatórios estiverem preenchidos — assim, a lista de pontuações mais baixas mostra exatamente os cards cujos dados obrigatórios ainda faltam.

### Aprofundar num número

Cada valor do relatório é uma porta de entrada, não apenas uma leitura:

- **Clique num segmento de barra** em *Completude por tipo* — abre-se um painel à direita com os cards desse tipo naquela faixa (Completo, Parcial ou Mínimo).
- **Clique numa barra** em *Completude média por tipo*, ou numa linha da vista de tabela, para listar todos os cards desse tipo.
- **Clique no bloco Órfãos ou Desatualizados** para listar os cards por trás daquela contagem.

No painel, clique num card para abrir o seu painel de detalhe, ou carregue em **Ver no inventário** para continuar no [Inventário](inventory.md) — que chega agrupado por qualidade dos dados, com a faixa clicada expandida e as restantes recolhidas ao lado, para começar a corrigir registos de imediato. Os painéis Órfãos e Desatualizados ligam ao filtro correspondente do inventário, em todos os tipos de ficha.

O relatório termina com o gráfico **Cobertura de fim de vida**: para aplicações e componentes de TI, quantos têm um fim de vida ligado a partir do endoflife.date, introduzido à mão, ou não registado de todo. Clique num segmento para listar os cartões correspondentes; a partir do painel **Não registado**, **Ver no inventário** abre exatamente esses componentes no [Inventário](inventory.md), onde o filtro **Fim de vida** permite tratá-los.

## Relatório de Fim de Vida (EOL)

![Relatório de Fim de Vida](../assets/img/pt/32_relatorio_eol.png)

O **Relatório de EOL** mostra o status de suporte de produtos tecnológicos vinculados através do recurso de [Administração de EOL](../admin/eol.md):

- **Distribuição de status** — Quantos produtos estão Suportados, Aproximando-se do EOL ou em Fim de Vida
- **Linha do tempo** — Quando os produtos perderão suporte
- **Priorização de risco** — Foque em componentes de missão crítica que se aproximam do EOL
- **Fonte** — Cada item provém do endoflife.date, de um dos seus [produtos EOL personalizados](../admin/eol.md) (com o distintivo **Produto personalizado**) ou de uma data de fim de vida introduzida à mão (com o distintivo **Manual**). O filtro **Fonte** limita o relatório a uma delas.
- **Sem dados de fim de vida** — Cartões de um tipo que rastreia o fim de vida (Aplicações e Componentes de TI, salvo se um administrador o [alterou](../admin/eol.md#fim-de-vida-em-outros-tipos-de-card)) sem ligação ao endoflife.date (nem a um produto EOL personalizado) nem data de fim de vida própria. São listados com o estado **Sem dados de fim de vida**; carregue no bloco com o mesmo nome para mostrar apenas esses e carregue novamente para trazer os restantes de volta. Uma data mantida à mão no ciclo de vida conta como registada, pelo que um componente já avaliado não reaparece aqui.

## Relatórios Salvos

![Galeria de Relatórios Salvos](../assets/img/pt/36_relatorios_salvos.png)

Salve qualquer configuração de relatório para acesso rápido posterior. Relatórios salvos incluem uma miniatura de pré-visualização e podem ser compartilhados em toda a organização.

## Exportando relatórios

Todos os relatórios suportam **Exportar para Excel (.xlsx)** e **Exportar para PowerPoint (.pptx)** a partir do menu **⋮** na barra de título (ao lado de Imprimir e Copiar link); o [Relatório da iniciativa](ppm.md#initiative-report) oferece apenas PowerPoint.

- **Excel** — Gera uma planilha por tabela de dados atualmente exibida, com colunas dimensionadas automaticamente e formatação de moeda / número preservada. Alterne para a **visualização de tabela** antes de exportar para capturar as linhas subjacentes.
- **PowerPoint** — Gera uma apresentação cujo primeiro slide combina o título do relatório, o carimbo de data/hora de geração, o resumo dos filtros ativos e o gráfico ao vivo em qualidade de apresentação. Nos relatórios com gráficos longos (como os relatórios de Portfólio, Mapa de Capacidades, Ciclo de Vida e Qualidade dos Dados), um gráfico que não cabe continua em slides seguintes, dividido entre linhas; as tabelas de dados em si vão para a exportação Excel.

Enquanto uma exportação está sendo gerada, o botão **⋮** mostra um indicador de carregamento; se ela falhar, uma mensagem informa isso e você pode tentar novamente.

Os filtros e agrupamentos ativos no momento da exportação são registrados no slide de título ou no cabeçalho, mantendo as exportações autoexplicativas.

## Mapa de Processos

O **Mapa de Processos** visualiza o cenário de processos de negócio da organização como um mapa estruturado, mostrando categorias de processos (Gestão, Core, Suporte) e seus relacionamentos hierárquicos.

**Limitar a processos específicos** — O chip ao lado de *Profundidade de visualização* abre um seletor: escolha um ou mais processos e o mapa mostra apenas esses e tudo o que está abaixo deles. Os subprocessos são incluídos automaticamente e a **Profundidade de visualização** conta a partir da sua seleção. O zoom por clique continua a funcionar, agora dentro do âmbito. É um controlo diferente da linha **Âmbito** abaixo, que filtra por Organização ou Contexto de Negócio relacionado.
