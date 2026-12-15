/// <reference types="node" />
/*
 * Teste de ponta a ponta do build no Chrome headless, via DevTools Protocol e sem dependências.
 *
 * Sobe o `vite preview`, cola o trecho de `sample.md` e confere renderização, edição, colagem,
 * cópia formatada, abertura de arquivo, tema, impressão, tela estreita, convite de instalação no celular e violações da
 * CSP. Confere também a PWA: instalabilidade, manifesto, pré-cache do service worker, abertura com
 * a área de transferência, `theme-color`, atualização silenciosa e uso offline. Os prints ficam em `test/e2e/.output/`.
 *
 * Particularidades do headless:
 * - As flags de tema escuro da linha de comando não têm efeito: o tema é emulado pelo CDP.
 * - O `.click()` sintético não conta como gesto do usuário para o `execCommand('copy')`: o clique
 *   vem do `Input.dispatchMouseEvent`.
 * - A abertura só lê a área de transferência com a permissão `clipboard-read` já concedida (na aba
 *   do navegador, a permissão `prompt` não lê). Por isso os cenários de abertura com texto vêm
 *   depois do `Browser.grantPermissions`, e os que reabrem a página esvaziam a área antes.
 * - A página só é controlada pelo service worker a partir da segunda abertura: sem `clientsClaim`,
 *   a primeira carga registra o worker mas não passa a ser controlada por ele.
 * - O cenário offline cola o exemplo sem a linha `<img src=x>`: a imagem busca `/x` na rede e,
 *   sem servidor, o erro de rede é esperado e não vem do app.
 * - A atualização silenciosa acrescenta uma linha ao `dist/sw.js` e a restaura no fim (inclusive
 *   em caso de falha). O cenário offline encerra o `vite preview`, e por isso vem por último.
 * - O convite de instalação usa um `beforeinstallprompt` falso: o headless não abre o diálogo
 *   nativo. O Android e o iPhone são emulados pelo `Emulation.setUserAgentOverride`.
 * - O seletor de arquivo é interceptado (`Page.setInterceptFileChooserDialog`) e recebe o arquivo
 *   pelo `DOM.setFileInputFiles`. O "Abrir com" do sistema não existe no headless: só a abertura
 *   por `?arquivo` sem arquivo na `launchQueue` é conferida.
 * - Os quadros da abertura são registrados por `Page.addScriptToEvaluateOnNewDocument` em
 *   `window.__frames`: cada item diz se o editor estava visível naquele quadro.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

type CdpMessage = {
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { message: string };
};

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const OUTPUT = join(HERE, '.output');
const PORT = 4173;
const APP_URL = `http://127.0.0.1:${PORT}/`;
const SAMPLE = readFileSync(join(HERE, 'sample.md'), 'utf8');
/** Sem a linha do `<img src=x>`, que busca `/x` na rede: offline essa imagem falharia por desenho. */
const SAMPLE_WITHOUT_IMAGE = SAMPLE.split('\n')
  .filter((line) => !line.includes('<img src=x'))
  .join('\n');

const failures: string[] = [];
const processes: ChildProcess[] = [];
const SW_FILE = join(ROOT, 'dist/sw.js');
let previewServer: ChildProcess | undefined;
/** Conteúdo original do `sw.js`, restaurado no fim porque o cenário de atualização o altera. */
const swOriginal = readFileSync(SW_FILE, 'utf8');

function check(name: string, ok: boolean, detail?: unknown): void {
  console.info(
    `${ok ? '✓' : '✗'} ${name}${ok ? '' : `: ${JSON.stringify(detail)}`}`,
  );
  if (!ok) {
    failures.push(name);
  }
}

function checkEqual(name: string, actual: unknown, expected: unknown): void {
  check(name, JSON.stringify(actual) === JSON.stringify(expected), {
    actual,
    expected,
  });
}

async function waitFor(
  condition: () => boolean | Promise<boolean>,
  what: string,
): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await condition()) {
      return;
    }
    await sleep(100);
  }
  throw new Error(`Tempo esgotado esperando ${what}`);
}

// ---------------------------------------------------------------------------
// Servidor e navegador
// ---------------------------------------------------------------------------

