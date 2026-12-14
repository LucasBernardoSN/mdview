# Relatório de teste do mdview

Parágrafo com **negrito**, *itálico*, ~~tachado~~, `código em linha` e um [link](https://example.com).
Preços: custa $5 e $10 no total, e um dólar escapado \$3.

## Tabela

| Recurso | Status | Observação |
|:--|:-:|--:|
| GFM | ✅ | tabelas, tarefas |
| KaTeX | ✅ | 4 delimitadores |
| Mermaid | ✅ | carga sob demanda |

## Tarefas

- [x] Renderizar markdown
- [ ] Revisar o texto

## Código

```typescript
interface Pedido { id: number; total: number }
const soma = (ps: Pedido[]) => ps.reduce((acc, p) => acc + p.total, 0);
```

```python
def media(xs: list[float]) -> float:
    return sum(xs) / len(xs)
```

```
bloco sem linguagem
```

## Fórmulas

Em linha com dólar: $E = mc^2$ e com parênteses: \(a^2 + b^2 = c^2\).

$$
\int_0^1 x^2\,dx = \frac{1}{3}
$$

\[
\sum_{i=1}^{n} i = \frac{n(n+1)}{2}
\]

## Diagrama

```mermaid
flowchart LR
  A[Copiar trecho] --> B{Abrir o MDView}
  B --> C[Ler formatado]
```

```mermaid
isto não é um diagrama válido
```

> Citação: o conteúdo é renderizado localmente.

<img src=x onerror="document.title='XSS'"><script>document.title='XSS2'</script>
