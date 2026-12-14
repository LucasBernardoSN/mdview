import type { MermaidConfig } from 'mermaid';
import type { Palette } from '../ui/theme';

export type MermaidTheme = Pick<MermaidConfig, 'theme' | 'themeVariables'>;

/**
 * Passos do Radix Colors usados nos diagramas, os mesmos de src/styles/radix.css. O Mermaid
 * calcula cores derivadas a partir destas e não lê variáveis CSS: por isso os valores estão aqui.
 */
const RADIX = {
  light: {
    background: '#ffffff',
    slate2: '#f9f9fb',
    slate3: '#f0f0f3',
    slate6: '#d9d9e0',
    slate7: '#cdced6',
    slate11: '#60646c',
    slate12: '#1c2024',
    blue3: '#e6f4fe',
    blue8: '#5eb1ef',
    amber3: '#fff7c2',
    amber11: '#ab6400',
  },
  dark: {
    background: '#111113',
    slate2: '#18191b',
    slate3: '#212225',
    slate6: '#363a3f',
    slate7: '#43484e',
    slate11: '#b0b4ba',
    slate12: '#edeef0',
    blue3: '#0d2847',
    blue8: '#2870bd',
    amber3: '#302008',
    amber11: '#ffca16',
  },
};

const FONT_FAMILY =
  'system-ui, -apple-system, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif';

/**
 * Tema dos diagramas na paleta e no modo dados. A paleta GitHub usa os temas prontos do Mermaid,
 * como o github.com. A MDView usa o tema `base`, o único que aceita cores próprias.
 */
export function mermaidTheme(palette: Palette, dark: boolean): MermaidTheme {
  if (palette === 'github') {
    return { theme: dark ? 'dark' : 'default', themeVariables: {} };
  }
  const color = dark ? RADIX.dark : RADIX.light;
  return {
    theme: 'base',
    themeVariables: {
      darkMode: dark,
      fontFamily: FONT_FAMILY,
      background: color.background,
      textColor: color.slate12,
      lineColor: color.slate11,
      primaryColor: color.blue3,
      primaryBorderColor: color.blue8,
      primaryTextColor: color.slate12,
      secondaryColor: color.slate3,
      secondaryBorderColor: color.slate7,
      secondaryTextColor: color.slate12,
      tertiaryColor: color.slate2,
      tertiaryBorderColor: color.slate6,
      tertiaryTextColor: color.slate12,
      noteBkgColor: color.amber3,
      noteBorderColor: color.amber11,
      noteTextColor: color.slate12,
    },
  };
}
