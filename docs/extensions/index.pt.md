# Extensões

As **extensões** acrescentam capacidades ao Turbo EA sem alterar o núcleo:
conteúdo adicional de metamodelo, integrações com as ferramentas que as suas
equipas já usam, relato regulamentar e páginas inteiramente novas. São criadas e
assinadas pela Turbo EA e instalam-se em **Admin → Extensões**. São gratuitas:
cada extensão abaixo não precisa de licença a partir da versão indicada na sua
linha. Uma versão instalada antes com licença continua a precisar dela até a
atualizar.

Esta secção descreve *o que faz* cada extensão publicada e como utilizá-la. Para
saber como funciona a própria loja — confiança e assinaturas, licenças,
identificadores de instância, instalação, atualizações e períodos experimentais —
consulte [Administração → Loja de extensões](../admin/extensions.md).

## Extensões disponíveis

### Estratégia, planeamento e transformação

| Extensão | O que faz | Licença |
|----------|-----------|---------|
| [Digital Autonomy Assessment](digital-autonomy.md) | Avalia cada aplicação segundo o Digital Autonomy Assessment Framework da Universidade de Utreque — 22 indicadores ponderados, uma pontuação de autonomia automática de 1 a 10 e um quadrante risco/mitigação | Não é necessária licença |
| [EA Value Tracker](value-savings.md) | Transforma as decisões de arquitetura num registo financeiro auditável: poupanças declaradas por categoria, aprovação da realização com quatro olhos e um painel de valor | Não é necessária licença a partir da 1.12.0 |
| [Roadmap Studio](roadmap-studio.md) | Planeia futuros alternativos do panorama como cenários, percorre os patamares de transição, compara-os por custo e exposição ao fim de vida, e leva-os da revisão à decisão de um comité | Não é necessária licença a partir da 1.38.0 |
| [Automations](automations.md) | Executa regras de governação construídas a partir de listas pendentes — quando um cartão, uma relação ou uma tarefa muda ou um horário dispara, se as condições se verificam, então define campos, etiquetas e papéis, cria tarefas, levanta riscos, arquiva rascunhos de decisão, notifica pessoas ou chama um webhook — cada execução é um lote de auditoria com Reverter | Não é necessária licença a partir da 1.10.0 |

### Integrações

| Extensão | O que faz | Licença |
|----------|-----------|---------|
| [Jira Todo Sync](jira-todos.md) | Mantém alinhadas nos dois sentidos as tarefas do Turbo EA e um projeto do Jira Cloud — estado, título, prazo e responsável | Não é necessária licença a partir da 1.2.0 |
| [Slack Notifications](slack-notify.md) | Entrega a cada pessoa as suas notificações do Turbo EA como mensagem direta do Slack, com adesão voluntária por pessoa e por tipo | Não é necessária licença a partir da 1.4.0 |

### Regulamentações

| Extensão | O que faz | Licença |
|----------|-----------|---------|
| [DORA Register of Information](dora-roi.md) | Mantém o registo de informação do art. 28.º do DORA sobre os seus cartões existentes, verifica-o face aos modelos da EBA e às regras da EBA que podem ser executadas sem ligação, e exporta um pacote de relatório xBRL-CSV construído segundo a taxonomia do quadro EBA 4.0 | Não é necessária licença a partir da 2.8.0 |
| [EU AI Act Register](eu-ai-act.md) | Regista quais dos seus sistemas são sistemas de IA e o nível de risco de cada um com um assistente de classificação que cita os artigos, acompanha as obrigações daí decorrentes e os respetivos prazos escalonados nos seus cartões existentes, e congela o registo em instantâneos com exportações para Excel, Annex IV e FRIA | Não é necessária licença a partir da 1.9.0 |

## O que todas as extensões têm em comum

- **Assinadas pelo fornecedor.** Cada pacote traz uma assinatura Ed25519 que o
  Turbo EA verifica no carregamento *e* em cada arranque do backend. O que se
  instala é exatamente o que o fornecedor produziu.
- **Não é necessária licença** a partir das versões indicadas acima. Uma extensão
  que é vendida só funciona enquanto a sua licença for válida: se essa licença
  expirar, a extensão é desativada de forma suave — as suas páginas desaparecem e
  as suas tarefas param — mas **os seus dados nunca são eliminados**. Uma licença
  renovada repõe tudo.
- **Privilégio mínimo.** Tudo o que uma extensão lê ou escreve para além dos seus
  próprios dados é declarado como **autorização** dentro do pacote assinado, sendo
  por isso visível antes da instalação. Ver
  [Autorizações de acesso a dados](../admin/extensions.md).
- **Permissões próprias.** Cada extensão define chaves de permissão com o formato
  `ext.<nome>.…` que aparecem em **Admin → Utilizadores e papéis** assim que é
  carregada: é você quem decide quem a pode utilizar.
- **Auditáveis.** Qualquer alteração que uma extensão faça ao seu inventário fica
  registada no **Admin → Registo de auditoria** com a origem **Extensão** e pode
  ser revertida.

## Antes de instalar

Verifique a **versão mínima do Turbo EA** indicada na página de cada extensão:
não será instalada num núcleo mais antigo. As extensões com código de backend
exigem um reinício pontual do backend após a instalação; o Turbo EA mostra então
um aviso.
