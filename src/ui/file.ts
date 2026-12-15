/**
 * Abertura de arquivo markdown: pelo botão Abrir, por arrastar e soltar e pelo "Abrir com" do
 * sistema no app instalado. O arquivo é lido no navegador e nunca sai da máquina.
 */

const MARKDOWN_FILE = /\.(md|markdown)$/i;

/** Extensões aceitas, no formato do atributo `accept` e do `file_handlers` do manifesto. */
export const MARKDOWN_EXTENSIONS = ['.md', '.markdown'];

/**
 * Parâmetro da URL de abertura pelo sistema (`file_handlers.action` em `vite.config.ts`). Diz já na
 * carga que a janela recebeu um arquivo, antes de a `launchQueue` entregá-lo.
 */
export const LAUNCH_PARAM = 'arquivo';

/** Tempo máximo de espera pela `launchQueue`. Na recarga da página ela não entrega nada. */
const LAUNCH_TIMEOUT_MS = 2000;

/** Parte da File Handling API usada aqui. O `lib.dom` do TypeScript ainda não a declara. */
type LaunchParams = { files: readonly FileSystemFileHandle[] };
type LaunchQueue = {
  setConsumer(consumer: (params: LaunchParams) => void): void;
};

export function isMarkdownFile(name: string): boolean {
  return MARKDOWN_FILE.test(name);
}

/** Nome do arquivo sem a extensão markdown, para o título da janela. */
export function fileTitle(name: string): string {
  return name.replace(MARKDOWN_FILE, '');
}

/**
 * Arquivo recebido do "Abrir com" do sistema. Retorna `undefined` já na chamada quando a janela não
 * foi aberta assim, e a promessa resolve `undefined` quando o arquivo não chega ou não abre. Tira o
 * parâmetro da URL na hora, para a recarga da página não esperar um arquivo de novo.
 */
export function launchedFile(): Promise<File | undefined> | undefined {
  const url = new URL(location.href);
  const launchQueue = (window as { launchQueue?: LaunchQueue }).launchQueue;
  if (!(url.searchParams.has(LAUNCH_PARAM) && launchQueue)) {
    return undefined;
  }
  url.searchParams.delete(LAUNCH_PARAM);
  history.replaceState(history.state, '', url);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), LAUNCH_TIMEOUT_MS);
    launchQueue.setConsumer(({ files }) => {
      clearTimeout(timer);
      const [handle] = files;
      if (!handle) {
        resolve(undefined);
        return;
      }
      handle.getFile().then(resolve, () => resolve(undefined));
    });
  });
}

/**
 * Diz se o arrastar traz arquivos. Só esse caso é tratado: texto arrastado para o editor segue o
 * comportamento do navegador.
 */
export function carriesFiles(event: DragEvent): boolean {
  return event.dataTransfer?.types.includes('Files') ?? false;
}
