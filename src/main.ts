import { enhance } from './markdown/enhance';
import { renderMermaid } from './markdown/mermaid';
import { mermaidTheme } from './markdown/mermaid-theme';
import { renderMarkdown } from './markdown/render';
import { documentTitle } from './markdown/title';
import { copyFormatted } from './ui/copy';
import {
  carriesFiles,
  fileTitle,
  isMarkdownFile,
  launchedFile,
  MARKDOWN_EXTENSIONS,
} from './ui/file';
import { setupInstall } from './ui/install';
import {
  type ColorScheme,
  type ContentWidth,
  currentTheme,
  isDark,
  type Palette,
  setTheme,
  syncThemeColor,
} from './ui/theme';
import { createToast } from './ui/toast';

const INPUT_DEBOUNCE_MS = 150;

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Elemento #${id} ausente no index.html`);
  }
  return element as T;
}

const layout = byId('layout');
const source = byId<HTMLTextAreaElement>('source');
const preview = byId('preview');
const previewScroll = byId('preview-scroll');
const editButton = byId<HTMLButtonElement>('btn-edit');
const pasteButton = byId<HTMLButtonElement>('btn-paste');
const openButton = byId<HTMLButtonElement>('btn-open');
const fileInput = byId<HTMLInputElement>('file-input');
const copyButton = byId<HTMLButtonElement>('btn-copy');
const printButton = byId<HTMLButtonElement>('btn-print');
const themeMenu = byId('theme-menu');
const toast = createToast(byId('toast'));
const darkScheme = matchMedia('(prefers-color-scheme: dark)');

// ---------------------------------------------------------------------------
// Renderização
// ---------------------------------------------------------------------------

let renderSeq = 0;
/** Durante a impressão os diagramas saem no modo claro, como o resto do conteúdo. */
let printing = false;
/** Nome do arquivo aberto, sem a extensão, para o título. Colar um trecho o descarta. */
let fileName: string | undefined;

/**
 * Desenha os diagramas no tema atual. Cada chamada invalida a anterior: o texto ou o tema podem
 * mudar enquanto o Mermaid trabalha.
 */
function drawDiagrams(): Promise<void> {
  renderSeq += 1;
  const seq = renderSeq;
  const { scheme, palette } = currentTheme();
  const dark = !printing && isDark(scheme, darkScheme.matches);
  return renderMermaid(preview, {
    theme: mermaidTheme(palette, dark),
    isCurrent: () => seq === renderSeq,
    idPrefix: `mdview-mermaid-${seq}`,
  });
}

async function render(text: string): Promise<void> {
  preview.innerHTML = renderMarkdown(text);
  enhance(preview);
  document.title = documentTitle(text, fileName);
  await drawDiagrams();
}

function redrawDiagrams(): void {
  drawDiagrams().catch((error: unknown) =>
    console.error('Falha ao redesenhar os diagramas', error),
  );
}

function show(text: string): void {
  render(text).catch((error: unknown) =>
    console.error('Falha ao renderizar o trecho', error),
  );
}

// ---------------------------------------------------------------------------
// Estado do editor
// ---------------------------------------------------------------------------

/**
 * Atribuir `value` põe o cursor no fim: o editor deve abrir no início do trecho.
 */
function fillEditor(text: string): void {
  source.value = text;
  source.setSelectionRange(0, 0);
  source.scrollTop = 0;
}

function setSource(text: string, name?: string): void {
  fileName = name;
  fillEditor(text);
  previewScroll.scrollTop = 0;
  show(text);
}

function isEditing(): boolean {
  return layout.classList.contains('editing');
}

function setEditing(on: boolean): void {
  layout.classList.toggle('editing', on);
  editButton.setAttribute('aria-pressed', String(on));
  if (on) {
    source.focus({ preventScroll: true });
  }
}

/**
 * A impressão sai sempre clara (theme.css). Os diagramas já desenhados no escuro são redesenhados
 * no claro antes, e voltam ao tema da janela quando a caixa de impressão fecha.
 */
