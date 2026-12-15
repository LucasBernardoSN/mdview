# MDView

Visualizador de markdown que roda inteiro no navegador. Cole um texto ou abra um arquivo `.md` e
ele aparece formatado, com tabelas, código com destaque, fórmulas e diagramas.

É um projeto pessoal, publicado em <https://lucasbernardosn.github.io/mdview/>, com o código aberto
sob a licença MIT.

![MDView com o editor aberto ao lado do texto formatado](docs/mdview.png)

## O que mostra

- Markdown do GitHub (GFM): tabelas, listas de tarefas, tachado e links.
- Código com destaque de sintaxe.
- Fórmulas em TeX, entre `$…$`, `\(…\)`, `$$…$$` ou `\[…\]`.
- Diagramas Mermaid.

## Uso

| Ação | Como |
|---|---|
| Trocar o texto | Botão **Colar** ou Ctrl+V fora do editor |
| Abrir um arquivo `.md` ou `.markdown` | Botão **Abrir**, Ctrl+O ou arrastar o arquivo para a janela |
| Abrir ou fechar o editor | Botão **Editar** ou tecla E. Esc fecha o editor |
| Copiar com formatação | Botão **Copiar**, para colar em e-mail ou documento |
| Imprimir ou salvar PDF | Botão **PDF** ou Ctrl+P. A impressão sai sempre no modo claro |
| Trocar modo, cores ou largura | Botão **Tema**. A escolha fica salva para a próxima abertura |

O texto não é enviado para nenhum servidor: tudo é processado no navegador.

## Instalação

O MDView pode ser instalado como aplicativo. No computador, pelo ícone de instalação na barra de
endereço do Chrome ou do Edge. No Android e no iPhone, pelo convite que aparece na página.

Instalado, ele:

- Funciona sem internet depois da primeira abertura.
- Abre já com o texto copiado, depois que a leitura da área de transferência é permitida.
- Aparece no "Abrir com" do sistema para arquivos `.md` e `.markdown`, no computador.

Uma versão nova vale a partir da próxima abertura, depois que todas as janelas do app forem
fechadas.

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
