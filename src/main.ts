import { enhance } from './markdown/enhance';
import { renderMermaid } from './markdown/mermaid';
import { mermaidTheme } from './markdown/mermaid-theme';
import { renderMarkdown } from './markdown/render';
import { documentTitle } from './markdown/title';
import { copyFormatted } from './ui/copy';
import {
  type ColorScheme,
  currentTheme,
  isDark,
  type Palette,
  setTheme,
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
  document.title = documentTitle(text);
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

function setSource(text: string): void {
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
  const { scheme, palette } = currentTheme();
  for (const input of themeMenu.querySelectorAll<HTMLInputElement>('input')) {
    input.checked =
      input.value === (input.name === 'scheme' ? scheme : palette);
  }
}

themeMenu.addEventListener('change', (event) => {
  const input = event.target as HTMLInputElement;
  const theme = currentTheme();
  if (input.name === 'scheme') {
    theme.scheme = input.value as ColorScheme;
  } else {
    theme.palette = input.value as Palette;
  }
  setTheme(theme);
  redrawDiagrams();
});

// O Mermaid escolhe as cores na renderização: a troca de tema do sistema pede outro desenho.
darkScheme.addEventListener('change', () => {
  if (currentTheme().scheme === 'system') {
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
 * O index.html já nasce com o editor aberto. Com trecho, a abertura passa para a leitura. Sem
 * trecho, só põe o foco no editor.
 */
function start(text: string): void {
  syncThemeMenu();
  fillEditor(text);
  if (text.trim()) {
    setEditing(false);
    show(text);
    return;
  }
  document.title = documentTitle('');
  setEditing(true);
}

start('');
