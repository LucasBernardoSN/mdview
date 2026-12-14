import hljs from 'highlight.js/lib/common';
import delphi from 'highlight.js/lib/languages/delphi';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import nginx from 'highlight.js/lib/languages/nginx';
import powershell from 'highlight.js/lib/languages/powershell';
import katex from 'katex';

// Linguagens fora do conjunto comum do highlight.js.
hljs.registerLanguage('delphi', delphi);
hljs.registerLanguage('dockerfile', dockerfile);
hljs.registerLanguage('nginx', nginx);
hljs.registerLanguage('powershell', powershell);

const LANGUAGE_CLASS_PREFIX = 'language-';

/**
 * Completa o HTML vindo de `renderMarkdown`: fórmulas, listas de tarefas, destaque de código e
 * links. O Mermaid fica de fora porque é assíncrono e carregado sob demanda.
 */
export function enhance(root: ParentNode): void {
  renderMath(root);
  markTaskLists(root);
  highlightCode(root);
  openLinksOutside(root);
}

function renderMath(root: ParentNode): void {
  for (const element of root.querySelectorAll<HTMLElement>('[data-tex]')) {
    const tex = element.dataset.tex ?? '';
    const displayMode = !element.classList.contains('math-inline');
    try {
      katex.render(tex, element, {
        displayMode,
        throwOnError: false,
        strict: 'ignore',
      });
    } catch (error) {
      element.textContent = tex;
      element.classList.add('math-error');
      element.title = error instanceof Error ? error.message : String(error);
    }
  }
}

/**
 * O marked não marca as listas de tarefas. As classes são as que o github-markdown-css usa para
 * tirar o marcador do item e alinhar o checkbox.
 */
function markTaskLists(root: ParentNode): void {
  const checkboxes = root.querySelectorAll(
    'li > input[type="checkbox"]:first-child, li > p:first-child > input[type="checkbox"]:first-child',
  );
  for (const checkbox of checkboxes) {
    const item = checkbox.closest('li');
    item?.classList.add('task-list-item');
    item?.parentElement?.classList.add('contains-task-list');
  }
}

/**
 * Destaca só blocos com linguagem declarada e conhecida, como o GitHub. A detecção automática
 * erra com frequência em trechos curtos.
 */
function highlightCode(root: ParentNode): void {
  for (const code of root.querySelectorAll<HTMLElement>('pre > code')) {
    const languageClass = [...code.classList].find((name) =>
      name.startsWith(LANGUAGE_CLASS_PREFIX),
    );
    const language = languageClass?.slice(LANGUAGE_CLASS_PREFIX.length);
    if (language && hljs.getLanguage(language)) {
      hljs.highlightElement(code);
    }
  }
}

/**
 * Na janela do app, seguir um link no mesmo lugar substituiria o visualizador.
 */
function openLinksOutside(root: ParentNode): void {
  for (const link of root.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    if (link.getAttribute('href')?.startsWith('#')) {
      continue;
    }
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
}
