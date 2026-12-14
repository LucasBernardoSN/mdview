import { defineConfig } from 'vite';

export default defineConfig({
  // Caminhos relativos: o mesmo build serve num subcaminho do GitHub Pages e no preview local.
  base: './',
  build: {
    /*
     * Acima de 500 kB ficam a entrada, com KaTeX e highlight.js, e os arquivos do Mermaid, que só
     * baixam quando o trecho tem diagrama. O app roda do cache local, então o tamanho pesa só na
     * instalação e nas atualizações.
     */
    chunkSizeWarningLimit: 1600,
  },
});
