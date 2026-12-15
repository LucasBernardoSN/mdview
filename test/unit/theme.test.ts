/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { mermaidTheme } from '../../src/markdown/mermaid-theme';
import {
  currentTheme,
  isDark,
  setTheme,
  THEME_STORAGE_KEY,
} from '../../src/ui/theme';

// O Vitest roda a partir da raiz do projeto. No jsdom, `import.meta.url` não é um caminho `file:`.
const BOOT_SCRIPT = readFileSync('public/theme-boot.js', 'utf8');

/** Roda o `public/theme-boot.js` como o navegador roda o script clássico do `<head>`. */
const bootTheme = () => new Function(BOOT_SCRIPT)();

describe('tema', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.scheme;
    delete document.documentElement.dataset.palette;
    delete document.documentElement.dataset.width;
  });

  it('usa o padrão sem atributos ou com valores desconhecidos', () => {
    const fallback = { scheme: 'system', palette: 'mdview', width: 'readable' };
    expect(currentTheme()).toEqual(fallback);
    document.documentElement.dataset.scheme = 'sepia';
    document.documentElement.dataset.palette = 'solarized';
    document.documentElement.dataset.width = 'wide';
    expect(currentTheme()).toEqual(fallback);
  });

  it('aplica nos atributos e salva no localStorage', () => {
    const theme = { scheme: 'dark', palette: 'github', width: 'full' } as const;
    setTheme(theme);
    expect(document.documentElement.dataset).toMatchObject(theme);
    expect(JSON.parse(localStorage.getItem(THEME_STORAGE_KEY) ?? '')).toEqual(
      theme,
    );
    expect(currentTheme()).toEqual(theme);
  });

  it('restaura no boot o tema salvo antes da opção de largura', () => {
    localStorage.setItem(
      THEME_STORAGE_KEY,
      JSON.stringify({ scheme: 'light', palette: 'github' }),
    );
    bootTheme();
    expect(currentTheme()).toEqual({
      scheme: 'light',
      palette: 'github',
      width: 'readable',
    });
  });

  it('restaura no boot a largura salva', () => {
    localStorage.setItem(
      THEME_STORAGE_KEY,
      JSON.stringify({ scheme: 'dark', palette: 'mdview', width: 'full' }),
    );
    bootTheme();
    expect(currentTheme().width).toBe('full');
  });

  it('resolve o modo do sistema', () => {
    expect(isDark('system', true)).toBe(true);
    expect(isDark('system', false)).toBe(false);
    expect(isDark('light', true)).toBe(false);
    expect(isDark('dark', false)).toBe(true);
  });
});

describe('tema do Mermaid', () => {
  it('usa os temas prontos na paleta GitHub', () => {
    expect(mermaidTheme('github', false).theme).toBe('default');
    expect(mermaidTheme('github', true).theme).toBe('dark');
  });

  it('usa o tema base com as cores do Radix na paleta MDView', () => {
    const light = mermaidTheme('mdview', false);
    const dark = mermaidTheme('mdview', true);
    expect(light.theme).toBe('base');
    expect(light.themeVariables).toMatchObject({
      darkMode: false,
      primaryColor: '#e6f4fe',
    });
    expect(dark.themeVariables).toMatchObject({
      darkMode: true,
      primaryColor: '#0d2847',
    });
  });
});
