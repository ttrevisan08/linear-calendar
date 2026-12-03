# Linear Calendar

Planner anual de tela única, inspirado no conceito do Linear Calendar (TheMM): **12 meses × 31 dias** numa só matriz, com marcos longos desenhados como barras horizontais contínuas — do jeito que um wall planner mostra o ano, e que o calendário mensal nunca mostra.

Aplicação pessoal, 100% local. Sem build, sem dependências, sem servidor, sem conta.

---

## Como abrir

**Opção 1 — duplo-clique.** Abra `index.html` no navegador. Funciona direto por `file://`.

**Opção 2 — servidor local** (recomendado se quiser um endereço fixo):

```bash
cd "linear calendar"
npx serve .
```

**Opção 3 — iPhone.** Publicado em https://linear-calendar-gilt.vercel.app (Vercel, conta pessoal). No Safari: Compartilhar → *Adicionar à Tela de Início*. Abre em tela cheia e funciona offline (`sw.js`). Deitado, o ano inteiro cabe na tela; em pé, a grade rola de lado com os meses fixos à esquerda. No toque: **dois toques** criam o marco (início e fim), **tocar num marco** o abre, e **segurar e deslizar** desenha o intervalo. Exportar abre a folha de compartilhamento (Arquivos, AirDrop).

### Sincronização Mac ↔ iPhone

Marcos e categorias sincronizam sozinhos entre aparelhos pelo endereço publicado (não pelo `file://`). Ano, modo, tema e visualização continuam sendo de cada aparelho.

- **Ativar:** botão de sincronização na toolbar (no iPhone em pé, menu `⋯` → Sincronização) → digitar a chave → *Ativar neste aparelho*. A chave está em `chave-sincronizacao.txt` (fora do deploy, via `.vercelignore`) e na variável `SYNC_KEY` da Vercel.
- **Quando sincroniza:** ao abrir o app, ao voltar para ele, a cada minuto com ele aberto e ~1 s depois de cada mudança. Sem internet, as mudanças ficam no aparelho e sobem quando a conexão volta.
- **Conflito:** se os dois aparelhos mudaram desde a última sincronização, uma janela bloqueia o app até escolher *Juntar os dois*, *Usar a nuvem* ou *Usar este aparelho*.
- **Servidor:** `api/sync.js` (função da Vercel) + Upstash Redis plano Free (`linear-calendar-sync`, variáveis `KV_REST_API_URL` / `KV_REST_API_TOKEN`). Guarda um documento com número de revisão; a gravação só acontece se a revisão não mudou (script Lua atômico), senão devolve 409 com a versão da nuvem.
- **Trocar a chave:** gerar outra, atualizar `SYNC_KEY` (`vercel env rm/add SYNC_KEY production`) e publicar de novo. Os aparelhos vão mostrar "Chave recusada" e pedir a nova.

Para publicar uma nova versão: `vercel deploy --prod` nesta pasta.

Otimizado para desktop widescreen. As 31 colunas cabem sem scroll horizontal a partir de ~1140px de largura; abaixo disso o quadro ganha scroll próprio em vez de espremer o texto até ficar ilegível.

Na vertical, um ano com poucos marcos cabe inteiro na viewport. Cada linha-mês cresce conforme o número de marcos sobrepostos naquele mês, então um ano bem carregado pode passar da dobra e a página rola normalmente.

---

## Como usar

### Criar um marco

- **Arrastando** — pressione no dia inicial, arraste até o dia final e solte. O intervalo é cronológico: arrastar de 20/dez até 8/jan atravessa a quebra de linha normalmente.
- **Dois cliques** — clique no dia inicial (a célula fica marcada e a toolbar mostra a dica), depois clique no dia final. Clicar duas vezes no mesmo dia cria um marco de um dia.

Em ambos os casos o modal abre com as datas já preenchidas.

### Editar

Clique na barra colorida. O modal permite mudar título, datas, categoria e descrição, ou excluir o marco.

Marcos que cruzam a virada do mês são desenhados como **dois segmentos** — as pontas cortadas perdem a borda daquele lado, sinalizando que o marco continua na linha seguinte. Marcos sobrepostos empilham em faixas, e a linha do mês cresce só o necessário.

### Os dois estilos de marco

O app foi feito para **poucos eventos grandes** — um misogi anual, um bloco de treino, uma temporada de projeto — não para compromissos do dia a dia. O estilo padrão reflete isso:

**Escrito nos dias** (padrão) — o nome do marco atravessa as células do intervalo em letra manuscrita, sobre uma faixa translúcida da cor da categoria, como alguém que pegou a caneta e escreveu por cima do planner de parede. Os números dos dias cobertos recuam para não competir com o nome, mas continuam legíveis. O tamanho da letra se ajusta sozinho ao tamanho do intervalo: um marco de 100 dias fica grande, um de 5 dias encolhe o suficiente para caber.

**Barra compacta** — a faixa fina abaixo dos dias, com os números em plena opacidade. Cabe muito mais marco sobreposto na mesma altura de tela. Use quando o ano estiver cheio.

Nos dois estilos, arrastar por cima de um marco existente cria um marco novo; só o clique parado abre o que já existe.

### Modos de visualização

| Modo | Janela |
|---|---|
| **Civil** | Janeiro a Dezembro do ano selecionado |
| **Acadêmico** | Julho do ano selecionado a Junho do ano seguinte |

