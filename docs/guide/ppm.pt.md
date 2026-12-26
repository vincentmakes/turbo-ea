# Gerenciamento de Portfólio de Projetos (PPM)

O módulo **PPM** fornece uma solução completa de gerenciamento de portfólio de projetos para rastreamento de iniciativas, orçamentos, riscos, tarefas e cronogramas. Integra-se diretamente com o tipo de card Iniciativa para enriquecer cada projeto com relatórios de status, acompanhamento de custos e visualização Gantt.

!!! note
    O módulo PPM pode ser habilitado ou desabilitado por um administrador nas [Configurações](../admin/settings.md). Quando desabilitado, a navegação e funcionalidades do PPM ficam ocultas.

!!! tip
    O plano de um projeto (pacotes de trabalho, marcos, tarefas e dependências, com as suas referências externas), os relatórios de status, os riscos e os comentários de tarefas também podem ser lidos e mantidos a partir de um assistente de IA por meio do [servidor MCP](../admin/mcp.md#available-capabilities), com as mesmas permissões `ppm.view` / `ppm.manage`. Cada alteração é primeiro pré-visualizada; pacotes de trabalho, tarefas, relatórios e riscos só são excluídos aqui.

## Painel do Portfólio

![Painel do Portfólio PPM](../assets/img/pt/40_ppm_portfolio.png)

O **Painel do Portfólio** é o ponto de entrada principal para o PPM. Ele fornece:

- **Barra de KPIs** — O número de iniciativas, o orçamento total delas (quando os custos lhe são mostrados) e quantas estão No caminho, Em risco e Fora do caminho no cronograma. Os valores acompanham o portfólio: a pesquisa, o subtipo escolhido e a secção **Filtros** restringem-nos às iniciativas que você está consultando
- **Visão geral Gantt** — Barras de cronograma mostrando as datas de início e fim de cada iniciativa, com indicadores de saúde RAG

### Agrupamento e filtragem

Use a barra de ferramentas para:

- **Agrupar por** qualquer tipo de card relacionado (ex., Organização, Plataforma). Uma iniciativa relacionada a vários cards desse tipo — por exemplo, duas Aplicações — é listada em cada um dos respetivos grupos e conta nos totais de cada grupo; a barra de KPIs continua a contá-la apenas uma vez
- **Agrupar por** um subtipo de iniciativa (ex., Programa), listado numa segunda secção do mesmo menu, para ver cada programa com todas as iniciativas abaixo dele (veja abaixo)
- **Filtrar por subtipo** (Ideia, Programa, Projeto, Épico)
- **Pesquisar** por nome de iniciativa
- **Mostrar hierarquia** para aninhar as iniciativas de cada grupo sob a iniciativa pai (veja abaixo)
- **Subagrupar por subtipo** para dividir cada grupo por subtipo (veja abaixo)

Estas definições são mantidas na URL, então atualizar a página preserva a sua visualização atual, e um link que você partilhar abre o mesmo portfólio. O portfólio também memoriza no seu navegador a pesquisa, o agrupamento, o subtipo, as definições de hierarquia e os filtros, e restaura-os quando você volta — a partir do menu PPM, ou com a seta de voltar depois de abrir uma iniciativa. Um link que traz definições próprias abre com essas, e elas passam a ser as memorizadas. O ícone **Redefinir padrões** na barra de título repõe o portfólio nas suas predefinições.

#### A secção Filtros

Abaixo da barra de ferramentas fica uma secção **Filtros**, recolhida na primeira vez que você abre o portfólio para que este continue à vista e, depois, tal como a deixou da última vez; enquanto está recolhida, um chip no cabeçalho indica quantos filtros estão ativos. Expanda-a para restringir o portfólio, com os mesmos filtros dos relatórios:

- **Cards relacionados** — mantém as iniciativas ligadas aos cards que você escolher, por exemplo uma Organização ou uma Aplicação. **Incluir subcartões** mantém também as iniciativas ligadas aos cards situados abaixo de um card escolhido na hierarquia dele
- **Etiquetas** — mantém as iniciativas que têm as etiquetas que você escolher
- **Campos** — mantém as iniciativas cujos próprios campos (os atributos do tipo Iniciativa) correspondem aos valores que você escolher Os campos de uma seção que um administrador marcou como **Oculto dos filtros** não são mostrados, mas o chip **Adicionar filtro** no fim da linha lista-os, com pesquisa por nome de campo ou de seção; um campo adicionado tem um botão **×** que o remove com os seus valores. **Adicionar filtro** oferece também campos de texto, número e data — um código que contém algum texto, um orçamento entre dois montantes, um intervalo de datas — e campos de custo para quem pode ver custos (ver [Adicionar campos para filtrar](reports.md#add-filter))
- **Partes interessadas** — mantém as iniciativas em que um papel de parte interessada é ocupado por uma das pessoas que você escolher (uma seleção por papel; **(vazio)** mantém as iniciativas em que ninguém ocupa o papel). Só é mostrado a quem pode ver quem está atribuído a um cartão e lê as atribuições de hoje (consulte [Filtrar por partes interessadas](reports.md#stakeholder-filter)). Um link do portfólio com um filtro de partes interessadas mostra todas as iniciativas a um leitor sem essa permissão: o filtro é ignorado para ele

Os filtros ativos são mantidos na URL e memorizados com o resto do portfólio, de modo que um link que você partilhar abre o mesmo portfólio, e são listados na linha de parâmetros de uma impressão ou exportação. Os campos que adicionou viajam no link e também são memorizados. **Limpar tudo** esvazia os valores da secção Filtros, mantém os campos adicionados e deixa o resto da barra de ferramentas como está; **Redefinir padrões** também remove os campos adicionados.

#### Mostrar a hierarquia de iniciativas

Quando algumas iniciativas do portfólio têm uma iniciativa pai que também está no portfólio, a barra de ferramentas oferece **Mostrar hierarquia**. Ao ativá-la, cada grupo lista suas iniciativas como uma árvore: uma iniciativa filha aparece recuada sob a iniciativa pai, a seta antes do nome de uma iniciativa pai recolhe ou expande sua subárvore, e cada linha mostra seu subtipo, para que o papel de cada nível (por exemplo Programa → Projeto → Épico) continue visível. **Profundidade de exibição** limita a árvore aos seus primeiros níveis (*Nível 1*, *Nível 2*, … ou *Todos os níveis*).

O agrupamento continua sendo o principal: a hierarquia é montada **dentro de cada grupo**, então uma iniciativa cuja iniciativa pai pertence a outro grupo aparece como linha de primeiro nível do seu próprio grupo. Os filtros são aplicados primeiro e a árvore mostra o que resta: quando a pesquisa ou o filtro de subtipo deixam uma iniciativa pai de fora, as filhas dela sobem para o primeiro nível, em vez de a iniciativa pai ser mantida como contexto.

![Portfólio PPM com a hierarquia exibida](../assets/img/pt/101_ppm_portfolio_hierarquia.png)

#### Subagrupar por subtipo

**Subagrupar por subtipo** divide cada grupo em um subgrupo por subtipo, na ordem em que os subtipos estão definidos no tipo Iniciativa, com as iniciativas sem subtipo por último. Cada subgrupo tem seu próprio cabeçalho, pode ser recolhido separadamente e tem sua própria linha de totais; os totais do grupo continuam abrangendo todas as suas iniciativas. A chave fica indisponível enquanto a hierarquia é exibida, porque a árvore já abrange todos os subtipos.

#### Agrupar por um subtipo de iniciativa

O menu **Agrupar por** tem duas secções: **Tipos de cartão relacionados** e **Subtipos de iniciativa**, os subtipos definidos no tipo Iniciativa. Ao escolher um subtipo — por exemplo **Programa** — o painel mostra um grupo por cada iniciativa do tipo Programa. O programa dá nome ao seu grupo e é **apenas o seu cabeçalho, nunca uma linha**; o grupo contém **todas as iniciativas abaixo dele, em qualquer profundidade** e de qualquer subtipo, pelo que um programa aninhado sob outro programa é uma linha no grupo do programa mais acima.

A linha final do grupo substitui a linha de totais: leva o nome do subtipo e mostra o orçamento, o realizado e as datas **próprios** do programa ou, quando não os tem, os valores **derivados** das iniciativas abaixo dele, desenhados com contorno, tracejado e em itálico como descrito em *Consolidar valores nas iniciativas pai*. As iniciativas sem nenhum programa acima delas aparecem em **Sem grupo**. Uma iniciativa intermédia que não pode ver, que está arquivada ou que um portal não publica **quebra a cadeia**: o que está abaixo dela deixa de ser agrupado sob o programa acima. **Mostrar hierarquia** só aparece quando algo está aninhado abaixo dos filhos diretos de um programa, e o filtro de subtipo não oferece o subtipo de agrupamento, porque as suas iniciativas são cabeçalhos e não linhas.

#### Consolidar valores nas iniciativas pai

Cada iniciativa mostra os próprios valores sempre que os tiver: as barras de CapEx e OpEx de uma iniciativa pai cobrem as linhas de orçamento e de custo registradas nela, e a barra de Gantt as próprias datas de início e término. Uma iniciativa pai **sem linhas de orçamento próprias** mostra, em vez disso, o orçamento das iniciativas abaixo dela, e uma **sem linhas de custo próprias** o realizado delas; em ambos os casos a barra é desenhada **contornada** com valores em itálico, e a dica de ferramenta indica qual metade vem de baixo. Uma iniciativa pai **sem data de início nem de término** abrange do início mais cedo ao término mais tardio abaixo dela, desenhada como uma barra **tracejada** com trimestres em itálico. Uma dica de ferramenta informa, em cada caso, quantas iniciativas estão incluídas. As três regras são independentes — um programa que detém o orçamento enquanto os projetos registram o gasto mostra o próprio orçamento diante do realizado deles, e um programa pode ter datas próprias e ainda assim mostrar os custos dos projetos — e basta registrar uma linha de orçamento, uma linha de custo ou uma data na iniciativa pai para que essa parte volte aos valores próprios. Só contam as iniciativas que você pode ver e, em um portal, as que o portal publica. Os totais de grupo e a barra de KPIs continuam somando apenas as linhas registradas, de modo que cada valor é contado uma única vez.

Os valores derivados existem apenas no quadro de PPM e nas abas **Visão geral** e **Orçamento e custos** da própria iniciativa. Para levar um total consolidado ao inventário, aos relatórios ou a um portal, defina um campo calculado que some o orçamento próprio de cada nível aos totais das filhas — veja [Consolidar valores de PPM ao longo da hierarquia de iniciativas](../admin/calculations.md#rolling-ppm-figures-up-the-initiative-hierarchy). Uma alteração de PPM em uma filha executa novamente os cálculos de todas as iniciativas acima dela, de modo que o total da iniciativa pai é atualizado na hora.

### Impressão e exportação

O portfólio oferece as mesmas ações na barra de título que os relatórios:

- **Imprimir / Salvar como PDF** — o ícone de impressora imprime o portfólio como ele aparece na tela. A barra de abas, a barra de filtros e os balões exibidos ao passar o mouse são ocultados, o agrupamento, o subtipo e a busca ativos e os filtros da secção Filtros são impressos como uma linha compacta de parâmetros, e a grade de cronograma deixa de ser cortada, para que todas as colunas caibam na página. Quando a hierarquia ou o subagrupamento estão ativados, a linha de parâmetros também os indica, com a profundidade de exibição.
- **Exportar para PowerPoint (.pptx)** — pelo menu **⋮**. O primeiro slide traz o título, o carimbo de data/hora de geração e os filtros ativos junto com o portfólio em qualidade de apresentação; portfólios longos continuam em outros slides, divididos apenas entre iniciativas — nunca no meio de uma linha, de um cabeçalho de grupo ou de uma linha de totais.
- **Exportar para Excel (.xlsx)** — também pelo menu **⋮**. Uma linha por iniciativa com seu grupo, subtipo, gerente de projeto, datas de início e término, os três indicadores de saúde, CapEx/OpEx planejado e realizado, e a data do último relatório de status. As linhas seguem a ordem da tela; enquanto a hierarquia é exibida, uma coluna **Pai** indica a iniciativa pai de cada iniciativa. Três colunas, **Origem do orçamento**, **Origem dos custos** e **Origem das datas**, indicam se o orçamento, o realizado e as datas de uma linha são os próprios ou o total das iniciativas abaixo dela. Um valor que não pode ver é uma célula vazia. Quando o painel está agrupado por um subtipo de iniciativa, a iniciativa que agrupa é a **primeira linha do seu grupo**, com os valores que a sua linha final mostra.

## Visão Detalhada da Iniciativa

Clique em qualquer iniciativa para abrir sua página de detalhes com sete abas:

### Aba Visão Geral

![Aba Visão Geral PPM](../assets/img/pt/41_ppm_visao_geral.png)

A visão geral mostra um resumo da saúde e finanças da iniciativa:

- **Resumo de saúde** — Indicadores de cronograma, custos e escopo do último relatório de status
- **Orçamento vs. Real** — Card de KPI combinado mostrando orçamento total e gasto real com variação
- **Valores vindos de baixo** — Quando a iniciativa não tem linhas de orçamento próprias, o orçamento total, as barras de orçamento e a variação mostram, em vez disso, o orçamento das iniciativas abaixo dela: em itálico, marcados com uma seta ↳, com a faixa do orçamento contornada e uma dica de ferramenta que indica quantas iniciativas abrangem. Quando não tem linhas de custo próprias, o realizado vem de baixo da mesma forma, com as barras de gasto contornadas. Os dois lados são decididos separadamente, e registrar uma primeira linha própria faz esse lado voltar aos valores próprios da iniciativa.
- **Abaixo desta iniciativa** — Quando a iniciativa tem iniciativas abaixo dela, uma linha sob as barras de orçamento indica quantas são, o orçamento e o gasto real somados e o período coberto pelas datas delas. Ela aparece ao lado dos valores próprios da iniciativa e nunca é somada a eles. Quando o orçamento e o realizado já vêm ambos de baixo, a linha mantém apenas a quantidade e o período das datas.
- **Atividade recente** — Resumo do último relatório de status

### Aba Relatórios de Status

![Relatórios de Status PPM](../assets/img/pt/42_ppm_relatorios_estado.png)

Relatórios de status mensais acompanham a saúde do projeto ao longo do tempo. Cada relatório inclui:

| Campo | Descrição |
|-------|-----------|
| **Data do relatório** | A data do período de reporte |
| **Saúde do cronograma** | No Caminho, Em Risco ou Fora do Caminho |
| **Saúde dos custos** | No Caminho, Em Risco ou Fora do Caminho |
| **Saúde do escopo** | No Caminho, Em Risco ou Fora do Caminho |
| **Resumo** | Resumo executivo do status atual |
| **Realizações** | O que foi alcançado neste período |
| **Próximos passos** | Atividades planejadas para o próximo período |

### Aba Orçamento e Custos

![Orçamento e Custos PPM](../assets/img/pt/43_ppm_orcamento_custos.png)

Este separador é mostrado a quem pode ver os custos do cartão da iniciativa (ver [Permissões](#permissions)).

Acompanhamento de dados financeiros com dois tipos de itens:

- **Linhas de orçamento** — Orçamento planejado por ano fiscal e categoria (CapEx / OpEx), com uma descrição opcional. Um mesmo ano fiscal e categoria podem ter quantas linhas forem necessárias — uma por licença, parceiro de implementação ou lote de hardware — e a descrição as distingue; os totais somam todas. As linhas de orçamento são agrupadas de acordo com o **mês de início do ano fiscal** configurado nas [Configurações](../admin/settings.md#fiscal-year-start). Por exemplo, se o ano fiscal começa em abril, uma linha de orçamento de junho de 2026 pertence ao AF 2026–2027
- **Linhas de custo** — Despesas reais com data, descrição e categoria

As duas tabelas são agrupadas por ano fiscal. Cada ano tem uma linha de cabeçalho com os subtotais de CapEx, OpEx e total e o número de linhas que contém; a seta do cabeçalho mostra ou oculta as linhas desse ano. Ao abrir a aba, apenas o ano fiscal atual fica expandido (ou o último ano com linhas, se o atual não tiver nenhuma). Os valores ficam em colunas **CapEx** e **OpEx** separadas, e uma linha **Total, todos os anos fiscais** abaixo de cada tabela soma todos os anos. O botão **+** no cabeçalho de um ano de orçamento adiciona uma linha de orçamento com esse ano fiscal já preenchido. As linhas de custo são agrupadas pelo ano fiscal da sua data e ordenadas por data dentro dele; as que não têm data ficam reunidas no final, no grupo **Sem data**, e contam para os totais de custos como qualquer outra linha.

Quando a iniciativa **não tem linhas de orçamento próprias**, a tabela de orçamento mostra, no lugar do estado vazio, o orçamento das iniciativas abaixo dela: uma legenda indica de quantas iniciativas ele vem, uma linha somente leitura por ano fiscal apresenta CapEx, OpEx e total em itálico, e a linha **Total, todos os anos fiscais** os soma. A tabela de custos faz o mesmo com o realizado delas quando a iniciativa **não tem linhas de custo próprias**, com uma linha **Sem data** para as linhas de custo sem data. A barra de resumo marca esses valores em itálico, com uma dica de ferramenta. Cada tabela decide por si, nada é armazenado nem somado aos valores próprios da iniciativa, e só contam as iniciativas que você pode ver. Registrar uma primeira linha com **Adicionar linha de orçamento** ou **Adicionar item de custo** faz essa tabela voltar às linhas próprias da iniciativa; os gráficos de gasto mostram sempre as linhas próprias da iniciativa.

Os totais de orçamento e custos são automaticamente acumulados nos atributos `costBudget` e `costActual` do card de Iniciativa. Estes campos do cartão são **totais de todos os exercícios fiscais**. O [relatório de custos](reports.md) e os mosaicos de custos do painel, que mostram o exercício fiscal atual, contam apenas as linhas de orçamento do ano em curso e as linhas de custo datadas nele; as linhas de custo sem data não contam em nenhum ano.

#### Gastos ao longo do tempo

Acima das tabelas de orçamento e custos, três gráficos mostram como os gastos se acumulam mês a mês:

- **Gasto acumulado por categoria** — CapEx e OpEx acumulados do ano fiscal selecionado, com linhas horizontais tracejadas a marcar o orçamento CapEx e OpEx desse ano
- **Gasto total acumulado** — o mesmo ano fiscal com ambas as categorias combinadas, face a uma linha tracejada de orçamento total
- **Projeto até à data** — CapEx e OpEx acumulados ao longo de todos os meses do projeto, face ao orçamento total de todos os anos fiscais

O seletor de ano fiscal aplica-se aos dois primeiros gráficos e oferece o ano atual, qualquer outro ano com dados e **Todos os anos fiscais**. As suas escolhas de ano fiscal e estado recolhido ou expandido são memorizadas entre visitas.

Dois aspetos a ter em conta ao ler os gráficos:

- As linhas param no mês atual em vez de seguirem planas até ao fim do ano, para que um ano em curso não seja confundido com um em que os gastos pararam
- Os itens de custo sem data não podem ser colocados numa linha temporal e são excluídos. Uma nota por baixo dos gráficos indica quantos foram excluídos, permitindo conciliar os totais do gráfico com a barra de resumo

### Aba Gestão de Riscos

![Gestão de Riscos PPM](../assets/img/pt/44_ppm_gestao_riscos.png)

O registo de riscos acompanha os riscos da iniciativa. Cada risco tem:

| Campo | Descrição |
|-------|-----------|
| **Título** | Breve descrição do risco |
| **Descrição** | O risco por extenso |
| **Probabilidade** | Pontuação de probabilidade (1–5) |
| **Impacto** | Pontuação de impacto (1–5) |
| **Pontuação de risco** | Calculada automaticamente como probabilidade × impacto |
| **Status** | Aberto, Mitigando, Mitigado, Fechado ou Aceito |
| **Mitigação** | Ações de mitigação planejadas |
| **Responsável** | Usuário responsável pelo gerenciamento do risco |

Uma faixa de resumo acima da grelha conta o **Total de riscos**, os que estão em estado **Aberto** e os **Riscos elevados**.

#### A grelha de riscos

Os riscos são listados numa grelha construída como o [Inventário](inventory.md) e o [Registo de riscos](risks.md#grelha-do-registo). O texto nunca é cortado: cada linha mostra o título do risco a negrito com a sua **descrição completa** por baixo, e a **mitigação completa**, que ocupam tantas linhas quantas forem necessárias. Os endereços web na descrição e na mitigação são clicáveis.

| Coluna | Mostra |
|--------|--------|
| **Risco** | O título, com a descrição por baixo |
| **Pontuação de risco** | A pontuação como chip colorido, com *probabilidade × impacto* ao lado (por exemplo **20** *4 × 5*) |
| **Estado** | O chip do estado |
| **Responsável** | O responsável pelo risco, ou um traço |
| **Mitigação** | A mitigação planeada, ou um traço |
| *(botões)* | **Editar** e **Excluir** |

**Probabilidade** e **Impacto** também estão disponíveis como colunas separadas; estão ocultas por predefinição — ative-as no separador **Colunas** do painel de filtros.

- **Ordenar** — clique no cabeçalho de uma coluna. Até escolher uma ordenação própria, a pontuação mais alta aparece primeiro.
- **Filtrar uma coluna** — use os filtros dos cabeçalhos, como nas outras grelhas.
- **Fixar uma coluna** — clique no pino do respetivo cabeçalho para a manter na margem esquerda enquanto desloca a tabela lateralmente; clique novamente para a libertar.
- **Reordenar colunas** — arraste o cabeçalho de uma coluna.
- **Redimensionar uma coluna** — arraste o limite direito de um cabeçalho ou faça duplo clique nele para ajustar ao conteúdo; **Redefinir** → **Repor larguras** no separador **Colunas** devolve todas as colunas à largura predefinida. Uma célula cujo texto está cortado mostra-o por inteiro ao passar o cursor; as colunas **Risco**, **Responsável** e **Mitigação** quebram o texto em várias linhas.
- **Menu da célula** — clique com o botão direito numa célula (toque prolongado num dispositivo tátil) para o mesmo menu de célula das outras grelhas.

#### Painel de filtros

O painel à esquerda tem dois separadores:

- **Filtros**
    - **Pesquisar** — procura no título, na descrição, na mitigação e no responsável.
    - **Estado** — assinale um ou mais chips de estado.
    - **Pontuação de risco** — as faixas de pontuação **Alto** (15 ou mais), **Médio** (de 6 a 14) e **Baixo** (abaixo de 6).
    - **Responsável** — os responsáveis presentes na lista, mais **Sem responsável**.
    - **Limpar todos os filtros** repõe todos os filtros de uma só vez.
- **Colunas** — a lista **Ordem das colunas** (arraste uma linha para mover uma coluna, use o seu pino para a fixar, **Repor ordem** para restaurar a ordem predefinida) e a lista **Colunas visíveis** para mostrar ou ocultar colunas, com **Selecionar tudo** para mostrar todas as colunas. A coluna Risco e os botões são sempre mostrados. Quando as colunas visíveis diferem das predefinidas, **Redefinir** volta a elas: todas as colunas exceto Probabilidade e Impacto.

O painel recolhe-se numa barra estreita, que mostra quantos filtros estão ativos, e a sua margem pode ser arrastada para o redimensionar. Num telemóvel o painel é uma gaveta, aberta com o botão de filtros na barra de ferramentas.

#### Barra de ferramentas

A barra de ferramentas mostra quantos riscos estão listados e oferece:

- **Agrupar por** — agrupa as linhas por **Estado**, **Responsável** ou **Faixa de pontuação**.
- **Exportar** — transfere os riscos atualmente mostrados como `.xlsx` (ver abaixo).
- **Importar** — carrega riscos a partir de um `.xlsx` (ver abaixo).
- **Adicionar risco** — abre a caixa de diálogo para registar um novo risco.

A ordenação, as colunas fixadas, a ordem das colunas, a largura das colunas, as colunas visíveis, a largura do painel e o agrupamento são memorizados no seu navegador.

#### Exportar riscos para Excel

**Exportar** transfere os riscos que a grelha mostra nesse momento — após os filtros do painel, pela ordem da grelha — como `.xlsx` com uma linha por risco e as colunas **ID do risco**, **Título do risco**, **Descrição**, **Probabilidade**, **Impacto**, **Pontuação de risco**, **Estado**, **Responsável** e **Mitigação**. O ficheiro é também um ficheiro de importação válido: exporte, edite no Excel e importe-o novamente.

#### Importar riscos a partir do Excel {: #importing-risks }

**Importar** carrega um `.xlsx` para adicionar ou atualizar os riscos da iniciativa. **Descarregar modelo** na caixa de diálogo fornece um livro com os cabeçalhos corretos e uma linha de exemplo.

- Uma linha com um **ID do risco** proveniente de uma exportação **atualiza** esse risco, e apenas os campos que mudaram.
- Uma linha **sem ID do risco** **cria** um novo risco.
- Um ID do risco que a iniciativa não tem, ou um usado duas vezes no ficheiro, **rejeita** a linha.
- Os riscos ausentes do ficheiro ficam como estão: **a importação nunca elimina**.

Antes de algo ser escrito, uma pré-visualização lista cada linha como **Novo**, **Atualização** (com os campos que mudam), **Sem alterações** ou **Rejeitado** (com o motivo), e conta os avisos. As linhas rejeitadas são ignoradas; o botão importa as restantes alterações. Um resultado mostra depois quantos riscos foram criados, atualizados e falharam.

| Coluna | Regra |
|--------|-------|
| **Título do risco** | Obrigatório |
| **Probabilidade**, **Impacto** | Um número inteiro de 1 a 5. Vazio significa 3 numa linha nova e deixa o valor inalterado numa atualização |
| **Estado** | Aberto, Em mitigação, Mitigado, Fechado ou Aceito. Vazio significa Aberto numa linha nova e deixa o estado inalterado numa atualização |
| **Responsável** | Associado por e-mail e depois por nome. Um responsável que não corresponde a ninguém, ou a várias pessoas, gera um aviso: a linha é importada na mesma e o responsável fica inalterado |
| **Descrição**, **Mitigação**, **Responsável** | Uma célula vazia limpa o campo numa atualização |
| **Pontuação de risco**, qualquer outra coluna | Ignorada — a pontuação é sempre calculada |

As colunas são reconhecidas pelo seu cabeçalho no seu idioma ou em inglês. Uma coluna que o ficheiro omite fica inalterada em todos os riscos que atualiza.

### Aba Tarefas

![Quadro de Tarefas PPM](../assets/img/pt/45_ppm_quadro_tarefas.png)

O gerenciador de tarefas suporta as visualizações **quadro Kanban** e **lista** com quatro colunas de status:

- **A fazer** — Tarefas ainda não iniciadas
- **Em progresso** — Tarefas sendo trabalhadas atualmente
- **Concluído** — Tarefas concluídas
- **Bloqueado** — Tarefas que não podem prosseguir

As tarefas podem ser filtradas e agrupadas por item da Estrutura Analítica do Projeto (EAP/WBS). Quando agrupadas, cada pacote de trabalho aparece como um grupo — inclusive um que ainda não contém tarefas, que mostra uma dica e um botão **Adicionar tarefa** que abre o diálogo de tarefa com esse pacote pré-selecionado. Os marcos aparecem apenas quando contêm uma tarefa. Arraste e solte cards entre as colunas para atualizar o status. Cada tarefa suporta:

- Uma descrição, cujo campo na caixa de diálogo da tarefa cresce enquanto você digita — até 16 linhas, depois rola
- Níveis de prioridade (Crítica, Alta, Média, Baixa)
- Responsável (com notificação na atribuição)
- Datas de início e de vencimento
- Tags para categorização
- Comentários para discussão
- Uma **referência externa** (veja abaixo)

#### Referência externa {: #external-reference }

As equipas costumam manter aqui a estrutura do projeto e a execução detalhada noutra ferramenta — Jira, Microsoft Planner, Azure DevOps ou semelhante. Uma tarefa ou um pacote de trabalho pode apontar para o item que o acompanha lá: no seu diálogo, preencha **Ligação externa** com o endereço web do item (tem de começar por `http://` ou `https://`) e, opcionalmente, **Nome de apresentação** com uma etiqueta curta como `PROJ-123`. Um nome de apresentação requer uma ligação; para remover a referência, limpe ambos os campos (limpar apenas a ligação também apaga o nome). Enquanto a ligação for válida, o botão no fim do campo abre-a num novo separador.

A referência é mostrada como uma ligação que abre num novo separador: no cartão de uma tarefa no quadro e na coluna **Referência** do [diagrama de Gantt](#gantt-tab) — o nome de apresentação, quando existe, ou um ícone de ligação (passe o rato para ver o endereço). Clicar abre o item sem abrir a tarefa.

É apenas uma ligação: o Turbo EA não se liga à outra ferramenta, não lê nem atualiza o item e não cria nada lá. Não faz parte do [relatório da iniciativa](#initiative-report) impresso e não é publicada num portal web. É diferente da extensão [Jira Todo Sync](../extensions/jira-todos.md), que espelha tarefas pendentes no Jira.

Os filtros de exibição (modo de visualização, filtro WBS, alternância de agrupamento) são mantidos na URL entre atualizações de página.

### Aba Gantt {: #gantt-tab }

![Diagrama de Gantt PPM](../assets/img/pt/46_ppm_gantt.png)

O diagrama de Gantt visualiza o cronograma do projeto com:

- **Pacotes de trabalho (WBS)** — Itens hierárquicos da estrutura analítica do projeto com datas de início/fim
- **Tarefas** — Barras de tarefas individuais vinculadas a pacotes de trabalho
- **Marcos** — Datas-chave marcadas com indicadores de diamante
- **Barras de progresso** — Porcentagem de conclusão visual. Uma tarefa não tem porcentagem própria: seu preenchimento segue o status — **A fazer (0%)**, **Em progresso (50%)**, **Concluído (100%)**. Clique no chip de porcentagem de uma tarefa para abrir um controle deslizante cujas três posições levam o nome desses status; escolher uma posição muda o status, e arrastar o preenchimento na barra da tarefa faz o mesmo. Um pacote de trabalho folha tem um controle deslizante livre em passos de 5%. Os pacotes de trabalho que têm pacotes de trabalho filhos **ou tarefas** exibem um chip somente leitura cujo valor é calculado automaticamente a partir da subárvore.
- **Marcas trimestrais** — Grade de cronograma para orientação

Interaja com o diagrama de Gantt:

- **Clique no cabeçalho de uma coluna** (Título, %, Responsável, Data de início, Data de término ou Referência) para ordenar a lista por ela: crescente no primeiro clique, decrescente no segundo e de volta à ordem planeada no terceiro. Uma seta junto ao cabeçalho mostra a ordenação ativa. Os itens são ordenados entre os seus irmãos, pelo que um pacote de trabalho ou uma tarefa aninhados ficam sob o seu pai. Os itens sem responsável, sem data própria ou sem referência externa ficam no fim nos dois sentidos, e a linha **+** fica em baixo. Referência ordena pelo que a coluna mostra: o nome de apresentação ou, quando não há, o endereço. A escolha é lembrada no seu navegador. Num telemóvel, onde só se mostram Título e %, só essas duas podem ser ordenadas
- **Clique numa ligação na coluna Referência** para abrir a [referência externa](#external-reference) do pacote de trabalho ou da tarefa num novo separador. O clique não abre o diálogo do item nem inicia um arrastamento. A coluna não é mostrada num telemóvel
- **Arraste uma linha da lista de tarefas** para a reordenar: solte-a acima ou abaixo de outra linha para a colocar aí, ou sobre um pacote de trabalho para a mover para dentro, no fim. Se for solta logo abaixo de um pacote de trabalho aberto, passa a ser o primeiro item desse pacote; se for solta sobre uma tarefa, fica logo a seguir a essa tarefa. Os pacotes de trabalho ficam sempre acima das tarefas que partilham o mesmo pai, pelo que uma tarefa solta junto a um pacote de trabalho vai para o topo das tarefas desse pai. Um marco não pode conter outros elementos. Enquanto a lista estiver ordenada pelo cabeçalho de uma coluna, remova primeiro a ordenação.
- **Seletor de escala** — Escolha entre Dia, Semana, Mês, Trimestre e Ano; a escolha é lembrada no seu navegador
- **Botões de zoom +/−** — Avance um nível por vez nas mesmas cinco escalas
- **Pontos nas extremidades das barras** — Arraste do ponto direito de uma barra até o ponto esquerdo de outra para criar uma dependência «finish-to-start». Funciona entre pacotes de trabalho e tarefas em qualquer combinação. Os ciclos são rejeitados automaticamente. **Dê um clique duplo em uma seta** para removê-la.
- **A linha +** no fim da lista pergunta o que criar — um pacote de trabalho, um marco ou uma tarefa — de modo que uma tarefa digitada ali vai parar na aba Tarefas.

### Aba Detalhes do Card

A última aba mostra a visualização completa de detalhes do card, incluindo todas as seções padrão.

### Relatório da iniciativa { #initiative-report }

![Relatório da iniciativa PPM](../assets/img/pt/103_ppm_relatorio_iniciativa.png)

O botão **Relatório** no cabeçalho da iniciativa, ao lado do chip do subtipo (um ícone num telemóvel), abre o **Relatório da iniciativa**: uma única página só de leitura que reúne o que os separadores mostram, organizada como os outros relatórios, com o nome da iniciativa como título e uma seta para voltar à iniciativa. Os chips **Secções** na barra de ferramentas mostram ou ocultam cada secção; da primeira vez são todas mostradas, e a sua escolha é memorizada no navegador:

| Secção | O que mostra |
|--------|--------------|
| **Visão geral** | Mosaicos para **Orçamento total**, **Real total**, **Variância** e **Conclusão**; o **Resumo de saúde** com os três indicadores do relatório de estado mais recente, a cores e por extenso; as barras de **Finanças** para o total, CapEx e OpEx; o cartão **Linha do tempo** com as datas de início e de fim, o subtipo e o estado da iniciativa; e a descrição. Os valores obtidos das iniciativas subordinadas são assinalados, com uma nota que os explica |
| **Relatórios de estado** | O relatório mais recente completo, com os seus indicadores, e, depois, os relatórios anteriores numa tabela com data, relator e indicadores de saúde |
| **Orçamento e custos** | Mosaicos para o orçamento, o real e a variância totais e para a despesa CapEx e OpEx face ao respetivo orçamento; os gráficos **Gastos ao longo do tempo** para o ano fiscal indicado no respetivo chip e para o projeto inteiro; depois, as tabelas **Orçamento planejado** e **Itens de custo** com todos os anos fiscais expandidos |
| **Gestão de riscos** | Mosaicos para **Total de riscos**, **Aberto** e **Riscos elevados**; o **Mapa de calor dos riscos** de probabilidade face ao impacto, com cada célula colorida por faixa de pontuação e a indicar quantos riscos contém, ao lado de uma contagem **Por estado**; depois, cada risco com a pontuação (e probabilidade × impacto), o estado, o responsável, a descrição completa e a mitigação completa, da pontuação mais alta para a mais baixa |
| **Tarefas e cronograma** | Uma tabela de pacotes de trabalho, cada um com as suas tarefas por baixo, seguidos das tarefas sem pacote de trabalho, ao lado de uma linha temporal numa escala trimestral: uma barra para cada pacote de trabalho preenchida até à sua conclusão, uma barra para cada tarefa na cor do seu estado, um losango para um marco (como no diagrama de Gantt), um ponto para um item com apenas uma data e uma linha para hoje quando cai dentro do intervalo. Cada linha mostra também o progresso ou o estado e a prioridade, e uma legenda explica os símbolos |

Para imprimir o relatório ou guardá-lo como PDF, use o botão **Imprimir / Salvar como PDF** na barra de título, como em todos os relatórios; abre a caixa de diálogo de impressão do navegador, ou a folha de impressão do Safari num iPhone ou iPad, onde também pode guardar como PDF. A página é impressa na horizontal, sem a barra de ferramentas nem a navegação da aplicação, com os gráficos em tamanho de impressão, e uma linha por baixo do título indica o subtipo, o estado da iniciativa, as datas de início e de fim e quando o relatório foi impresso. Uma secção sem nada registado indica-o.

Para levar o relatório para uma apresentação, escolha **Exportar para PowerPoint (.pptx)** no menu **⋮** da barra de título. A apresentação abre com um diapositivo de título com o nome da iniciativa, a data em que foi gerada e o seu subtipo, estado e datas de início e de fim. Cada secção mostrada na página segue num diapositivo próprio, encabeçado pelo nome da secção, como uma imagem da secção tal como a vê; uma secção longa continua em diapositivos seguintes («Orçamento e custos — Página 2 / 3»), e uma tabela que continua repete a sua linha de cabeçalho. A apresentação segue os chips **Secções**: uma secção que ocultou, ou uma sem nada registado, fica de fora. Enquanto a apresentação é gerada, o botão do menu mostra um indicador de carregamento; se a exportação falhar, uma mensagem indica-o e pode tentar novamente.

Para distribuir um **relatório de riscos**, mostre apenas **Gestão de riscos**.

## Estrutura Analítica do Projeto (EAP / WBS)

A EAP fornece uma decomposição hierárquica do escopo do projeto:

- **Pacotes de trabalho** — Agrupamentos lógicos de tarefas com datas de início/fim e acompanhamento de conclusão
- **Marcos** — Eventos significativos ou pontos de conclusão
- **Hierarquia** — Relações pai-filho entre itens da EAP
- **Referência externa** — Uma ligação opcional para o item que acompanha o pacote de trabalho noutra ferramenta como o Jira ou o Planner, com um nome de apresentação opcional; definida no diálogo do pacote de trabalho e mostrada na coluna Referência do Gantt. Apenas uma ligação, nunca sincronizada; veja [Referência externa](#external-reference)
- **Auto-conclusão** — A conclusão é calculada automaticamente a partir das tarefas na subárvore de um pacote de trabalho: cada tarefa conta como 0% (A fazer, Bloqueado), 50% (Em progresso) ou 100% (Concluído), ponderada pela sua duração em dias (um dia quando falta uma data), e depois acumulada recursivamente até os itens pai. Um pacote de trabalho sem nenhuma tarefa abaixo dele mantém o valor digitado à mão. A média dos pacotes de trabalho de nível superior é o progresso geral da iniciativa — o número da aba Visão Geral e a variável `ppm.completion` que um [campo calculado](../admin/calculations.md#ppm-data-on-initiative-cards) pode mostrar no card e em um portal

## Integração com os detalhes do card

Quando o PPM está ativado, os cards de **Iniciativa** exibem uma aba **PPM** como última aba na [visualização de detalhes do card](card-details.md). Ao clicar nesta aba, você é direcionado diretamente à visualização detalhada PPM da iniciativa (aba Visão Geral). Isso fornece um ponto de acesso rápido de qualquer card de Iniciativa à sua página completa do projeto PPM.

Por outro lado, a aba **Detalhes do Card** dentro da visualização detalhada PPM da iniciativa mostra as seções padrão do card sem a aba PPM, evitando navegação circular.

## Permissões { #permissions }

| Permissão | Descrição |
|-----------|-----------|
| `ppm.view` | Visualizar o painel PPM, diagrama de Gantt e relatórios de iniciativas, e ler os cartões de iniciativa. Concedido a todos os papéis por padrão |
| `ppm.manage` | Criar e gerir relatórios de estado, tarefas, riscos e elementos WBS e, quando puder ver os custos da iniciativa, as suas linhas de orçamento e de custos. Concedido às funções Admin, BPM Admin e Membro |
| `reports.ppm_dashboard` | Visualizar o painel do portfólio PPM. Concedido a todos os papéis por padrão |

**O orçamento e os custos** seguem a regra dos campos de custo do próprio cartão: vê e edita-os quando a sua função tem `costs.view`, ou quando tem na iniciativa um [papel de parte interessada](../admin/metamodel.md) que mostra os seus custos. A função Viewer predefinida não tem `costs.view`. Sem ela:

- o separador **Orçamento e custos** fica oculto, e uma ligação para ele abre a visão geral;
- os valores financeiros da visão geral e a secção de custos do relatório de iniciativa são omitidos;
- o portfólio mostra **—** em vez de CapEx e OpEx, e os totais contam apenas as iniciativas cujos custos pode ver;
- um valor agregado num nível superior só é mostrado quando pode ver os custos de todas as iniciativas abaixo dele.

O cronograma, o estado, as tarefas e os riscos não são afetados.
