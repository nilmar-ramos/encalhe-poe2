# Anúncios Parados POE2

App para Windows que mostra há quanto tempo seus itens de compra imediata estão anunciados no trade do Path of Exile 2 e avisa quais vale baixar de preço ou tirar.

O app só lê e avisa. Quem muda o preço é você, no jogo.

## Baixar

1. Abra o [último release](https://github.com/nilmar-ramos/anuncios-parados-poe2/releases/latest) e baixe `Anuncios-Parados-POE2.exe`.
2. Abra o arquivo. Não precisa instalar.
3. Se o Windows mostrar o aviso do SmartScreen, clique em "Mais informações" e em "Executar assim mesmo". O app não tem assinatura digital paga.

O app avisa ao abrir quando existe uma versão nova e se atualiza com um clique. O passo a passo completo está no [LEIA-ME.txt](LEIA-ME.txt).

## Sua conta

O login acontece na página oficial do Path of Exile, e o app não vê nem guarda a senha. Também dá para usar sem login, digitando o nome da conta no formato `Nome#1234`.

## Rodar pelo código

```
npm install
npm start
```

`npm run build` gera o `.exe` na pasta `dist`.

## Lançar uma versão

`npm version 1.3.1` muda a versão, faz o commit e cria a tag. Depois, `git push --follow-tags` envia tudo, e o GitHub Actions gera o `.exe` e publica o release.

## Avisos

Projeto independente, sem vínculo com a Grinding Gear Games e sem endosso dela. As cotações vêm do poe.ninja. As fontes Barlow e Cinzel usam a licença SIL Open Font License.
