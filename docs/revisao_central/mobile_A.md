# Parecer mobile_A — PWA e arquitetura (10/12/2026)

## 1. Nota: 5/10
A casca funciona e foi um bom passo rápido (Etapa 1: nada reescrito, abas em iframe carregadas sob demanda). Mas o "app" é só instalável no papel: o service worker não faz nada, não há tela offline, não há safe-area, cada aba é um site independente (fontes, CSS, login e polling próprios) e a casca remenda o mobile injetando CSS de fora. Mais 13 telas somam ~530 KB de HTML cru (contatos 154 KB, mix 124 KB + Leaflet + Chart.js de CDN, gestão-equipe 75 KB + Google Fonts).

## 2. Os 10 problemas mais graves

1. **Iframes nunca são descarregados** — `centraljota.html:78`. Cada aba aberta cria um iframe que fica vivo para sempre; quem passa pelas 13 abas fica com 13 documentos, ~530 KB de JS/HTML e os timers de todos (saude a cada 15 s, divergencias 2 min, monitoria 2 min) rodando escondidos. No celular isso gasta memória e bateria, e o iOS mata a aba. **Correção:** manter no máximo 3 iframes (LRU); ao trocar, remover o mais antigo (`fr.remove()`); nas telas, todo `setInterval` checar `document.visibilityState` (saude.html não checa).

2. **Service worker vazio** — `app-jota-sw.js` tem `fetch` sem `respondWith`. Sem rede o app instalado mostra o dinossauro do Chrome. **Correção:** cachear só a casca + `/offline.html` (com mascote e "sem conexão — sem dado"), estratégia network-first para HTML e nunca cachear `/api/*` (dado é sempre ao vivo, regra do projeto).

3. **Escopo do SW errado** — registro com `scope: '/centraljota'` (linha 200) mas manifest com `scope: '/'` e as abas em `/contatos`, `/mix` etc. ficam fora do controle do SW. **Correção:** servir o SW e as abas sob o mesmo escopo (ex.: `/app/`) ou registrar com `scope: '/'` e header `Service-Worker-Allowed`.

4. **Atualização de versão inexistente no app** — a TV tem `/api/version`, a Central não. Com app instalado o usuário pode ficar horas na versão velha (iframes cacheados pelo HTTP). **Correção:** casca consultar `/api/version` a cada 5 min e ao voltar ao foco (`visibilitychange`); se mudou, faixa "Nova versão — tocar para atualizar" (não recarregar sozinho para não perder digitação).

5. **Senha em texto puro no sessionStorage, em 3 chaves** — `centraljota.html:99-101`; a casca ainda grava um usuário fixo "Vitório Neto (Diretoria)". Quando gerentes entrarem, todos viram "Diretoria" nas telas. E toda chamada manda a senha em `X-Equipe-Senha`. **Correção:** `/api/equipe-login` devolver cookie `HttpOnly; Secure; SameSite=Strict` com token assinado (perfil, nome, validade); telas deixam de ler senha; o perfil vem do token, nunca da casca.

6. **No iOS a sessão some** — sessionStorage do PWA instalado é apagado quando o sistema encerra o app; o usuário digita a senha várias vezes por dia. **Correção:** o cookie do item 5 com validade de 7–30 dias resolve.

7. **Sem safe-area / notch** — viewport sem `viewport-fit=cover`, nenhum `env(safe-area-inset-*)`; `body{height:100vh}` (linha 10) corta o rodapé no iOS/Android com barra. **Correção:** `viewport-fit=cover`, `height:100dvh`, `padding-top:env(safe-area-inset-top)` no header e `padding-bottom:env(safe-area-inset-bottom)` no main; `apple-mobile-web-app-status-bar-style=black-translucent`.

