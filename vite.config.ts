import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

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
  plugins: [
    VitePWA({
      /*
       * 'prompt' sem interface de atualização: o service worker novo baixa e fica em espera até
       * nenhuma janela do app estar aberta, e assume na próxima abertura. Forçar a troca (com
       * skipWaiting ou clientsClaim) deixaria a janela aberta com JavaScript antigo pedindo
       * chunks do Mermaid que a versão nova já apagou do cache.
       */
      registerType: 'prompt',
      // Gera um registerSW.js externo, compatível com a CSP (`script-src 'self'`).
      injectRegister: 'script',
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'MDView',
        short_name: 'MDView',
        description:
          'Visualizador de markdown para trechos colados, instalável como app web.',
        lang: 'pt-BR',
        id: './',
        start_url: './',
        scope: './',
        display: 'standalone',
        // Slate 1 do Radix, o fundo escuro da paleta MDView. O manifesto não varia com o modo.
        theme_color: '#111113',
        background_color: '#111113',
        // Cada abertura do app instalado ganha uma janela nova, que lê a área de transferência.
        launch_handler: { client_mode: 'navigate-new' },
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Todo arquivo carregado em tempo de execução precisa casar com este padrão, senão falha offline.
        globPatterns: ['**/*.{js,css,html,woff2,svg,png}'],
        // As .woff2 bastam nos navegadores com suporte a PWA: .ttf e .woff só pesariam no cache.
        globIgnores: ['**/*.ttf', '**/*.woff'],
        // O limite padrão de 2 MiB por arquivo fica: o elk do Mermaid tem 1,5 MB e o build deve
        // falhar se algum arquivo passar disso.
      },
    }),
  ],
});
