# Delivery Control

Controle pessoal de ganhos com entregas da 99Food, pensado para uso diário no celular e na Honda Bros.

## O que o app registra

- Data do trabalho.
- Quantidade de corridas.
- Faturamento total recebido.
- Valor gasto com etanol.

O painel calcula o faturamento, o gasto de etanol informado, o resultado após esse gasto, a média por corrida, a média por dia e uma projeção simples baseada em 22 dias trabalhados.

## Como usar

Abra o site pelo celular ou computador e registre um lançamento por dia. Se precisar corrigir um dia, use o botão de edição no histórico. Um novo lançamento para uma data que já existe pede confirmação antes de substituir os valores.

## iPhone

Abra o endereço do site no Safari, toque em Compartilhar e escolha **Adicionar à Tela de Início**. Depois disso, o Delivery Control abre pela tela inicial como um app. Não é necessário APK.

## Android

Abra no Chrome e escolha **Instalar aplicativo** ou **Adicionar à tela inicial** no menu do navegador.

## Dados e privacidade

Os registros são salvos localmente no navegador do aparelho, sem conta e sem servidor. Não existe sincronização automática entre aparelhos. Use **Exportar backup** para guardar uma cópia JSON e **Importar backup** para restaurá-la. Apagar os dados do navegador pode apagar os lançamentos que não foram exportados.

## Atenção ao cálculo do etanol

O resultado exibido é o faturamento menos os valores de abastecimento informados no período. Um abastecimento pode ser consumido ao longo de vários dias; por isso, esse número representa o dinheiro restante depois dos abastecimentos lançados, e não uma medição exata do combustível consumido em cada dia.

A projeção mensal é uma referência matemática: média do resultado dos dias registrados multiplicada por 22 dias de trabalho. Ela não garante ganhos futuros.

## Publicação

O projeto é uma aplicação web estática (HTML, CSS e JavaScript), preparada como PWA. Pode ser publicada em qualquer hospedagem estática com HTTPS, inclusive GitHub Pages.

## Créditos e licença

Este projeto foi adaptado a partir do [Ruta Neta](https://github.com/Dio77799/ruta-neta), de James V, distribuído sob a licença MIT. O aviso de copyright e os termos da licença original permanecem no arquivo [LICENSE](LICENSE).

Delivery Control é um projeto independente e não possui vínculo com a 99Food.

## Hospedagem no Cloudflare

O site foi publicado no Cloudflare Workers com Static Assets:

- Endereço: https://delivery-control-99.gustavvv8.workers.dev/
- Worker: `delivery-control-99`
- Conta: conta pessoal do Cloudflare.

A publicação atual foi feita por upload direto a partir dos arquivos da branch `main`. O GitHub continua sendo o repositório principal do código, mas a integração automática de Builds com o GitHub ainda depende de autorizar a conexão do GitHub no painel do Cloudflare. Até essa autorização, alterações no GitHub não são publicadas automaticamente.
