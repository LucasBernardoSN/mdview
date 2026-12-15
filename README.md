# MDView

Visualizador de markdown para trechos colados. Copie a resposta de uma IA, abra o MDView e veja o
texto formatado: tabelas, código com destaque, fórmulas e diagramas.

Endereço: <https://lucasbernardosn.github.io/mdview/>

## O que renderiza

- Markdown do GitHub (GFM): tabelas, listas de tarefas, tachado e links.
- Código com destaque de sintaxe nas linguagens comuns, mais Dockerfile, PowerShell, Nginx e Delphi.
- Fórmulas em TeX com KaTeX: `$…$`, `\(…\)`, `$$…$$` e `\[…\]`. Valores como "$5 e $10" continuam
  sendo texto.
- Diagramas Mermaid, carregados só quando o trecho tem um.
- Modo claro, escuro ou conforme o sistema, com duas paletas: a do MDView, feita com as escalas
  do [Radix Colors](https://www.radix-ui.com/colors), e a do GitHub. A impressão e o PDF saem
  sempre no modo claro da paleta escolhida.
- Largura Legível, de 980 px como no GitHub, ou Tela inteira, para tabelas e diagramas largos.

## Uso

| Ação | Como |
|---|---|
| Trocar o trecho | Botão **Colar** ou Ctrl+V fora do editor |
| Abrir um arquivo `.md` ou `.markdown` | Botão **Abrir**, Ctrl+O ou arrastar o arquivo para a janela |
| Abrir ou fechar o editor | Botão **Editar** ou tecla E. Esc fecha o editor |
| Copiar com formatação | Botão **Copiar**, para colar em e-mail ou documento |
| Imprimir ou salvar PDF | Botão **PDF** ou Ctrl+P |
| Trocar o modo, a paleta ou a largura | Botão **Tema**. A escolha fica salva para a próxima abertura |

## Instalação e uso offline

O MDView é uma PWA. No Chrome, instale pelo ícone de instalação na barra de endereço ou pelo menu
do navegador.

- Depois da primeira abertura, o app funciona sem rede: o código, as fontes e o Mermaid ficam no
  cache do navegador.
- O app instalado abre com o texto copiado. O Chrome pede permissão para ler a área de
  transferência na primeira abertura do app instalado. Na aba do navegador, a abertura só lê o
  texto se a permissão já tiver sido dada, por exemplo pelo botão **Colar**.
- No Chrome e no Edge do computador, o app instalado aparece no "Abrir com" do sistema para
  arquivos `.md` e `.markdown` e pode ser escolhido como programa padrão. Aberto assim, ele mostra
  o arquivo e não lê a área de transferência. Na primeira vez, o navegador pede confirmação.
- Uma versão nova é baixada em segundo plano e vale na próxima abertura, depois de fechar todas as
  janelas do app.

## Privacidade

O trecho e os arquivos abertos são processados no navegador e não vai para nenhum servidor. A política de segurança da
página (CSP) bloqueia conexões com outras origens.

## Desenvolvimento

Requer Node 24 ou mais recente, pnpm 12 ou mais recente e, para o teste e2e, o Google Chrome.

```bash
pnpm install
pnpm dev
pnpm check
```

Os ícones da PWA ficam versionados em `public/`. Depois de alterar `public/favicon.svg`, gere-os de
novo com `pnpm icons`.

## Licença

[MIT](LICENSE).
