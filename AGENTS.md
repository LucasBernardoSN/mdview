# MDView

Visualizador de markdown que roda no navegador e pode ser instalado como aplicativo. O texto entra
colado ou por arquivo `.md` e nunca sai da máquina. O nome exibido é MDView, e o repositório e o
pacote se chamam `mdview`. É um app web estático, uma PWA que funciona offline, publicada no GitHub
Pages.

O README é a apresentação do projeto pessoal, em tom factual: o que o app faz e como usar, sem
detalhes de implementação, que ficam neste arquivo e nos comentários do código.

## Comandos

| Comando | Função |
|---|---|
| `pnpm dev` | Servidor de desenvolvimento |
| `pnpm build` | Build em `dist/` |
| `pnpm icons` | Gera os PNGs da PWA em `public/` a partir de `public/favicon.svg` |
| `pnpm test` | Testes unitários (Vitest com jsdom) |
| `pnpm test:e2e` | Build e teste de ponta a ponta no Chrome headless |
| `pnpm check` | Biome, `tsc`, testes unitários e e2e |

Antes de concluir uma mudança: `pnpm check` sem erros nem avisos.

## Organização

- `src/markdown/`: conversão do markdown. `render.ts` é puro (texto → HTML sanitizado).
  `enhance.ts` e `mermaid.ts` completam o HTML depois que ele entra no DOM.
- `src/ui/`: aviso temporário, cópia formatada, abertura de arquivo (`file.ts`) e tema
  (`theme.ts`).
- `src/styles/`: `theme.css` define o modo e os tokens das paletas MDView e GitHub, sobre as
  escalas de `radix.css`. `markdown.css` (derivado do github-markdown-css) e `code.css` (destaque
  do highlight.js) só usam esses tokens.
- `public/theme-boot.js`: aplica o tema salvo antes da primeira pintura.
- `pwa-assets.config.ts`: configuração do gerador de ícones (`pnpm icons`). Os PNGs gerados ficam
  versionados em `public/`. A configuração da PWA (manifesto e Workbox) fica no `vite.config.ts`.
- `src/main.ts`: estado do editor e eventos.
- `test/unit/`: Vitest. `test/e2e/`: teste via DevTools Protocol, sem dependências. O cabeçalho
  do arquivo explica as particularidades do Chrome headless.

## Regras

- Gerenciador de pacotes: pnpm.
- Nenhuma requisição de rede em tempo de execução: nada de CDN, fonte externa ou analytics. A CSP
  em `index.html` bloqueia scripts e conexões de outras origens. Não afrouxe `script-src` nem
  `connect-src`.
- Todo HTML vindo do markdown passa pelo DOMPurify antes de entrar no DOM. KaTeX e Mermaid
  renderizam depois da sanitização, a partir dos marcadores `data-tex` e `pre.mermaid`.
- O Mermaid entra só por import dinâmico (`mermaid.ts`). Um import estático o colocaria no arquivo
  de entrada.
- Cor nova entra como token nas duas paletas de `theme.css`, com `light-dark()`, e não como valor
  fixo em outro arquivo. O modo vem do `color-scheme` da raiz: a impressão força o claro só por
  ele. O Mermaid não lê variáveis CSS: as cores dos diagramas na paleta MDView ficam em
  `src/markdown/mermaid-theme.ts`, com os mesmos valores de `radix.css`.
- Código, ícone ou cor copiados de terceiros levam uma linha de crédito com a origem e a licença,
  como os ícones do Lucide no `index.html` e as escalas do `radix.css`.
- `src/styles/markdown.css` fica fora do Biome para continuar comparável com o original. Ao
  atualizar o github-markdown-css, refaça a troca de cores por tokens a partir da versão nova.
- Regex usada na renderização fica em constante de módulo (regra `useTopLevelRegex` do Biome),
  porque a renderização roda a cada tecla no editor.
- Todo arquivo carregado em tempo de execução precisa casar com o `globPatterns` do Workbox em
  `vite.config.ts`, senão o app quebra offline.
- Sem `skipWaiting` nem `clientsClaim` no service worker: a versão nova assume só na próxima
  abertura. Forçar a troca deixaria a janela aberta com JavaScript antigo pedindo chunks do Mermaid
  já apagados do cache.
- Se o `public/favicon.svg` mudar, rode `pnpm icons` e versione os PNGs.
