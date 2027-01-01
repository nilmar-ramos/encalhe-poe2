# Workbench

App para Windows que mostra há quanto tempo seus itens de compra imediata estão anunciados no trade do Path of Exile 2 e avisa quais vale baixar de preço ou tirar. Fechar a janela deixa o app na bandeja. Em Craft, F9 lê a peça sob o mouse e abre, por cima do jogo, a janela móvel com os modificadores que ela já tem e os que ainda pode receber. Clique numa linha para ver todas as faixas. Em Preço, F8 lê o item sob o mouse: moedas e itens de troca mostram o preço do Faustus, e equipamentos buscam os anúncios de compra imediata no trade. O preço do anúncio aparece como foi listado, e a comparação em Exalted fica ao lado quando a moeda é outra. A primeira busca pede pelo menos o valor de cada atributo da peça. Se não achar anúncio, a busca pode pedir menos modificadores, sem baixar esses valores, e a janela mostra o que mudou. Economia mostra as tabelas de preço do poe.ninja. Em Sinais, a leitura dos últimos 7 dias separa queda com liquidez, alta com liquidez e preço pouco confiável. O app só avisa. A compra e a venda ficam no jogo. Filtro escolhe o filtro da pasta do jogo e grava um arquivo novo com os seus ajustes, sem alterar o original. Em Comandos, cada comando do jogo pode ter uma tecla, e ela só vale com o Path of Exile 2 na frente. Em cada anúncio dá para abrir a peça no poe2db. Em Craft e em Preço dá para trocar o atalho quando outro programa já usa a combinação.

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

`npm run lancar` confere o que falta. Se houver alteração sem commit, usa a mensagem do comando, como `npm run lancar -- "Publica o Workbench com a busca geral da economia."`. Se o comando vier sem mensagem, pergunta no terminal e só segue se ela for escrita. Se o commit já estiver feito, não pergunta de novo. Se o commit ainda não estiver no GitHub, envia. Se o envio falhar, para. Depois gera o `.exe` neste computador e publica o release. Quando a versão ainda é a do último release, o lançamento sobe para a seguinte, como `1.18.0` para `1.19.0`.

Se a versão já estiver no `package.json` e o código já estiver no GitHub, `npm run publicar` só gera o `.exe` e sobe o release. O GitHub Actions não faz o build.

## Avisos

Projeto independente, sem vínculo com a Grinding Gear Games e sem endosso dela. As cotações vêm do poe.ninja. As fontes Barlow e Cinzel usam a licença SIL Open Font License.
