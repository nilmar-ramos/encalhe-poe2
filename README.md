# Workbench

App para Windows que mostra há quanto tempo seus itens de compra imediata estão anunciados no trade do Path of Exile 2 e avisa quais vale baixar de preço ou tirar. Fechar a janela deixa o app na bandeja. Em Craft, F9 lê a peça sob o mouse e abre, por cima do jogo, a janela móvel com os modificadores que ela já tem e os que ainda pode receber. Clique numa linha para ver todas as faixas. Em cada anúncio dá para abrir a peça no poe2db. Em Craft dá para trocar o atalho quando outro programa já usa a combinação.

O app só lê e avisa. Quem muda o preço é você, no jogo.

## Baixar

1. Abra o [último release](https://github.com/nilmar-ramos/encalhe-poe2/releases/latest) e baixe `Workbench.exe`.
2. Abra o arquivo. Não precisa instalar.
3. Se o Windows mostrar o aviso do SmartScreen, clique em "Mais informações" e em "Executar assim mesmo". O app não tem assinatura digital paga.

O app avisa ao abrir quando existe uma versão nova e se atualiza com um clique. O passo a passo completo está no [LEIA-ME.txt](LEIA-ME.txt).

## Sua conta

O login acontece na página oficial do Path of Exile, e o app não vê nem guarda a senha. O trade pede esse login para listar os anúncios da conta.

## Rodar pelo código

```
npm install
npm start
```

`npm run build` gera o `.exe` na pasta `dist`.

## Lançar uma versão

Atualize a `version` no `package.json`, faça o commit e envie. Depois, `npm run publicar` gera o `.exe` neste computador e sobe o arquivo no release do GitHub. O GitHub Actions não faz mais o build.

## Avisos

Projeto independente, sem vínculo com a Grinding Gear Games e sem endosso dela. As cotações vêm do poe.ninja. As fontes Barlow e Cinzel usam a licença SIL Open Font License.