async function printDocument(): Promise<void> {
  const { scheme } = currentTheme();
  printing = isDark(scheme, darkScheme.matches);
  if (printing) {
    await drawDiagrams();
  }
  window.print();
  if (printing) {
    printing = false;
    redrawDiagrams();
  }
}

function startPrint(): void {
  printDocument().catch((error: unknown) =>
    console.error('Falha ao preparar a impressão', error),
  );
}

// ---------------------------------------------------------------------------
// Tema
// ---------------------------------------------------------------------------

function syncThemeMenu(): void {
  const theme = currentTheme();
  for (const input of themeMenu.querySelectorAll<HTMLInputElement>('input')) {
    input.checked = input.value === theme[input.name as keyof typeof theme];
  }
}

themeMenu.addEventListener('change', (event) => {
  const input = event.target as HTMLInputElement;
  const theme = currentTheme();
  if (input.name === 'width') {
    // A largura não muda cor nenhuma: os diagramas ficam como estão.
    setTheme({ ...theme, width: input.value as ContentWidth });
    return;
  }
  if (input.name === 'scheme') {
    theme.scheme = input.value as ColorScheme;
  } else {
    theme.palette = input.value as Palette;
  }
  setTheme(theme);
  syncThemeColor();
  redrawDiagrams();
});

// O Mermaid escolhe as cores na renderização: a troca de tema do sistema pede outro desenho.
darkScheme.addEventListener('change', () => {
  if (currentTheme().scheme === 'system') {
    syncThemeColor();
    redrawDiagrams();
  }
});

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

let inputTimer: ReturnType<typeof setTimeout> | undefined;
source.addEventListener('input', () => {
  clearTimeout(inputTimer);
  inputTimer = setTimeout(() => show(source.value), INPUT_DEBOUNCE_MS);
});

editButton.addEventListener('click', () => setEditing(!isEditing()));
printButton.addEventListener('click', startPrint);
copyButton.addEventListener('click', async () => {
  const copied = await copyFormatted(preview);
  toast(copied ? 'Copiado com formatação' : 'Não foi possível copiar');
});

// O Chrome pede permissão para ler a área de transferência no primeiro uso.
pasteButton.addEventListener('click', async () => {
  let text: string;
  try {
    text = await navigator.clipboard.readText();
  } catch {
    toast('Sem permissão para ler a área de transferência. Use Ctrl+V.');
    return;
  }
  if (!text.trim()) {
    toast('A área de transferência não tem texto');
    return;
  }
  setSource(text);
  toast('Trecho colado');
});

fileInput.accept = MARKDOWN_EXTENSIONS.join(',');

/** Troca o trecho pelo conteúdo do arquivo, lido no navegador. */
async function openFile(file: File): Promise<void> {
  if (!isMarkdownFile(file.name)) {
    toast('Abra um arquivo .md ou .markdown');
    return;
  }
  let text: string;
  try {
    text = await file.text();
  } catch {
    toast('Não foi possível ler o arquivo');
    return;
  }
  setSource(text, fileTitle(file.name));
  toast(`${file.name} aberto`);
}

function startOpen(file: File): void {
  openFile(file).catch((error: unknown) =>
    console.error('Falha ao abrir o arquivo', error),
  );
}

openButton.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const [file] = fileInput.files ?? [];
  // Sem limpar, escolher o mesmo arquivo de novo não dispara `change`.
  fileInput.value = '';
  if (file) {
    startOpen(file);
  }
});

// Sem o `preventDefault`, soltar um arquivo na janela faz o navegador sair do app para exibi-lo.
document.addEventListener('dragover', (event) => {
  if (carriesFiles(event) && event.dataTransfer) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }
});
document.addEventListener('drop', (event) => {
  if (!carriesFiles(event)) {
    return;
  }
  event.preventDefault();
  const [file] = event.dataTransfer?.files ?? [];
  if (file) {
    startOpen(file);
  }
});

// Fora do editor, Ctrl+V troca o trecho exibido pelo conteúdo colado.
document.addEventListener('paste', (event) => {
  if (event.target === source) {
    return;
  }
  const text = event.clipboardData?.getData('text/plain');
  if (!text) {
    return;
  }
  event.preventDefault();
  setSource(text);
  toast('Trecho colado');
});

