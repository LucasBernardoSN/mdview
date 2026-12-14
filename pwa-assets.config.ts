import {
  defineConfig,
  minimal2023Preset,
} from '@vite-pwa/assets-generator/config';

/*
 * Ícones da PWA gerados a partir de `public/favicon.svg` com `pnpm icons`. Os PNGs ficam
 * versionados em `public/`. O fundo azul (blue 9 do Radix) preenche os ícones maskable e da Apple,
 * que não admitem transparência. A cerquilha já cabe na zona segura, por isso sem margem extra.
 */
export default defineConfig({
  preset: {
    ...minimal2023Preset,
    transparent: {
      sizes: [64, 192, 512],
      favicons: [],
    },
    maskable: {
      sizes: [512],
      padding: 0,
      resizeOptions: { background: '#0090ff' },
    },
    apple: {
      sizes: [180],
      padding: 0,
      resizeOptions: { background: '#0090ff' },
    },
  },
  images: ['public/favicon.svg'],
});
