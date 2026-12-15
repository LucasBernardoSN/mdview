import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Entradas `url(...) format(...)` de .woff e .ttf numa lista `src:` de @font-face, já minificada.
const LEGACY_FONT_SRC =
  /,url\([^)]*\.(?:woff|ttf)\)\s*format\("(?:woff|truetype)"\)/g;
const LEGACY_FONT_FILE = /\.(?:woff|ttf)$/;
const LEGACY_FONT_REF = /\.(?:woff|ttf)\)/;

/**
 * Publica só as fontes .woff2 do KaTeX. Os navegadores com suporte a PWA leem woff2, então as
 * versões .woff e .ttf nunca seriam baixadas. O plugin tira essas entradas das @font-face do CSS
 * gerado, apaga os arquivos do bundle e faz o build falhar se alguma referência sobrar. O CSS
 * oficial do KaTeX continua intacto em `node_modules`.
 */
function katexWoff2Only(): Plugin {
  return {
    name: 'mdview:katex-woff2-only',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type === 'asset' && file.fileName.endsWith('.css')) {
          file.source = String(file.source).replace(LEGACY_FONT_SRC, '');
          if (LEGACY_FONT_REF.test(file.source)) {
            this.error(
              `${file.fileName} ainda referencia uma fonte .woff ou .ttf.`,
            );
          }
        }
      }
      for (const fileName of Object.keys(bundle)) {
        if (LEGACY_FONT_FILE.test(fileName)) {
          delete bundle[fileName];
        }
      }
    },
  };
}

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
    katexWoff2Only(),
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
          'Visualizador de markdown que roda no navegador e pode ser instalado como aplicativo.',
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
        // "Abrir com" do sistema no Chrome e no Edge do desktop. O parâmetro da URL avisa o main.ts
        // que um arquivo vem pela launchQueue (LAUNCH_PARAM em src/ui/file.ts). Offline, o fallback
        // de navegação do Workbox serve o index.html para essa URL.
        file_handlers: [
          {
            action: './?arquivo',
            accept: { 'text/markdown': ['.md', '.markdown'] },
          },
        ],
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
        // O limite padrão de 2 MiB por arquivo fica: o elk do Mermaid tem 1,5 MB e o build deve
        // falhar se algum arquivo passar disso.
      },
    }),
  ],
});
