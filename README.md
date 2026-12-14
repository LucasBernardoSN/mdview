# MDView

Visualizador de markdown para trechos colados. Copie a resposta de uma IA, abra o MDView e veja o
texto formatado: tabelas, código com destaque, fórmulas e diagramas.

> Em desenvolvimento. A instalação como app e o endereço publicado entram na próxima versão.

## O que renderiza

- Markdown do GitHub (GFM): tabelas, listas de tarefas, tachado e links.
- Código com destaque de sintaxe nas linguagens comuns, mais Dockerfile, PowerShell, Nginx e Delphi.
- Fórmulas em TeX com KaTeX: `$…$`, `\(…\)`, `$$…$$` e `\[…\]`. Valores como "$5 e $10" continuam
  sendo texto.
- Diagramas Mermaid, carregados só quando o trecho tem um.
- Modo claro, escuro ou conforme o sistema, com duas paletas: a do MDView, feita com as escalas
  do [Radix Colors](https://www.radix-ui.com/colors), e a do GitHub. A impressão e o PDF saem
  sempre no modo claro da paleta escolhida.

## Uso

| Ação | Como |
|---|---|
| Trocar o trecho | Botão **Colar** ou Ctrl+V fora do editor |
| Abrir ou fechar o editor | Botão **Editar** ou tecla E. Esc fecha o editor |
| Copiar com formatação | Botão **Copiar**, para colar em e-mail ou documento |
| Imprimir ou salvar PDF | Botão **PDF** ou Ctrl+P |
| Trocar o modo ou a paleta | Botão **Tema**. A escolha fica salva para a próxima abertura |

## Privacidade

O trecho é processado no navegador e não vai para nenhum servidor. A política de segurança da
página (CSP) bloqueia conexões com outras origens.

## Desenvolvimento

Requer Node 24 ou mais recente, pnpm 12 ou mais recente e, para o teste e2e, o Google Chrome.

```bash
pnpm install
pnpm dev
pnpm check
```

## Licença

[MIT](LICENSE).
