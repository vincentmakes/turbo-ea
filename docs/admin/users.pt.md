# Usuários e Papéis

![Gerenciamento de Usuários e Papéis](../assets/img/pt/21_admin_usuarios.png)

A página de **Usuários e Papéis** possui duas abas: **Usuários** (gerenciar contas) e **Papéis** (gerenciar permissões).

#### Tabela de Usuários

A lista de usuários é um **AG Grid** (o mesmo layout Quartz usado na página de [Inventário](../guide/inventory.md)) com uma barra lateral de filtros redimensionável à esquerda. As colunas exibidas são:

| Coluna | Descrição |
|--------|-----------|
| **Nome** | Nome de exibição do usuário |
| **E-mail** | Endereço de e-mail (usado para login) |
| **Papel** | Papel atribuído (selecionável inline via dropdown) |
| **Auth** | Método de autenticação: "Local", "SSO", "SSO + Senha" ou "Configuração Pendente" |
| **Último login** | Data e hora do último login do usuário ou da última utilização de uma sessão iniciada (uma sessão deixada aberta no navegador renova-se sozinha a cada poucos minutos). Mostra "—" se o usuário nunca fez login. |
| **Status** | Ativo ou Desabilitado |
| **Ações** | Editar, ativar/desativar ou excluir o usuário |

#### Barra Lateral de Filtros

Uma barra lateral de duas abas (**Filtros** e **Colunas**) fica à esquerda da grade:

- **Busca** — correspondência de substring sobre nome e e-mail.
- **Papel** — chips multi-seleção com a cor do papel, para que você possa restringir, por exemplo, a «todos os membros + visualizadores».
- **Status** — Ativo / Desabilitado.
- **Método de autenticação** — Local / SSO / SSO + Senha / Configuração Pendente.
- **Apenas configuração de senha pendente** — interruptor rápido para encontrar usuários convidados que ainda não concluíram o onboarding.
- Aba **Colunas** — mostrar/ocultar colunas individuais.

O estado do filtro, colunas visíveis, largura das colunas, largura da barra lateral e seu estado recolhido são persistidos **por usuário** em `localStorage` sob a chave `turboea_usersAdmin` — sobrevivem a logouts e recargas de página. **Redefinir** → **Repor larguras** na aba **Colunas** devolve todas as colunas à largura predefinida, e uma célula cujo texto está cortado mostra-o por inteiro ao passar o cursor.

#### Criando um Usuário

1. Clique no botão **Criar usuário** (canto superior direito). Enviar um e-mail de convite é apenas uma opção do diálogo — a ação principal é criar a conta.
2. Preencha o formulário:
   - **Nome de Exibição** (obrigatório): O nome completo do usuário
   - **E-mail** (obrigatório): O endereço de e-mail que eles usarão para fazer login
   - **Senha** (opcional): Deixe em branco para que o usuário escolha a própria senha no primeiro login. Se o SSO estiver habilitado, um usuário sem senha pode entrar pelo provedor SSO
   - **Papel**: Selecione o papel a atribuir (Admin, Membro, Visualizador ou qualquer papel personalizado). O papel marcado como **Padrão** na aba **Papéis** vem pré-selecionado.
   - **Enviar e-mail de convite**: Marque para enviar uma notificação por e-mail ao usuário com instruções de login
3. Clique em **Criar usuário** para criar a conta.

**O que acontece nos bastidores:**
- Uma conta de usuário é criada no sistema
- Um registro de convite SSO também é criado, então se o usuário fizer login via SSO, ele receberá automaticamente o papel pré-atribuído
- Se não for definida nenhuma senha (uma conta com «Configuração pendente»), é gerada uma ligação de utilização única para definir a senha. É válida durante **7 dias**. Quando marca **Enviar e-mail de convite**, é entregue como ligação para definir a senha; caso contrário, o utilizador define a senha no primeiro acesso através da opção **Esqueceu a senha?** da página de início de sessão, que funciona mesmo que nunca tenha tido uma senha

