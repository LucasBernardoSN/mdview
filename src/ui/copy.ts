/**
 * Copia o conteúdo renderizado com formatação, para colar em e-mail ou documento.
 *
 * O copy nativo da seleção leva os estilos calculados, que o Gmail e o Docs aproveitam. A Clipboard
 * API é a alternativa quando o navegador recusa o copy nativo, com HTML sem estilos.
 */
export async function copyFormatted(content: HTMLElement): Promise<boolean> {
  if (copySelection(content)) {
    return true;
  }
  if (!navigator.clipboard?.write) {
    return false;
  }
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([content.innerHTML], { type: 'text/html' }),
        // biome-ignore lint/performance/useDomNodeTextContent: o innerText mantém as quebras entre blocos no texto puro
        'text/plain': new Blob([content.innerText], { type: 'text/plain' }),
      }),
    ]);
    return true;
  } catch {
    return false;
  }
}

function copySelection(content: HTMLElement): boolean {
  const selection = getSelection();
  if (!selection) {
    return false;
  }
  const range = document.createRange();
  range.selectNodeContents(content);
  selection.removeAllRanges();
  selection.addRange(range);
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    selection.removeAllRanges();
  }
}
