import { describe, expect, it } from 'vitest';
import { documentTitle } from '../../src/markdown/title';

describe('documentTitle', () => {
  it('usa o primeiro cabeçalho', () => {
    expect(documentTitle('Intro\n\n## Plano **novo** ##\n\n# Outro')).toBe(
      'Plano novo — MDView',
    );
  });

  it('usa a primeira linha com texto quando não há cabeçalho', () => {
    expect(documentTitle('\n\n  > Resumo da `análise`\nresto')).toBe(
      'Resumo da análise — MDView',
    );
  });

  it('usa o nome do arquivo quando não há cabeçalho', () => {
    expect(documentTitle('Primeira linha', 'notas_v2')).toBe(
      'notas_v2 — MDView',
    );
    expect(documentTitle('', 'notas_v2')).toBe('notas_v2 — MDView');
  });

  it('prefere o cabeçalho ao nome do arquivo', () => {
    expect(documentTitle('# Plano', 'notas')).toBe('Plano — MDView');
  });

  it('limita o tamanho', () => {
    expect(documentTitle(`# ${'a'.repeat(100)}`)).toBe(
      `${'a'.repeat(60)} — MDView`,
    );
  });

  it('volta ao nome do app sem texto', () => {
    expect(documentTitle('   \n')).toBe('MDView');
  });
});