**Durante quanto tempo funciona uma ligação de convite:** sete dias. Deixa de funcionar antes quando o endereço de e-mail da conta é alterado, ou quando a conta passa para SSO, é desativada ou ultrapassa a data de fim de acesso. Reenviar o convite a partir da linha do utilizador, ou usar **Esqueceu a senha?** na página de início de sessão, cria uma ligação nova e anula a anterior. **Esqueceu a senha?** não envia nada a uma conta SSO, que não tem senha para repor.

#### Editando um Usuário

Clique no **ícone de edição** em qualquer linha de usuário para abrir o diálogo de Editar Usuário. Você pode alterar:

- **Nome de Exibição** e **E-mail**
- **Método de Autenticação** (visível apenas quando SSO está habilitado): Alternar entre "Local" e "SSO". Isso permite que administradores convertam uma conta local existente para SSO, ou vice-versa. Ao mudar para SSO, a conta será automaticamente vinculada quando o usuário fizer login via seu provedor SSO
- **Senha** (apenas para usuários Locais): Definir uma nova senha. Deixe em branco para manter a senha atual. Uma senha nova termina a sessão do utilizador em todo o lado, tal como uma alteração do método de autenticação (ver [Quanto tempo dura uma sessão](operations.md#how-long-a-session-lasts))
- **Papel**: Alterar o papel em nível de aplicação do usuário

!!! note "Você não pode rebaixar nem desativar a si mesmo"
    Na sua própria linha, a lista **Função** e o botão **Desativar** ficam desabilitados, e a API também recusa as duas alterações. Um administrador que abandona a própria função perde as telas de administração no mesmo clique, e só outro administrador pode devolvê-las. Para passar o bastão, peça a um segundo administrador que altere a sua função. Se ninguém mais conseguir entrar como administrador, siga [Recuperar o acesso de administrador](operations.md#recovering-administrator-access).

#### Vinculando uma Conta Local Existente ao SSO

Se um usuário já possui uma conta local e sua organização habilita SSO, o usuário verá o erro "Uma conta local com este e-mail já existe" quando tentar fazer login via SSO. Para resolver isso:

1. Vá para **Admin > Usuários**
2. Clique no **ícone de edição** ao lado do usuário
3. Altere o **Método de Autenticação** de "Local" para "SSO"
4. Clique em **Salvar Alterações**
5. O usuário agora pode fazer login via SSO. Sua conta será automaticamente vinculada no primeiro login SSO

Uma conta já associada a outra identidade no fornecedor também é recusada. Consulte [As contas estão associadas a uma única identidade](sso.md#sso-account-link) para saber como repor a associação.

#### Operações em massa

Use as caixas de seleção das linhas na tabela de usuários para selecionar vários usuários de uma vez. Acima da tabela aparece uma barra de ações com as seguintes opções:

- **Alterar função** — atribuir uma única função a todos os usuários selecionados
- **Ativar** / **Desativar** — alternar `is_active` para a seleção
- **Excluir** — excluir permanentemente os usuários selecionados (apenas usuários desativados são removidos; os usuários ativos na seleção são ignorados com uma explicação)

A salvaguarda do «último administrador» se aplica: alterações de função em massa que deixariam zero administradores ativos são recusadas. O mesmo vale para a desativação ou exclusão do último administrador. Pelo mesmo motivo, a sua própria conta é ignorada nas alterações de função e nas desativações em massa.

Eliminar um utilizador, individualmente ou em massa, também o remove de todos os cards em que detém um papel de parte interessada. Cada remoção fica registada na aba **Histórico** desse card, e a pontuação de qualidade dos dados do card é recalculada de imediato — a um card cujo único titular de um [papel de parte interessada obrigatório](metamodel.md#required-stakeholder-roles) foi eliminado passa então a faltar esse papel.

#### Importar usuários a partir de uma planilha

1. Clique no botão **Importar** (no canto superior direito). O assistente abre com uma área de arrastar e soltar para arquivos `.xlsx`.
2. Solte ou selecione um arquivo do Excel. As colunas esperadas são:

   | Coluna | Obrigatória | Descrição |
   |--------|-------------|-----------|
   | `email` | Sim | Usado como identidade do usuário (não diferencia maiúsculas/minúsculas). |
   | `display_name` | Sim | Nome completo exibido na aplicação. |
   | `role` | Não | Chave da função (ex.: `admin`, `member`, `viewer`). Padrão `viewer` quando vazio. |
   | `password` | Não | Apenas contas locais. Deixe em branco para que os convidados definam sua senha pelo link do convite. |
   | `locale` | Não | Idioma da interface (ex.: `en`, `de`, `fr`). |
   | `is_active` | Não | `TRUE` / `FALSE` — substitui o indicador ativo em usuários existentes. |

3. O assistente valida o arquivo e mostra um relatório: linhas a criar, linhas a atualizar (com um diff por campo), erros que bloqueiam a importação e avisos que não a bloqueiam.
4. Se houver linhas novas, ative **Enviar e-mails de convite para novos usuários**. Quando ativado, cada novo usuário recebe um e-mail de convite com um link de entrada ou de definição de senha.
5. Clique em **Importar** para aplicar. Uma barra de progresso mostra o status por linha; a tela final lista criações, atualizações e falhas.

A forma mais rápida de começar é clicar primeiro em **Exportar**, editar o `.xlsx` resultante e reimportar o mesmo arquivo — o assistente detectará os e-mails existentes como atualizações em vez de criações.

#### Exportar a lista de usuários

Clique no botão **Exportar** (no canto superior direito) para baixar a lista de usuários atualmente filtrada como um arquivo do Excel (`users_export_YYYY-MM-DD_HHMM.xlsx`). A exportação respeita os filtros e termos de pesquisa definidos na barra lateral, então você pode limitar a exportação a um subconjunto (por exemplo, apenas os usuários convidados, ou apenas um único papel).

#### Convites Pendentes

Abaixo da tabela de usuários, uma seção de **Convites Pendentes** mostra todos os convites que ainda não foram aceitos. Cada convite mostra o e-mail, papel pré-atribuído e data do convite. Você pode revogar um convite clicando no ícone de exclusão.

#### Papéis { #roles }

![Gestão de papéis](../assets/img/pt/39_admin_papeis.png)

A aba de **Papéis** permite gerenciar papéis em nível de aplicação. Cada papel define um conjunto de permissões que controlam o que usuários com esse papel podem fazer. Papéis padrão:

| Papel | Descrição |
|-------|-----------|
| **Admin** | Acesso total a todos os recursos e administração |
| **BPM Admin** | Permissões completas de BPM mais acesso ao inventário, sem configurações de admin |
| **Membro** | Criar, editar e gerenciar cards, relacionamentos e comentários. Sem acesso admin |
| **Visualizador** | Acesso somente leitura em todas as áreas |

Papéis personalizados podem ser criados com controle granular de permissões sobre inventário, relacionamentos, partes interessadas, comentários, documentos, diagramas, BPM, relatórios e mais.

Um papel pode ser marcado como papel **padrão**. Toda conta nova começa com ele: usuários que se registram ou entram pela primeira vez via SSO, usuários convidados a partir da aba **Partes interessadas** de um card e o papel pré-selecionado no diálogo **Criar usuário**. Um papel com acesso administrativo total não pode ser o padrão.

**Comentar decisões de arquitetura** (`adr.comment`) e **Comentar documentos SoAW** (`soaw.comment`) permitem a um papel publicar, responder, resolver e reabrir tópicos na discussão de uma decisão ou de um Statement of Architecture Work. Ambas estão ativadas para os papéis Admin, BPM Admin e Membro e desativadas para Visualizador; numa instalação atualizada, todos os papéis existentes que já podiam editar ou assinar esses documentos receberam-nas. Os signatários de um documento podem sempre comentá-lo, seja qual for o seu papel. Ver [Discussão](../guide/grc.md#decision-discussion).

Algumas permissões funcionam em conjunto, porque a alteração que permitem decide quem pode iniciar sessão, o que uma função pode fazer ou o que diz um cartão:

- **Definições** (`admin.settings`): o envio de correio (tudo exceto o endereço do remetente), o fornecedor de identidade e o auto-registo exigem também **Gerir utilizadores** (`admin.users`).
- **Importação do espaço de trabalho** (`admin.import_workspace`): as funções só são importadas com `admin.roles`, as permissões sobre tipos de cartão e os papéis de partes interessadas só com `admin.metamodel`, e os novos utilizadores só com `admin.users`; as atribuições de partes interessadas e os portais web também precisam das suas próprias permissões. Ver [Transferência de espaço de trabalho](workspace-transfer.md#permissions).
- **Pesquisas** (`surveys.manage`): aplicar uma resposta exige também o direito de fazer essa alteração no cartão.
- **PPM** (`ppm.view`, `ppm.manage`): o orçamento e os custos de um projeto exigem também o direito de ver os custos do seu cartão (`costs.view`, ou um papel de parte interessada que os mostre).
- **Tarefas de outros utilizadores** (`admin.todos`): necessária para listar as tarefas de todos, na aplicação e através da API.

**Ver como função…** no menu do utilizador (`admin.impersonate`) mostra a aplicação tal como outra função a vê. Um utilizador com acesso administrativo total pode escolher qualquer função exceto Admin; os restantes, apenas uma função que não tenha nenhuma permissão que falte à sua. Termina assim que a função do próprio utilizador muda ou perde a permissão.

A permissão **Gerir os painéis da página inicial** (`admin.dashboards`, concedida por predefinição ao papel Admin) permite a um papel personalizar a página inicial: editar os widgets e o esquema de todos os painéis; criar, duplicar, ocultar, reordenar, repor e eliminar painéis; e escolher que papéis veem cada um. Ver um painel não exige nenhuma permissão especial — cada widget nele continua a exigir a sua (por exemplo, `reports.ea_dashboard` para os gráficos da Visão geral). Ver [Personalizar painéis](../guide/dashboard.md#customizing-dashboards).

As permissões aplicam-se à barra de endereços tanto quanto ao menu. Uma página que uma função não pode abrir mostra o aviso **Acesso negado** com uma ligação de volta ao painel, quer se chegue pela navegação, por um marcador ou por uma ligação partilhada — ocultar uma entrada de menu e bloquear a página são sempre a mesma decisão.

As permissões de um papel aplicam-se por predefinição a todos os tipos de card. Um administrador pode restringi-las por tipo de card — permitindo ou negando **Ver**, **Criar**, **Editar**, **Arquivar** e **Eliminar** — no separador **Permissões** do tipo de card no [Metamodelo](metamodel.md#permissions). Negar **Ver** vai mais longe: os cards desse tipo desaparecem para o papel em todo o lado, exceto aqueles em que os seus utilizadores detêm um papel de parte interessada (consulte [Ocultar um tipo de cartão a um papel](metamodel.md#hiding-a-card-type-from-a-role)).

#### Desativando um Usuário

Clique no **ícone de alternância** na coluna de Ações para ativar ou desativar um usuário. Usuários desativados:

- Não podem fazer login e a sua sessão é terminada de imediato, ferramentas de IA incluídas
- Mantêm seus dados (cards, comentários, histórico) para fins de auditoria
- Podem ser reativados a qualquer momento

#### Bloqueio de conta

Cinco entradas com senha falhadas seguidas bloqueiam uma conta local por **15 minutos**; até lá, até a senha correta é recusada. O bloqueio é removido sozinho quando os 15 minutos terminam, e uma entrada bem-sucedida zera a contagem.

Enquanto uma conta está bloqueada, a sua linha na tabela de usuários mostra um chip **Bloqueado** — passe o cursor sobre ele para ver quando o bloqueio termina — e a coluna Ações oferece **Desbloquear**. Desbloquear remove o bloqueio e zera a contagem de falhas imediatamente, para que o usuário possa entrar logo. Cada bloqueio é registrado no [registro de auditoria](audit-log.md) como `auth.login.locked`, e cada desbloqueio como `admin.user.unlocked`.
