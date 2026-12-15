import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fileTitle,
  isMarkdownFile,
  LAUNCH_PARAM,
  launchedFile,
} from '../../src/ui/file';

describe('isMarkdownFile', () => {
  it('aceita .md e .markdown em qualquer caixa', () => {
    expect(isMarkdownFile('notas.md')).toBe(true);
    expect(isMarkdownFile('LEIA.MD')).toBe(true);
    expect(isMarkdownFile('plano.v2.markdown')).toBe(true);
  });

  it('recusa outras extensões', () => {
    expect(isMarkdownFile('notas.txt')).toBe(false);
    expect(isMarkdownFile('notas.mdx')).toBe(false);
    expect(isMarkdownFile('md')).toBe(false);
  });
});

describe('fileTitle', () => {
  it('tira só a extensão markdown', () => {
    expect(fileTitle('plano.v2.markdown')).toBe('plano.v2');
    expect(fileTitle('LEIA.MD')).toBe('LEIA');
  });
});

describe('launchedFile', () => {
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(window, 'launchQueue');
    history.replaceState(null, '', '/');
  });

  const fakeQueue = () => {
    const queue: { consumer?: (params: { files: unknown[] }) => void } = {};
    Object.assign(window, {
      launchQueue: {
        setConsumer: (consumer: typeof queue.consumer) => {
          queue.consumer = consumer;
        },
      },
    });
    return queue;
  };

  it('não espera nada sem o parâmetro de abertura', () => {
    fakeQueue();
    expect(launchedFile()).toBeUndefined();
  });

  it('não espera nada sem a launchQueue', () => {
    history.replaceState(null, '', `/?${LAUNCH_PARAM}`);
    expect(launchedFile()).toBeUndefined();
  });

  it('entrega o arquivo da launchQueue e limpa a URL', async () => {
    history.replaceState(null, '', `/?${LAUNCH_PARAM}&x=1`);
    const queue = fakeQueue();
    const launch = launchedFile();
    expect(location.search).toBe('?x=1');
    const file = new File(['# Oi'], 'oi.md');
    queue.consumer?.({ files: [{ getFile: () => Promise.resolve(file) }] });
    await expect(launch).resolves.toBe(file);
  });

  it('desiste quando a launchQueue não entrega o arquivo', async () => {
    vi.useFakeTimers();
    history.replaceState(null, '', `/?${LAUNCH_PARAM}`);
    fakeQueue();
    const launch = launchedFile();
    vi.runAllTimers();
    await expect(launch).resolves.toBeUndefined();
  });
});