document.addEventListener('keydown', (event) => {
  const typing = event.target === source;
  if (typing && event.key === 'Escape') {
    setEditing(false);
    return;
  }
  const key = event.key.toLowerCase();
  const command = event.ctrlKey || event.metaKey;
  // O Ctrl+P passa pelo mesmo caminho do botão PDF, que acerta o tema dos diagramas.
  if (command && !event.altKey && !event.shiftKey && key === 'p') {
    event.preventDefault();
    startPrint();
    return;
  }
  if (command && !event.altKey && !event.shiftKey && key === 'o') {
    event.preventDefault();
    fileInput.click();
    return;
  }
  // Nos campos do menu de tema a tecla E não alterna o editor.
  const inField = typing || event.target instanceof HTMLInputElement;
  const plainKey = !(command || event.altKey);
  if (!inField && plainKey && key === 'e') {
    event.preventDefault();
    setEditing(!isEditing());
  }
});

// ---------------------------------------------------------------------------
// Abertura
// ---------------------------------------------------------------------------

/**
 * Lê a área de transferência na abertura, quando o navegador permite sem perguntar. No Firefox e no
 * Safari a consulta de permissão falha e o resultado é vazio. Com a permissão ainda não decidida,
 * só o app instalado (standalone) tenta ler, e o Chrome pergunta nesse momento. Na aba do
 * navegador a leitura exige a permissão já concedida, por exemplo pelo botão Colar.
 */
async function clipboardOnOpen(): Promise<string> {
  try {
    const { state } = await navigator.permissions.query({
      name: 'clipboard-read' as PermissionName,
    });
    if (state === 'denied') {
      return '';
    }
    if (
      state === 'prompt' &&
      !matchMedia('(display-mode: standalone)').matches
    ) {
      return '';
    }
    return await navigator.clipboard.readText();
  } catch {
    return '';
  }
}

/**
 * Texto da abertura: o arquivo recebido do "Abrir com" do sistema ou, sem arquivo, a área de
 * transferência. Aberto por um arquivo, o app nem lê a área de transferência.
 */
async function textOnOpen(): Promise<{ text: string; name?: string }> {
  const launch = launchedFile();
  if (!launch) {
    return { text: await clipboardOnOpen() };
  }
  const file = await launch;
  if (!file) {
    toast('O arquivo não chegou ao MDView');
    return { text: '' };
  }
  const name = fileTitle(file.name);
  try {
    return { text: await file.text(), name };
  } catch {
    toast('Não foi possível ler o arquivo');
    return { text: '', name };
  }
}

/**
 * O index.html nasce com o editor aberto e escondido (`starting`). A abertura lê o arquivo recebido
 * do sistema ou a área de transferência: com trecho, passa para a leitura, sem trecho, fica no
 * editor com foco. A classe `starting` sai em todos os caminhos. Se o usuário digitar no editor
 * enquanto a leitura está pendente, o texto lido é descartado.
 */
async function start(): Promise<void> {
  syncThemeMenu();
  syncThemeColor();
  try {
    const { text, name } = await textOnOpen();
    if (!source.value) {
      fileName = name;
    }
    if (text.trim() && !source.value) {
      fillEditor(text);
      setEditing(false);
      show(text);
      return;
    }
    if (!source.value) {
      document.title = documentTitle('', fileName);
    }
    // Um elemento com `visibility: hidden` não recebe foco: a classe sai antes.
    layout.classList.remove('starting');
    setEditing(true);
  } finally {
    layout.classList.remove('starting');
  }
}

setupInstall({
  banner: byId('install-banner'),
  accept: byId<HTMLButtonElement>('install-accept'),
  dismiss: byId<HTMLButtonElement>('install-dismiss'),
  button: byId<HTMLButtonElement>('btn-install'),
  hint: byId('install-hint'),
});

start().catch((error: unknown) =>
  console.error('Falha ao abrir o aplicativo', error),
);
