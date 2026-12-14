import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../../src/markdown/render';

function parse(markdown: string): HTMLElement {
  const container = document.createElement('div');
  container.innerHTML = renderMarkdown(markdown);
  return container;
}

function texOf(markdown: string, selector: string): (string | undefined)[] {
  return [...parse(markdown).querySelectorAll<HTMLElement>(selector)].map(
    (el) => el.dataset.tex,
  );
}

describe('fórmulas', () => {
  it('reconhece os delimitadores em linha $…$ e \\(…\\)', () => {
    expect(
      texOf('Energia $E = mc^2$ e \\(a^2 + b^2\\).', '.math-inline'),
    ).toEqual(['E = mc^2', 'a^2 + b^2']);
  });

  it('reconhece os blocos $$…$$ e \\[…\\]', () => {
    const markdown = '$$\n\\int_0^1 x\\,dx\n$$\n\n\\[\n\\sum_i i\n\\]\n';
    expect(texOf(markdown, 'div.math-display')).toEqual([
      '\\int_0^1 x\\,dx',
      '\\sum_i i',
    ]);
  });

  it('trata $$…$$ dentro de um parágrafo como fórmula em destaque', () => {
    expect(texOf('Veja $$x^2$$ aqui.', 'span.math-display')).toEqual(['x^2']);
  });

  it('não confunde valores em dinheiro com fórmula', () => {
    const container = parse('Custa $5 e $10 no total.');
    expect(container.querySelector('[data-tex]')).toBeNull();
    expect(container.textContent).toContain('Custa $5 e $10 no total.');
  });

  it('mantém o \\$ escapado como cifrão literal', () => {
    const container = parse('Preço \\$3 e $x$.');
    expect(container.textContent).toContain('Preço $3');
    expect(texOf('Preço \\$3 e $x$.', '.math-inline')).toEqual(['x']);
  });

  it('não interpreta fórmula dentro de código', () => {
    const container = parse('Use `$x$` assim.\n\n```\n$$y$$\n```\n');
    expect(container.querySelector('[data-tex]')).toBeNull();
    expect(container.querySelector('code')?.textContent).toBe('$x$');
  });

  it('escapa o TeX no atributo', () => {
    expect(texOf('$a<b$', '.math-inline')).toEqual(['a<b']);
  });
});

describe('diagramas', () => {
  it('transforma ```mermaid em marcador com o código escapado', () => {
    const container = parse(
      '```mermaid\nflowchart LR\n  A --> B<script>\n```\n',
    );
    const block = container.querySelector('pre.mermaid');
    expect(block?.textContent).toBe('flowchart LR\n  A --> B<script>');
    expect(container.querySelector('script')).toBeNull();
  });

  it('mantém outros blocos de código como estão', () => {
    const container = parse('```ts\nconst x = 1;\n```\n');
    expect(container.querySelector('pre > code.language-ts')?.textContent).toBe(
      'const x = 1;\n',
    );
  });
});

describe('sanitização', () => {
  it('remove scripts, handlers e links javascript:', () => {
    const container = parse(
      '<img src=x onerror="alert(1)"><script>alert(2)</script>\n\n[x](javascript:alert(3))',
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')?.hasAttribute('onerror')).toBe(false);
    expect(container.querySelector('a')?.getAttribute('href')).toBeNull();
  });
});

describe('GFM', () => {
  it('renderiza tabela e lista de tarefas', () => {
    const container = parse(
      '| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] feito\n- [ ] falta\n',
    );
    expect(container.querySelectorAll('td')).toHaveLength(2);
    const boxes = container.querySelectorAll<HTMLInputElement>(
      'li > input[type="checkbox"]',
    );
    expect([...boxes].map((box) => box.checked)).toEqual([true, false]);
  });
});
