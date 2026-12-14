const HEADING = /^ {0,3}#{1,6}[ \t]+(.+?)[ \t#]*$/m;
const MARKDOWN_PUNCTUATION = /[*_`~[\]#>]/g;
const MAX_TITLE_LENGTH = 60;
const APP_NAME = 'MDView';

/**
 * Título da janela: o primeiro cabeçalho do trecho ou, sem cabeçalho, a primeira linha com texto.
 */
export function documentTitle(text: string): string {
  const heading = HEADING.exec(text)?.[1];
  const firstLine = text.split('\n').find((line) => line.trim());
  const title = (heading ?? firstLine ?? '')
    .replace(MARKDOWN_PUNCTUATION, '')
    .trim()
    .slice(0, MAX_TITLE_LENGTH);
  return title ? `${title} — ${APP_NAME}` : APP_NAME;
}