8. **Ícones/splash incompletos** — o maskable reaproveita o 512 "any" (o Android corta a figura se não houver ~20% de margem); `theme-color` da página (#111827) diverge do manifest (#c8102e); sem `apple-touch-startup-image` (iOS mostra tela branca); sem `screenshots` no manifest (Android mostra instalação "pobre"); icone-512 com 196 KB. **Correção:** gerar `icone-maskable-512.png` com margem, alinhar theme-color, gerar 2–3 splash iOS, adicionar screenshots, comprimir os PNGs (<60 KB).

9. **CSS mobile injetado de fora** — `vigia()` (linha 87) enfia um `<style>` genérico em cada iframe (`table{display:block}`, `img{height:auto}`) depois do carregamento: há salto de layout, quebra tabelas que já tinham layout próprio e não vale se a tela for aberta direto. **Correção:** mover para um `/central.css` comum que cada tela importa.

10. **Recarga cega das abas** — o `setInterval` de 120 s (linhas 90-96) faz `location.reload()` do iframe inteiro (rebaixa 154 KB, perde scroll e filtro) e soma-se ao polling interno da própria tela (contatos/monitoria/divergencias já recarregam sozinhos): duplo polling. **Correção:** cada tela expõe `window.atualizar()` (só busca `/api`), a casca chama isso; sem reload de documento. Também falta tratamento de erro de rede: `pegar()` devolve `null` e o card vira "sem dado" sem dizer que é falta de conexão — mostrar faixa "sem conexão desde HH:MM" usando `navigator.onLine` + eventos `online/offline`.

## 3. Arquitetura-alvo (proposta)

**Não reescrever em SPA agora.** Migrar 13 telas (530 KB, regras de negócio dentro) para um framework custa semanas e traz risco de regressão nas regras da Liga/JOTA. Ganho real vem de padronizar a casca e as telas. Três fases:

| Fase | O que | Custo | Benefício |
|---|---|---|---|
| A (1–2 dias) | SW com offline+casca, safe-area, ícones/splash, `/api/version`, LRU de iframes, visibilidade nos timers | baixo | app de verdade, menos bateria, atualização confiável |
| B (3–5 dias) | `/central.css` (tokens: #c8102e, fundo, cards, tabela rolável, tipografia do sistema — tirar Google Fonts) + `/central.js` (`api()` com sessão, `fmt`/`mi`/`hm`, "sem dado", "436 - Nome", faixa de erro, contrato `atualizar()`) importados por todas as telas; login por cookie | médio | um só visual, uma só regra de formatação, fim da senha em storage |
| C (sob demanda) | Telas leves (Início, Meu JOTA, Custos, Supervisores, Estudos, Cérebro) viram módulos nativos da casca (`fetch` de fragmento + render), sem iframe; contatos e mix ficam em iframe até serem quebrados | alto | navegação instantânea, um só documento |

**Regras para toda tela da Central:**
- Importar `central.css` e `central.js`; nada de fonte ou biblioteca externa sem justificar (Leaflet/Chart.js só carregados quando a seção abrir).
- Funcionar isolada (abrir `/mix` direto) e dentro da casca; detectar `window.top !== window` só para esconder o próprio cabeçalho.
- Polling só com `document.visibilityState === 'visible'`, mínimo 60 s, e via `atualizar()` — nunca `location.reload()`.
- Sem senha em storage; identidade só do cookie/token.
- Peso alvo por tela: ≤ 60 KB HTML+JS próprios; acima disso, dividir.
- Layout: mobile-first a 360 px, `100dvh`, safe-area, toque ≥ 44 px, tabelas com rolagem própria declarada pela tela.
- Erro de rede = faixa "sem conexão"; dado ausente = "sem dado" (nunca número plausível).

## 4. Três primeiras ações
1. LRU de 3 iframes + checagem de visibilidade em todos os `setInterval` (saude.html primeiro) — maior ganho de bateria/memória, poucas linhas.
2. SW com offline + `/api/version` na casca + safe-area/`100dvh`/ícone maskable — torna o PWA confiável no Android e iOS.
3. Login por cookie HttpOnly com perfil no token, antes de liberar gerentes/supervisores (hoje todos entrariam como "Diretoria").
