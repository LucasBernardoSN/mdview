/// <reference types="node" />
/*
 * Teste de ponta a ponta do build no Chrome headless, via DevTools Protocol e sem dependências.
 *
 * Sobe o `vite preview`, cola o trecho de `sample.md` e confere renderização, edição, colagem,
 * cópia formatada, tema, impressão, tela estreita e violações da CSP. Os prints ficam em `test/e2e/.output/`.
 *
 * Particularidades do headless:
 * - As flags de tema escuro da linha de comando não têm efeito: o tema é emulado pelo CDP.
 * - O `.click()` sintético não conta como gesto do usuário para o `execCommand('copy')`: o clique
 *   vem do `Input.dispatchMouseEvent`.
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

const failures: string[] = [];
const processes: ChildProcess[] = [];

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

socket.addEventListener('message', ({ data }) => {
  const message: CdpMessage = JSON.parse(String(data));
  if (message.id !== undefined) {
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  }
  const params = message.params ?? {};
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
        `document.readyState === 'complete' && document.title !== ''`,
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
    checked: [...document.querySelectorAll('#theme-menu input:checked')].map((input) => input.value),
  })`);

const isEditing = () =>
  evaluate<boolean>(
    `document.getElementById('layout').classList.contains('editing')`,
  );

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
    checked: ['system', 'mdview'],
  });

  // 2. Trecho colado no modo de leitura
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
    { h2: 'Colado', table: true, toast: 'Trecho colado' },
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
    { h2: 'Do botão Colar', toast: 'Trecho colado' },
  );

  // 8. Cores da paleta MDView no escuro do sistema (Radix slate 1 e 12, blue 3)
  await paste(SAMPLE);
  checkEqual('paleta MDView no escuro', await themeColors(), {
    body: 'rgb(17, 17, 19)',
    text: 'rgb(237, 238, 240)',
    node: 'rgb(13, 40, 71)',
  });

  // 9. Impressão sai no modo claro mesmo com o sistema escuro
  await colorScheme('dark', 'print');
  checkEqual(
    'impressão em modo claro e sem barra',
    await evaluate(
      `({ body: getComputedStyle(document.body).backgroundColor, text: getComputedStyle(document.querySelector('#preview p')).color, toolbar: getComputedStyle(document.querySelector('.toolbar')).display })`,
    ),
    { body: 'rgb(255, 255, 255)', text: 'rgb(28, 32, 36)', toolbar: 'none' },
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

  // 11. Menu Tema: modo claro e paleta GitHub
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

  // 12. A escolha vale na próxima abertura
  await open();
  checkEqual('tema salvo na reabertura', await themeState(), {
    scheme: 'light',
    palette: 'github',
    checked: ['light', 'github'],
  });
  await click('#btn-theme');
  await sleep(200);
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

  // 14. Nada bloqueado pela CSP nem erro no console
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
}

console.info(
  failures.length
    ? `\n${failures.length} falha(s). Prints em ${OUTPUT}`
    : `\nTudo certo. Prints em ${OUTPUT}`,
);
process.exitCode = failures.length ? 1 : 0;
