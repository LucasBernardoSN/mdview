/*
 * Aplica o tema salvo antes da primeira pintura. É um script clássico e síncrono no <head>: o de
 * módulo só roda depois do HTML inteiro, e a janela abriria por um instante no tema padrão.
 *
 * A chave e os valores aceitos são os de src/ui/theme.ts.
 */
(() => {
  const root = document.documentElement;
  root.dataset.scheme = 'system';
  root.dataset.palette = 'mdview';
  try {
    const saved = JSON.parse(localStorage.getItem('mdview:theme') ?? 'null');
    if (['system', 'light', 'dark'].includes(saved?.scheme)) {
      root.dataset.scheme = saved.scheme;
    }
    if (['mdview', 'github'].includes(saved?.palette)) {
      root.dataset.palette = saved.palette;
    }
  } catch {
    // Valor corrompido ou armazenamento bloqueado: fica o tema padrão.
  }
})();
