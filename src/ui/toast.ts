const VISIBLE_MS = 1800;

/**
 * Aviso breve no rodapé, anunciado por leitores de tela pelo `role="status"` do elemento.
 */
export function createToast(element: HTMLElement): (message: string) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (message) => {
    element.textContent = message;
    element.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(() => element.classList.remove('show'), VISIBLE_MS);
  };
}
