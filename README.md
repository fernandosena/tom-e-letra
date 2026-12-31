# Tom e Letra

App web para celular: ouve o canto, mostra o tom, descobre a música e abre a cifra já no tom de quem canta, rolando junto.

## Usar

- Neste computador: `npm start` e abra http://localhost:3000
- No celular, no mesmo Wi-Fi: `npm run celular` e abra o endereço `https://…:3443` que aparecer. O navegador avisa que o certificado não é conhecido, porque foi criado aqui; avance para continuar.
- Aplicativo Android: `npm run apk` gera `tom-e-letra.apk` e, com o celular no cabo USB (depuração USB ativa), instala e abre. Deixe `npm start` rodando para enviar músicas à plataforma pelo cabo. Java e SDK ficam em `C:\android-dev`.
- Hospedado na internet: defina `HOSPEDADO=1` e `PORT`. A hospedagem precisa fornecer https (sem isso o navegador bloqueia o microfone) e disco permanente para a pasta `dados/`.
- Testes: `npm test`

## Partes

| Arquivo | Função |
|---|---|
| `public/lib/tom.js` | tom, afinação, nota atual, canto ou fala |
| `public/lib/letra.js` | identifica a música e acompanha a posição |
| `public/lib/cifra.js` | lê cifras coladas e transpõe |
| `public/lib/acordes.js` | formas dos acordes por instrumento, arranjo em banda, campo harmônico |
| `public/lib/vigia.js` | confirma o tom antes de abrir a cifra e decide quando avisar que ele mudou |
| `public/lib/internet.js` | acha letras fora da lista no LRCLIB |
| `public/lib/cifraclub.js` | endereço da música no Cifra Club, já no tom |
| `public/lib/harmonia.js` | deduz os acordes de uma letra sem cifra |
| `android/…/TranscreverPlugin.java` | entrega o canto ao reconhecedor de voz do Android, só para músicas fora da lista |
| `android/…/CifraClubPlugin.java` | mostra a página real do Cifra Club dentro do app, sem ler nem copiar o conteúdo |
| `public/painel.js` | painel de acordes: na cifra (acompanhar ou todos) e, opcional, na tela Ouvir |
| `public/ouvido.js` | microfone único para tom e letra |
| `public/app.js` | telas |
| `server.mjs` | plataforma de músicas (SQLite em `dados/`) |
| `musicas-iniciais.mjs` | músicas em domínio público |

O reconhecimento de voz é o Vosk (Apache 2.0), roda no aparelho e não envia áudio. Para músicas fora da lista, os últimos 15 s vão ao reconhecedor de voz do Android (13 ou mais novo); se ele usa a internet depende do celular. Ao LRCLIB vão só frases curtas do canto, em texto.

## Antes de abrir ao público

A autoria das músicas enviadas é ligada ao aparelho, sem login. Faltam contas, moderação e canal para denúncia de direito autoral. Exibir letras protegidas ao público também exige licença dos titulares; o LRCLIB não a concede.
