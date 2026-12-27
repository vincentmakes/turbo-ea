# Extensões

A **Loja de extensões** (Admin → Extensões) instala extensões que acrescentam capacidades ao Turbo EA — conteúdo adicional de metamodelo, integrações, tarefas em segundo plano e até páginas novas — sem alterar o núcleo do Turbo EA (princípio «clean core»).

As extensões podem ser instaladas de duas formas: **com um clique a partir da Loja integrada** (quando a sua instância tem acesso à internet) ou **carregando diretamente o ficheiro**. Uma extensão é um pacote `.teax` assinado. O fluxo baseado em ficheiros não precisa de conta na loja nem de ligação de saída, pelo que todo o processo funciona de forma idêntica em instâncias **isoladas (air-gapped)**.

A página tem dois separadores: **Loja** percorre o catálogo de extensões do fornecedor com instalação num clique, seguido da secção **Comunidade**, e **Instaladas** gere o que está instalado, instala a partir de ficheiros e contém uma licença, se tiver uma. No separador Instaladas, uma extensão que não vem da Loja traz uma etiqueta que indica a sua origem: **Criada internamente**, **Terceiros · *publicador*** ou **Comunidade · *publicador***.

As extensões da Loja são **criadas e assinadas pela Turbo EA, e gratuitas**: instalam-se e funcionam sem licença. Uma licença, um ficheiro de texto assinado, só é necessária para uma extensão que é vendida. Para esse caso o licenciamento continua no produto, e a página só mostra pedidos de licença quando algo na sua instância precisa de uma.