Alternar entre os modos **nunca afeta os dados** — as datas são guardadas em formato absoluto (`2026-07-15`), e o modo só decide qual janela de meses é desenhada.

### Escolher o ano

As setas `‹ ›` andam de ano em ano. Clicar no ano abre um seletor com 16 anos de cada vez, navegável para trás e para frente sem limite, mais um campo para digitar qualquer ano entre 1901 e 2199. Uma barra azul embaixo do ano marca os anos que já têm marcos, para você achar rápido onde há conteúdo.

### Ver mais de um ano

Em **Visualização → Período**, "Anos exibidos" estende a grade para 24 ou 36 meses contínuos a partir do ano selecionado, com um divisor destacado a cada virada. É o modo para enxergar um marco que atravessa dezembro inteiro numa tela só, ou comparar dois anos letivos lado a lado. A tela rola verticalmente nesse caso — a leitura continua linear.

### Personalizar a visualização

Painel **Visualização** (`V`). Cada opção é puramente visual e fica salva junto com o resto:

| Grupo | Opções |
|---|---|
| **Conteúdo das células** | Número do dia · Dia da semana (`QUI`) · Número da semana ISO (oculto / só nas segundas / em todos os dias) |
| **Realces** | Fins de semana · Divisor de semanas · Dia de hoje |
| **Marcos** | Estilo (escrito nos dias / barra compacta) · Altura das barras · Mostrar o nome |
| **Layout** | Densidade (compacta / confortável / espaçosa) · Régua de dias |
| **Período** | Anos exibidos (1 / 2 / 3) |

Desligar número do dia **e** dia da semana deixa a grade como pura timeline — só as barras, útil para enxergar a forma do ano de longe. **Restaurar padrão** volta tudo ao estado original sem tocar nos marcos.

O número da semana segue o padrão **ISO-8601**: a semana começa na segunda-feira, e a semana 1 é a que contém a primeira quinta-feira do ano. Por isso 01/01/2027 aparece como `S53` — pertence à última semana de 2026.

### Categorias

Painel **Categorias**: criar, renomear, recolorir (seletor de cor nativo, qualquer hex) e excluir. Excluir uma categoria **não apaga marcos** — eles passam a "Sem categoria" e ficam cinza.

Padrão: Acadêmico, Viagens/Recessos, Projetos, Transições Pessoais.

### Atalhos

| Tecla | Ação |
|---|---|
| `←` / `→` | Ano anterior / próximo |
| `T` | Ir para o período atual |
| `M` | Alternar civil ↔ acadêmico |
| `V` | Abrir/fechar o painel de visualização |
| `Esc` | Cancelar seleção · fechar modal |
| `Enter` | Salvar (com o modal aberto) |

---

## Dados

Tudo fica no `localStorage` do navegador, na chave `linear-calendar:v1`. Não sai da máquina.

> Como é `localStorage`, os dados são **por navegador e por perfil**. Limpar dados de navegação apaga tudo — use **Exportar** para ter um backup.

**Exportar** baixa `linear-calendar-AAAA-MM-DD.json`. **Importar** valida o arquivo e pergunta:

- **Mesclar** — adiciona o que não existe aqui, preserva o que já está salvo.
- **Substituir tudo** — descarta o estado atual e usa apenas o arquivo.

### Formato do backup

```json
{
  "version": 1,
  "settings": { "mode": "civil", "year": 2026, "theme": "dark" },
  "view": {
    "numeroDia": true,
    "diaSemana": true,
    "semana": "off",
    "fimDeSemana": true,
    "divisorSemana": true,
    "hoje": true,
    "regua": true,
    "rotuloBarra": true,
    "densidade": "confortavel",
    "estiloMarco": "escrito",
    "altBarra": "normal",
    "anos": 1
  },
  "categories": [
    { "id": "cat-academico", "nome": "Acadêmico", "cor": "#5b7cfa" }
  ],
  "events": [
    {
      "id": "m9k2x1a4b",
      "titulo": "Semestre 2026.2",
      "descricao": "",
      "categoriaId": "cat-academico",
      "inicio": "2026-08-03",
      "fim": "2026-12-19",
      "criadoEm": "2026-08-15T18:20:00.000Z",
      "editadoEm": "2026-08-15T18:20:00.000Z"
    }
  ]
}
```

Datas em `YYYY-MM-DD`, intervalo **inclusivo** nas duas pontas. Entradas malformadas são descartadas na importação em vez de derrubar o arquivo inteiro, e valores fora do esperado em `view` caem no padrão em vez de quebrar a tela — um backup antigo, sem o bloco `view`, importa normalmente.

---

## Estrutura

```
index.html          shell: toolbar, grade, painel, modais
styles.css          tokens de design, grade, barras, temas claro/escuro
js/dates.js         LC.dates — datas em pt-BR, janela de 12 meses (tudo em UTC)
js/store.js         LC.store — estado, localStorage, validação, export/import
js/render.js        LC.render — grade 12×31, recorte por mês, packing de faixas
js/interactions.js  LC.interactions — arrastar, dois cliques, modal
js/app.js           LC.app — toolbar, categorias, backup, tema, init
```

Scripts clássicos com namespace global `LC`, carregados em ordem — é o que mantém o `file://` funcionando (ES modules seriam bloqueados por CORS).

Todas as contas de data usam `Date.UTC`, então fuso horário e horário de verão não deslocam nenhum dia.
