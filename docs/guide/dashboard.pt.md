# Painel Principal

O Painel Principal é a primeira tela que você vê após fazer login. Ele fornece uma **visão geral rápida** de todo o status da arquitetura empresarial.

![Painel Principal - Visão Superior](../assets/img/pt/01_painel.png)

## Barra de Navegação Superior

Na parte superior da tela, você encontrará a **barra de navegação principal** com os seguintes elementos:

- **Turbo EA** (logo): Clique para retornar ao Painel Principal de qualquer seção
- **Painel**: Visão geral do status da arquitetura
- **Inventário**: Listagem completa de todos os cards
- **Relatórios**: Relatórios visuais e analíticos
- **BPM**: Business Process Management (se habilitado)
- **Diagramas**: Editor visual de diagramas de arquitetura
- **Entrega EA**: Gestão de iniciativas de arquitetura
- **Tarefas**: Tarefas pendentes e pesquisas atribuídas
- **Pesquisar cards**: Barra de busca rápida com autocompletar
- **+ Criar**: Botão para criar rapidamente novos cards
- **Sino de notificações**: Alertas do sistema e [notificações](notifications.md)
- **Ícone de perfil**: Seleção de idioma, alternância de tema, preferências de notificação e acesso à administração
- **Apoiar**: Um botão roxo a rosa ao lado do número da versão no menu de perfil abre uma caixa de diálogo que explica por que o patrocínio é importante, com uma ligação para o blogue e opções únicas ou mensais através do GitHub Sponsors

## Painéis e widgets

A página inicial é composta por **painéis**, apresentados como abas no topo da página. O Turbo EA inclui três painéis:

