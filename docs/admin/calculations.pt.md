# Cálculos

O recurso de **Cálculos** (**Admin > Metamodelo > aba Cálculos**) permite definir **fórmulas que computam automaticamente valores de campos** quando cards são salvos. Isso é poderoso para derivar métricas, pontuações e agregações dos seus dados de arquitetura.

## Como Funciona

1. Um administrador define uma fórmula direcionada a um tipo de card e campo específicos
2. Quando qualquer card desse tipo é criado ou atualizado, a fórmula é executada automaticamente
3. O resultado é gravado no campo alvo
4. O campo alvo é marcado como **somente leitura** na página de detalhe do card (usuários veem um badge "calculado")

## Criando um Cálculo

![O editor de cálculos](../assets/img/pt/83_admin_editor_calculo.png)

Clique em **+ Novo Cálculo** e configure:

| Campo | Descrição |
|-------|-----------|
| **Nome** | Nome descritivo para o cálculo |
| **Tipo Alvo** | O tipo de card ao qual este cálculo se aplica |
| **Campo Alvo** | O campo onde o resultado é armazenado. Pode ser um campo de número, custo, percentagem, texto, seleção única ou booleano do tipo alvo (ver [O que um cálculo pode ter como alvo](#what-a-calculation-can-target)) |
| **Fórmula** | A expressão a ser avaliada (veja a sintaxe abaixo) |
| **Ordem de Execução** | Ordem de execução quando múltiplos cálculos existem para o mesmo tipo (menor executa primeiro) |
| **Tratar números vazios como zero** | Um campo numérico vazio é avaliado como `0` em vez de falhar (veja [Lidando com valores vazios](#handling-empty-values)) |
| **Recalcular todas as noites** | Executa o cálculo novamente uma vez por dia em cada card ativo do tipo, para uma fórmula que lê a data (veja [Trabalhando com datas](#working-with-dates)) |

Um novo cálculo é salvo inativo. Ative-o com o interruptor **Ativo** na lista.
Até lá, não calcula nada: o seu campo alvo continua editável, guardar uma ficha não o executa e **Recalcular** não está disponível na sua linha.

### O que um cálculo pode ter como alvo { #what-a-calculation-can-target }

A lista **Campo Alvo** oferece os campos do tipo de ficha selecionado cujo tipo é um dos seguintes:

| Tipo de campo | O que a fórmula deve devolver |
|------------|--------------------------------|
| **Número**, **Custo**, **Percentagem** | Um número |
| **Texto** | Um texto |
| **Seleção única** | A chave de uma das opções do campo |
| **Booleano** | `True` ou `False` |

Tudo o resto fica fora da lista e não pode ser calculado:

* os campos de **texto multilinha**, **data**, **URL** e **seleção múltipla**;
* as **etiquetas**. Um grupo de etiquetas não é um campo de um tipo de ficha, pelo que um cálculo não pode definir nem ler as etiquetas de uma ficha. Para derivar uma etiqueta a partir de outros valores, adicione um campo de seleção única ao tipo de ficha e use-o como alvo.

## Sintaxe de Fórmulas

Fórmulas usam uma linguagem de expressão segura e isolada. Você pode referenciar os campos do card atual, os cards relacionados e filhos, o card pai e as datas do ciclo de vida.

!!! warning "Use a chave do campo, não o rótulo"
    Campos são referenciados pela sua **chave**, normalmente em camelCase
    (`costTotalAnnual`), e não pelo rótulo exibido no card (`Custo anual total`). Um nome que
    não existe é resolvido como `None`, e qualquer operação aritmética sobre `None` falha com
    um **erro de avaliação** genérico.

    Você encontra a chave em **Admin > Metamodelo >** *(tipo de card)*, abrindo o campo e lendo
    a sua **Chave**. Mais simples: no editor de fórmulas, os chips abaixo da caixa de fórmula
    listam `data.<chave>` para cada campo do tipo selecionado, e digitar `data.` abre o
    autocompletar.

### Variáveis de Contexto

| Variável | Descrição | Exemplo |
|----------|-----------|---------|
| `data.<chaveDoCampo>` | Qualquer campo personalizado do card atual, pela sua chave | `data.costTotalAnnual` |
| `data.name`, `data.description`, `data.status`, `data.subtype`, `data.approval_status`, `data.reference` | Propriedades internas do card | `data.subtype` |
| `data.lifecycle.<fase>` | Datas do ciclo de vida, onde a fase é `plan`, `phaseIn`, `active`, `phaseOut` ou `endOfLife` | `data.lifecycle.endOfLife` |
| `relations.<chaveDoTipoDeRelação>` | Array dos cards ligados por esse tipo de relação, em qualquer direção | `relations.relAppToITC` |
| `relation_count.<chaveDoTipoDeRelação>` | Número de cards ligados por esse tipo de relação | `relation_count.relAppToITC` |
| `children` | Array dos cards filhos diretos (tipos hierárquicos) | `SUM(PLUCK(children, "attributes.costTotalAnnual"))` |
| `children_count` | Número de filhos diretos | `children_count` |
| `parent` | O card pai (objeto com `id`, `name`, `type`, `subtype`, `attributes`, `lifecycle`), ou `None` para um card raiz | `IF(parent, parent.attributes.businessCriticality, data.businessCriticality)` |
| `parent.lifecycle.<phase>` | Uma data do ciclo de vida do card pai, com as mesmas fases de `data.lifecycle` | `IF(parent, parent.lifecycle.endOfLife, None)` |
| `hierarchy_level` | Profundidade do card atual na sua hierarquia pai-filho (`1` = raiz, sem limite). `1` para tipos de card não hierárquicos | `hierarchy_level * 10` |

A chave do tipo de relação é a que aparece em **Admin > Metamodelo > Relações**, por exemplo
`relAppToITC` ou `relInitiativeToApp`. A direção não importa: um card encontra um tipo de
relação sob a mesma chave, esteja ele na ponta de origem ou de destino. Cards arquivados são
excluídos de `relations`, `relation_count` e `children`.

### Ler campos de um card relacionado { #reading-fields-off-a-related-card }

Cada item em `relations.<chaveDoTipoDeRelação>` e em `children` é um objeto invólucro, e não
os campos do card relacionado diretamente:

```json
{
  "id": "8f1c…",
  "name": "NexaCore ERP",
  "type": "Application",
  "attributes":     { "costTotalAnnual": 45000, "businessCriticality": "missionCritical" },
  "lifecycle":      { "active": "2021-03-01", "endOfLife": "2029-12-31" },
  "rel_attributes": { "costTotalAnnual": 12000 },
  "rel_lifecycle":  { "active": "2024-01-01" }
}
```

* `attributes` contém os valores dos campos do próprio card relacionado.
* `lifecycle` contém as datas do ciclo de vida do card relacionado, sob as mesmas chaves de
  fase de `data.lifecycle` (`plan`, `phaseIn`, `active`, `phaseOut`, `endOfLife`). Um card sem
  datas tem um `lifecycle` vazio.
* `rel_attributes` contém os valores armazenados **no próprio vínculo**, se o tipo de relação
  definir um esquema de atributos. Por exemplo, `relAppToITC` carrega o seu próprio
  `costTotalAnnual`, de modo que você pode registrar o quanto uma aplicação gasta com um
  componente de TI específico.
* `rel_lifecycle` contém as datas armazenadas **no próprio vínculo**, se a relação tiver alguma.
  `relations` lista apenas as relações em vigor hoje, portanto são o início e o fim de uma
  relação atual: uma que já terminou, ou que ainda não começou, não está na lista.

Uma entrada de `children`, e `parent`, também têm `lifecycle`, mas não `rel_attributes` nem
`rel_lifecycle`: um vínculo pai-filho não é uma relação.

Isso importa para `PLUCK` e `FILTER`, que recebem um caminho de chave e por isso precisam do
prefixo `attributes.` para alcançar um campo:

```
# Somar o custo anual dos componentes de TI que esta aplicação usa
SUM(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))

# Somar, em vez disso, o custo registrado em cada vínculo aplicação-componente
SUM(PLUCK(relations.relAppToITC, "rel_attributes.costTotalAnnual"))

# A primeira data de fim de vida entre esses IT Components
EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife"))
```

Extrair uma chave simples como `"costTotalAnnual"` procura por ela no objeto invólucro, não
encontra nada e devolve uma lista de `None`, que `SUM` apresenta como `0`. Uma fórmula sobre
relações que insiste em devolver `0` é quase sempre um prefixo `attributes.` faltando.

### Lidando com valores vazios { #handling-empty-values }

Um campo sem valor é resolvido como `None`, e `None` em uma expressão aritmética gera erro.
Envolva com `COALESCE` todo campo que possa estar vazio:

```
COALESCE(data.licenseCost, 0) + COALESCE(data.supportCost, 0) + COALESCE(data.infraCost, 0)
```

`SUM`, `AVG`, `MIN` e `MAX` já ignoram entradas não numéricas, portanto não precisam de
proteção.

### Trabalhando com datas { #working-with-dates }

Um campo de data, e cada data do ciclo de vida, chega a uma fórmula como texto na forma `YYYY-MM-DD`. Estas funções trabalham com elas:

* `TODAY()` retorna a data de hoje nessa mesma forma.
* `DAYS_BETWEEN(start, end)` retorna os dias inteiros de `start` até `end`. É negativo quando `end` é a data anterior, e `None` quando um dos lados está vazio ou não é uma data, de modo que um campo de data vazio não faz a fórmula falhar.
* `YEAR(date)`, `MONTH(date)` e `DAY(date)` retornam uma parte de uma data como número: o ano, o mês (1 a 12) e o dia do mês (1 a 31). Cada uma retorna `None` para um valor vazio ou que não é uma data.
* `EARLIEST(list)` e `LATEST(list)` retornam a data mais antiga e a mais recente de uma lista, como a que `PLUCK` constrói a partir de cards relacionados. As entradas vazias são ignoradas, e o resultado é `None` quando a lista não contém nenhuma data. `MIN` e `MAX` leem apenas números, por isso não conseguem fazer isso.

**Dias restantes até um campo de data:**
```
DAYS_BETWEEN(TODAY(), data.endDate)
```

**Dias desde que um card ficou ativo:**
```
DAYS_BETWEEN(data.lifecycle.active, TODAY())
```

**Um indicador em vez de um número:**
```
IF(data.endDate is None, None, IF(data.endDate < TODAY(), "expired", "current"))
```

**Uma data cai no ano corrente?**
```
YEAR(data.endDate) == YEAR(TODAY())
```

**O trimestre (1 a 4) em que uma data cai:**
```
IF(data.endDate is None, None, (MONTH(data.endDate) + 2) // 3)
```

**Dias até o primeiro IT Component usado por uma aplicação chegar ao fim de vida:**
```
DAYS_BETWEEN(TODAY(), EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife")))
```

**Dias até a primeira dessas relações terminar:**
```
DAYS_BETWEEN(TODAY(), EARLIEST(PLUCK(relations.relAppToITC, "rel_lifecycle.endOfLife")))
```

As datas do ciclo de vida funcionam da mesma forma em todo lugar onde aparecem: `data.lifecycle.<phase>` no próprio card, `parent.lifecycle.<phase>` no seu card pai e `"lifecycle.<phase>"` como caminho de chave sobre cards relacionados ou `children` (veja [Ler campos de um card relacionado](#reading-fields-off-a-related-card)). O editor de fórmulas lista as cinco datas de `data.lifecycle` em **Campos disponíveis** e sugere-as depois de `data.lifecycle.`.

Datas nessa forma são comparadas corretamente com `<`, `<=`, `>`, `>=` e `==`, como no último exemplo. Use `DAYS_BETWEEN` para uma diferença: subtrair uma data de outra é um erro.

!!! warning "Uma fórmula que usa TODAY() precisa de «Recalcular todas as noites»"
    Um valor calculado é armazenado e, por padrão, só é recalculado quando o card é salvo (veja [Quando os cálculos são executados](#when-calculations-run)). Uma contagem regressiva ficaria, portanto, no número do dia em que cada card foi salvo pela última vez. Ative **Recalcular todas as noites** no cálculo para mantê-la atualizada. A lista mostra um aviso em um cálculo que usa `TODAY()` sem essa opção.

«Hoje» é o dia do servidor em UTC, o mesmo para todos os usuários: perto da meia-noite, pode diferir da data do seu próprio relógio.

### Dados de PPM em cards de Iniciativa { #ppm-data-on-initiative-cards }

A raiz `ppm` expõe às fórmulas os dados do módulo PPM: as linhas de orçamento e de custo, separadas entre capex e opex e detalhadas por exercício fiscal — um detalhe que os atributos consolidados `data.costBudget` / `data.costActual` do card não conseguem dar — e os números de execução da iniciativa: sua conclusão geral, seus pacotes de trabalho, tarefas e riscos, e o último relatório de status.

| Variável | Descrição |
|----------|-------------|
| `ppm.capexBudget`, `ppm.opexBudget`, `ppm.totalBudget` | Orçamento previsto, das linhas de orçamento do PPM |
| `ppm.capexPlanned`, `ppm.opexPlanned`, `ppm.totalPlanned` | Valores previstos nas linhas de custo do PPM |
| `ppm.capexActual`, `ppm.opexActual`, `ppm.totalActual` | Realizados nas linhas de custo do PPM |
| `ppm.byYear` | As mesmas nove medidas por exercício fiscal, como lista `{year, capexBudget, …}` |
| `ppm.currentFiscalYear` | O exercício fiscal em que a data de hoje cai |
| `ppm.unscheduledPlanned`, `ppm.unscheduledActual` | Linhas de custo sem data: contam nos totais, mas não pertencem a nenhum exercício |
| `ppm.unscheduledCapexActual` | O realizado CapEx dessas linhas de custo sem data |
| `ppm.unscheduledOpexActual` | O realizado OpEx dessas linhas de custo sem data |
| `ppm.completion` | Conclusão geral em % — a média dos pacotes de trabalho de nível superior, exatamente o número que a aba Visão Geral da iniciativa mostra |
| `ppm.wbsCount`, `ppm.milestoneCount` | Número de pacotes de trabalho e de marcos |
| `ppm.taskCount`, `ppm.tasksTodo`, `ppm.tasksInProgress`, `ppm.tasksDone`, `ppm.tasksBlocked` | Contagem de tarefas, no total e por status |
| `ppm.tasksOverdue` | Tarefas com a data de vencimento ultrapassada que não estão concluídas |
| `ppm.riskCount`, `ppm.risksOpen`, `ppm.riskScoreMax` | Riscos de PPM: todos, ainda abertos e a pontuação de risco mais alta |
| `ppm.reportCount`, `ppm.reportDate` | Quantos relatórios de status existem e a data do mais recente (`None` até que exista um) |
| `ppm.scheduleHealth`, `ppm.costHealth`, `ppm.scopeHealth` | Os indicadores de saúde do último relatório de status: `onTrack`, `atRisk` ou `offTrack` (`None` até que exista um) |

`data.costBudget` / `data.costActual` e `ppm.totalBudget` são totais de todos os exercícios fiscais. Um campo de custo calculado que se destine a refletir o valor de um só ano deve ler esse ano de `ppm.byYear`, usando `ppm.currentFiscalYear` em vez de um ano escrito na fórmula, que ficaria desatualizado na mudança de exercício. O relatório de custos e o painel já contam o orçamento e o custo real próprios de uma iniciativa apenas para o exercício fiscal atual.

`byYear` é uma lista e não um objeto indexado por ano, de modo que as funções habituais `FILTER` e `PLUCK` funcionam sobre ela:

```
# Orçamento capex total em todos os exercícios
ppm.capexBudget

# Apenas o orçamento capex do exercício atual
SUM(PLUCK(FILTER(ppm.byYear, "year", ppm.currentFiscalYear), "capexBudget"))

# Orçamento capex de cada Iniciativa ligada a este card
SUM(PLUCK(relations.relInitiativeToApp, "ppm.capexBudget"))

# Progresso geral e um indicador de execução do último relatório de status
ppm.completion
IF(ppm.tasksOverdue > 0, "Em risco", COALESCE(ppm.scheduleHealth, "Sem relatório"))
```

* **Um exercício fiscal recebe o nome do ano civil em que termina.** Com início em outubro, 15 out 2025 cai no EF2026 e 30 set 2025 no EF2025. Com o início em janeiro padrão, o exercício é simplesmente o ano civil.
* **Linhas de orçamento e de custo obtêm o exercício de fontes diferentes.** Uma linha de orçamento carrega o exercício que você digitou; o de uma linha de custo é derivado da sua data. Se a sua organização nomeia os exercícios pelo ano de *início*, os dois vão divergir.
* `total*` é a soma de todas as linhas, não `capex + opex`. Uma linha cuja categoria não seja nenhuma das duas (de uma importação, por exemplo) ainda conta no total.
* Um card que não é uma Iniciativa lê todas as medidas `ppm` como `0` com `byYear` vazio, então uma fórmula no tipo errado devolve zero em vez de falhar. Os campos do último relatório são lidos como `None` e não como `0` — «ainda sem relatório» e «no caminho» são fatos diferentes — então proteja-os com `COALESCE`.

Editar uma linha de orçamento ou de custo do PPM, um pacote de trabalho, uma tarefa, um risco ou um relatório de status reexecuta os cálculos da iniciativa, então tudo o que deriva daí é atualizado de imediato e a alteração aparece na aba Histórico do card. Cards que leem os dados de PPM de *outro* card através de uma relação não são atualizados — veja [Quando os cálculos são executados](#when-calculations-run).

#### Mostrar o progresso de uma iniciativa em um card ou em um portal { #show-initiative-progress-on-a-card-or-a-portal }

O progresso de uma iniciativa vive na sua aba Visão Geral; cards e portais publicados só mostram atributos. Para colocar o mesmo número no card e em um [portal web](web-portals.md):

1. Em **Admin → Metamodelo**, adicione um campo do tipo **Porcentagem** ao tipo Iniciativa — por exemplo `progress`, com o rótulo *Progresso*. Ele é exibido como uma barra de progresso.
2. Em **Admin → Cálculos**, adicione um cálculo em Iniciativa com a fórmula `ppm.completion`, aponte para esse campo e ative-o.
3. Nas propriedades do portal, marque o campo para a lista de cards e para a visualização de detalhe.

A partir daí, marcar uma tarefa como concluída, editar a conclusão de um pacote de trabalho ou excluir um deles move a barra onde quer que o card seja exibido.

#### Consolidar valores de PPM ao longo da hierarquia de iniciativas { #rolling-ppm-figures-up-the-initiative-hierarchy }

O portfólio de PPM mostra em uma iniciativa pai sem linhas de orçamento ou de custo próprias o total das iniciativas abaixo dela, mas esse valor existe apenas no quadro. Para mostrar em um programa — no inventário, nos relatórios e nos portais — o orçamento de tudo o que está abaixo dele, use um único cálculo que leia o resultado das filhas:

1. Em **Admin → Metamodelo**, adicione um campo do tipo **Custo** ao tipo Iniciativa — por exemplo `rolledUpBudget`, com o rótulo *Orçamento consolidado*.
2. Em **Admin → Cálculos**, adicione um cálculo em Iniciativa com a fórmula `ppm.totalBudget + SUM(PLUCK(children, "attributes.rolledUpBudget"))`, aponte para esse campo e ative-o.
3. Execute-o uma vez a partir da lista para preencher as iniciativas que já existem.

A mesma fórmula serve para todos os níveis: um projeto soma o próprio orçamento a nada, um programa soma o dele aos totais dos seus projetos, e assim por diante para cima. Como cada nível lê o que as filhas contêm, a ordem importa, e o Turbo EA cuida disso: uma execução manual processa a hierarquia a partir do nível mais profundo, e uma alteração em uma linha de orçamento, uma linha de custo, um pacote de trabalho, uma tarefa, um risco ou um relatório de status executa novamente os ancestrais da iniciativa, começando pelo pai direto. Troque `ppm.totalBudget` por `ppm.totalActual`, `ppm.capexBudget` ou qualquer outra medida `ppm` para consolidar outro valor — um campo por valor.

### Funções Incorporadas

| Função | Descrição | Exemplo |
|--------|-----------|---------|
| `IF(condition, true_val, false_val)` | Lógica condicional. Apenas o ramo escolhido é avaliado | `IF(data.businessCriticality == "missionCritical", 100, 25)` |
| `SUM(array)` | Soma de valores numéricos | `SUM(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))` |
| `AVG(array)` | Média de valores numéricos | `AVG(PLUCK(children, "attributes.numberOfUsers"))` |
| `MIN(array)` | Valor mínimo | `MIN(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))` |
| `MAX(array)` | Valor máximo | `MAX(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))` |
| `COUNT(array)` | Número de itens | `COUNT(relations.relAppToInterface)` |
| `ROUND(value, decimals)` | Arredondar um número | `ROUND(data.costTotalAnnual / 12, 2)` |
| `ABS(value)` | Valor absoluto | `ABS(data.budgetVariance)` |
| `LN(value)` | Logaritmo natural. Devolve `None` para zero, valores negativos e entradas não numéricas | `LN(data.numberOfUsers)` |
| `COALESCE(a, b, ...)` | Primeiro valor não nulo | `COALESCE(data.customScore, 0)` |
| `LOWER(text)` | Texto em minúsculas | `LOWER(data.productName)` |
| `UPPER(text)` | Texto em maiúsculas | `UPPER(data.subtype)` |
| `CONCAT(a, b, ...)` | Juntar strings | `CONCAT(data.name, " (", data.subtype, ")")` |
| `CONTAINS(text, search)` | Verificar se texto contém substring | `CONTAINS(data.description, "legacy")` |
| `PLUCK(array, caminho)` | Extrair um caminho de chave de cada item | `PLUCK(relations.relAppToITC, "attributes.costTotalAnnual")` |
| `FILTER(array, caminho, value)` | Manter os itens cujo caminho de chave é igual a um valor | `FILTER(relations.relOrgToApp, "attributes.hostingType", "onPremise")` |
| `MAP_SCORE(value, mapping)` | Mapear valores categóricos para pontuações | `MAP_SCORE(data.businessCriticality, {"missionCritical": 3, "businessCritical": 2})` |
| `TODAY()` | Data de hoje (UTC) como `YYYY-MM-DD`, a forma em que um campo de data é armazenado | `data.endDate < TODAY()` |
| `DAYS_BETWEEN(start, end)` | Dias inteiros de `start` até `end`. Retorna `None` quando um dos dois está vazio ou não é uma data | `DAYS_BETWEEN(TODAY(), data.endDate)` |
| `YEAR(date)` | Ano de uma data. Retorna `None` quando está vazia ou não é uma data | `YEAR(data.endDate) == YEAR(TODAY())` |
| `MONTH(date)` | Mês de uma data, de 1 a 12. Retorna `None` quando está vazio ou não é uma data | `(MONTH(data.endDate) + 2) // 3` |
| `DAY(date)` | Dia do mês de uma data, de 1 a 31. Retorna `None` quando está vazio ou não é uma data | `DAY(data.lifecycle.active)` |
| `EARLIEST(array)` | Data mais antiga de uma lista, como `YYYY-MM-DD`. As entradas vazias são ignoradas; `None` quando não há nenhuma data | `EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife"))` |
| `LATEST(array)` | Data mais recente de uma lista, como `YYYY-MM-DD`. As entradas vazias são ignoradas; `None` quando não há nenhuma data | `LATEST(PLUCK(children, "lifecycle.active"))` |

As funções embutidas seguras do Python `len`, `str`, `int`, `float`, `bool`, `abs`, `round`,
`min`, `max` e `sum` também estão disponíveis, assim como os operadores e comparações usuais.

### Exemplos de Fórmulas { #example-formulas }

**Soma de vários campos de custo do mesmo card:**
```
COALESCE(data.licenseCost, 0) + COALESCE(data.supportCost, 0) + COALESCE(data.infraCost, 0)
```

**Custo anual total dos componentes de TI que uma aplicação usa:**
```
SUM(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))
```

**Pontuação de risco baseada em criticidade:**
```
IF(data.businessCriticality == "missionCritical", 100, IF(data.businessCriticality == "businessCritical", 75, 25))
```

**Contagem de interfaces relacionadas:**
```
relation_count.relAppToInterface
```

**Contagem de aplicações on-premise em uma organização:**
```
COUNT(FILTER(relations.relOrgToApp, "attributes.hostingType", "onPremise"))
```

**Consolidar um custo a partir dos cards filhos:**
```
SUM(PLUCK(children, "attributes.costTotalAnnual"))
```

**Posicionamento TIME Model (Tolerar / Investir / Migrar / Eliminar)**, o mesmo exemplo que você verá no painel **Referência de fórmulas** dentro de **Admin → Metamodelo → Cálculos** ao criar um novo cálculo. Tipo alvo = `Application`, campo alvo = `timeModel`. Ele lê os campos integrados **Adequação funcional** e **Adequação técnica**, então funciona numa instalação padrão sem adicionar nenhum campo:
```
# ── TIME Model (Tolerate / Invest / Migrate / Eliminate) ──
# Target: Application → TIME Model. Uses the built-in fields
# functionalSuitability and technicalSuitability.
#
# Each rating maps to a 1-4 score (4 = best); threshold 2.5:
#   Invest    = high functional + high technical
#   Migrate   = high functional + low technical
#   Tolerate  = low functional  + high technical
#   Eliminate = low functional  + low technical
#
ff = MAP_SCORE(data.functionalSuitability, {"perfect": 4, "appropriate": 3, "insufficient": 2, "unreasonable": 1})
tf = MAP_SCORE(data.technicalSuitability, {"fullyAppropriate": 4, "adequate": 3, "unreasonable": 2, "inappropriate": 1})
IF(ff is None or tf is None, None, IF(ff >= 2.5, IF(tf >= 2.5, "invest", "migrate"), IF(tf >= 2.5, "tolerate", "eliminate")))
```

Como o exemplo mostra, uma fórmula pode ocupar várias linhas. Uma linha no formato
`nome = expressão` guarda um valor intermediário que as linhas seguintes podem reutilizar, e o
valor da última linha é o que é gravado no campo alvo.

Este é também o exemplo prático referenciado pelo [Guia do Iniciante em EA](../beginners-guide/customise-the-metamodel.md#option-derive-a-field-automatically-with-a-calculation).

**Comentários** são suportados usando `#`:
```
# Calcular pontuação de risco ponderada
IF(data.businessCriticality == "missionCritical", data.riskScore * 2, data.riskScore)
```

## Validar e testar

O editor de fórmulas oferece duas verificações distintas, e elas se comportam de forma
diferente:

* **Validar** executa a fórmula contra um card sintético. Cada campo numérico recebe o valor
  fictício `1`, e o card **não tem relações, nem filhos, nem dados próprios de card pai**.
  Isso confirma que a sintaxe é analisada corretamente e que os nomes usados existem, mas uma
  fórmula que agrega sobre `relations` ou `children` sempre vai mostrar `0` ou um resultado
  vazio aqui. Isso é esperado e não indica uma fórmula quebrada.
* **Testar**, disponível em um cálculo salvo, é executado contra um card real escolhido por
  você. É a opção certa para tudo que envolva relações, filhos ou o card pai. Nada é gravado
  no card, o resultado é apenas exibido.

## Ler os resultados de uma execução manual

Executar um cálculo a partir da lista avalia-o para todas as fichas do tipo de destino e relata
o que aconteceu, não apenas quantas fichas foram processadas. Apenas os cálculos **ativos** são
executados: o botão **Recalcular** não está disponível na linha de um inativo, e uma execução num tipo
de ficha sem cálculo ativo indica que nada foi recalculado em vez de relatar um resultado. **Ver
detalhes** no aviso de resultado abre o detalhamento:

* **Um bloco por cálculo**, com o número de fichas calculadas sem erros e o número com falha.
  Todos os cálculos ativos do tipo são executados juntos, por isso é isto que indica qual deles
  está em falta.
* **Uma linha por erro distinto**, com o número de fichas em que ocorreu. Uma fórmula errada
  está errada da mesma forma em todo o lado: vinte e uma falhas são normalmente uma única
  correção, não vinte e uma.
* **As próprias fichas**, listadas sob cada erro e com ligação, para abrir uma e ver os dados
  que a quebraram. São listadas no máximo dez por erro; havendo mais, o restante é mostrado como
  uma contagem.

**Copiar relatório** coloca todo o detalhamento na área de transferência como texto simples.

O indicador de estado na lista de cálculos reflete a mesma execução: vermelho se alguma ficha
falhou, verde apenas quando todas foram calculadas.

## Quando os cálculos são executados { #when-calculations-run }

Os cálculos de um card são reavaliados quando:

* o card é criado ou salvo;
* uma relação que toca o card é criada, atualizada ou removida (ambas as pontas da relação são
  recalculadas);
* o card é reatribuído a outro pai, o que recalcula toda a sua subárvore;
* você executa o cálculo manualmente a partir da lista, o que o avalia para cada card do tipo
  alvo e salva os resultados;
* uma linha de orçamento, uma linha de custo, um pacote de trabalho, uma tarefa, um risco ou um
  relatório de status do PPM no card muda, para uma Iniciativa;
* a alteração acima acontece em uma Iniciativa mais abaixo na hierarquia: todas as
  Iniciativas acima dela também são recalculadas, começando pelo pai direto, de modo que uma
  [consolidação](#rolling-ppm-figures-up-the-initiative-hierarchy) acompanha a alteração;
* a noite passa, para um cálculo com **Recalcular todas as noites** ativado (veja
  [Recalculando todas as noites](#recalculating-every-night)).

Uma execução manual avalia os cards de um tipo hierárquico a partir do nível mais profundo, as
filhas antes do pai, de modo que uma fórmula que lê os valores calculados das filhas chega ao
resultado em uma única execução. Uma execução noturna faz o mesmo.

Eles **não** são reavaliados quando outro card do qual a fórmula lê é editado. Se você mudar
um custo em um componente de TI, a aplicação que o agrega não vai se mover até que essa
aplicação seja salva, uma relação dela mude, ou você execute o cálculo para o tipo. Para
agregações sobre dados mantidos por outras pessoas, execute o cálculo periodicamente ou após
uma importação em massa, ou ative **Recalcular todas as noites** para ele.

!!! note "Nota"
    O mesmo vale para os valores derivados de `parent` e `hierarchy_level`: eles são
    atualizados na reatribuição de pai e em uma execução manual, não a cada edição do card
    pai. Proteja sempre uma referência a `parent` com `IF(parent, …)` para que cards raiz,
    onde `parent` é `None`, não gerem erro.

### Recalculando todas as noites { #recalculating-every-night }

**Recalcular todas as noites** é um interruptor em cada cálculo, desativado por padrão. Quando está ativado, o cálculo é executado novamente uma vez por dia, logo após a meia-noite UTC, em cada card ativo do seu tipo alvo. Ele existe para fórmulas que leem a data, como uma [contagem regressiva até uma data final](#working-with-dates), cujo resultado muda mesmo que ninguém salve nada.

* **Somente os cálculos com o interruptor ativado são executados novamente.** Qualquer outro cálculo do mesmo tipo mantém o valor da sua última execução. Um cálculo que lê o resultado de um cálculo noturno precisa, portanto, do interruptor também, com uma [ordem de execução](#execution-order) maior.
* **A execução não é uma edição.** A data de *Modificação* de um card não muda e nada é adicionado ao seu histórico. A pontuação de qualidade dos dados é atualizada, pois um campo calculado conta para ela.
* **Ativá-lo não o executa.** Os valores aparecem na próxima execução noturna. Para tê-los de imediato, use **Recalcular** na lista.
* **Última execução** na lista mostra quando o cálculo foi executado pela última vez, incluindo as execuções noturnas.

A execução cobre todos os cards do tipo a cada noite, então reserve o interruptor para os cálculos que precisam dele.

## Ordem de Execução { #execution-order }

Quando múltiplos cálculos direcionam o mesmo tipo de card, eles são executados na ordem especificada pelo valor da **ordem de execução**. Isso é importante quando um cálculo depende do resultado de outro: defina a dependência para executar primeiro (número menor).

O Turbo EA rejeita um conjunto de cálculos que formaria um ciclo, por exemplo um campo A calculado a partir do campo B enquanto B é calculado a partir de A.
