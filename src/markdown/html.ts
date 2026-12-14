const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const HTML_SPECIAL_CHARS = /[&<>"']/g;

/**
 * Escapa texto para uso em conteúdo ou valor de atributo HTML.
 */
export function escapeHtml(text: string): string {
  return text.replace(HTML_SPECIAL_CHARS, (char) => HTML_ESCAPES[char] ?? char);
}