async function startPreview(): Promise<void> {
  const vite = join(ROOT, 'node_modules/.bin/vite');
  const server = spawn(
    vite,
    ['preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
    {
      cwd: ROOT,
      stdio: 'ignore',
    },
  );
  processes.push(server);
  previewServer = server;
  await waitFor(
    () =>
      fetch(APP_URL).then(
        (response) => response.ok,
        () => false,
      ),
    'o vite preview',
  );
}

async function startChrome(): Promise<WebSocket> {
  // Perfil isolado: o headless não pode disputar o perfil do Chrome em uso.
  const profile = mkdtempSync(join(tmpdir(), 'mdview-e2e-'));
  const chrome = spawn(
    'google-chrome',
    [
      '--headless=new',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--disable-gpu',
      '--hide-scrollbars',
      '--remote-debugging-port=0',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  processes.push(chrome);
  chrome.on('exit', () => rmSync(profile, { recursive: true, force: true }));

  const portFile = join(profile, 'DevToolsActivePort');
  await waitFor(
    () => existsSync(portFile),
    'o Chrome abrir a porta do DevTools',
  );
  const port = readFileSync(portFile, 'utf8').split('\n')[0];
  const targets: { type: string; webSocketDebuggerUrl: string }[] = await (
    await fetch(`http://127.0.0.1:${port}/json`)
  ).json();
  const page = targets.find((target) => target.type === 'page');
  if (!page) {
    throw new Error('O Chrome não abriu uma página');
  }
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done) =>
    socket.addEventListener('open', done, { once: true }),
  );
  return socket;
}

// ---------------------------------------------------------------------------
// Cliente CDP
// ---------------------------------------------------------------------------

const socket = await (async () => {
  await startPreview();
  return startChrome();
})();

let nextId = 0;
const pending = new Map<number, (message: CdpMessage) => void>();
const browserErrors: string[] = [];
/** Campo do último seletor de arquivo aberto, com a interceptação ligada. */
let fileChooser: number | undefined;

socket.addEventListener('message', ({ data }) => {
  const message: CdpMessage = JSON.parse(String(data));
  if (message.id !== undefined) {
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  }
  const params = message.params ?? {};
  if (message.method === 'Page.fileChooserOpened') {
    fileChooser = params.backendNodeId as number;
  }
  if (message.method === 'Runtime.exceptionThrown') {
    browserErrors.push(JSON.stringify(params.exceptionDetails));
  }
  if (message.method === 'Log.entryAdded') {
    const entry = params.entry as { level: string; text: string };
    if (entry.level === 'error' || entry.level === 'warning') {
      browserErrors.push(`${entry.level}: ${entry.text}`);
    }
  }
  if (message.method === 'Runtime.consoleAPICalled') {
    const { type, args } = params as {
      type: string;
      args: { value?: unknown; description?: string }[];
    };
    if (type === 'error' || type === 'warning') {
      browserErrors.push(
        `${type}: ${args.map((arg) => arg.value ?? arg.description).join(' ')}`,
      );
    }
  }
});

function send(
  method: string,
  params: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  nextId += 1;
  const id = nextId;
  return new Promise((done, fail) => {
    pending.set(id, (message) => {
      if (message.error) {
        fail(new Error(`${method}: ${message.error.message}`));
      } else {
        done(message.result ?? {});
      }
    });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate<T>(expression: string): Promise<T> {
  const response = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  });
  if (response.exceptionDetails) {
    throw new Error(JSON.stringify(response.exceptionDetails));
  }
  return (response.result as { value: T }).value;
}

const viewport = (height: number) =>
  send('Emulation.setDeviceMetricsOverride', {
    width: 1100,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });

const colorScheme = (value: 'light' | 'dark', media = '') =>
  send('Emulation.setEmulatedMedia', {
    media,
    features: [{ name: 'prefers-color-scheme', value }],
  });

async function screenshot(name: string, height: number): Promise<void> {
  await viewport(height);
  await sleep(400);
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(
    join(OUTPUT, `${name}.png`),
    Buffer.from(String(data), 'base64'),
  );
}

async function open(): Promise<void> {
  await send('Page.navigate', { url: APP_URL });
  await waitFor(
    () =>
      evaluate<boolean>(
        `document.readyState === 'complete' && document.title !== '' && document.getElementById('layout')?.classList.contains('starting') === false`,
      ),
    'a página carregar',
  );
  await sleep(300);
}

/** Cola um texto fora do editor, como o Ctrl+V do usuário, e espera a renderização. */
async function paste(text: string): Promise<void> {
  await evaluate(`(() => {
    const data = new DataTransfer();
    data.setData('text/plain', ${JSON.stringify(text)});
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  })()`);
  await sleep(1500);
}

/** Clique real de mouse: o `.click()` sintético não conta como gesto do usuário. */
async function click(selector: string): Promise<void> {
  const point = await evaluate<{ x: number; y: number }>(
    `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
  );
  for (const type of ['mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', {
      type,
      ...point,
      button: 'left',
      clickCount: 1,
    });
  }
}

/** Espera o seletor de arquivo abrir e escolhe o arquivo, como o usuário na caixa do sistema. */
async function chooseFile(path: string): Promise<void> {
  await waitFor(() => fileChooser !== undefined, 'o seletor de arquivo abrir');
  await send('DOM.setFileInputFiles', {
    files: [path],
    backendNodeId: fileChooser,
  });
  fileChooser = undefined;
  await sleep(1200);
}

/** Solta um arquivo na visualização e diz se o app impediu o comportamento do navegador. */
const dropFile = (name: string, text: string) =>
  evaluate<{ over: boolean; drop: boolean }>(`(() => {
    const data = new DataTransfer();
    data.items.add(new File([${JSON.stringify(text)}], ${JSON.stringify(name)}));
    const target = document.getElementById('preview');
    const fire = (type) => {
      const event = new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    return { over: fire('dragover'), drop: fire('drop') };
  })()`);

const fileState = () =>
  evaluate<Record<string, unknown>>(
    `({ heading: document.querySelector('#preview h1, #preview h2')?.textContent ?? null, title: document.title, toast: document.getElementById('toast').textContent })`,
  );

const pressKey = (target: string, key: string) =>
  evaluate(
    `document.querySelector(${JSON.stringify(target)}).dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true }))`,
  );

/** Fundo do body, cor do texto do conteúdo e cor de preenchimento do primeiro nó do Mermaid. */
const themeColors = () =>
  evaluate<{ body: string; text: string; node: string | undefined }>(`(() => {
    const node = document.querySelector('#preview .mermaid-diagram .node rect, #preview .mermaid-diagram .node path');
    return {
      body: getComputedStyle(document.body).backgroundColor,
      text: getComputedStyle(document.querySelector('#preview p')).color,
      node: node ? getComputedStyle(node).fill : undefined,
    };
  })()`);

const themeState = () =>
  evaluate<Record<string, unknown>>(`({
    scheme: document.documentElement.dataset.scheme,
    palette: document.documentElement.dataset.palette,
    width: document.documentElement.dataset.width,
    checked: [...document.querySelectorAll('#theme-menu input:checked')].map((input) => input.value),
  })`);

const contentWidth = () =>
  evaluate<number>(
    `Math.round(document.getElementById('preview').getBoundingClientRect().width)`,
  );

const themeColorMeta = () =>
  evaluate<string | null>(
    `document.querySelector('meta[name="theme-color"]')?.getAttribute('content') ?? null`,
  );

const isEditing = () =>
  evaluate<boolean>(
    `document.getElementById('layout').classList.contains('editing')`,
  );

/**
 * Dispara um `beforeinstallprompt` falso, com `prompt()` registrado em `window.__prompted`. O
 * headless não abre o diálogo nativo de instalação.
 */
const fireInstallPrompt = () =>
  evaluate<boolean>(`(() => {
    window.__prompted = 0;
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = async () => { window.__prompted += 1; };
    event.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  })()`);

const installState = () =>
  evaluate<Record<string, unknown>>(`(() => {
    const banner = document.getElementById('install-banner');
    const visible = (element) => element.checkVisibility();
    return {
      banner: visible(banner),
      button: visible(document.getElementById('btn-install')),
      text: [...banner.querySelectorAll('p, button')].filter(visible).map((element) => element.innerText.trim().slice(0, 20)),
    };
  })()`);

const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

// ---------------------------------------------------------------------------
// Cenários
// ---------------------------------------------------------------------------

try {
  rmSync(OUTPUT, { recursive: true, force: true });
  mkdirSync(OUTPUT, { recursive: true });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));`,
  });
  // Por cerca de 1 s depois que o #layout existe, grava a cada quadro se o editor estava visível.
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__frames = [];
      (() => {
        const giveUp = performance.now() + 5000;
        let until = 0;
        const tick = () => {
          const layout = document.getElementById('layout');
          if (layout && !until) {
            until = performance.now() + 1000;
          }
          if (layout) {
            window.__frames.push(layout.classList.contains('editing') && !layout.classList.contains('starting'));
          }
          if ((until && performance.now() < until) || (!until && performance.now() < giveUp)) {
            requestAnimationFrame(tick);
          }
        };
        requestAnimationFrame(tick);
      })();`,
  });
  await viewport(1000);
  await colorScheme('dark');

  // 1. Abertura sem trecho: editor aberto e com foco
  await open();
  checkEqual(
    'abre no editor',
    await evaluate(
      `({ editing: document.getElementById('layout').classList.contains('editing'), focused: document.activeElement.id, title: document.title })`,
    ),
    { editing: true, focused: 'source', title: 'MDView' },
  );
  checkEqual('abre no tema padrão', await themeState(), {
    scheme: 'system',
    palette: 'mdview',
    width: 'readable',
    checked: ['system', 'mdview', 'readable'],
  });
  checkEqual(
    'theme-color segue o fundo do tema escuro',
    await themeColorMeta(),
    'rgb(17, 17, 19)',
  );

  checkEqual(
    'desktop mantém o aviso de instalação do Chrome',
    { prevented: await fireInstallPrompt(), ...(await installState()) },
    { prevented: false, banner: false, button: false, text: [] },
  );

  // 1b. Instalável: manifesto válido e service worker registrado
  await evaluate(`navigator.serviceWorker.ready.then(() => true)`);
  let installability: unknown;
  await waitFor(async () => {
    installability = (await send('Page.getInstallabilityErrors'))
      .installabilityErrors;
    return JSON.stringify(installability) === '[]';
  }, 'a página ficar instalável').catch(() => undefined);
  checkEqual('página instalável', installability, []);
  const appManifest = (await send('Page.getAppManifest')) as {
    errors: unknown[];
    data: string;
  };
  checkEqual('manifesto sem erros', appManifest.errors, []);
  const manifest = JSON.parse(appManifest.data);
  checkEqual(
    'manifesto do app',
    {
      name: manifest.name,
      display: manifest.display,
      clientMode: manifest.launch_handler?.client_mode,
      fileHandlers: manifest.file_handlers,
    },
    {
      name: 'MDView',
      display: 'standalone',
      clientMode: 'navigate-new',
      fileHandlers: [
        {
          action: './?arquivo',
          accept: { 'text/markdown': ['.md', '.markdown'] },
        },
      ],
    },
  );

  // 1c. Pré-cache: o Mermaid vai inteiro, as fontes só em woff2 e o sw.js não se inclui
  const precache = readFileSync(SW_FILE, 'utf8');
  checkEqual(
    'pré-cache com elk e mermaid.core, sem .ttf nem .woff',
    {
      elk: precache.includes('assets/elk-'),
      mermaid: precache.includes('assets/mermaid.core-'),
      ttf: precache.includes('.ttf'),
      woff: precache.includes('.woff"'),
    },
    { elk: true, mermaid: true, ttf: false, woff: false },
  );

  // 2. Texto colado no modo de leitura
  await pressKey('#source', 'Escape');
  await paste(SAMPLE);
  const rendered = await evaluate<Record<string, unknown>>(`({
    katex: document.querySelectorAll('#preview .katex').length,
    katexDisplay: document.querySelectorAll('#preview .katex-display').length,
    highlighted: document.querySelectorAll('#preview pre code.hljs').length,
    mermaidSvg: document.querySelectorAll('#preview .mermaid-diagram svg').length,
    mermaidError: document.querySelectorAll('#preview .mermaid-error').length,
    taskItems: document.querySelectorAll('#preview .contains-task-list > .task-list-item').length,
    bullet: getComputedStyle(document.querySelector('#preview .task-list-item')).listStyleType,
    unsafe: document.querySelectorAll('#preview [onerror], #preview script').length,
    prices: document.querySelector('#preview p').textContent.includes('custa $5 e $10'),
    externalLink: document.querySelector('#preview a[href^="https"]').target,
    title: document.title,
  })`);
  checkEqual('renderiza o trecho de exemplo', rendered, {
    katex: 4,
    katexDisplay: 2,
    highlighted: 2,
    mermaidSvg: 1,
    mermaidError: 1,
    taskItems: 2,
    bullet: 'none',
    unsafe: 0,
    prices: true,
    externalLink: '_blank',
    title: 'Relatório de teste do mdview — MDView',
  });
  await screenshot('dark-reading', 2900);
  await viewport(1000);

  // 3. Tecla E abre o editor no início do texto
  await pressKey('body', 'e');
  checkEqual(
    'tecla E abre o editor no início',
    await evaluate(
      `(() => { const s = document.getElementById('source'); return { editing: document.getElementById('layout').classList.contains('editing'), pressed: document.getElementById('btn-edit').getAttribute('aria-pressed'), focused: document.activeElement.id, caret: s.selectionStart, scrollTop: s.scrollTop }; })()`,
    ),
    {
      editing: true,
      pressed: 'true',
      focused: 'source',
      caret: 0,
      scrollTop: 0,
    },
  );
  await screenshot('dark-editing', 1000);

  // 4. Edição ao vivo
  await evaluate(
    `(() => { const s = document.getElementById('source'); s.value = '# Editado ao vivo\\n\\nTexto com $\\\\alpha$.'; s.dispatchEvent(new Event('input', { bubbles: true })); })()`,
  );
  await sleep(500);
  checkEqual(
    'edição atualiza a visualização',
    await evaluate(
      `({ h1: document.querySelector('#preview h1')?.textContent, katex: document.querySelectorAll('#preview .katex').length, title: document.title })`,
    ),
    { h1: 'Editado ao vivo', katex: 1, title: 'Editado ao vivo — MDView' },
  );

  // 5. Esc fecha o editor, e o botão Editar abre e fecha
  await pressKey('#source', 'Escape');
  check('Esc fecha o editor', !(await isEditing()));
  await click('#btn-edit');
  const openedByButton = await isEditing();
  await click('#btn-edit');
  checkEqual(
    'botão Editar abre e fecha o editor',
    {
      opened: openedByButton,
      closed: !(await isEditing()),
      pressed: await evaluate(
        `document.getElementById('btn-edit').getAttribute('aria-pressed')`,
      ),
    },
    { opened: true, closed: true, pressed: 'false' },
  );

  // 6. Ctrl+V fora do editor troca o trecho
  await paste('## Colado\n\n| a | b |\n|---|---|\n| 1 | 2 |');
  checkEqual(
    'Ctrl+V troca o trecho',
    await evaluate(
      `({ h2: document.querySelector('#preview h2')?.textContent, table: Boolean(document.querySelector('#preview table')), toast: document.getElementById('toast').textContent })`,
    ),
    { h2: 'Colado', table: true, toast: 'Texto colado' },
  );

  // 7. Copiar formatado com clique real
  await send('Browser.grantPermissions', {
    permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
  });
  await click('#btn-copy');
  await sleep(500);
  checkEqual(
    'copia com formatação',
    await evaluate(`(async () => {
      const [item] = await navigator.clipboard.read();
      const html = await (await item.getType('text/html')).text();
      return { toast: document.getElementById('toast').textContent, table: html.includes('<table'), styled: html.includes('style="') };
    })()`),
    { toast: 'Copiado com formatação', table: true, styled: true },
  );

  check(
    'clique não deixa anel de foco',
    !(await evaluate<boolean>(
      `document.getElementById('btn-copy').matches(':focus-visible')`,
    )),
  );

  // 7b. Botão Colar troca o trecho pelo conteúdo da área de transferência
  await evaluate(`navigator.clipboard.writeText('## Do botão Colar')`);
  await click('#btn-paste');
  await sleep(800);
  checkEqual(
    'botão Colar troca o trecho',
    await evaluate(
      `({ h2: document.querySelector('#preview h2')?.textContent, toast: document.getElementById('toast').textContent })`,
    ),
    { h2: 'Do botão Colar', toast: 'Texto colado' },
  );

  // 7d. Abrir arquivo pelo Ctrl+O, pelo botão Abrir e por arrastar e soltar
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  const headingFile = join(OUTPUT, 'aberto.md');
  writeFileSync(headingFile, '# Do arquivo\n\nTexto do arquivo.');
  const plainFile = join(OUTPUT, 'notas_v2.markdown');
  writeFileSync(plainFile, 'Arquivo sem cabeçalho.');
  for (const type of ['rawKeyDown', 'keyUp']) {
    await send('Input.dispatchKeyEvent', {
      type,
      key: 'o',
      code: 'KeyO',
      windowsVirtualKeyCode: 79,
      modifiers: 2,
    });
  }
  await chooseFile(headingFile);
  checkEqual('Ctrl+O abre o arquivo', await fileState(), {
    heading: 'Do arquivo',
    title: 'Do arquivo — MDView',
    toast: 'aberto.md aberto',
  });
  await click('#btn-open');
  await chooseFile(plainFile);
  checkEqual(
    'botão Abrir usa o nome do arquivo no título sem cabeçalho',
    {
      ...(await fileState()),
      text: await evaluate(`document.querySelector('#preview p')?.textContent`),
    },
    {
      heading: null,
      title: 'notas_v2 — MDView',
      toast: 'notas_v2.markdown aberto',
      text: 'Arquivo sem cabeçalho.',
    },
  );
  await paste('Colado sem cabeçalho');
  checkEqual(
    'colar descarta o nome do arquivo',
    await evaluate('document.title'),
    'Colado sem cabeçalho — MDView',
  );
  checkEqual(
    'soltar um arquivo .md',
    {
      events: await dropFile('solto.md', '## Solto na janela'),
      ...(await sleep(1200).then(fileState)),
    },
    {
      events: { over: true, drop: true },
      heading: 'Solto na janela',
      title: 'Solto na janela — MDView',
      toast: 'solto.md aberto',
    },
  );
  await dropFile('notas.txt', '# Texto puro');
  await sleep(500);
  checkEqual(
    'soltar outro tipo de arquivo não troca o trecho',
    await fileState(),
    {
      heading: 'Solto na janela',
      title: 'Solto na janela — MDView',
      toast: 'Abra um arquivo .md ou .markdown',
    },
  );
  await send('Page.setInterceptFileChooserDialog', { enabled: false });

  // 7c. Abertura com a área de transferência (a permissão já foi concedida)
  await evaluate(`navigator.clipboard.writeText('# Da área de transferência')`);
  await open();
  await sleep(1200);
  checkEqual(
    'abre em leitura com o texto copiado',
    await evaluate(
      `({ editing: document.getElementById('layout').classList.contains('editing'), starting: document.getElementById('layout').classList.contains('starting'), h1: document.querySelector('#preview h1')?.textContent })`,
    ),
    { editing: false, starting: false, h1: 'Da área de transferência' },
  );
  const frames = await evaluate<boolean[]>('window.__frames');
  check(
    'o editor não aparece antes da leitura',
    frames.length > 0 && !frames.includes(true),
    { frames: frames.length, visible: frames.filter(Boolean).length },
  );
  await evaluate(`navigator.clipboard.writeText('')`);
  await open();
  checkEqual(
    'área de transferência vazia abre no editor com foco',
    await evaluate(
      `({ editing: document.getElementById('layout').classList.contains('editing'), starting: document.getElementById('layout').classList.contains('starting'), focused: document.activeElement.id })`,
    ),
    { editing: true, starting: false, focused: 'source' },
  );

  // 7e. Aberta pelo "Abrir com" sem arquivo na launchQueue: não lê a área de transferência
  await evaluate(`navigator.clipboard.writeText('# Não deve aparecer')`);
  await send('Page.navigate', { url: `${APP_URL}?arquivo` });
  await waitFor(
    () =>
      evaluate<boolean>(
        `document.getElementById('layout')?.classList.contains('starting') === false`,
      ),
    'a abertura por arquivo desistir',
  );
  checkEqual(
    'abertura por arquivo sem arquivo vai ao editor',
    await evaluate(
      `({ launchQueue: 'launchQueue' in window, search: location.search, editing: document.getElementById('layout').classList.contains('editing'), source: document.getElementById('source').value, toast: document.getElementById('toast').textContent })`,
    ),
    {
      launchQueue: true,
      search: '',
      editing: true,
      source: '',
      toast: 'O arquivo não chegou ao MDView',
    },
  );
  await evaluate(`navigator.clipboard.writeText('')`);
  await pressKey('#source', 'Escape');

  // 8. Cores da paleta MDView no escuro do sistema (Radix slate 1 e 12, blue 3)
  await paste(SAMPLE);
  checkEqual('paleta MDView no escuro', await themeColors(), {
    body: 'rgb(17, 17, 19)',
    text: 'rgb(237, 238, 240)',
    node: 'rgb(13, 40, 71)',
  });

  // 9. Impressão sai no modo claro mesmo com o sistema escuro, sem cortar blocos largos
  await colorScheme('dark', 'print');
  checkEqual(
    'impressão em modo claro e sem barra',
    await evaluate(
      `({ body: getComputedStyle(document.body).backgroundColor, text: getComputedStyle(document.querySelector('#preview p')).color, toolbar: getComputedStyle(document.querySelector('.toolbar')).display })`,
    ),
    { body: 'rgb(255, 255, 255)', text: 'rgb(28, 32, 36)', toolbar: 'none' },
  );
  // Código e tabela mais largos que a página: o conteúdo quebra em vez de passar da borda.
  checkEqual(
    'impressão quebra código e tabela largos e deixa blocos grandes quebrarem',
    await evaluate(`(() => {
      const preview = document.getElementById('preview');
      const extra = document.createElement('div');
      extra.innerHTML = '<pre><code>' + 'x'.repeat(400) + '</code></pre>'
        + '<table><tr><td><a href="#">https://exemplo.com/' + 'caminho/'.repeat(40) + '</a></td><td>x</td></tr></table>';
      preview.append(extra);
      const fits = (element) => element.getBoundingClientRect().width <= preview.clientWidth
        && element.scrollWidth <= element.clientWidth;
      const result = {
        pre: fits(extra.querySelector('pre')),
        table: fits(extra.querySelector('table')),
        tableBreak: getComputedStyle(preview.querySelector('table')).breakInside,
        preBreak: getComputedStyle(preview.querySelector('pre')).breakInside,
        rowBreak: getComputedStyle(preview.querySelector('tr')).breakInside,
        headingBreak: getComputedStyle(preview.querySelector('h2')).breakAfter,
      };
      extra.remove();
      return result;
    })()`),
    {
      pre: true,
      table: true,
      tableBreak: 'auto',
      preBreak: 'auto',
      rowBreak: 'avoid',
      headingBreak: 'avoid',
    },
  );
  await colorScheme('dark');

  // 10. O botão PDF e o Ctrl+P redesenham os diagramas no claro para imprimir
  await evaluate(`(() => {
    window.__printed = [];
    window.print = () => {
      const node = document.querySelector('#preview .mermaid-diagram .node rect, #preview .mermaid-diagram .node path');
      window.__printed.push(getComputedStyle(node).fill);
    };
  })()`);
  await click('#btn-print');
  await sleep(1500);
  await evaluate(
    `document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, bubbles: true, cancelable: true }))`,
  );
  await sleep(1500);
  checkEqual(
    'diagrama claro na impressão e escuro depois',
    {
      printed: await evaluate('window.__printed'),
      after: (await themeColors()).node,
    },
    {
      printed: ['rgb(230, 244, 254)', 'rgb(230, 244, 254)'],
      after: 'rgb(13, 40, 71)',
    },
  );
  await screenshot('mdview-dark', 1600);
  await viewport(1000);

  // 11. Menu Tema: modo claro, paleta GitHub e largura
  await click('#btn-theme');
  await sleep(200);
  check(
    'botão Tema abre o menu',
    await evaluate<boolean>(
      `document.getElementById('theme-menu').matches(':popover-open')`,
    ),
  );
  await screenshot('theme-menu', 700);
  await viewport(1000);
  await click('#theme-menu input[value="light"]');
  await sleep(1200);
  checkEqual('modo claro na paleta MDView', await themeColors(), {
    body: 'rgb(255, 255, 255)',
    text: 'rgb(28, 32, 36)',
    node: 'rgb(230, 244, 254)',
  });
  await pressKey('#theme-menu input[value="light"]', 'e');
  check('tecla E no menu não abre o editor', !(await isEditing()));
  checkEqual(
    'theme-color acompanha o modo claro',
    await themeColorMeta(),
    'rgb(255, 255, 255)',
  );
  await screenshot('mdview-light', 1600);
  await viewport(1000);
  await click('#theme-menu input[value="github"]');
  await sleep(1200);
  checkEqual('paleta GitHub no claro', await themeColors(), {
    body: 'rgb(255, 255, 255)',
    text: 'rgb(31, 35, 40)',
    node: 'rgb(236, 236, 255)',
  });
  await screenshot('github-light', 1600);
  await viewport(1000);
  checkEqual('largura Legível de 980 px', await contentWidth(), 980);
  await click('#theme-menu input[value="full"]');
  await sleep(200);
  checkEqual(
    'largura Tela inteira ocupa a janela',
    await contentWidth(),
    await evaluate(`document.getElementById('preview-scroll').clientWidth`),
  );

  // 12. A escolha vale na próxima abertura (com a área de transferência vazia, abre no editor)
  await evaluate(`navigator.clipboard.writeText('')`);
  await open();
  checkEqual('tema salvo na reabertura', await themeState(), {
    scheme: 'light',
    palette: 'github',
    width: 'full',
    checked: ['light', 'github', 'full'],
  });
  await click('#btn-theme');
  await sleep(200);
  await click('#theme-menu input[value="readable"]');
  await click('#theme-menu input[value="dark"]');
  await sleep(200);
  await pressKey('#theme-menu', 'Escape');
  await paste(SAMPLE);
  checkEqual(
    'paleta GitHub no escuro',
    (await themeColors()).text,
    'rgb(240, 246, 252)',
  );
  await screenshot('github-dark', 1600);

  // 13. Tela estreita: só ícones, sem rolagem horizontal e com o nome acessível
  await send('Emulation.setDeviceMetricsOverride', {
    width: 360,
    height: 700,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await sleep(300);
  checkEqual(
    'tela estreita sem rolagem horizontal',
    await evaluate(`(() => {
      const root = document.documentElement;
      const button = document.getElementById('btn-copy');
      return {
        overflow: root.scrollWidth > root.clientWidth,
        width: Math.round(button.getBoundingClientRect().width),
        name: button.textContent.trim(),
      };
    })()`),
    { overflow: false, width: 32, name: 'Copiar' },
  );
  await sleep(100);
  {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(
      join(OUTPUT, 'narrow.png'),
      Buffer.from(String(data), 'base64'),
    );
  }
  await viewport(1000);

  // 13b. Convite de instalação no celular (Android e iOS emulados pelo user agent)
  const { userAgent: desktopUa } = (await send('Browser.getVersion')) as {
    userAgent: string;
  };
  await send('Emulation.setUserAgentOverride', {
    userAgent: ANDROID_UA,
    platform: 'Linux armv8l',
    userAgentMetadata: {
      brands: [{ brand: 'Chromium', version: '131' }],
      fullVersion: '131.0.0.0',
      platform: 'Android',
      platformVersion: '14',
      architecture: '',
      model: 'Pixel 8',
      mobile: true,
    },
  });
  await send('Emulation.setDeviceMetricsOverride', {
    width: 360,
    height: 700,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await evaluate(`localStorage.removeItem('mdview:install-dismissed')`);
  await open();
  checkEqual(
    'Android mostra o convite no lugar da mini-infobar',
    { prevented: await fireInstallPrompt(), ...(await installState()) },
    {
      prevented: true,
      banner: true,
      button: true,
      text: ['Instale o MDView par', 'Agora não', 'Instalar'],
    },
  );
  checkEqual(
    'aviso temporário sobe acima do convite',
    await evaluate(`(() => {
      const toast = document.getElementById('toast').getBoundingClientRect();
      const banner = document.getElementById('install-banner').getBoundingClientRect();
      return toast.bottom <= banner.top;
    })()`),
    true,
  );
  {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(
      join(OUTPUT, 'install-android.png'),
      Buffer.from(String(data), 'base64'),
    );
  }
  await click('#install-accept');
  await sleep(200);
  checkEqual(
    'Instalar chama o diálogo nativo e esconde o convite',
    {
      prompted: await evaluate('window.__prompted'),
      ...(await installState()),
    },
    { prompted: 1, banner: false, button: false, text: [] },
  );
  await open();
  await fireInstallPrompt();
  await click('#install-dismiss');
  await sleep(200);
  await open();
  await fireInstallPrompt();
  checkEqual('"Agora não" deixa só o botão da barra', await installState(), {
    banner: false,
    button: true,
    text: [],
  });
  await click('#btn-install');
  await sleep(200);
  checkEqual(
    'botão da barra chama o diálogo nativo',
    await evaluate('window.__prompted'),
    1,
  );
  await evaluate(`window.dispatchEvent(new Event('appinstalled'))`);
  checkEqual('appinstalled esconde o convite', await installState(), {
    banner: false,
    button: false,
    text: [],
  });

  await send('Emulation.setUserAgentOverride', {
    userAgent: IPHONE_UA,
    platform: 'iPhone',
  });
  await evaluate(`localStorage.removeItem('mdview:install-dismissed')`);
  await open();
  checkEqual('iPhone mostra a instrução já na abertura', await installState(), {
    banner: true,
    button: true,
    text: ['Para instalar, abra ', 'Entendi'],
  });
  {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(
      join(OUTPUT, 'install-ios.png'),
      Buffer.from(String(data), 'base64'),
    );
  }
  await click('#install-dismiss');
  await click('#btn-install');
  await sleep(200);
  checkEqual(
    'botão da barra no iPhone abre a instrução',
    {
      hint: await evaluate(
        `document.getElementById('install-hint').matches(':popover-open')`,
      ),
      ...(await installState()),
    },
    { hint: true, banner: false, button: true, text: [] },
  );
  {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(
      join(OUTPUT, 'install-ios-hint.png'),
      Buffer.from(String(data), 'base64'),
    );
  }
  await send('Emulation.setUserAgentOverride', { userAgent: desktopUa });
  await viewport(1000);

  // 14. Atualização silenciosa: a versão nova espera e só assume na próxima abertura
  await evaluate(`navigator.clipboard.writeText('')`);
  await open();
  await waitFor(
    () => evaluate<boolean>('navigator.serviceWorker.controller !== null'),
    'a página ser controlada pelo service worker',
  );
  await evaluate('window.__semReload = true');
  writeFileSync(SW_FILE, `${swOriginal}\n// e2e: versão nova\n`);
  await evaluate(
    `navigator.serviceWorker.getRegistration().then((registration) => registration.update())`,
  );
  await waitFor(
    () =>
      evaluate<boolean>(
        `navigator.serviceWorker.getRegistration().then((registration) => registration.waiting !== null)`,
      ),
    'a versão nova ficar em espera',
  );
  checkEqual(
    'versão nova espera sem recarregar a janela aberta',
    await evaluate('window.__semReload'),
    true,
  );
  await send('Page.navigate', { url: 'about:blank' });
  // A versão em espera só assume depois que a janela deixa o app, e a navegação seguinte não pode
  // chegar antes disso: senão a nova página ainda nasce controlada pelo worker antigo.
  await sleep(1000);
  await open();
  await waitFor(
    () =>
      evaluate<boolean>(
        `navigator.serviceWorker.getRegistration().then((registration) => registration.waiting === null && registration.active !== null)`,
      ),
    'a versão nova assumir na próxima abertura',
  );
  check('versão nova assume na próxima abertura', true);
  writeFileSync(SW_FILE, swOriginal);

  // 15. Offline: sem o servidor, o app abre e renderiza do cache
  previewServer?.kill();
  await waitFor(
    async () =>
      !(await fetch(APP_URL).then(
        () => true,
        () => false,
      )),
    'o vite preview encerrar',
  );
  check('servidor encerrado', true);
  await open();
  await paste(SAMPLE_WITHOUT_IMAGE);
  checkEqual(
    'offline renderiza o Mermaid e carrega as fontes do KaTeX',
    await evaluate(`(async () => {
      await document.fonts.ready;
      const fonts = [...document.fonts].filter((font) => font.family.includes('KaTeX'));
      return {
        mermaidSvg: document.querySelectorAll('#preview .mermaid-diagram svg').length,
        katexLoaded: fonts.some((font) => font.status === 'loaded'),
        katexError: fonts.some((font) => font.status === 'error'),
      };
    })()`),
    { mermaidSvg: 1, katexLoaded: true, katexError: false },
  );

  // 16. Nada bloqueado pela CSP nem erro no console
  checkEqual('sem violações da CSP', await evaluate('window.__csp'), []);
  checkEqual('sem erros no console', browserErrors, []);
} catch (error) {
  failures.push(String(error));
  console.error(error);
} finally {
  socket.close();
  for (const child of processes) {
    child.kill();
  }
  writeFileSync(SW_FILE, swOriginal);
}

console.info(
  failures.length
    ? `\n${failures.length} falha(s). Prints em ${OUTPUT}`
    : `\nTudo certo. Prints em ${OUTPUT}`,
);
process.exitCode = failures.length ? 1 : 0;
