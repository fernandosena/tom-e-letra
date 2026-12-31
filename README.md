# Tom e Letra

App web para celular: ouve o canto, mostra o tom, descobre a música e abre a cifra já no tom de quem canta, rolando junto.

## Usar

- Neste computador: `npm start` e abra http://localhost:3000
- No celular, no mesmo Wi-Fi: `npm run celular` e abra o endereço `https://…:3443` que aparecer. O navegador avisa que o certificado não é conhecido, porque foi criado aqui; avance para continuar.
- Aplicativo Android: `npm run apk` gera `tom-e-letra.apk` e, com o celular no cabo USB (depuração USB ativa), instala e abre. Depois de instalado, funciona sem o computador e nunca abre o site sozinho: os hinos da Harpa já vão com a cifra; das outras músicas ele traz a letra e deduz os acordes, porque o Cifra Club recusa que o celular baixe a página. Java e SDK ficam em `C:\android-dev`.
- Hospedado na internet: defina `HOSPEDADO=1` e `PORT`. A hospedagem precisa fornecer https (sem isso o navegador bloqueia o microfone) e disco permanente para a pasta `dados/`.
- Testes: `npm test`; `npm run test:scraper` busca uma música real no Cifra Club e confere o resultado (usa a internet)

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
| `services/scraper/cifraclub.js` | busca músicas no Cifra Club e lê letra e cifra (uso educacional; desligado com `HOSPEDADO=1`) |
| `services/scraper/descobrir.js` | do canto à cifra: acha o nome pela letra (índice de busca do Letras), procura no Cifra Club e confere |
| `services/scraper/celular.js` | a busca dentro do aplicativo Android: nome e endereço da música, e a letra pelo LRCLIB (`npm run apk` o junta em `public/vendor/raspador.js`) |
| `services/scraper/cache-sqlite.js` | cache do servidor |
| `services/scraper/http.js` | robots.txt, 1 requisição a cada 2 s, cache em `dados/cifraclub.db`, novas tentativas |
| `public/lib/raspagem.js` | buscas e músicas do Cifra Club (pelo servidor no navegador, pelo celular no aplicativo) e a conversão da cifra, baixada ou copiada, para o formato do app |
| `public/lib/harpa.js` | índice da Harpa Cristã (número e título); as cifras vêm no aplicativo |
| `public/lib/hinario.js` | hinos com cifra que já vão no aplicativo (`public/harpa-cifras.json`, gerado por `npm run hinos`: cerca de 40 min, a 1 pedido a cada 2 s) |
| `public/lib/harmonia.js` | deduz os acordes de uma letra sem cifra |
| `android/…/TranscreverPlugin.java` | entrega o canto ao reconhecedor de voz do Android, só para músicas fora da lista |
| `android/…/CifraClubPlugin.java`, `public/lib/cifraclub.js` | janela com a página real do Cifra Club; hoje sem uso no app |
| `public/painel.js` | painel de acordes: na cifra (acompanhar ou todos) e, opcional, na tela Ouvir |
| `public/ouvido.js` | microfone único para tom e letra |
| `public/app.js` | telas |
| `server.mjs` | plataforma de músicas (SQLite em `dados/`) |
| `test/musicas-exemplo.mjs` | músicas em domínio público, usadas só nos testes |

O reconhecimento de voz é o Vosk (Apache 2.0), roda no aparelho e não envia áudio. Para músicas fora da lista, os últimos 15 s vão ao reconhecedor de voz do Android (13 ou mais novo); se ele usa a internet depende do celular. À busca do Letras/Cifra Club e ao LRCLIB vão só frases curtas do canto, em texto.

## Antes de abrir ao público

A autoria das músicas enviadas é ligada ao aparelho, sem login. Faltam contas, moderação e canal para denúncia de direito autoral. Exibir letras protegidas ao público também exige licença dos titulares; o LRCLIB não a concede.
