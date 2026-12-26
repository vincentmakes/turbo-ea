# Gestão de Processos de Negócio (BPM)

O módulo **BPM** permite documentar, modelar e analisar os **processos de negócio** da organização. Ele combina diagramas visuais BPMN 2.0 com avaliações de maturidade e relatórios.

!!! note
    O módulo BPM pode ser habilitado ou desabilitado por um administrador em [Configurações](../admin/settings.md). Quando desabilitado, a navegação e os recursos de BPM ficam ocultos.

## Navegador de Processos

![Navegador de Processos de Negócio](../assets/img/pt/14_bpm_navegador.png)

O **Navegador de Processos** organiza processos em três categorias principais:

- **Processos de Gestão** — Planejamento, governança e controle
- **Processos Core de Negócio** — Atividades primárias de criação de valor
- **Processos de Suporte** — Atividades que suportam as operações core de negócio

**Filtros:** Tipo, Maturidade (Inicial / Definido / Gerenciado / Otimizado), Nível de automação, Risco (Baixo / Médio / Alto / Crítico), Profundidade (L1 / L2 / L3).

Os cartões com um diagrama BPMN publicado exibem um **ícone de fluxo** — clique nele para abrir o diagrama em tela cheia sem sair do navegador (ou para ir dali para o editor de fluxo completo).

**Disposição em colunas:** a barra de ferramentas inclui um **seletor de colunas** — uma, duas ou três — para alargar os cartões de processo ou encaixar mais de uma linha no ecrã. Uma linha nunca é esticada por mais colunas do que os processos que contém, e a escolha é memorizada entre visitas. A escolha também se propaga aos níveis aninhados, menos uma coluna por nível, de modo que os processos mais profundos deixam de ser espremidos em faixas estreitas.


**Publicação:** o Navegador de Processos pode ser publicado como um [portal web](../admin/web-portals.md) só de leitura, para que pessoas sem conta Turbo EA — novos colaboradores, auditores, parceiros — possam percorrer a casa de processos e abrir cada fluxo BPMN publicado.

## Painel BPM

![Painel BPM com Estatísticas](../assets/img/pt/15_bpm_painel.png)

O **Painel BPM** fornece uma visão executiva do status dos processos:

| Indicador | Descrição |
|-----------|-----------|
| **Total de Processos** | Número total de processos de negócio documentados |
| **Cobertura de Diagramas** | Porcentagem de processos com um diagrama BPMN associado |
| **Alto Risco** | Número de processos com nível de risco alto |
| **Risco Crítico** | Número de processos com nível de risco crítico |

Gráficos mostram a distribuição por tipo de processo, nível de maturidade e nível de automação. Uma tabela de **processos de maior risco** ajuda a priorizar investimentos.

## Editor de Fluxo de Processo

![Editor de Fluxo de Processo](../assets/img/pt/47_bpm_fluxo_processo.png)

