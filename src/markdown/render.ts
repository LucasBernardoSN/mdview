import DOMPurify from 'dompurify';
import { Marked } from 'marked';
import { escapeHtml } from './html';
import { mathExtension } from './math';

const marked = new Marked({ gfm: true }, mathExtension, {
  renderer: {
    // Blocos ```mermaid viram marcadores que o Mermaid desenha depois da sanitização.
    code(token) {
      if (token.lang?.trim().toLowerCase() === 'mermaid') {
        return `<pre class="mermaid">${escapeHtml(token.text)}</pre>\n`;
      }
      return false;
    },
  },
});

/**
 * Converte markdown em HTML sanitizado. Fórmulas e diagramas saem como marcadores, preenchidos
 * por `enhance` e `renderMermaid` depois que o HTML entra no DOM.
 */
export function renderMarkdown(text: string): string {
  return DOMPurify.sanitize(marked.parse(text, { async: false }));
}
