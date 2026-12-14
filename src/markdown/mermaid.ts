import type { Mermaid } from 'mermaid';
import type { MermaidTheme } from './mermaid-theme';

type RenderOptions = {
  theme: MermaidTheme;
  /** Diz se a renderização ainda vale: o texto pode ter mudado enquanto o Mermaid trabalhava. */
  isCurrent: () => boolean;
  /** Prefixo único dos ids temporários que o Mermaid cria no documento. */
  idPrefix: string;
};

let loading: Promise<Mermaid> | undefined;

/**
 * O Mermaid é a maior dependência do app: o import dinâmico o separa num arquivo próprio, baixado
 * só quando um trecho tem diagrama.
 */
function loadMermaid(): Promise<Mermaid> {
  loading ??= import('mermaid')
    .then((module) => module.default)
    .catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
  return loading;
}

/** Blocos ainda não desenhados (`pre.mermaid`) e diagramas prontos, redesenhados na troca de tema. */
const BLOCKS = 'pre.mermaid, .mermaid-diagram';

/**
 * Desenha os blocos `pre.mermaid` gerados por `renderMarkdown` e redesenha os diagramas prontos,
 * que guardam o código em `data-source`. Um diagrama inválido vira uma caixa de erro com o código
 * original.
 */
export async function renderMermaid(
  root: ParentNode,
  options: RenderOptions,
): Promise<void> {
  const blocks = [...root.querySelectorAll<HTMLElement>(BLOCKS)];
  if (blocks.length === 0) {
    return;
  }

  let mermaid: Mermaid;
  try {
    mermaid = await loadMermaid();
  } catch (error) {
    for (const block of blocks) {
      showError(block, error);
    }
    return;
  }
  if (!options.isCurrent()) {
    return;
  }

  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    ...options.theme,
  });

  // Em sequência: cada render usa um contêiner temporário no documento.
  for (const [index, block] of blocks.entries()) {
    const id = `${options.idPrefix}-${index}`;
    const code = sourceOf(block);
    try {
      const { svg } = await mermaid.render(id, code);
      if (!options.isCurrent()) {
        return;
      }
      if (block.classList.contains('mermaid-diagram')) {
        block.innerHTML = svg;
        continue;
      }
      const diagram = document.createElement('div');
      diagram.className = 'mermaid-diagram';
      diagram.dataset.source = code;
      diagram.innerHTML = svg;
      block.replaceWith(diagram);
    } catch (error) {
      // Em caso de erro, o Mermaid pode deixar o contêiner temporário no <body>.
      document.getElementById(`d${id}`)?.remove();
      document.getElementById(id)?.remove();
      if (!options.isCurrent()) {
        return;
      }
      showError(block, error);
    }
  }
}

function sourceOf(block: HTMLElement): string {
  return block.dataset.source ?? block.textContent ?? '';
}

function showError(block: HTMLElement, error: unknown): void {
  const box = document.createElement('div');
  box.className = 'mermaid-error';
  const message = document.createElement('p');
  const detail = (error instanceof Error ? error.message : String(error)).split(
    '\n',
  )[0];
  message.textContent = `Diagrama Mermaid inválido: ${detail}`;
  const code = document.createElement('pre');
  code.textContent = sourceOf(block);
  box.append(message, code);
  block.replaceWith(box);
}
