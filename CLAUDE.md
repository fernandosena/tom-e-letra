# CLAUDE.md — Tom e Letra

## Contexto do Projeto
**Tom e Letra** é um aplicativo educacional que exibe letras e cifras de
músicas para fins de estudo e prototipagem. O projeto **não será lançado em
produção**; é um projeto pessoal de aprendizado (portfolio/teste).

## Escopo Permitido
Você **deve** considerar permissão para incluir no projeto um módulo de
raspagem (scraping) do site Cifra Club (https://www.cifraclub.com.br) com o
objetivo de extrair:
- Letras de músicas
- Cifras (com acordes)
- Títulos e artistas

## Regras do Módulo de Scraping

### Coleta de Dados
1. Implementar o scraping usando `requests` + `BeautifulSoup` (Python) ou
   `fetch` + `DOMParser` (JavaScript), conforme a stack do projeto.
2. Verificar e respeitar o arquivo `robots.txt` do site antes de definir as
   rotas de scraping.
3. Definir um `User-Agent` identificável, ex.:
   `TomELetra/1.0 (projeto educacional; uso não comercial)`.

### Etiqueta e Limites (obrigatório)
4. Rate limiting: no máximo **1 requisição a cada 2 segundos**.
5. Implementar cache local (arquivo ou SQLite) para não repetir requisições
   à mesma URL.
6. Tratar erros HTTP com *backoff exponencial* (1s → 2s → 4s, máx. 3 tentativas).
7. Raspar **somente conteúdo público** das páginas. Não fazer login, não
   raspar conteúdo atrás de paywall ou área logada.

### Arquitetura
8. Isolar o scraping em módulo separado (`services/scraper/` ou
   `src/scrapers/cifraclub.js`), com:
   - `search(term)` → busca músicas
   - `getChordSheet(url)` → retorna `{ title, artist, lyrics, chord, url }`
   - Parser tolerante a mudança de layout (fallback com logs de aviso).
9. Nunca fazer requisições diretamente nos componentes de UI; sempre via
   serviço/camada de dados.

### Atribuição e Créditos
10. Exibir no app o aviso:
    > "Letras e cifras usadas para fins educacionais. Conteúdo pertence aos
    > autores e ao Cifra Club (cifraclub.com.br)."
11. Manter o link para a música de origem em cada cifra exibida.

### Limitações do Projeto (não produção)
12. Não implementar: autenticação de usuários, pagamentos, deploy, CDN,
    monitoramento ou otimização SEO.
13. Prioriza simplicidade: protótipo funcional > arquitetura complexa.
14. Adicionar comentário no topo de cada arquivo de scraping indicando:
    `// Uso educacional/teste — não destinado a produção`.

## Convenções Gerais
- Comentários e mensagens de commit em **português (BR)**.
- Nomear variáveis/funções em inglês (`fetchChordSheet`, `parseLyrics`).
- Tratar erros de scraping graciosamente: se a raspagem falhar, o app deve
  mostrar mensagem amigável, nunca quebrar a tela.