import { beforeEach, describe, expect, it } from 'vitest';
import { mermaidTheme } from '../../src/markdown/mermaid-theme';
import {
  currentTheme,
  isDark,
  setTheme,
  THEME_STORAGE_KEY,
} from '../../src/ui/theme';

describe('tema', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.scheme;
    delete document.documentElement.dataset.palette;
  });

  it('usa o padrão sem atributos ou com valores desconhecidos', () => {
    expect(currentTheme()).toEqual({ scheme: 'system', palette: 'mdview' });
    document.documentElement.dataset.scheme = 'sepia';
    document.documentElement.dataset.palette = 'solarized';
    expect(currentTheme()).toEqual({ scheme: 'system', palette: 'mdview' });
  });

  it('aplica nos atributos e salva no localStorage', () => {
    setTheme({ scheme: 'dark', palette: 'github' });
    expect(document.documentElement.dataset).toMatchObject({
      scheme: 'dark',
      palette: 'github',
    });
    expect(JSON.parse(localStorage.getItem(THEME_STORAGE_KEY) ?? '')).toEqual({
      scheme: 'dark',
      palette: 'github',
    });
    expect(currentTheme()).toEqual({ scheme: 'dark', palette: 'github' });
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