Cada card de Processo de Negócio pode ter um **diagrama de fluxo de processo BPMN 2.0**. O editor usa [bpmn-js](https://bpmn.io/) e oferece:

- **Modelagem visual** — Arraste e solte elementos BPMN da paleta: tarefas, eventos, gateways, raias, pools e subprocessos. A entrada **…** no fim da paleta abre um menu **Create element** pesquisável que alcança todos os tipos de elementos BPMN — eventos de mensagem, temporizador, sinal, erro e escalonamento, transações, subprocessos de evento, atividades de chamada, tarefas de envio/recebimento, objetos e armazéns de dados (atalho `N`). A entrada **+** no painel de contexto de uma forma selecionada abre o menu **Append element** correspondente (atalho `A`)
- **Templates iniciais** — Escolha entre 7 templates BPMN pré-construídos para padrões comuns de processo, incluindo um template de **Colaboração** com dois pools e fluxos de mensagens (ou comece de uma tela em branco)
- **Extração de elementos** — Quando você salva um diagrama, o sistema extrai automaticamente todas as tarefas, eventos, gateways, raias, objetos de dados e fluxos de mensagens para análise. Os eventos mantêm seu tipo — um evento de início de *mensagem* é listado como tal, com o nome da mensagem recebida — e as tarefas de envio/recebimento carregam a mensagem trocada. Os elementos extraídos são listados na **ordem do fluxo do processo** — seguindo os fluxos de sequência e de mensagem do diagrama, a partir do evento de início — e não agrupados por tipo de elemento. As etapas de um laço permanecem juntas, o conteúdo de um subprocesso é listado logo abaixo dele, e objetos e armazéns de dados vêm por último
- **Cores dos elementos** — Selecione um ou mais elementos e use o botão de balde de tinta no painel de contexto para aplicar uma cor. As cores são gravadas no próprio arquivo BPMN, portanto também aparecem no visualizador somente leitura, nas exportações e nas impressões
- **Painel de propriedades** — O painel à direita (mostre ou oculte com o botão de controles deslizantes da barra de ferramentas) edita o que uma forma não consegue mostrar: o nome e a documentação do elemento, a **mensagem**, o **sinal**, o **erro** ou o **escalonamento** ao qual um evento se refere, a condição de um fluxo de sequência e os marcadores de múltiplas instâncias. A documentação inserida aqui aparece no navegador de processos e no visualizador somente leitura

![Menu «Create element»](../assets/img/pt/89_bpm_menu_criar_elemento.png)

![Painel de propriedades](../assets/img/pt/90_bpm_painel_propriedades.png)

### Pools e fluxos de mensagens

Um processo que envolve várias partes — um cliente e a empresa, dois departamentos, um sistema parceiro — é modelado como uma **colaboração**: um pool por parte, ligados por **fluxos de mensagens**. Adicione um segundo pool a partir da paleta (ou comece pelo template **Colaboração**) e depois trace um fluxo de mensagem entre os dois pools com a ferramenta de conexão global, ou de uma tarefa de envio, um evento de fim de mensagem ou um evento de lançamento de mensagem em um pool até uma tarefa de recebimento ou um evento de mensagem no outro. Nomeie a mensagem no painel de propriedades para que ela se leia da mesma forma em todo lugar.

![Template de colaboração](../assets/img/pt/91_bpm_template_colaboracao.png)

### Vinculação de Elementos

Elementos BPMN podem ser **vinculados a cards de EA**. Por exemplo, vincule uma tarefa no seu diagrama de processo à Aplicação que a suporta. Isso cria uma conexão rastreável entre seu modelo de processo e seu cenário de arquitetura:

- Cada tarefa, evento e gateway com nome do fluxo publicado é uma linha da tabela **Passos e elementos do processo** abaixo do diagrama (um rascunho tem a mesma tabela em **Pré-vincular elementos**, aplicada quando o rascunho é aprovado)
- Clique na célula **Aplicação**, **Objeto de dados** ou **Componente de TI** de um passo e escolha o card — o seletor percorre o inventário, nada é digitado à mão
- O vínculo é guardado no passo e cria uma relação entre o processo e o card, visível tanto no fluxo de processo quanto na aba Relações do card
- A coluna **Processo de negócio** vincula um passo ao processo para o qual ele transita — veja abaixo
- Os mesmos cinco vínculos estão disponíveis **no editor** enquanto um rascunho está aberto: um grupo **Cards associados** no painel de propriedades e uma entrada **Associar cards** no menu de contexto que abre a lista
- Pools e raias podem ser vinculados a cards de Organização, que as etapas dentro deles herdam — veja [Pools e raias](#pools-and-lanes) abaixo
- No próprio diagrama, um passo associado exibe **um pequeno ponto por tipo de ficha associada** sob o seu nome, na cor desse tipo de ficha, tanto no editor como no visualizador só de leitura, incluindo **Ver em Tamanho Real** e a página **Imprimir / PDF**, onde uma legenda sob o diagrama indica o tipo de ficha correspondente a cada cor. Os nomes ficam fora da tela: clique no passo para os ver, ou passe o rato sobre um ponto

### Vincular um passo a um processo

Um passo muitas vezes transita para um processo que existe por si só — com seu próprio diagrama, seu próprio responsável e seu próprio ciclo de vida, normalmente reutilizado a partir de vários lugares. Qualquer passo pode indicá-lo: uma tarefa, um subprocesso, um evento ou um gateway aponta para um card de **Processo de negócio**, e nunca se digita um identificador de processo à mão:

- **O painel de propriedades** mostra um grupo **Cards associados** em cada passo, uma linha por vínculo — Processo de negócio, Aplicação, Objeto de dados, Componente de TI, Organizações — cada uma com **Escolher**, **Abrir** (que desce ao card associado) e **Remover**
- **O menu de contexto** de um passo selecionado traz uma entrada **Associar cards** com os mesmos cinco, para quando o painel está recolhido. Um objeto ou repositório de dados oferece apenas o vínculo de Objeto de dados, como na tabela
- **A tabela de passos** do fluxo publicado (e a tabela de pré-vinculação de um rascunho) tem o mesmo vínculo na coluna **Processo de negócio**, e o chip ali desce à aba Fluxo de processo do processo associado. Objetos e repositórios de dados não são passos, portanto suas linhas mostram um traço

![Fichas associadas](../assets/img/pt/92_bpm_processo_invocado.png)

O BPMN tem um construto que *é* outro processo: a **atividade de chamada** (call activity), uma tarefa com borda grossa que invoca um processo definido de forma independente. Um **subprocesso** embutido também agrupa passos, mas pertence ao diagrama em que é desenhado; a regra do Method & Style é simples: se o processo existe de forma independente, use uma atividade de chamada. O Turbo EA a trata como o caso nativo: **colocar uma atividade de chamada pergunta qual processo ela invoca**, e o vínculo é guardado no *elemento invocado* próprio do BPMN, que outras ferramentas sabem ler. Qualquer outro passo guarda o vínculo como um atributo do Turbo EA no diagrama.

Publicar um fluxo que contém um passo vinculado cria uma relação **invoca** entre os dois processos — a aba Relações do processo associado mostra *é invocado por*, e a visão de dependências desenha o grafo de chamadas. Um diagrama importado de outra ferramenta mantém a referência de processo própria daquela ferramenta; a tabela de passos a mostra como dica (*referencia Process_X*) até que você escolha o processo correspondente no Turbo EA.

### Um único conjunto de vínculos

O editor e as tabelas mostram os mesmos vínculos, por isso um passo lê-se da mesma forma em qualquer lado:

- Dentro de um **rascunho** vale o que definir lá — no editor ou na tabela **Pré-vincular elementos**, são o mesmo armazenamento — e a referência de processo do diagrama é o recurso para um passo sobre o qual nada disse. Remover um vínculo remove-o, também na publicação.
- Um fluxo **publicado** continua aprovado enquanto os seus vínculos são editados na sua tabela de elementos: são metadados sobre um diagrama já assinado, não um motivo para o aprovar de novo.
- Um rascunho **criado a partir da versão publicada** parte dos vínculos que o processo tem nesse momento. Um rascunho já aberto mantém os seus, para que a edição de outra pessoa não altere o diagrama em que está a trabalhar.

### Fluxos de mensagens

Os fluxos de mensagens do diagrama publicado são listados abaixo da tabela de elementos; cada um mostra o que conecta — uma tarefa, um evento ou um pool inteiro em cada ponta. Vincule um fluxo de mensagem ao card de **Interface** que o transporta. Assim como os vínculos de organização nas etapas, isso é apenas informativo: nenhuma relação é criada entre cards.

### Vincular Organizações

A coluna *Organização* da tabela de etapas vincula as etapas a cards de Organização, ao lado de Aplicação / Objeto de Dados / Componente de TI. Diferentemente desses vínculos de valor único, uma etapa pode ser vinculada a **várias** organizações — escolha-as uma a uma e remova-as individualmente. Os vínculos de etapas são apenas informativos — documentam quais organizações participam de uma etapa sem criar nenhuma relação entre os cards; as relações Processo de Negócio ↔ Organização são gerenciadas separadamente na aba Relações do card. A **Matriz Processo × Organização** nos Relatórios de BPM agrega esses vínculos em todos os processos.

#### Pools e raias { #pools-and-lanes }

Um **pool** ou uma **raia** normalmente representa uma parte, um departamento ou uma equipe, por isso também pode ser vinculado a cards de Organização — e cada etapa desenhada dentro dele passa a contar como executada por elas, sem vincular cada etapa uma a uma:

- **No editor**, enquanto um rascunho está aberto: selecione o pool ou a raia e use o grupo **Cards associados** no painel de propriedades ou a entrada **Associar cards** no menu de contexto. Um pool ou uma raia oferece apenas o vínculo com Organizações.
- **Na tabela Pools e raias**, exibida acima da tabela de etapas — tanto no fluxo publicado quanto na vista **Pré-vincular Elementos** de um rascunho. Cada pool e cada raia é uma linha com o seu nome, o seu tipo e uma célula *Organização* que funciona como a das etapas.

Cada etapa **herda** as organizações do contentor vinculado mais próximo — primeiro a sua própria raia, depois a raia que a envolve e depois o pool — além das organizações vinculadas à própria etapa. As organizações herdadas aparecem na célula *Organização* da etapa, nos detalhes da etapa do visualizador e no navegador de processos como **chips tracejados**; passe o cursor sobre um para ver de que pool ou raia vem. Ali são somente leitura: altere-as no pool ou na raia. Uma organização vinculada à própria etapa é mostrada uma só vez, como da etapa — nunca uma segunda vez como herdada.

A herança segue o diagrama. Mova uma etapa para outra raia e, depois de salvar o rascunho, ela herda em vez disso as organizações dessa raia; o fluxo publicado acompanha quando o rascunho é aprovado. Uma etapa dentro de um subprocesso herda da raia em que o subprocesso se encontra, e o mesmo vale para uma raia desenhada dentro do subprocesso quando não tem organizações próprias.

Bom saber:

- O vínculo pertence ao próprio pool ou à própria raia, não ao seu nome: renomear uma raia mantém as suas organizações, mas excluir uma raia e desenhar uma nova começa sem nenhuma. O nome exibido é sempre o do diagrama.
- Como os vínculos de etapas, o vínculo de um pool ou de uma raia é apenas informativo — nenhuma relação é criada entre os cards.
- No diagrama, um pool ou uma raia vinculado mostra o seu ponto de vínculo no canto da faixa de cabeçalho, a tira que leva o seu nome.
- A **Matriz Processo × Organização** conta uma etapa com nome sob as suas próprias organizações e sob as herdadas; as entradas herdadas são marcadas no detalhamento de etapas por processo.
- O vínculo é mantido no Turbo EA, não no arquivo BPMN: um diagrama `.bpmn` exportado não o contém.
- A coluna *Raia* mostra sempre o nome da raia em que uma etapa está desenhada. Uma raia salva sem id por outra ferramenta continua a dar nome às suas etapas ali, mas não pode ser vinculada: as suas etapas herdam da raia ou do pool que a envolve.

### Fluxo de Aprovação

Os diagramas de fluxo de processo seguem um fluxo de aprovação com controlo de versões:

| Estado | Descrição |
|--------|-----------|
| **Rascunho** | Em edição, ainda não submetido para revisão |
| **Pendente** | Submetido para aprovação, a aguardar revisão |
| **Publicado** | Aprovado e visível como versão atual |
| **Arquivado** | Versão publicada anteriormente, substituída por uma aprovação mais recente |
| **Retirado** | Versão publicada anteriormente, despublicada intencionalmente |

Submeter um rascunho cria um instantâneo de versão. Os aprovadores podem aprovar (publicar) ou rejeitar a submissão. A notificação e a tarefa enviadas em cada passo abrem a aba **Fluxo de processo** do card na subaba certa.

#### Diagramas importados por um assistente de IA

Um diagrama BPMN que um assistente de IA importa através da [integração MCP](../admin/mcp.md) chega como **rascunho**, nunca como o fluxo publicado. Quando o processo já tem um fluxo publicado, o rascunho baseia-se nele, para que as ligações a cards já feitas nos seus passos se mantenham; o próprio fluxo publicado não é alterado. Reveja o rascunho no editor (o assistente dá-lhe um link para ele) e peça alterações ao assistente: ele atualiza o mesmo rascunho em vez de criar outro. Submeter e aprovar são passos separados que o assistente só dá quando o pede, com as mesmas permissões que na interface web — ou submeta e aprove o rascunho você mesmo na subaba **Rascunhos**. O assistente também pode vincular os passos do rascunho a cards — a Aplicação, o Objeto de dados, o Componente de TI, as Organizações e o Processo de negócio chamado de cada passo, e as Organizações de cada pool e raia — com a mesma permissão do editor de rascunhos; trabalha a partir de ids de card, por isso procura primeiro os cards. Os vínculos aparecem no editor de rascunhos como os que você define, e quando o assistente revê o diagrama, cada passo que mantém o seu id de elemento mantém os seus vínculos.

#### Quem pode aprovar

Aprovar ou rejeitar uma revisão submetida exige a permissão **Aprovar ou rejeitar versões de fluxo BPMN submetidas**, ou o papel de parte interessada **Responsável do processo** no próprio processo. Poder editar rascunhos não é suficiente.

!!! warning "Alterado na versão 2.43.0"
    As versões anteriores aceitavam aqui a permissão geral de edição de BPM, pelo que qualquer membro podia aprovar qualquer fluxo de processo — incluindo uma revisão que ele próprio acabara de submeter. Se na sua instância existem pessoas que aprovam hoje apenas com direitos de edição de BPM, conceda-lhes a permissão **Aprovar ou rejeitar versões de fluxo BPMN submetidas** em Administração → Perfis, ou atribua-lhes o papel de **Responsável do processo** nos processos que validam.

#### Retirar uma versão publicada

Uma aprovação dada por engano pode ser anulada sem eliminar o processo. A retirada exige a permissão **Retirar (despublicar) uma versão de fluxo BPMN publicada**, que **nenhum perfil possui por predefinição** — um administrador concede-a em Administração → Perfis, ou no papel de parte interessada **Responsável do processo** em Administração → Metamodelo.

Depois de concedida a permissão, a versão publicada passa a mostrar um botão **Retirar**. A retirada pede um motivo escrito e, em seguida:

- passa a revisão a **Retirado** — nunca é eliminada nem devolvida a rascunho;
- mantém a aprovação original registada: o separador *Arquivado* mostra a revisão, quem a aprovou e quando, a par de quem a retirou e porquê;
- regista a retirada, com o seu motivo, no separador **Histórico** do cartão;
- **abre uma cópia como novo rascunho** no número de revisão seguinte, para que possa corrigir o diagrama e voltar a passá-lo por submissão → aprovação;
- deixa o processo sem fluxo *aprovado* até que esse rascunho seja aprovado;
- deixa intactos os passos de processo extraídos e as suas ligações a cartões.

Manter a revisão retirada e editar uma cópia é deliberado: o diagrama exato que um aprovador assinou continua recuperável, que é o que um sistema de qualidade espera, e mesmo assim obtém logo uma cópia de trabalho.

Qualquer versão arquivada ou retirada pode ser retomada a qualquer momento com **Criar novo rascunho a partir deste** no separador *Arquivado*, que a clona como rascunho na revisão seguinte.

## Avaliações de Processo

Cards de Processo de Negócio suportam **avaliações** que pontuam o processo em:

- **Eficiência** — Quão bem o processo utiliza recursos
- **Eficácia** — Quão bem o processo atinge seus objetivos
- **Conformidade** — Quão bem o processo atende aos requisitos regulatórios

Dados de avaliação alimentam os Relatórios de BPM.

## Relatórios de BPM

Três relatórios especializados estão disponíveis a partir do Painel BPM:

- **Relatório de Maturidade** — Distribuição de processos por nível de maturidade, tendências ao longo do tempo
- **Relatório de Risco** — Visão geral da avaliação de risco, destacando processos que precisam de atenção
- **Relatório de Automação** — Análise dos níveis de automação em todo o cenário de processos
- **Matriz Processo × Organização** — Quais organizações executam etapas em quais processos, com filtragem por organização e detalhamento de etapas por processo (com base nos vínculos informativos de organizações nas etapas e nos pools e raias dos quais as etapas herdam; as relações entre cards não são incluídas)

Os custos das aplicações e dos processos aparecem no mapa de processos e nas matrizes apenas para quem os pode ver (ver [Custos nos relatórios](reports.md#costs-in-reports)).
