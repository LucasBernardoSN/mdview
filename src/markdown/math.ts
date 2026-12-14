import type {
  MarkedExtension,
  RendererExtension,
  TokenizerExtension,
} from 'marked';
import { escapeHtml } from './html';

/*
 * Fórmulas em TeX: $$…$$ e \[…\] em destaque, $…$ e \(…\) em linha.
 *
 * As fórmulas saem do marked como marcadores vazios com o TeX em `data-tex`. O KaTeX os preenche
 * depois da sanitização (ver `enhance.ts`), para o DOMPurify não remover o MathML que ele gera.
 *
 * O $ em linha segue a regra do Pandoc: sem espaço logo após a abertura nem antes do fechamento,
 * e sem dígito logo após o fechamento. Assim, "custa $5 e $10" continua sendo texto.
 */

type MathExtension = TokenizerExtension & RendererExtension;

const BLOCK_START = /^ {0,3}(?:\$\$|\\\[)/m;
const BLOCK_MATH =
  /^ {0,3}(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\])[ \t]*(?:\n+|$)/;

// O \$ escapado não abre fórmula: o marked o converte em $ literal.
const INLINE_START = /(?<!\\)\$|\\[([]/;
const INLINE_MATH: readonly { pattern: RegExp; display: boolean }[] = [
  { pattern: /^\$\$(?!\$)([\s\S]+?)\$\$/, display: true },
  { pattern: /^\\\[([\s\S]+?)\\\]/, display: true },
  { pattern: /^\\\(([\s\S]+?)\\\)/, display: false },
  {
    pattern: /^\$(?![\s$])((?:\\[\s\S]|[^\\$\n])+?)(?<!\s)\$(?!\d)/,
    display: false,
  },
];

/**
 * Marcador que o KaTeX preenche depois da sanitização.
 */
export function mathPlaceholder(
  tex: string,
  display: boolean,
  block = false,
): string {
  const tag = block ? 'div' : 'span';
  const className = display ? 'math-display' : 'math-inline';
  return `<${tag} class="${className}" data-tex="${escapeHtml(tex)}"></${tag}>`;
}

function indexOrUndefined(index: number): number | undefined {
  return index < 0 ? undefined : index;
}

const mathBlock: MathExtension = {
  name: 'mathBlock',
  level: 'block',
  start: (src) => indexOrUndefined(src.search(BLOCK_START)),
  tokenizer(src) {
    const match = BLOCK_MATH.exec(src);
    if (!match) {
      return undefined;
    }
    const tex = (match[1] ?? match[2] ?? '').trim();
    return { type: 'mathBlock', raw: match[0], text: tex };
  },
  renderer: (token) => `${mathPlaceholder(token.text, true, true)}\n`,
};

const mathInline: MathExtension = {
  name: 'mathInline',
  level: 'inline',
  start: (src) => indexOrUndefined(src.search(INLINE_START)),
  tokenizer(src) {
    for (const { pattern, display } of INLINE_MATH) {
      const match = pattern.exec(src);
      if (match) {
        return {
          type: 'mathInline',
          raw: match[0],
          text: (match[1] ?? '').trim(),
          display,
        };
      }
    }
    return undefined;
  },
  renderer: (token) => mathPlaceholder(token.text, Boolean(token.display)),
};

export const mathExtension: MarkedExtension = {
  extensions: [mathBlock, mathInline],
};
