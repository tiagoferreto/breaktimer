# breaktimer

App web instalável no iPhone que mostra há quanto tempo você está sem comer.
Sem conta e sem servidor: os dados ficam somente no aparelho.

- **Agora:** tempo de jejum e um botão para iniciar/encerrar a refeição. Ao encerrar, abre uma nota e uma meta de jejum opcionais (por duração ou até uma hora). O timer fica verde quando a meta é atingida.
- **Histórico:** corrigir, adicionar ou excluir refeições e exportar tudo em CSV.
- **Estatísticas:** 7, 30 ou 90 dias.

## Instalar no iPhone

1. Abra o endereço do app no **Safari**.
2. Toque em Compartilhar → **Adicionar à Tela de Início**.
3. Use sempre pelo ícone: o app instalado guarda dados separados do Safari.

Remover o app apaga os registros. Exporte o CSV de vez em quando.

## Desenvolvimento

HTML, CSS e JavaScript puros, sem dependências nem build.

```sh
npm start   # http://localhost:8080
npm test
```

Ao publicar uma mudança, aumente `VERSION` em `sw.js`; sem isso os aparelhos continuam com a versão em cache.