| Painel | O que mostra |
|--------|--------------|
| **Visão geral** | O estado de todo o panorama: blocos de KPI, gráficos, os tipos de card para explorar e a atividade mais recente |
| **Meu espaço** | Tudo o que lhe foi atribuído — favoritos, papéis, tarefas, pesquisas, as suas alterações recentes (ver [Aba «Espaço de trabalho»](#workspace-tab)) |
| **Administração** | Atividade dos utilizadores, cobertura de partes interessadas, aprovações em espera e o diretório de partes interessadas (ver [Aba «Administração»](#admin-tab-stakeholder-directory)) |

Cada painel é uma grelha de **widgets**. Só vê os widgets que o seu papel permite — os widgets da Visão geral exigem a permissão `reports.ea_dashboard`, os de Administração exigem `admin.users` — e uma aba desaparece quando nenhum dos seus widgets lhe é visível. Os administradores podem alterar os painéis integrados e adicionar os seus próprios (ver [Personalizar painéis](#customizing-dashboards)).

Clique no ícone de **alfinete** de uma aba para a tornar o painel que abre ao entrar no Turbo EA.

## Blocos de KPI

A fila de blocos no topo do painel Visão geral mostra os números principais do panorama:

- **Total de cards**: número de todos os componentes registados na plataforma
- **Qualidade média dos dados**: a completude média de todos os cards — clique para abrir o [relatório de Qualidade de dados](reports.md)
- **Aprovados** e **Quebrados**: quantos cards têm cada status de aprovação

Cada bloco mostra uma **seta de tendência** que compara o valor de hoje com o do início da janela de comparação — 30 dias, ou menos enquanto o histórico ainda está a ser recolhido. A legenda sob os blocos indica a janela efetivamente utilizada. Os instantâneos são feitos todos os dias às 02:00 UTC. As tendências descrevem todo o panorama, pelo que só são mostradas aos utilizadores que podem ler todos os cards; um utilizador cujo papel oculta alguns cards vê o valor sem a seta.

![Painel Principal - Visão Inferior com Gráficos](../assets/img/pt/02_painel_inferior.png)

## Gráficos e listas

Abaixo dos blocos, o painel Visão geral mostra:

- **Cards por tipo**: a proporção de cada tipo de card no seu panorama
- **Status de aprovação**: quantos cards estão aprovados, pendentes, quebrados ou rejeitados
- **Distribuição de completude**: quantos cards se encontram em cada faixa de qualidade de dados
- **Visão geral do ciclo de vida**: quantos cards estão em cada fase do ciclo de vida
- **Explorar por tipo**: cada tipo de card com a sua contagem — clique num para abrir o [Inventário](inventory.md) pré-filtrado por esse tipo
- **Atividade recente**: um feed das últimas alterações — quem editou o quê e quando
- **Classificação da qualidade dos dados**: as pessoas que mantêm os seus cards completos (ver abaixo)
- **Qualidade dos dados por tipo de ficha**: um radar da qualidade média dos dados de cada tipo de ficha, para que os tipos mais fracos se destaquem
- **Aplicações por modelo TIME**: uma rosca das aplicações pela sua classificação TIME (Tolerate, Invest, Migrate, Eliminate) — clique numa fatia para abrir essas aplicações no Inventário

Os dois últimos chegaram com a versão 2.232.0. Uma instalação existente mantém a Visão geral que tem: adicione-os em **Adicionar widget** ou use **Repor o padrão** (ver [Gerir painéis](#managing-dashboards)). Aplicações por modelo TIME fica de fora quando o tipo de ficha Aplicação ou o seu campo Modelo TIME já não existe.

**Atividade recente** também lista o que acontece às decisões e aos Statements of Architecture Work — uma decisão criada ou vinculada a um card, assinaturas solicitadas, assinadas, recolhidas ou rejeitadas, um comentário publicado — aos leitores que os podem abrir: os eventos de decisões exigem `adr.view` e os de SoAW `soaw.view`. Os eventos de revisão são guardados a partir da versão 2.200.0; os anteriores nunca foram armazenados.

As alterações aos [diagramas](diagrams.md) de desenho livre — criados, atualizados ou eliminados — também são listadas, e um clique abre o diagrama (um diagrama eliminado é indicado pelo nome, sem ligação). Só são mostradas aos leitores que podem ver diagramas (`diagrams.view`).

Clicar numa barra ou numa fatia de um gráfico abre o que está por trás: o [Inventário](inventory.md) filtrado por esses cards para um tipo de card ou um status de aprovação, o relatório de Ciclo de vida para uma fase do ciclo de vida, o relatório de Qualidade de dados para uma faixa de completude.

### Classificação da qualidade dos dados

A **Classificação da qualidade dos dados** ordena as pessoas que têm um papel de stakeholder em cards. Por predefinição, ordena-as pela **qualidade média dos dados** dos seus cards; mude para **número de cards** para ver quem tem mais. Cada linha mostra a posição da pessoa, o seu nome, uma barra na cor da faixa de qualidade dos dados da sua média, a média e quantos cards detém. As pessoas com o mesmo valor partilham a posição.

Uma pessoa aparece quando detém um **número mínimo de cards** (três por predefinição), para que um único card perfeito não lidere a classificação. Um card conta uma vez por pessoa, independentemente de quantos papéis tenha nele, e só contam os cards ativos. Por predefinição, só contam os papéis relevantes para a qualidade dos dados — um papel passivo como *Observer* nunca garante um lugar; as definições do widget permitem restringi-la a alguns tipos de card ou papéis, ou contar todos os papéis. Os utilizadores desativados nunca aparecem. A classificação é calculada para si: um card que não tem permissão para ver não soma à contagem de ninguém nem altera a sua média, pelo que dois leitores com permissões diferentes podem ver valores diferentes. Só são mostrados os nomes, nunca os endereços de e-mail.

A classificação requer a permissão `reports.ea_dashboard`, tal como o resto do painel Visão geral, e um painel pode conter várias — uma por tipo de card, por exemplo.

![Painel - Classificação da qualidade dos dados](../assets/img/pt/04_painel_classificacao_qualidade.png)

## Aba «Espaço de trabalho» { #workspace-tab }

O painel **Meu espaço** reúne tudo o que lhe foi atribuído: favoritos, relatórios salvos, tarefas, pesquisas pendentes, os cards que criou, atividade recente nos seus cards e a secção **Cards em que tenho um papel**. Cada um destes elementos é um widget, pelo que um administrador pode reorganizá-los ou colocá-los noutro painel.

Esta última secção agrupa os cards pelo papel de parte interessada que desempenha (Application Owner, Business Owner, etc.) e lista os cards sob cada papel. Se o seu papel conceder a permissão `stakeholders.view` (papéis admin, member e viewer por predefinição), um pequeno ícone de **pesquisa de pessoa** junto ao título da secção permite apontá-la para **outra pessoa**: escolha um utilizador no preenchimento automático e a secção é recarregada com os papéis e os cards desse utilizador. O título muda para «Papéis de {name}». Clique no pequeno ícone de fechar para voltar aos seus próprios papéis. Útil para responder a «pelo que é responsável esta pessoa?» com um clique.

### Visualizações do inventário

O widget **Visualizações do inventário** lista num painel as suas [visualizações do inventário](inventory.md) guardadas. Não está em nenhum dos painéis integrados: adicione-o a partir da gaveta **Adicionar widget** (ver [Adicionar e restaurar widgets](#adicionar-e-restaurar-widgets)), onde se encontra com os widgets de **Meu espaço**.

Mostra até seis visualizações, as mais recentes primeiro. Cada linha inclui o ícone do tipo de card da visualização, o seu nome e, numa segunda linha, o seu tipo de card — ou, no caso de uma [visualização de consulta](inventory.md#query-views), o seu caminho seguido do número das suas condições. Um cubo assinala uma visualização de consulta, ou um robô quando foi criada por um assistente de IA, e um ícone de globo ou de grupo assinala uma visualização pública ou partilhada. Clique numa linha para abrir a visualização no inventário; **Ver tudo** abre o inventário.

![Widget Visualizações do inventário](../assets/img/pt/04b_painel_vistas_inventario.png)

O seu botão de engrenagem define **Visualizações a listar** — **Todas as visualizações que posso abrir**, **As minhas visualizações** ou **Visualizações partilhadas comigo** — e um interruptor **Apenas visualizações de consulta**, com uma pré-visualização em direto do resultado. Um painel pode conter o widget mais de uma vez, por exemplo **As minhas visualizações** ao lado de **Visualizações partilhadas comigo**. Uma função que não pode abrir visualizações guardadas vê uma mensagem curta em vez da lista.

## Aba «Administração» — Diretório de partes interessadas { #admin-tab-stakeholder-directory }

O painel **Administração** é mostrado aos papéis com `admin.users`. Além dos seus blocos de KPI (utilizadores ativos, cards sem partes interessadas, tarefas em atraso, aprovações bloqueadas, qualidade geral) e das suas listas (principais colaboradores, cobertura de partes interessadas, utilizadores inativos, pipeline de aprovação, atividade do sistema, tarefas não atribuídas), termina com um widget **Diretório de partes interessadas**. Lista cada tipo de card que tem pelo menos uma parte interessada, com o número de titulares distintos. Expanda um tipo de card para ver os seus papéis e, dentro de cada papel, os utilizadores que o ocupam, juntamente com o número de cards que cobrem. Clique no chip de um utilizador para expandir a sua lista de cards no próprio local — cada nome de card é ele próprio um link para a página de detalhe do card. Toda a árvore (tipo de card → papel → utilizador → cards) chega numa única chamada, pelo que a navegação é instantânea. Os **Utilizadores ativos** e os **Utilizadores inativos** baseiam-se na mesma hora que o **Último login** em Utilizadores e papéis: o último início de sessão de um utilizador ou a última utilização de uma sessão iniciada.

Um **filtro por nome** no topo do widget restringe a árvore aos utilizadores cujo nome ou e-mail corresponde ao texto escrito; os tipos de card correspondentes expandem-se automaticamente para que os resultados fiquem visíveis sem um clique adicional. Use-o para responder a «onde aparece a Alice na organização?» em um segundo.

Para além do diretório, um pequeno **popover ao passar o cursor** abre-se sempre que o cursor pára sobre o nome de uma parte interessada noutro ponto da aplicação — na aba Partes interessadas de um card, no responsável por um risco no Registo de riscos ou na página de detalhe do risco — e mostra o portefólio completo desse utilizador agrupado por papel. Clique em qualquer card no popover para ir até ele. O popover só obtém os dados uma vez por utilizador e por sessão.

## Personalizar painéis { #customizing-dashboards }

Os utilizadores cujo papel concede `admin.dashboards` (**Gerir os painéis da página inicial** — o papel Admin por predefinição) podem alterar todos os painéis e criar novos. Todos os outros veem os painéis tal como estão configurados.

![Painel - Modo de personalização](../assets/img/pt/03_painel_personalizar.png)

### Modo de personalização

Clique em **Personalizar**, junto às abas dos painéis, para editar o painel atual. O esquema tem 12 colunas de largura; numa janela mais estreita os widgets reorganizam-se em seis colunas, e num telemóvel numa só, pela ordem em que estão dispostos. No modo de personalização:

- **Mova** um widget arrastando-o pela sua pega; a grelha tem 12 colunas de largura e os outros widgets abrem espaço.
- **Redimensione** um widget a partir do seu limite direito, do limite inferior ou do canto, com o rato ou por toque (num telemóvel ou tablet na vertical, o layout é só de leitura). O widget ao lado ajusta-se enquanto arrasta: estreita quando o vizinho cresce e volta a alargar quando este diminui; se já não puder estreitar mais, passa para a linha seguinte. As linhas abaixo descem e voltam a subir por si próprias. O widget ajusta-se à grelha enquanto o arrasta e, no modo de personalização, a página mantém quatro linhas vazias abaixo do último widget, para que a última linha possa ser esticada; desloque-se primeiro até a pega ficar bem dentro da janela.
- **Remova** um widget com o seu botão de fechar.
- **Configure** um bloco de KPI, um gráfico, o feed de atividade ou uma classificação da qualidade dos dados ou um widget de [Visualizações do inventário](#visualizacoes-do-inventario) com o seu botão de engrenagem.
- **Desfaça** e **refaça** as alterações: **Desfazer** e **Refazer** percorrem passo a passo as alterações feitas desde que Personalizar foi aberto (um movimento, redimensionamento, adição, remoção ou configuração de cada vez) — com os dois botões da barra de ferramentas ou com Ctrl+Z / Ctrl+Shift+Z (⌘ num Mac). **Descartar** continua a eliminá-las todas de uma só vez.

Clique em **Salvar** para manter as alterações para todos, ou em **Descartar** para voltar ao painel como estava.

### Adicionar e restaurar widgets

**Adicionar widget** abre uma gaveta com todos os widgets, agrupados em **KPIs**, **Gráficos**, **Visão geral**, **Meu espaço** e **Administração**. Clique num para o adicionar ao painel; um bloco de KPI ou um gráfico abre primeiro a sua configuração. Alguns widgets estão apenas no catálogo e em nenhum painel integrado — a lista de [Visualizações do inventário](#visualizacoes-do-inventario), por exemplo. Todos os widgets integrados permanecem no catálogo, pelo que um widget removido por engano — **Atividade recente**, por exemplo — é restaurado adicionando-o novamente. Os widgets que só podem aparecer uma vez num painel ficam a cinzento e marcados como já adicionados quando estão presentes.

Um widget mantém a sua própria permissão onde quer que seja colocado: um widget de Administração adicionado ao painel Visão geral continua a ser mostrado apenas aos utilizadores com `admin.users`.

### Configurar um bloco de KPI

Um bloco de KPI mostra uma das métricas integradas (total de cards, qualidade dos dados, tarefas abertas, etc.) ou um valor que você define:

- **Tipo de card** (opcional): contar apenas os cards de um tipo, opcionalmente restringidos a um subtipo, um status de aprovação, uma fase do ciclo de vida ou os [filtros](#filters) abaixo.
- **Medida**: **Número** de cards, **Soma** ou **Média** de um campo numérico, de custo ou de percentagem desse tipo ou de um [indicador](#measures), ou uma **Quota** — a contagem restringida como percentagem dos mesmos cards sem os filtros (por exemplo, a quota de aplicações aprovadas).
- **Um aumento é**: **Bom** ou **Mau** — define se uma tendência ascendente é mostrada a verde ou a vermelho.
- **Minigráfico**: desenha sob o número os últimos 30 valores diários do bloco.
- **Valor secundário**: para uma contagem restringida, mostra **de N** (a contagem sem filtros) ou a **quota do total** junto ao número.

Um novo bloco de KPI regista o seu primeiro valor no momento em que o painel é salvo, pelo que a sua tendência começa no dia seguinte. Uma soma ou média de um campo de custo só é mostrada aos utilizadores que podem ver os custos, conta apenas os cards ativos no ano fiscal em curso (a regra usada pelo relatório de custos) e indica esse ano sob o valor. O orçamento ou o custo real de uma iniciativa conta apenas as suas linhas PPM desse ano quando as tem, como no [relatório de custos](reports.md). A tendência de um bloco destes foi reiniciada uma vez com essa alteração (versão 2.203.2): o histórico registado da forma antiga foi removido, pelo que o bloco não mostra tendência até ser captado um novo ponto de comparação.

Os blocos alimentados por um relatório de módulo (riscos em aberto, riscos em atraso, pontuação de conformidade, iniciativas em risco, processos sem diagrama) constam do catálogo quando o módulo está ativado e tem a respetiva permissão; não mostram tendência, porque os relatórios de módulo não guardam histórico.

### Configurar um gráfico

Um gráfico agrupa os cards por uma **dimensão** e mede cada grupo com uma **medida**:

| Dimensão | Agrupa os cards por |
|----------|---------------------|
| **Tipo de card** | Tipo de card |
| **Subtipo** | Subtipo do tipo de card escolhido |
| **Status de aprovação** | Aprovado, pendente, quebrado, rejeitado |
| **Fase do ciclo de vida** | A fase atual do ciclo de vida |
| **Qualidade dos dados** | Faixa de qualidade de dados (0–25 %, 25–50 %, …) |
| **Mês de criação** | Mês em que o card foi criado |
| **Um campo** | Qualquer campo de seleção única ou de sim/não do tipo de card escolhido |
| **Cada card** | Um grupo por card do tipo escolhido — um treemap do custo por aplicação, as aplicações com mais componentes de TI. Os maiores grupos são mantidos (**Categorias apresentadas (no máximo)**, vinte por predefinição, até duzentas) e o resto é agrupado em *Outros* — ou deixado de fora de uma média ou de uma percentagem, que não podem ser somadas. Quando isso acontece, o widget indica-o sob o gráfico: «A mostrar os 20 maiores cards; 37 outros estão em «Outros»». Clicar num card abre-o |
| **Card relacionado** | O card na outra extremidade de um tipo de relação — aplicações por organização, componentes de TI por fornecedor, custo por capacidade de negócio. Um card ligado a vários cards relacionados conta em cada um; os cards sem ligação ficam em *Nenhum*; os vinte maiores grupos são mantidos e o resto é agrupado em *Outros* |
| **Cobertura de EOL** | Se uma aplicação ou um componente de TI tem uma ligação a endoflife.date, uma data de fim de vida manual, ou nenhuma das duas |
| **Mês de entrada em produção** / **Mês de fim de vida** | O mês em que cai a data de ativação ou de fim de vida do card, ao longo de 18 meses: seis para trás e onze para a frente — entradas em produção por mês, ou um calendário de fim de vida |

O menu de dimensões está agrupado: **Ficha**, **Datas**, **Campos**, **Fichas relacionadas** e **Saúde**.

#### Indicadores { #measures }

A medida é o **Número de cards**, a **Soma** ou a **Média** de um campo numérico, de custo ou de percentagem, ou de um destes indicadores: as **relações de um tipo** em cada card (quantos componentes de TI uma aplicação utiliza) ou a sua pontuação de **qualidade dos dados**. **Quota** mostra, por grupo, a contagem restringida como percentagem da contagem sem filtros. Só são oferecidos os tipos de card que pode ler, e os campos de custo apenas aos utilizadores que podem ver os custos; um custo conta apenas os cards ativos no ano fiscal em curso, e o gráfico indica esse ano. O orçamento ou o custo real de uma iniciativa conta apenas as suas linhas PPM desse ano quando as tem.

#### Filtros { #filters }

Além de um status de aprovação e de uma fase do ciclo de vida, um gráfico ou KPI pode ser restringido aos cards **órfãos** (sem qualquer relação), **desatualizados** (sem atualização há 90 dias), **sem partes interessadas**, com um fim de vida **em falta**, ou que **têm** ou **não têm** uma relação de um determinado tipo — com as mesmas definições que os filtros do Inventário e o relatório de qualidade dos dados utilizam.

| Gráfico | Ideal para |
|---------|------------|
| **Barras** / **Colunas** | Comparar grupos, na horizontal ou na vertical |
| **Colunas empilhadas** | Duas dimensões como barras empilhadas com legenda — tipo de card por fase do ciclo de vida, nível de capacidade por status de aprovação |
| **Barras empilhadas** | A forma horizontal das colunas empilhadas, para duas dimensões cuja primeira tem nomes longos — aplicações por organização por fase do ciclo de vida |
| **Linhas** | Uma tendência ao longo do tempo, como os cards criados por mês |
| **Área** | Uma linha com a área por baixo preenchida — uma tendência ao longo do tempo, incluindo o histórico de um KPI |
| **Pizza** / **Rosca** | Partes de um todo |
| **Radar** | Várias categorias comparadas numa só forma — a qualidade média dos dados de cada tipo de ficha; com uma segunda dimensão, uma forma por valor (ver abaixo) |
| **Bolhas** | As fichas de um tipo colocadas em duas medidas, com uma terceira opcional para o tamanho de cada bolha (ver abaixo) |
| **Mapa de calor de calendário** | Quantas fichas foram alteradas em cada dia dos últimos três meses (ver abaixo) |
| **Mapa** | Onde estão as fichas: um ponto por cidade ou país, lido de um campo de localização — organizações dimensionadas por número de colaboradores, uma divisão de cada vez (ver abaixo) |
| **Indicador** | Uma taxa face a uma meta: uma proporção (as aplicações aprovadas), a qualidade média dos dados, um campo de percentagem ou uma pontuação de conformidade num mostrador de 0–100, ou uma contagem ou soma face a uma **Meta**. Dois limiares (**Aviso acima de**, **Bom acima de**) dividem o mostrador em faixas vermelha, âmbar e verde, invertidas quando um aumento é mau; dois indicadores prontos a usar, **Qualidade dos dados** e **Aplicações aprovadas**, estão no catálogo |
| **Mapa de calor** | Duas dimensões em simultâneo — por exemplo, a fase do ciclo de vida face ao status de aprovação; **Mostrar os valores no gráfico** imprime o valor em cada célula |
| **Treemap** | Partes quando há muitos grupos; **Mostrar os valores no gráfico** imprime o valor em cada bloco |
| **Sankey** | O fluxo de um tipo de relação entre os cards que liga, com uma dimensão à sua escolha em cada extremidade |

Um diagrama Sankey recebe um tipo de relação e agrupa **cada extremidade** separadamente: por tipo de card, subtipo, status de aprovação, fase do ciclo de vida, qualidade dos dados, um campo do tipo dessa extremidade ou os **próprios cards** — Organização → Aplicação mostra que organizações usam que aplicações, mantendo os vinte maiores cards de cada extremidade e agrupando o resto em *Outros*; o widget indica-o sob o gráfico quando isso acontece, e **Categorias apresentadas (no máximo)** aumenta o limite. Clicar num nó de card abre o card.

Um **radar** desenha uma forma sobre os valores da sua dimensão, numa escala partilhada (0–100 para uma percentagem). **Depois por** é opcional: com uma segunda dimensão, desenha uma forma por valor dessa dimensão, no máximo as seis maiores, cada uma com a sua cor e uma legenda. Com menos de três categorias, é desenhado em barras: um radar sobre duas dimensões, em barras empilhadas. Clicar num radar não abre nada.

Um gráfico de **bolhas** mostra cada ficha do **Tipo de ficha** escolhido como uma bolha, pelo que o tipo de ficha é obrigatório:

- **Eixo horizontal (X)** e **Eixo vertical (Y)**: as duas medidas que colocam a bolha — um campo numérico, de custo ou de percentagem, o número de relações de um tipo ou a pontuação de qualidade dos dados. Uma ficha sem valor para qualquer uma delas é deixada de fora.
- **Tamanho da bolha** (opcional): uma terceira medida; valores maiores desenham bolhas maiores. Sem medida, todas as bolhas têm o mesmo tamanho.
- **Colorir por** (opcional): um valor que cada ficha tem uma única vez — subtipo, estado de aprovação, fase do ciclo de vida, qualidade dos dados, cobertura de fim de vida ou um campo de seleção única — com uma legenda.
- **Bolhas mostradas (no máximo)**: as fichas com os valores mais altos são mantidas, 100 por predefinição e até 500 — por tamanho quando há uma medida de tamanho, caso contrário pela medida horizontal; o widget indica quantas mais não são mostradas.

Linhas tracejadas marcam o meio de cada eixo (50 numa percentagem), dividindo o gráfico em quatro quadrantes — adequação técnica contra funcional, custo contra qualidade dos dados. Ao passar o cursor sobre uma bolha, vê a ficha e os seus valores; com o clique ativado, clicar abre a ficha. Os filtros do gráfico restringem as fichas como em qualquer gráfico. Uma medida de custo só é oferecida aos utilizadores que podem ver custos e conta apenas as fichas ativas no ano fiscal em curso, como todos os gráficos de custos.

Um **mapa de calor de calendário** tem uma célula por dia dos últimos 92 dias, sombreada conforme o número de fichas distintas alteradas nesse dia; a legenda por baixo indica o número de fichas alteradas em todo o período. É contado a partir do histórico de alterações, pelo que uma ficha editada em três dias diferentes conta em cada um deles. Uma alteração é a própria ficha ser criada, editada, arquivada ou restaurada, o seu estado de aprovação, as suas relações, etiquetas, partes interessadas ou documentos; um comentário, uma tarefa ou um inquérito enviado sobre a ficha não conta. A sua única definição é um **Tipo de ficha** opcional; mostra apenas as fichas que pode ver, e clicar num dia não abre nada.

Um **mapa** coloca as fichas de um **Tipo de ficha** num mapa-múndi, um ponto por local, lido de um campo de texto da ficha:

- **Campo de localização**: o campo de texto que contém a localização de cada ficha, escrita como **Cidade, País** — `Munich, Germany`, `Chicago, USA`. Um país sozinho (`Germany`), ou um país escrito por extenso depois de um local que a lista não conhece (`Flaach, Switzerland`), coloca a ficha nesse país, desenhado mais ténue; uma localização que nomeia várias cidades (`Munich & Berlin, Germany`) usa a primeira. Um estado dos EUA, uma província canadiana, um estado australiano ou uma nação do Reino Unido pode substituir o país (`Austin, TX`, `London, Ontario`, `Perth, Scotland`); quando a última parte pode significar dois países (`CA` é o Canadá e a Califórnia), a cidade decide, e se não estiver em nenhum dos dois a ficha não é colocada. Um código de duas ou três letras que a cidade não confirma é posto de lado em vez de ser lido como país, pois um cantão, um Land ou uma província partilha muitas vezes as suas letras com um: `Genève, GE` é Genebra, não a Geórgia, e `Milano, MI` é Milão. Pela mesma razão, um código depois de um local que a lista não conhece não coloca nada (`Satigny, GE`, `Smalltown, US`): a ficha é contada como não colocada até o país ser escrito por extenso. `St.` é lido como *Saint* ou *Sankt* (`St. Gallen`), e as vírgulas chinesa, japonesa e árabe separam as partes como a latina. Um marcador como `NA` ou `APAC`, ou um texto com mais de 200 caracteres, não é colocado. Os locais são procurados offline numa lista incluída das cidades do mundo com 15 000 habitantes ou mais e de todos os países, em inglês e nas grafias locais comuns (`München`, `Köln`), pelo que um mapa funciona sem ligação à Internet e nada é enviado para o exterior. As posições das cidades provêm do [GeoNames](https://www.geonames.org/), com licença CC BY 4.0. Só os tipos de ficha com um campo de texto podem ser mapeados.
- **Tamanho do ponto** (opcional): um campo numérico, de custo ou de percentagem. As fichas no mesmo local partilham um ponto, e o seu tamanho soma o campo nas fichas **sem nenhuma outra ficha colocada abaixo** delas na hierarquia — assim, o número de colaboradores de uma divisão não é contado de novo por cima do das suas equipas. Uma equipa sem valor próprio (ou, num custo, sem nenhum no ano fiscal atual) não oculta o da sua divisão. Uma equipa sem valor próprio (ou, num custo, sem nenhum no ano fiscal atual) não oculta o da sua divisão. Com **Número de cards**, o tamanho do ponto depende de quantas fichas lá estão.
- **Apenas abaixo de** (opcional): escolha uma ficha para a mostrar juntamente com tudo o que está abaixo dela na hierarquia. O seletor lista as fichas como uma árvore indentada, pelo que uma equipa se encontra sob a sua divisão. Dois mapas lado a lado, cada um sob a sua própria divisão, mostram onde fica cada divisão. A ficha é guardada pelo seu caminho de nomes (`NexaTech Industries / Sales`) tal como a hierarquia lho mostra, não por um id interno, pelo que o widget continua a funcionar após uma transferência de espaço de trabalho; se a ficha for renomeada ou movida, ou se não tiver permissão para a ver, o widget indica-o — escolha-a de novo. Como o nome é guardado com o widget, todas as pessoas que podem abrir o painel podem lê-lo, incluindo as que talvez não possam ver a própria ficha: não restrinja um painel amplamente partilhado a uma ficha cujo nome seja confidencial.

O mapa ajusta-se aos seus pontos; arraste para o deslocar. A roda do rato continua a deslocar o painel e não amplia o mapa. Passar o cursor sobre um ponto mostra o local, o seu tamanho e as fichas lá existentes; com o clique ativo, clicar num ponto que contém uma só ficha abre-a. Por baixo do mapa, o widget conta as fichas que não conseguiu colocar — passe o cursor sobre o número para ver as localizações que não reconheceu — e as fichas sem qualquer localização. Os filtros do gráfico restringem as fichas como em qualquer gráfico, e um tamanho por custo conta apenas as fichas ativas no exercício fiscal atual.

Os gráficos também podem representar um relatório de módulo: riscos por nível ou estado, pontuações de conformidade por regulamento, estado do calendário do PPM e maturidade do BPM constam do catálogo quando o módulo está ativado e tem a respetiva permissão. Um relatório de módulo pode ser desenhado como qualquer gráfico de uma só dimensão, incluindo radar e área, mas não como mapa de calor, gráfico empilhado, Sankey, bolhas, mapa de calor de calendário ou mapa. As etiquetas ainda não podem ser usadas como dimensão ou filtro.

Os gráficos prontos a usar estão na família **Gráficos** do catálogo, cada um oferecido quando o seu metamodelo tem os elementos necessários:

- **Aplicações por organização**, **Calendário de fim de vida**, **Fichas desatualizadas por tipo** e o diagrama Sankey **Organização → Aplicação**
- **Aplicações por modelo TIME**: uma rosca das aplicações por modelo TIME — oferecido quando o tipo Aplicação tem o seu campo Modelo TIME
- **Adequação funcional vs técnica**: um mapa de calor da adequação técnica das aplicações contra a sua adequação funcional, com a contagem em cada célula — oferecido quando o tipo Aplicação tem ambos os campos
- **Qualidade dos dados por tipo de ficha**: o radar do painel Visão geral
- **Fichas atualizadas por dia**: um mapa de calor de calendário de todos os tipos de ficha
- **Organizações num mapa**: cada organização colocada segundo a sua localização, dimensionada por número de colaboradores — oferecido quando o tipo Organização tem um campo de texto **location** (e um campo numérico **headCount** para o tamanho)

Ative o clique para permitir que os leitores abram o [Inventário](inventory.md) ou o relatório por trás de uma barra ou fatia (gráficos de barras, colunas, colunas empilhadas, barras empilhadas, linhas, área, pizza, rosca e treemap, os nós de ficha de um Sankey e as bolhas de um gráfico de bolhas e os pontos de uma só ficha de um mapa). **Mostrar os valores no gráfico** imprime o valor em cada barra, coluna, bloco ou célula (gráficos de barras, colunas, colunas empilhadas, barras empilhadas, treemap e mapa de calor). Uma pré-visualização na caixa de diálogo mostra o gráfico tal como vai aparecer.

### Gerir painéis { #managing-dashboards }

O menu **⋮** junto às abas atua sobre o painel atual:

| Ação | O que faz |
|------|-----------|
| **Novo painel** | Cria um painel vazio, pronto para ser preenchido com widgets |
| **Duplicar** | Copia o painel com todos os seus widgets — um bom ponto de partida para uma variante de um painel integrado |
| **Definições** | Nome, descrição, ícone e **Acesso**: os papéis autorizados a ver o painel. Deixe o acesso vazio para o mostrar a todos; o painel Admin integrado é fornecido com o acesso definido para os papéis que podem gerir utilizadores (o papel Admin numa instalação nova). Por baixo do campo são listadas as permissões de que os widgets do painel precisam: um papel sem elas não vê nada aí, independentemente do acesso. Os utilizadores com `admin.dashboards` veem sempre todos os painéis |
| **Ocultar** / **Mostrar** | Retira o painel das abas de todos os outros sem o eliminar |
| **Mover para a esquerda** / **Mover para a direita** | Altera a ordem das abas |
| **Repor o padrão** | Apenas painéis integrados: restaura os widgets e o esquema com que o Turbo EA é fornecido e, no painel Admin, as funções que o seu acesso lista |
| **Eliminar** | Apenas painéis personalizados: elimina o painel para todos |

Atualizar o Turbo EA nunca substitui um painel que tenha alterado. Quando uma versão melhora um painel integrado, **Repor o padrão** traz a nova versão. Um widget predefinido assente num tipo de ficha ou num campo que o seu metamodelo já não tem — Aplicações por modelo TIME sem o campo Modelo TIME do tipo Aplicação — fica de fora da reposição.

Cada alteração a um painel — criado, editado, duplicado, reposto ou eliminado, incluindo os widgets adicionados ou removidos — fica registada no [Registo de auditoria](../admin/audit-log.md#administrative-actions). Os painéis acompanham uma [transferência de workspace](../admin/workspace-transfer.md).