Também pode **criar a sua própria extensão** para a sua instância, assinada com a sua própria chave, por sua conta e risco. Consulte [Extensões criadas internamente](#self-built-extensions).

Outros utilizadores do Turbo EA partilham as extensões que criaram na **biblioteca da comunidade**, listada numa secção **Comunidade** do separador Loja. A Turbo EA não as cria nem as revê, e você instala-as por sua conta e risco. Consulte [Biblioteca da comunidade](#community-library).

## Guias de cada extensão

Cada extensão publicada na loja tem o seu próprio guia: o que faz, como configurá-la e como utilizá-la no dia a dia. Ver [Extensões](../extensions/index.md).

## Como funciona a confiança

Duas verificações independentes protegem a sua instância:

1. **Proveniência (assinatura).** Cada pacote traz uma assinatura Ed25519. A Turbo EA verifica-a no carregamento *e de novo em cada arranque do backend*. Cada extensão provém de uma de quatro origens, e cada origem tem o seu próprio signatário e a sua própria forma de chave da extensão:

    | Origem | Assinada por | Chave da extensão |
    |---|---|---|
    | **Loja** | as chaves do fornecedor integradas no Turbo EA | nenhuma das formas seguintes |
    | **Criada internamente** | uma chave do operador listada na definição do backend `EXTENSION_LOCAL_PUBLIC_KEYS` (vazia enquanto não a preencher) | começa por `local-` e não contém `--` |
    | **Terceiros** (uma extensão completa da [biblioteca da comunidade](#community-library)) | a chave do seu autor, depois de [confiar nesse publicador](#trusting-a-publisher) nesta página ou no servidor | `local-<publisher>--<name>` |
    | **Comunidade** (um pacote só de dados da biblioteca da comunidade) | a chave da biblioteca da comunidade, integrada nas versões do Turbo EA que oferecem pacotes só de dados | `community-<publisher>--<name>` |

    A chave da extensão tem de corresponder ao signatário, nos dois sentidos: uma chave de uma forma é recusada por qualquer outro signatário. A chave de um publicador assina apenas as extensões desse publicador, as suas próprias chaves de operador nunca assinam nenhuma delas, e a chave da biblioteca da comunidade assina apenas pacotes só de dados. Pacotes não assinados ou adulterados, pacotes assinados por qualquer outra chave e pacotes que infrinjam esta regra são rejeitados. Uma extensão que se instala é exatamente o que o seu signatário criou.
2. **Ativação (licença), para uma extensão paga.** Uma extensão gratuita, o que inclui toda a extensão criada internamente, de terceiros ou da comunidade, funciona assim que é instalada. Uma extensão vendida só funciona enquanto um ficheiro de licença assinado listar um direito utilizável para ela. Cada direito tem o seu próprio prazo. As licenças ficam **associadas ao ID da sua instância**: uma licença emitida para outra instância é recusada. Só as chaves do fornecedor podem assinar uma licença: as chaves do operador, as chaves de publicador e a chave da biblioteca da comunidade nunca podem.

   O ficheiro de licença colado é guardado cifrado com o `SECRET_KEY` da sua instância. Se rodar o `SECRET_KEY`, ou restaurar uma cópia de segurança da base de dados num anfitrião configurado com outro, cada extensão paga mostra *Não foi possível decifrar a licença guardada* e fica em pausa até colar novamente o seu ficheiro de licença; nenhum dado das extensões é alterado.

Quando esta página diz que uma extensão tem de estar *licenciada*, quer dizer que tem um direito utilizável. Uma extensão gratuita, criada internamente, de terceiros ou da comunidade tem sempre um; uma paga tem um enquanto a sua licença estiver em vigor ou no período de tolerância.

## Extensões gratuitas

Uma extensão **gratuita** não requer qualquer licença. Instala-se e funciona de imediato: não há passo de compra nem ficheiro de licença para colar. As ações **Comprar** e **Renovar** ficam ocultas. Uma etiqueta **Grátis** assinala-as nos separadores Loja e Instaladas apenas enquanto algo na sua instância ou na Loja precisar de licença; quando todas as extensões são gratuitas, uma etiqueta em cada uma não diria nada, pelo que nenhuma é apresentada. A verificação da assinatura aplica-se exatamente como nas extensões pagas, pelo que a proveniência fica garantida em qualquer caso. Como não precisam de direito, as extensões gratuitas nunca expiram nem entram em período de tolerância.

As extensões da Loja são gratuitas a partir de uma determinada versão de cada uma. Uma versão mais antiga que tenha instalado com licença continua a precisar dessa licença até a atualizar para uma versão gratuita; a página de cada extensão em [Extensões](../extensions/index.md) indica a versão. Uma [extensão criada internamente](#self-built-extensions) é sempre gratuita.

## Extensões criadas internamente {: #self-built-extensions }

A sua organização pode criar uma extensão para a sua própria instância do Turbo EA e assiná-la com a sua própria chave. O Turbo EA não intervém: você cria-a, assina-a e instala-a. O engenheiro que a cria segue o [guia de criação de extensões](extension-authoring.md); há um pequeno exemplo funcional em [`examples/extensions/local-hello`](https://github.com/vincentmakes/turbo-ea/tree/main/examples/extensions/local-hello), no repositório.

### O que pode fazer e o risco que assume {: #what-it-can-do-and-the-risk-you-take }

Uma extensão criada internamente pode fazer tudo o que uma extensão da Loja faz: acrescentar campos e subtipos a tipos de cartão, fornecer conteúdo, acrescentar páginas, painéis de cartão e outra interface, executar rotas de backend e tarefas agendadas e declarar qualquer grant de acesso a dados.

Esse é também o risco. Leia isto antes de a ativar:

- **O código de backend é executado dentro do backend do Turbo EA.** É importado para o processo do backend e tem o mesmo alcance do código do próprio Turbo EA: a base de dados, os segredos da instância e a rede.
- **O código de interface é executado na sessão do navegador de cada utilizador com sessão iniciada**, com o acesso desse utilizador.
- **Limitar uma extensão ao SDK é uma convenção, não uma sandbox.** O `teax lint` assinala uma importação de backend de elementos internos do Turbo EA que não sejam o SDK, mas nada em tempo de execução impede o código de o fazer.
- **O Turbo EA não revê, não dá suporte nem garante extensões criadas internamente.** Uma atualização do Turbo EA pode quebrar uma que vá além do SDK.

Instale apenas código que estaria disposto a executar como parte do próprio Turbo EA.

### Ativá-las {: #enabling-it }

Registar uma chave é uma definição do operador, deliberadamente não algo que um administrador possa ligar na aplicação: quem controla a chave pode executar código no servidor.

1. Gere um par de chaves com `python scripts/extension-tools/teax.py keygen`. Mantenha secreta a `TEAX_PRIVATE_KEY` impressa; ela assina os seus pacotes.
2. Defina a variável de ambiente do backend `EXTENSION_LOCAL_PUBLIC_KEYS` com a `TEAX_PUBLIC_KEY` impressa. Separe várias chaves com vírgulas ou espaços. Com Docker Compose, adicione-a ao seu `.env` (o ficheiro compose passa-a ao backend); com Helm, defina-a em `backend.extraEnv`.
3. Reinicie o backend.

Uma entrada que não seja uma chave pública válida, ou que seja uma das chaves do fornecedor, é ignorada e registada uma vez.

### As regras

- **A chave da extensão tem de começar por `local-`** (por exemplo `local-risk-sync`). O Turbo EA exige esse prefixo em todos os pacotes assinados com uma chave de `EXTENSION_LOCAL_PUBLIC_KEYS` e recusa-o num assinado pelo fornecedor. Verifica-o na instalação e novamente em cada arranque do backend. Assim, uma extensão criada internamente nunca pode substituir, atualizar nem fazer-se passar por uma extensão da Loja. Uma chave que contém `--`, como `local-alice--sync`, está reservada ao publicador que nomeia: as suas próprias chaves nunca a assinam, mesmo que não tenha confiado nesse publicador.
- **Não é necessária licença.** Uma extensão `local-` funciona assim que é instalada.
- **Instala-se a partir de um ficheiro.** Carregue o `.teax` com **Instalar a partir de ficheiro…** no separador Instaladas. Nunca aparece na Loja, e a Loja não pode instalar uma chave `local-`.
- **As suas chaves só assinam extensões.** Nunca são usadas para verificar uma licença.

No separador Instaladas, uma extensão criada internamente tem uma etiqueta **Criada internamente**. A sua dica diz *Criada e assinada pela sua própria organização. Não foi criada nem revista pela Turbo EA.*

### Remover uma chave {: #removing-a-key }

Se retirar uma chave de `EXTENSION_LOCAL_PUBLIC_KEYS`, as extensões que ela assinou falham a verificação da assinatura no próximo arranque do backend. Ficam marcadas como falhadas e não são carregadas; o erro é mostrado no separador Instaladas. Os seus dados, tabelas e valores de cartão são mantidos. Volte a colocar a chave e reinicie o backend, e voltam a ser carregadas.

## Biblioteca da comunidade {: #community-library }

A **biblioteca da comunidade** é o local onde os utilizadores do Turbo EA partilham as extensões que criam. É um repositório público do GitHub, [turbo-ea-community-extensions](https://github.com/vincentmakes/turbo-ea-community-extensions), e as suas extensões estão listadas na secção **Comunidade**, no fundo do separador **Loja**, sob o aviso *Estas extensões são partilhadas por outros utilizadores do Turbo EA. Não são criadas nem revistas pela Turbo EA: instale-as por sua conta e risco.*

O que a biblioteca é, e o que não é:

- **É um local onde os autores publicam o seu próprio trabalho.** Em cada submissão correm verificações automáticas. Ninguém na Turbo EA revê, testa, presta suporte nem garante o que lá é publicado.
- **Não é a Loja.** As extensões da Loja são criadas e assinadas pela Turbo EA. A Loja nunca lista uma extensão da comunidade, e a secção Comunidade nunca lista uma extensão da Loja.
- **Cada extensão que contém pertence à conta do GitHub que a publicou primeiro.** Só essa conta pode publicar uma nova versão da mesma.

Para partilhar uma extensão sua, consulte [Publicar na biblioteca da comunidade](extension-authoring.md#publishing-to-the-community-library) no guia de criação.

### Os dois tipos de extensão da comunidade

Cada entrada traz uma de duas etiquetas.

**Só acrescenta dados.** Um pacote de dados acrescenta ao seu metamodelo e inventário: tipos de ficha, tipos de relação, funções de partes interessadas, princípios, regulamentos de conformidade, tipos de recurso, grupos de etiquetas, etiquetas, fichas, relações e campos e subtipos adicionais em tipos de ficha existentes. A biblioteca verifica e publica estes pacotes automaticamente e assina-os com a sua própria chave. O Turbo EA não depende dessas verificações: aplica ele próprio os limites seguintes quando o pacote é instalado e volta a verificar os ficheiros do pacote em cada arranque do backend.

- **Não pode executar código.** Um pacote que traga código de backend ou de interface, ou qualquer ficheiro além dos seus dados e de um ficheiro readme, changelog ou de licença, é recusado.
- **Só acrescenta.** Se a sua instalação alterasse algo que já existe na sua instância, como um tipo de ficha, uma ficha ou uma etiqueta, a instalação é recusada e nada é escrito. Uma linha idêntica a uma que já tem é aceite, pelo que instalar duas vezes o mesmo pacote não altera nada.
- **Não pode ligar nada aos seus próprios dados.** As suas relações e etiquetas só podem ligar fichas e grupos de etiquetas que o próprio pacote traz, e uma ficha que acrescenta só pode ficar sob uma ficha-mãe que o próprio pacote traz.
- **Não inclui cálculos nem inquéritos.** Um cálculo reescreve valores em fichas existentes, e um inquérito dirige-se a pessoas.
- **Os campos que acrescenta a tipos de ficha existentes usam apenas os tipos de campo integrados.**

Uma versão do Turbo EA que não inclua a chave da biblioteca da comunidade não oferece pacotes de dados: a secção Comunidade lista então apenas extensões completas, e um pacote de dados é recusado se o carregar como ficheiro.

**Extensão completa.** Uma extensão completa pode fazer tudo o que uma extensão do Turbo EA pode fazer: executar código de backend, acrescentar páginas e outra interface, usar cada [concessão de acesso a dados](#data-access-grants) e alterar dados através dela. Tem exatamente o alcance de uma [extensão criada internamente](#self-built-extensions) e os mesmos riscos. O seu autor assina-a com a sua própria chave; a biblioteca nunca assina nenhuma. A sua instância só instala uma extensão completa depois de se ter [confiado no respetivo publicador](#trusting-a-publisher). Até lá, o seu mosaico oferece **Confiar no publicador…** em vez de **Instalar**.

### Instalar uma extensão da comunidade

Qualquer pessoa cujo perfil conceda `admin.manage_extensions` pode instalar a partir da secção Comunidade.

1. Abra **Admin → Extensões**, mantenha-se no separador **Loja** e desloque-se até **Comunidade**. Clique num mosaico para ver a descrição da extensão, o seu **Publicador**, a **Versão**, o que **Contém**, o seu **Tamanho**, quando foi **Publicada** e que versão do Turbo EA **Requer**, com uma ligação **Origem** para os seus ficheiros na biblioteca e uma ligação **Denunciar** para comunicar um problema.
2. Prima **Instalar**. Uma confirmação indica quem partilhou a extensão e o que ela pode fazer. Marque *Compreendo que esta extensão não é criada nem revista pela Turbo EA e instalo-a por minha conta e risco.* e prima **Continuar para a pré-visualização**.
3. O Turbo EA descarrega a extensão, verifica que o ficheiro é exatamente o que a biblioteca lista, verifica a sua assinatura e abre a caixa de instalação com uma pré-visualização de tudo o que acrescentaria. Ainda não se escreve nada.
4. Reveja a pré-visualização e prima **Instalar extensão**. Uma instalação a partir da Loja pode aplicar-se num clique; uma instalação da comunidade pára sempre na pré-visualização.

Um mosaico mostra **Requer um Turbo EA mais recente** quando a extensão exige uma versão mais recente do que a sua, e **A chave não corresponde** no caso descrito em [A impressão digital da chave](#the-key-fingerprint).

Também pode instalar uma extensão da comunidade com **Instalar a partir de ficheiro…**, por exemplo numa instância sem acesso à internet. Aplicam-se a mesma verificação de assinatura e os mesmos limites, e é preciso primeiro [confiar no publicador](#trusting-a-publisher) de uma extensão completa. Confiar na página requer acesso à biblioteca, pelo que uma instância sem acesso à internet usa a [variável do servidor](#trusting-a-publisher-on-the-server).

### Confiar num publicador {: #trusting-a-publisher }

Uma extensão completa executa código no seu servidor, pelo que confiar no seu publicador é uma decisão à parte, com a sua própria permissão: **Confiar em publicadores de extensões** (`admin.trust_extension_publishers`). O papel Admin tem-na. Um papel personalizado que pode gerir extensões não a tem, a menos que a conceda; quem tem um papel desses vê a caixa sem o botão e tem de pedir a um administrador.

1. No mosaico da extensão completa ou nos seus detalhes, prima **Confiar no publicador…**. A caixa mostra o publicador, a **Impressão digital da chave** e um aviso sobre o que significa confiar.
2. Verifique a impressão digital (veja [abaixo](#the-key-fingerprint)).
3. Prima **Confiar e instalar**. O Turbo EA volta a ler a biblioteca e só confia no publicador se a chave aí listada ainda tiver a impressão digital que lhe foi mostrada.
4. Abre-se a habitual pré-visualização de instalação. Reveja-a e prima **Instalar extensão**. Nada é instalado antes disso.

Confiar num publicador não requer reinício. Uma extensão com código de backend continua a precisar de um reinício do backend depois de instalada, como qualquer extensão com código de backend. Quando a extensão precisa de um Turbo EA mais recente do que o seu, o botão indica **Confiar no publicador** e nada é instalado.

Você confia numa chave, não numa única extensão. **Toda a extensão que esse publicador assine, e toda a versão posterior da mesma, pode então ser instalada na sua instância**, com o acesso mostrado na sua pré-visualização de instalação. Continua a ver a pré-visualização de cada versão antes de ser aplicada, mas ninguém na Turbo EA a reviu. A chave está limitada a esse publicador: só assina extensões com o nome `local-<publisher>--<name>`, e nunca uma extensão da Loja, uma criada internamente, a extensão de outro publicador nem uma licença.

Na página só é possível confiar em publicadores listados na biblioteca da comunidade, com a chave que a biblioteca lista para eles. Ninguém pode aí escrever nem colar uma chave. As chaves das suas próprias [extensões criadas internamente](#enabling-it) continuam a ser definidas no servidor. Não é possível passar a confiar, a partir da página, num publicador ou numa extensão que a biblioteca tenha [retirado](#withdrawn-extensions).

Sempre que se confia num publicador ou se remove um na página, o [Registo de segurança e administração](audit-log.md) regista-o com a pessoa que o fez. Uma tentativa recusada porque a chave tinha mudado ou não pode ser de confiança também é registada.

### Confiar num publicador no servidor {: #trusting-a-publisher-on-the-server }

A pessoa que opera a sua implementação também pode confiar num publicador na variável de ambiente do backend `EXTENSION_LOCAL_PUBLIC_KEYS`, com uma entrada na forma `<publisher>=<key>`. Use esta forma quando a instância não consegue aceder à biblioteca da comunidade, ou quando [confiar na página está desligado](#switching-in-app-trust-off): a caixa **Confiar no publicador…** mostra então a entrada exata, com um botão **Copiar**.

1. Acrescente a entrada à variável. Separe várias entradas com vírgulas; as chaves já aí listadas para as suas extensões criadas internamente mantêm-se como estão. Com Docker Compose, edite o seu `.env`; com Helm, defina-a em `backend.extraEnv`.
2. Reinicie o backend. O mosaico passa a oferecer **Instalar**.

Uma entrada que não seja uma chave válida, que repita uma chave já listada ou que nomeie um publicador uma segunda vez é ignorada, e o registo do backend di-lo uma só vez. As duas formas funcionam lado a lado.

Para um publicador em que se confia nos dois sítios, é a entrada do servidor que conta: o arranque seguinte do backend descarta a confiança concedida na página e regista-o no [Registo de segurança e administração](audit-log.md). Por isso, remover mais tarde a entrada do servidor faz mesmo com que se deixe de confiar nesse publicador. Enquanto uma entrada aí nomear um publicador, mesmo que não seja uma chave válida, não é possível confiar nesse publicador na página.

### Remover um publicador de confiança {: #removing-a-trusted-publisher }

O separador **Instaladas** lista todos os publicadores de confiança em **Publicadores de confiança**, com a impressão digital da chave e as extensões instaladas desse publicador. Para um publicador em que se confiou na página, mostra também quem o fez e quando. Um que é de confiança na variável do servidor indica **Definido no servidor**.

Para deixar de confiar num publicador em que se confiou na página, prima **Remover**. É necessária a mesma permissão que para confiar num. Um publicador definido no servidor só pode ser removido aí: retire a entrada de `EXTENSION_LOCAL_PUBLIC_KEYS` e reinicie o backend.

A partir daí, nada de novo desse publicador pode ser instalado ou atualizado. **As extensões já instaladas continuam a funcionar até ao próximo reinício do backend.** Depois falham a verificação de assinatura: ficam marcadas como falhadas e não são carregadas, e os seus dados são mantidos, tal como quando [remove uma chave](#removing-a-key) sua. Para parar uma extensão de imediato, desinstale-a.

O separador Instaladas assinala cada extensão instalada cujo publicador já não é de confiança. Se mudar de ideias, prima **Confiar no publicador…** no mosaico da extensão na secção Comunidade: se voltar a ser de confiança antes do próximo reinício, a extensão continua a ser carregada. Depois de um reinício que não a carregou, volte a confiar no publicador e reinicie o backend mais uma vez.

### A impressão digital da chave {: #the-key-fingerprint }

A impressão digital é um resumo curto da chave do publicador (o seu hash SHA-256, mostrado em grupos de quatro carateres). Permite verificar que a chave em que está prestes a confiar é a que o publicador realmente usa, sem comparar a chave longa em si. Se conhecer o publicador, peça-lhe a impressão digital por um canal diferente da biblioteca e compare as duas.

Um mosaico mostra **A chave não corresponde** quando a biblioteca lista para um publicador uma chave diferente da que é de confiança na sua instância: o publicador mudou de chave, ou a chave listada não é a dele. Nada desse publicador pode ser instalado ou atualizado a partir da biblioteca até isto ficar resolvido. O Turbo EA nunca substitui por si só a chave de confiança. Verifique primeiro com o publicador e depois:

- **Se se confiou no publicador na página**, prima **Remover** em **Publicadores de confiança** no separador Instaladas e depois confie na nova chave a partir do mosaico da extensão.
- **Se o publicador estiver definido no servidor**, o operador substitui a entrada em `EXTENSION_LOCAL_PUBLIC_KEYS` e reinicia o backend.

As extensões instaladas que a chave antiga assinou falham a verificação no reinício seguinte, até instalar as suas versões assinadas com a chave nova.

### Desligar a confiança na aplicação {: #switching-in-app-trust-off }

A variável de ambiente do backend `EXTENSION_IN_APP_PUBLISHER_TRUST` indica se é possível confiar em publicadores na página. Por predefinição é `true`. Desligue-a em implementações alojadas ou restritas, onde os administradores não devem poder decidir de quem é o código que é executado no servidor.

Para a desligar, defina-a como `false` (no seu `.env` com Docker Compose, em `backend.extraEnv` com Helm) e reinicie o backend:

- O botão **Confiar e instalar** desaparece, e a caixa mostra em vez dele a [entrada a acrescentar no servidor](#trusting-a-publisher-on-the-server).
- Os publicadores em que se confiou na página deixam de ser de confiança. As suas extensões falham a verificação de assinatura nesse arranque e não são carregadas; os seus dados são mantidos.
- Os publicadores definidos em `EXTENSION_LOCAL_PUBLIC_KEYS` não são afetados.

Volte a defini-la como `true` e reinicie o backend, e os publicadores em que se confiou na página voltam a ser de confiança.

### Onde é guardada a lista de publicadores de confiança {: #where-the-list-of-trusted-publishers-is-kept }

Os publicadores em que se confiou na página são guardados num ficheiro no volume de dados do backend, `data/extension_trust/publishers.json`, encriptado com uma chave derivada do `SECRET_KEY` da sua instância. Não estão na base de dados. Isto significa que:

- **Uma importação de workspace ou um restauro da base de dados nunca confia num publicador.** Num novo servidor, volte a confiar em cada publicador.
- **A lista é incluída na cópia de segurança do volume de dados**, tal como as extensões instaladas.
- **Alterar o `SECRET_KEY` esvazia a lista.** Volte a confiar nos publicadores; até lá, as suas extensões falham a verificação de assinatura quando o backend arranca.

### Atualizações

Quando a biblioteca publica uma versão mais recente de uma extensão que instalou, o seu mosaico mostra **Instalada *versão* · atualização disponível** e o seu botão diz **Atualizar para *versão***. Uma atualização passa pela mesma confirmação e pela mesma pré-visualização que uma primeira instalação. A atualização de um pacote de dados também só pode acrescentar, pelo que nunca altera o que uma versão anterior deixou na sua instância.

Só a conta do GitHub que publicou uma extensão primeiro pode publicar uma nova versão da mesma. A biblioteca disponibiliza uma extensão nova ou uma versão nova 48 horas depois de aceite. O Turbo EA não envia uma notificação quando uma extensão da comunidade tem uma versão mais recente: abra a secção Comunidade para a ver.

### Extensões retiradas {: #withdrawn-extensions }

A biblioteca pode retirar uma extensão, algumas das suas versões ou tudo o que um publicador publicou, e indica um motivo. Uma extensão retirada desaparece da secção Comunidade e já não pode ser instalada nem atualizada a partir dela. Depois de a sua instância ter lido a lista da biblioteca, um pacote de dados retirado também é recusado a partir de um ficheiro; uma extensão completa carregada como ficheiro não, porque é você quem decide em que publicadores confia.

Onde está instalada uma extensão retirada, a sua linha no separador Instaladas mostra *Retirada da biblioteca da comunidade. Continua a funcionar aqui; considere desativá-la ou desinstalá-la.* seguido do motivo. **O Turbo EA nunca a desativa por si**: você decide se a mantém, desativa ou desinstala.

Uma vez por dia, enquanto estiver instalada uma extensão da comunidade ou de terceiros, a instância lê a lista de retiradas da biblioteca. Quando uma extensão que executa foi retirada, todas as pessoas cujo perfil concede `admin.manage_extensions` recebem uma notificação no sino para essa versão, com o tipo **Atualização de extensão disponível**. Esta verificação corre com a verificação diária da Loja e é desligada com ela, em [Admin → Definições → Notificações de atualização](settings.md#update-notifications).

### Extensões da comunidade no separador Instaladas

Um pacote de dados traz uma etiqueta **Comunidade · *publicador***, e uma extensão completa uma etiqueta **Terceiros · *publicador***. Passe o cursor sobre a etiqueta para ler de onde vem a extensão e que não foi criada nem revista pela Turbo EA. Nenhum dos dois tipos precisa de licença.

Desativar ou desinstalar um pacote de dados remove os campos que acrescentou a tipos de ficha existentes (os seus valores permanecem nas fichas, como com qualquer extensão). Ao contrário de outras extensões, **não** oculta os tipos de ficha que o seu conteúdo trouxe: esses tipos de ficha, e as fichas, etiquetas e relações que acrescentou, ficam como estão. Elimine-os você mesmo se já não os quiser.

### Desligar a secção

A variável de ambiente do backend `EXTENSION_COMMUNITY_URL` indica de onde é lido o índice da biblioteca. Por predefinição, aponta para a biblioteca pública.

- **Para desligar a secção**, defina-a como um valor vazio (`EXTENSION_COMMUNITY_URL=` no seu `.env` com Docker Compose, um valor vazio em `backend.extraEnv` com Helm) e reinicie o backend. A secção Comunidade desaparece, a verificação diária de extensões retiradas pára e a instância deixa de contactar a biblioteca. As extensões que instalou continuam a funcionar.
- **Para usar uma cópia da biblioteca**, defina-a com o endereço do `index.json` dessa cópia. As ligações **Origem** e **Denunciar** deixam então de ser mostradas.

Uma instância sem acesso à internet que mantenha a predefinição mostra *Não foi possível contactar a biblioteca da comunidade neste momento.* na secção; desligue a secção para a ocultar.

### O que continua por sua conta e risco

- **As verificações automáticas não provam que uma extensão seja segura.** As verificações da biblioteca e os próprios limites do Turbo EA apanham problemas conhecidos. Não lhe podem dizer o que o código de uma extensão completa fará, nem se os dados que um pacote acrescenta estão corretos.
- **Confiar num publicador é confiar também nas suas versões futuras**, enquanto permanecer em **Publicadores de confiança**.
- **Uma extensão completa acarreta todos os riscos de uma [extensão criada internamente](#what-it-can-do-and-the-risk-you-take)**, escrita por alguém fora da sua organização.
- **Um pacote de dados não pode executar código nem alterar os seus dados existentes, mas pode acrescentar coisas que não quer.** Leia a pré-visualização antes de premir **Instalar extensão**.
- **Desinstalar um pacote de dados não remove o que acrescentou.**

## O ID da sua instância

Cada instalação gera uma única vez um **ID de instância** (`TEA-XXXX-XXXX-XXXX`), mostrado no topo de Admin → Extensões com um botão de cópia. Só precisa dele para uma extensão paga ou para uma licença que lhe tenha sido emitida. É a sua identidade de licenciamento: indique-o na compra (a Loja integrada envia-o automaticamente; o checkout da loja online pede-o) para que cada extensão comprada para esta instância — por qualquer administrador, com qualquer e-mail — acabe numa única licença combinada. Apenas identifica a sua instância; nunca é uma credencial, pelo que pode partilhá-lo com o fornecedor sem risco.

![Extensões — aba Instaladas com o ID da instância](../assets/img/pt/93a_admin_extensoes_instaladas.png)

O ID viaja com uma transferência de workspace, pelo que mudar para um novo servidor mantém a licença válida. As extensões instaladas não viajam: um bundle de workspace contém os campos, valores e cálculos que uma extensão acrescentou, mas não a própria extensão, pelo que no novo servidor os seus cartões parecem completos enquanto a Loja oferece **Instalar**. Instale novamente cada extensão aí (e cole outra vez a licença numa paga; carregue outra vez uma criada internamente e registe a sua chave em `EXTENSION_LOCAL_PUBLIC_KEYS` no novo servidor; para uma de terceiros, [volte a confiar no seu publicador](#trusting-a-publisher)) — a importação do workspace lista as extensões encontradas que o novo servidor não instalou. Após uma **reinstalação completa**, a instância recebe um ID novo — peça ao fornecedor que reemita a licença para ele (um rápido «re-key» do lado dele).

## O separador Loja

O separador **Loja** funciona sem qualquer configuração e lista as extensões publicadas pelo fornecedor como uma grelha de mosaicos compactos — logótipo, nome, estado (versão instalada, estado da licença ou **Grátis** quando a etiqueta se aplica) e preço. O preço de uma oferta gratuita segue a etiqueta **Grátis**: só é apresentado enquanto algo na sua instância ou na Loja precisar de licença. Clique num mosaico para abrir uma janela de detalhes ampla: de um lado, uma galeria de capturas de ecrã — percorra-a com as setas ou as miniaturas e clique numa captura para a ver em tamanho real — e, ao lado, a descrição completa, as etiquetas de categoria, os créditos de origem e licença e as ações. Quando a loja publica notas de versão da extensão, as duas versões mais recentes aparecem em **Novidades**, com uma ligação **Registo de alterações completo** para a página da extensão na loja. As extensões sem imagem apresentam um mosaico gerado com as suas iniciais.

![Extensões — aba Loja](../assets/img/pt/93_admin_extensoes_loja.png)

Uma oferta gratuita oferece apenas **Instalar**. As ações Comprar, plano e avaliação descritas abaixo só aparecem numa oferta que é vendida.

- **Comprar** abre a página de pagamento num novo separador do navegador. Assim que o pagamento é confirmado, a sua licença é aplicada automaticamente (uma cópia também chega por e-mail).
- **Comprar** é oferecido sempre que nenhuma subscrição renove a extensão por si: quando não tem licença para ela, durante e após uma avaliação, e também quando tem uma licença com data de fim emitida diretamente para si (uma licença de avaliação ou offline) — antes dessa data, durante o seu período de tolerância e depois. Assim pode subscrever antes da data de fim e nunca ter uma interrupção. Não é oferecido enquanto uma subscrição renova a extensão, nem para uma licença sem data de fim.
- Algumas ofertas são vendidas em **dois planos**: mensal e anual, normalmente o anual com desconto. A janela de detalhes passa então a oferecer **Comprar mensal** e **Comprar anual** em vez de um único botão; ambos levam ao mesmo pagamento.
- **Instalar** (ou **Atualizar** quando é publicada uma versão mais recente) descarrega o pacote. Para uma extensão paga, verifica primeiro a sua licença — se a extensão ainda não tiver licença, um diálogo propõe comprá-la ou colar uma licença e depois continua automaticamente. O descarregamento passa por exatamente a mesma verificação de assinatura e pré-visualização de simulação de um carregamento manual. As extensões com demonstração mostram uma ligação **Ver em ação**. O botão indica **Atualizar** apenas numa extensão já instalada; nas restantes é um simples **Instalar** que descarrega a versão publicada.

O catálogo está organizado em cinco secções — **Estratégia, planeamento e transformação**, **Governança e automação**, **Integrações**, **Regulamentações** e **Serviços** — cada uma com o seu próprio cabeçalho, para ver de relance de que tipo de oferta se trata; o que o catálogo não classificou aparece em **Outras**, no fim. Dentro das secções, as pílulas de etiquetas (comercial, temas como integração e gratuita enquanto algo na Loja ou na sua instância precisar de licença) funcionam como filtro: surge uma barra de filtros acima da lista, clicar nas pílulas restringe-a (várias pílulas combinam-se), as secções sem correspondência desaparecem e **Todas** repõe a vista.

Uma **oferta de serviço** — algo que não se instala, como uma subscrição de suporte — é vendida e licenciada como uma extensão, mas sem pacote. O seu mosaico e a janela de detalhes oferecem apenas **Comprar**, não mostram versão e dizem-no claramente; confirmada a compra, o mesmo chip de licença (*Renova a …*) aparece no mosaico e o e-mail de confirmação explica como usar o que comprou.

A Loja nunca lista nem instala uma extensão criada internamente ou da comunidade: a Loja recusa uma chave de extensão que comece por `local-` ou `community-`, tal como um pacote descarregado cuja chave de extensão difira da oferta que instalou. As extensões criadas internamente são carregadas no separador Instaladas, e as extensões da comunidade são instaladas a partir da secção Comunidade, por baixo das ofertas próprias da Loja.

O separador Loja é só de leitura e anónimo: sem conta, sem token, e nada sobre a sua instância é enviado — apenas o catálogo público do fornecedor é lido. As instâncias isoladas não precisam de configuração — o separador mostra então simplesmente uma indicação amigável — e usam o fluxo baseado em ficheiros abaixo; o site da loja do fornecedor oferece as mesmas compras e transferências a partir de qualquer navegador com ligação à Internet. Se algo entre a sua instância e a loja bloquear o pedido — um proxy, uma firewall ou uma proteção anti-bots à frente da loja —, o separador indica-o e mostra o estado HTTP recebido, para que uma instância bloqueada nunca seja confundida com uma isolada.

A instância também **verifica o catálogo uma vez por dia** e comunica as alterações, para que uma extensão nova — ou uma correção de segurança de alguma que já utiliza — não fique à espera de que alguém abra esta página por acaso. Os administradores (qualquer pessoa cujo perfil conceda `admin.manage_extensions`) recebem uma notificação no sino quando é publicada uma nova extensão na loja e outra quando uma extensão instalada tem uma versão mais recente. Cada alteração é anunciada uma só vez e um dia de lançamentos intenso chega como uma notificação por tipo em vez de uma por extensão. Nada é descarregado nem instalado — a notificação limita-se a trazê-lo até aqui. A verificação diária pode ser desativada por completo em [Admin → Definições → Notificações de atualização](settings.md#update-notifications).

O separador mostra também quando a loja foi lida pela última vez e um botão **Verificar agora** que executa a verificação de imediato e comunica o que encontrou — pode assim confirmar que a verificação diária funciona sem esperar um dia. Se uma verificação falhou, o motivo é mostrado aqui em vez de ficar em silêncio.

## Avaliações

As avaliações aplicam-se apenas a uma extensão que é vendida. Uma extensão assim pode oferecer uma **avaliação gratuita de 30 dias** — procure o botão **Iniciar avaliação de 30 dias** na aba Loja (ou a opção de avaliação no site da loja). Iniciar uma avaliação funciona como uma compra sem pagamento: não é necessário cartão de crédito, a sua licença é atualizada automaticamente (uma cópia também chega por e-mail para instalações isoladas) e a extensão funciona com todas as funcionalidades durante 30 dias.

- Cada instância do Turbo EA pode avaliar uma determinada extensão **uma única vez**.
- Uma avaliação termina exatamente na data de término — não há período de carência. A extensão deixa então de funcionar até que você assine; **os seus dados nunca são excluídos**, e tudo volta assim que uma licença de assinatura é aplicada.
- A aba «Instaladas» mostra os direitos de avaliação como **Avaliação até …**.
- As avaliações terminam por si mesmas — não há nada a cancelar e nada é jamais cobrado.

## Instalar uma extensão

1. Para uma extensão paga, aplique primeiro a sua licença, se ainda não o fez (ver abaixo). Uma extensão gratuita ou criada internamente não precisa de nenhuma.
2. Abra **Admin → Extensões**, prima **Instalar a partir de ficheiro…** acima do catálogo no separador Loja ou acima da lista no separador Instaladas (e dentro do aviso mostrado quando a loja não está acessível) e carregue o ficheiro `.teax` recebido ou criado.
3. O Turbo EA verifica a assinatura e abre uma **janela de instalação** com uma **pré-visualização**: para extensões com conteúdo é uma simulação de cada tipo de cartão, grupo de etiquetas, cartão e relação que a extensão criaria ou atualizaria — nada é escrito ainda.
4. Reveja a pré-visualização — desloca-se dentro da janela — e prima **Instalar extensão** no fundo da janela, onde o botão permanece por mais longa que seja a pré-visualização.
5. Se a extensão incluir código de backend, um aviso pede o reinício do contentor do backend (`docker compose restart backend`). Extensões de conteúdo e de interface ficam ativas de imediato — os utilizadores veem a nova interface no próximo carregamento da página.

Carregar o mesmo pacote outra vez é seguro — a pré-visualização mostra tudo como «ignorado» e aplicar não altera nada.

## Atualizar uma extensão

Quando a loja publica uma versão mais recente de uma extensão instalada, o separador Instaladas mostra um selo **Atualizar para X** ao lado da versão (e o botão do separador Loja passa a **Atualizar**). No separador Loja, o mosaico da extensão indica ambas as coisas num único selo — a versão que tem e que há uma atualização disponível, por exemplo **Instalada 1.0.0 · atualização disponível** — para que uma extensão instalada nunca pareça uma que ainda tem de instalar. Um clique em **Atualizar para X** ou **Atualizar** verifica a assinatura e transfere o pacote e, em seguida, mostra-lhe **o que a versão contém** — as notas de versão da extensão, com uma ligação **Registo de alterações completo** para o resto — com **Instalar** e **Cancelar**. Nada é escrito até premir **Instalar**; **Cancelar** descarta a transferência. Uma primeira instalação não tem uma versão anterior para comparar, pelo que continua a ser aplicada com um só clique. Enquanto uma instalação ou atualização decorre, o botão (ou o selo) mostra um indicador de progresso e permanece desativado até terminar, e a janela de instalação mostra a execução independentemente de onde a iniciou. Aplicam-se duas salvaguardas:

- Atualizar uma extensão que você **desativou** deliberadamente mantém-na desativada: a nova versão chega ao disco, mas o seu conteúdo permanece oculto e nada é executado até que a reative.
- Instalar um pacote **mais antigo** do que a versão instalada pede primeiro uma confirmação explícita: um downgrade pode não compreender os dados escritos pela versão mais recente. Em nenhum caso algo é eliminado.

Quando há atualizações da loja pendentes, aparece um botão **Atualizar todas (N)** ao lado de **Instalar a partir de ficheiro…**, em ambos os separadores. Abre uma única revisão de todas elas: cada extensão com a versão instalada e a nova, e as respetivas notas de versão quando abre a sua linha. Prima **Atualizar N extensões** e o Turbo EA atualiza-as uma após a outra sem voltar a perguntar. Se uma falhar, as restantes são atualizadas na mesma. **Parar** termina o processo assim que a extensão em curso estiver concluída. Mantenha a página aberta até aparecer o resumo: sair dela também termina o processo. O processo termina igualmente quando uma atualização não termina nem falha, para que nunca decorram duas atualizações ao mesmo tempo; as seguintes não foram tocadas, e pode premir novamente **Atualizar todas** quando essa atualização estiver resolvida. O resumo final indica o que foi atualizado, o que falhou e porquê, o que foi ignorado e se é necessário reiniciar o backend. Uma atualização que precisa primeiro de uma licença é listada, mas não incluída: atualize essa extensão em separado. As extensões da [biblioteca da comunidade](#community-library) nunca fazem parte de **Atualizar todas**, porque cada uma das suas atualizações para na sua própria pré-visualização.

Quando a atualização é aplicada, todas as pessoas que podem usar a extensão recebem uma notificação **Extensão atualizada** no sino e podem abrir a partir dela as mesmas notas de versão. Um pacote de dados da comunidade é a exceção: a sua atualização não envia nenhuma notificação e só os administradores podem ler as suas notas de versão. Está ativa por predefinição e nunca é enviada por e-mail; cada pessoa pode silenciá-la nas suas preferências de notificação.

## Licenças e renovação

Esta secção aplica-se a uma extensão paga ou a uma licença que lhe tenha sido emitida diretamente. As extensões gratuitas e criadas internamente não precisam de nada disto.

Quando nada na sua instância precisa de uma licença (não há nenhuma instalada, todas as extensões instaladas são gratuitas e a Loja não vende nada), o separador Instaladas não mostra qualquer aviso de licença, apenas um simples botão **Introduzir licença…**. Quando algo precisa de uma e ainda não há nenhuma instalada, o separador mostra o aviso *Nenhuma licença instalada* com o mesmo botão. As indicações de compra no separador Loja e no ID da instância seguem a mesma regra.

Aplique uma licença através de **Introduzir licença…** no separador Instaladas (cole o texto ou carregue o ficheiro); o botão também aparece em cada linha de extensão que precise dela. A página mostra então o titular e um distintivo por direito com a respetiva data de expiração.

A sua instância mantém **apenas uma licença de cada vez** — aplicar uma nova substitui a anterior. As licenças emitidas pela Store contêm sempre todas as compras feitas para a sua instância, pelo que a substituição é segura. Se também possuir licenças emitidas manualmente, peça ao seu fornecedor uma licença combinada em vez de aplicar ficheiros por extensão; se uma licença aplicada removesse direitos que a atual ainda cobre, o Turbo EA lista-os e pede primeiro confirmação (em nenhum caso são eliminados dados).

Quando um direito ultrapassa a validade entra num **período de tolerância** (30 dias por predefinição): tudo continua a funcionar e os administradores veem um aviso. Após a tolerância, a extensão é **desativada suavemente** — as suas páginas desaparecem, a sua API recusa pedidos e as suas tarefas em segundo plano ficam em pausa. **Nunca são apagados dados.** Aplicar uma licença renovada restaura tudo de imediato, sem reinício.

As licenças compradas na Loja renovam-se sozinhas nas instâncias ligadas: após cada pagamento bem-sucedido, a sua instância obtém automaticamente a licença prolongada — nada a colar. Numa instância isolada, a renovação resume-se a colar o ficheiro de licença atualizado do e-mail de renovação (ou pedi-lo ao fornecedor) — nada mais.

### Passar de uma licença emitida diretamente para uma subscrição

Uma licença emitida diretamente para si — por exemplo, para uma avaliação — tem data de fim e não se renova. Para manter a extensão a funcionar, subscreva a partir do separador **Loja** (**Comprar** no mosaico da extensão ou na sua janela de detalhes) a qualquer momento, antes ou depois dessa data. **Renovar** no separador Instaladas leva ao mesmo sítio: quando a loja não tem uma licença mais recente para si, a caixa de diálogo que se abre oferece **Comprar** para essa extensão junto ao campo para colar uma licença.

A licença que a sua compra traz substitui a que possui. Se a que possui cobrir também outras extensões que a licença comprada não inclui, o Turbo EA para antes de a aplicar, lista essas extensões e pede confirmação — a mesma confirmação de uma licença colada. Se cancelar, nada muda e a sua compra não se perde: a licença está no seu e-mail de confirmação, para colar quando quiser. Para manter tudo numa só licença, peça primeiro ao seu fornecedor que acrescente os restantes direitos à sua licença da loja.

### Estado da renovação automática e cancelamento

Cada chip de titularidade indica o que acontece na sua data: **Renova em {data}** para uma subscrição ativa, ou **Expira em {data} — não será renovado** após um cancelamento. A informação vem da própria licença assinada, pelo que também é exata em instâncias isoladas — o ficheiro de licença enviado por e-mail após qualquer alteração da subscrição traz o estado atualizado; cole-o e o chip fica atual.

Para ver a data de renovação, cancelar ou restaurar a renovação automática, alterar o método de pagamento ou descarregar faturas, use **Gerir subscrição** junto ao nome do licenciado (visível em licenças compradas na Loja). Abre o seu portal de faturação num novo separador — sem necessidade de conta. Numa instância isolada o botão não consegue chegar à loja; use antes o link **Gerir subscrição** incluído em cada e-mail de licença (só o seu navegador precisa de Internet, a sua instância Turbo EA não).

Cancelar nunca desliga nada de imediato: a extensão continua a funcionar até ao fim do período pago e depois aplica-se o fluxo normal de tolerância + desativação suave. **Os seus dados nunca são eliminados**, e voltar a subscrever restaura tudo.

## Ativar, desativar e desinstalar

- O interruptor **Ativada** desativa uma extensão imediatamente de forma suave (sem reinício) e pode ser revertido a qualquer momento. Para pacotes de conteúdo, isto oculta os seus tipos de cartão do metamodelo — os cartões ficam onde estão.
- **Desinstalar** remove os ficheiros da extensão e oculta os seus tipos de cartão do metamodelo. Os cartões e as tabelas próprias da extensão são deliberadamente mantidos, e tudo — tipos incluídos — reaparece se a reinstalar.

## Permissões

Toda a página e as suas rotas de API estão protegidas pela permissão dedicada `admin.manage_extensions` (atribuída ao papel Admin integrado). Confiar num publicador da comunidade, e remover um, requer uma segunda permissão, `admin.trust_extension_publishers`, que por predefinição só o papel Admin tem (veja [Confiar num publicador](#trusting-a-publisher)). As extensões podem definir as suas próprias chaves de permissão (`ext.<nome>.…`), que aparecem em **Admin → Utilizadores e papéis** depois de a extensão ser carregada.

## Recursos de campo avançados

Algumas extensões desbloqueiam **tipos de campo personalizados** — novos tipos além do conjunto integrado (por exemplo, uma avaliação configurável de 1 a 5 ou de 0 a 10). Eles aparecem no editor de campos do metamodelo **somente enquanto a extensão que os fornece estiver instalada e licenciada**. Se essa extensão for posteriormente desativada ou sua licença expirar, os valores que você já registrou continuam sendo exibidos como texto somente leitura — nada é apagado ou excluído — e os tipos personalizados simplesmente desaparecem do editor de campos até que a extensão esteja ativa novamente.

### Campos que uma extensão adiciona aos seus tipos de card

Uma extensão pode adicionar uma secção de campos a um tipo de card existente (por exemplo, um bloco de atributos regulamentares nas Aplicações). Esses campos só podem ser **alterados enquanto a extensão estiver ativada e licenciada** (uma subscrição ativa, o seu período de tolerância ou uma extensão gratuita). Quando a extensão é desativada ou a sua licença expira:

- os valores permanecem em cada card e continuam visíveis — nada é esvaziado nem eliminado;
- os campos passam a ser **somente leitura** em todo o lado: no card (assinalados com um cadeado e um chip **somente leitura**), na edição em grelha e na edição em massa do inventário, nas importações de folhas de cálculo, através da API REST, do servidor MCP e de outras extensões. Uma alteração a um deles é recusada com o erro `extension_fields_locked`; guardar um card sem lhes tocar mantém os seus valores;
- as importações do ServiceNow ou de outra plataforma, e a reversão de um lote no registo de auditoria, deixam esse campo no valor atual e assinalam que foi ignorado, enquanto o resto do registo é aplicado.

Aplicar uma licença renovada ou voltar a ativar a extensão torna os campos editáveis de imediato, sem reiniciar. No editor do metamodelo, estes campos continuam atribuídos à sua extensão: não é possível remover nem adicionar essa atribuição. Enquanto a extensão estiver instalada e ativada, guardar o tipo de card no editor do metamodelo ou importar um pacote de espaço de trabalho nunca remove a secção, os campos ou os subtipos que ela adicionou: o editor não oferece eliminá-los (uma secção sua que contenha um dos campos da extensão pode ser eliminada depois de mover esse campo para fora), e a única forma de os remover é desativar ou desinstalar a extensão. Continua a poder mudar o nome da secção, mover os campos para secções suas e alterar a etiqueta de um campo: guardar o tipo de card e reiniciar mantêm essas alterações. Os campos que moveu ficam onde os colocou, mas atualizar a extensão ou voltar a ativá-la repõe o nome da secção e as etiquetas de campo definidos pela extensão. Se um desses campos se perdeu de outra forma, é restaurado automaticamente no próximo arranque. O que uma extensão desativada ou desinstalada deixou para trás (por exemplo, uma secção mantida por conter um campo seu) pode ser eliminado como qualquer outra secção.

### Datas do ciclo de vida definidas por uma extensão {: #lifecycle-dates-set-by-an-extension }

Uma extensão pode manter por si só atualizadas determinadas fases do ciclo de vida de alguns cards — por exemplo, uma regra que deriva as datas **Ativo** e **Fim de Vida** de uma aplicação a partir das datas das suas relações. Enquanto o faz, essas datas são definidas **automaticamente**: a secção Ciclo de vida do card marca-as com uma etiqueta **Automático** que indica a extensão, e ninguém as pode alterar manualmente — nem no card, nem numa importação de folha de cálculo (que as ignora e indica quantas), nem pela API REST ou pelo servidor MCP (ambos recusam com o erro `lifecycle_maintained`). As restantes fases do card continuam editáveis, mantidas em ordem cronológica com as automáticas. Para isso, uma extensão precisa da concessão `core.cards.maintain_lifecycle` (abaixo).

O bloqueio mantém-se **apenas enquanto a extensão estiver ativada e licenciada**. Desativá-la ou desinstalá-la, ou deixar a licença expirar, torna todas as datas editáveis de imediato — sem reiniciar — e **nunca elimina um valor**: as datas que a extensão definiu permanecem no card até alguém as alterar. Quanto ao resto, as datas automáticas são datas de ciclo de vida normais: aparecem no **Histórico** do card sob a extensão, podem quebrar a aprovação de um card aprovado como qualquer outra alteração, e os relatórios que leem o ciclo de vida — o [Relatório de Custos](../guide/reports.md#cost-report), o [Relatório de Ciclo de Vida](../guide/reports.md#lifecycle-report) e os relatórios com [viagem no tempo](../guide/reports.md#time-travel) — acompanham-nas.

O **texto de ajuda do campo** — uma orientação recolhível exibida abaixo de um campo durante a entrada de dados — não precisa de extensão: desde a versão 2.174.0, qualquer administrador do metamodelo o escreve no editor de campos (consulte [Metamodelo](metamodel.md)). Uma extensão ainda pode trazer texto de ajuda nos campos que adiciona; essa ajuda aparece como somente leitura no editor de campos.

## Concessões de acesso a dados {: #data-access-grants }

A maioria das extensões trabalha apenas com os seus próprios dados. Uma extensão que se integra com os dados do núcleo — por exemplo, um conector que sincroniza os todos com um gestor de tarefas externo como o Jira ou o MS Planner ([#921](https://github.com/vincentmakes/turbo-ea/discussions/921)) — precisa declarar **grants** no seu manifesto assinado:

- `core.todos.read` / `core.todos.write` — ler ou alterar todos através do SDK de extensões. Escrever inclui ler. Nos todos de sistema (como pedidos de assinatura), uma extensão de sincronização só pode definir a referência externa mostrada como chip — nunca pode concluí-los, editá-los, reatribuí-los ou eliminá-los, e os todos de outra extensão continuam fora do seu alcance.
- `core.events.todo` — receber os eventos de alteração dos todos, para que um conector reaja de imediato em vez de esperar pelo próximo ciclo de sondagem.
- `core.users.read` — consultar utilizadores (apenas nome, e-mail e estado ativo) para que um conector possa fazer corresponder responsáveis a contas da ferramenta externa. Não são expostos dados de função, início de sessão ou preferências, e as extensões nunca podem alterar utilizadores.
- `core.cards.read` — ler cartões, relações e o metamodelo, por exemplo para que um conector possa fazer corresponder as suas aplicações a registos de um sistema externo. Os cartões arquivados permanecem fora de vista.
- `core.cards.write` — criar, atualizar ou arquivar cartões e adicionar relações, com exatamente a validação que o editor da aplicação aplica. As atualizações fundem os valores dos campos em vez de os substituir, pelo que uma extensão nunca pode apagar dados que não gere, e **não existe eliminação permanente** — arquivar, com a sua janela de restauro, é a única remoção possível para uma extensão.
- `core.events.card` — receber eventos de alteração de cartões e relações, para que um conector reaja de imediato às mudanças do inventário em vez de esperar pelo próximo ciclo de consulta.
- `core.notifications.channel` — entregar as notificações que ativar num canal próprio da extensão, por exemplo uma mensagem de chat. A extensão recebe o título, a mensagem e a ligação de uma notificação, além do seu identificador de utilizador; não recebe o seu endereço de e-mail a menos que declare também `core.users.read`, e nunca recebe um tipo que não tenha ativado para ela. As notificações que ficam apenas no sino nunca são enviadas para um canal de extensão. Cada canal de extensão começa **desligado** para todos os tipos de notificação, incluindo os avisos administrativos (nova extensão, atualização de extensão, atualização do Turbo EA): abra as suas preferências de notificação a partir do sino e ligue a coluna do canal para os tipos que quer receber aí. Um aviso que já apareceu no sino antes de o canal ser ligado não é enviado de novo.
- `core.adr.read` — ler as decisões de arquitetura (referência, título, estado, cartões vinculados e os dados próprios da extensão sobre elas).
- `core.adr.write` — registar uma decisão de arquitetura como **rascunho** e vinculá-la a cartões ativos, por exemplo uma extensão que regista o resultado de uma análise como decisão a rever. Escrever implica ler. Uma extensão nunca pode assinar uma decisão, enviá-la para revisão nem mudar o seu estado — isso fica com os seus utilizadores — e só pode guardar dados no registo sob as suas próprias chaves `ext.<key>.*`. Cada registo fica anotado em Admin → Registo de auditoria como um lote `ext:<key>`.
- `core.risks.read` — ler o registo de riscos (referência, título, categoria, nível, estado, responsável, cartões vinculados).
- `core.risks.write` — registar um risco e vinculá-lo a cartões, por exemplo uma regra que regista um risco quando uma aplicação sem responsável ultrapassa um limite de custo. Escrever implica ler. Um risco registado assim mostra **Extensão** como origem no registo, recebe a sua referência da mesma sequência que os outros e o seu responsável recebe o todo e a notificação habituais. Uma extensão pode depois alterar o título, a descrição, o responsável e a data-alvo dos riscos que **ela** registou — nunca os de outros, e nunca o estado de um risco: avançá-lo, aceitá-lo e fechá-lo ficam com os seus utilizadores.
- `core.notifications.send` — enviar uma notificação a pessoas indicadas, por exemplo «uma regra que configurou acabou de disparar». Chega como o tipo **Aviso de extensão**, ou como um tipo que a extensão declara para si e que obtém então uma linha própria nas preferências de notificação de cada pessoa (na app ligado, email desligado por predefinição) — em ambos os casos cada pessoa decide se chega ao sino, à caixa de correio ou a um canal de extensão, e pode desligá-la. Algumas destas notificações abrem os detalhes na aplicação ao clicar, oferecendo o cartão relacionado e a página própria da extensão apenas a quem os pode abrir. A ligação numa notificação destas só pode apontar para dentro do Turbo EA.
- `core.cards.maintain_lifecycle` — definir automaticamente determinadas fases do ciclo de vida dos cards e bloqueá-las contra edições manuais enquanto a extensão estiver ativa (ver [Datas do ciclo de vida definidas por uma extensão](#lifecycle-dates-set-by-an-extension)). Desativar a extensão ou uma licença expirada liberta o bloqueio e mantém os valores.
- `core.stakeholders.write` — atribuir ou remover papéis de parte interessada em cartões, usando exatamente os papéis que o tipo de cartão define. É um grant separado de `core.cards.write` porque um papel de parte interessada dá à pessoa permissões sobre o cartão.
- `core.surveys.read` — ler o nome, o estado e a taxa de resposta de um inquérito.
- `core.surveys.write` — enviar um inquérito de manutenção de dados às partes interessadas de um conjunto de cartões, por exemplo uma regra agendada que pede aos responsáveis de cada aplicação crítica abaixo do objetivo de qualidade de dados que completem os seus cartões — um pedido por pessoa em vez de um todo por cartão. Escrever implica ler. O inquérito aparece em **Admin → Inquéritos** sem autor, os seus campos são exatamente os que o tipo de cartão define e cada pessoa recebe a notificação de inquérito habitual. Uma extensão nunca pode fechar um inquérito nem aplicar as suas respostas — isso fica consigo — e reverter a execução que o enviou (Admin → Registo de auditoria) fecha o inquérito e retira os pedidos a que ninguém tinha ainda respondido.
- `core.agent.tools` — oferecer algumas das operações próprias da extensão a assistentes de IA através do [servidor MCP](mcp.md#extension-operations), como listar ou criar os registos da extensão. Um assistente só as vê enquanto a extensão estiver instalada, ativada e licenciada, e apenas as que as permissões do seu utilizador permitem; chama-as com o próprio início de sessão desse utilizador, pelo que as verificações de permissões da extensão se aplicam como na aplicação web. A configuração da extensão — definições, credenciais, testes de ligação, dados de demonstração — nunca é oferecida, nem as transferências de ficheiros.

Os grants fazem parte do pacote assinado: ficam fixados no empacotamento e são visíveis antes da instalação. Só se aplicam enquanto a extensão está instalada, ativada e licenciada — desativá-la ou deixar a licença expirar revoga o acesso imediatamente, sem reinício. Cada alteração feita por uma extensão fica registada em **Admin → Registo de auditoria** sob a origem **Extensão**, e um todo espelhado de um gestor externo mostra um chip com ligação ao item externo.

Cada alteração feita por uma extensão aparece em **Admin → Registo de auditoria** como um lote `ext:<chave>` com diferenças campo a campo, e pode ser revertida aí como qualquer outro lote. Os operadores têm a última palavra: a variável de ambiente `EXTENSION_WRITES_ENABLED=false` pausa todas as escritas de extensões (as leituras continuam) assim que o backend voltar a arrancar — com o Docker Compose, defina-a em `.env` e execute `docker compose up -d` — e `EXTENSION_MAX_WRITES_PER_BATCH` / `EXTENSION_MAX_BATCHES_PER_MINUTE` limitam quanto uma extensão pode alterar por lote e por minuto.

## Onde as páginas de extensão aparecem

As páginas de extensão aparecem na navegação assim que a extensão está instalada e licenciada — geralmente como seu próprio item de menu de nível superior, embora algumas sejam colocadas dentro de um menu do núcleo ao lado das entradas integradas: os relatórios no menu **Relatórios**, e as páginas de governação, risco ou conformidade no menu **GRC**. Uma página agrupada volta a ser um item de nível superior quando o seu menu não está disponível — o módulo está desativado, ou não tem a permissão correspondente — pelo que nunca desaparece da navegação.
