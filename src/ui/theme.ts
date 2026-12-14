/**
 * Tema do app: o modo de cor e a paleta, guardados como `data-scheme` e `data-palette` no
 * `<html>`. O CSS lê os atributos (src/styles/theme.css), e o `public/theme-boot.js` os restaura
 * da escolha salva antes da primeira pintura.
 */

export const SCHEMES = ['system', 'light', 'dark'] as const;
export const PALETTES = ['mdview', 'github'] as const;

export type ColorScheme = (typeof SCHEMES)[number];
export type Palette = (typeof PALETTES)[number];
export type Theme = { scheme: ColorScheme; palette: Palette };

/** Chave do localStorage, lida também pelo `public/theme-boot.js`. */
export const THEME_STORAGE_KEY = 'mdview:theme';

export const DEFAULT_THEME: Theme = { scheme: 'system', palette: 'mdview' };

function isOneOf<T extends string>(
  values: readonly T[],
  value: unknown,
): value is T {
  return values.includes(value as T);
}

export function currentTheme(
  root: HTMLElement = document.documentElement,
): Theme {
  const { scheme, palette } = root.dataset;
  return {
    scheme: isOneOf(SCHEMES, scheme) ? scheme : DEFAULT_THEME.scheme,
    palette: isOneOf(PALETTES, palette) ? palette : DEFAULT_THEME.palette,
  };
}

/**
 * Aplica o tema e o guarda para a próxima abertura. Sem acesso ao armazenamento, o tema vale só
 * até fechar a janela.
 */
export function setTheme(
  theme: Theme,
  root: HTMLElement = document.documentElement,
): void {
  root.dataset.scheme = theme.scheme;
  root.dataset.palette = theme.palette;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
  } catch {
    // Armazenamento bloqueado: o tema continua aplicado nesta janela.
  }
}

/** Diz se o modo efetivo é o escuro, resolvendo `system` pela preferência do sistema. */
export function isDark(scheme: ColorScheme, systemDark: boolean): boolean {
  return scheme === 'dark' || (scheme === 'system' && systemDark);
}

/**
 * Atualiza a `meta[name="theme-color"]` com o fundo do `body`, que acompanha o modo e a paleta.
 * O `body` não tem transição de fundo, então o valor calculado já é o final. A cor sai do
 * `theme.css`, sem valor duplicado aqui.
 */
export function syncThemeColor(): void {
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', getComputedStyle(document.body).backgroundColor);
}
