/* Central JOTA no celular (02/01/2027, Vitorio: "tem 500 filtros e a informacao que e o mais importante tem 5% da tela" e "fica pior quando clica na vendedora, que dai concorre as informacoes").
   UM lugar so para as regras de tela pequena. A Central injeta este arquivo em cada aba (vestirAba) e tambem usa nela mesma. No computador (acima de 900px) nada muda.
   1) FILTROS: o cabecalho de filtros vira uma gaveta que abre no botao "Filtros"; na tela ficam so a busca, o botao e o que esta filtrado (etiquetas com x).
   2) LISTA e FICHA nunca juntas: abriu a ficha, a lista, os filtros e as abas somem; "‹ Lista" volta para o mesmo ponto.
   3) UMA rolagem: a pagina rola inteira (sem caixa rolando dentro de caixa); ao descer, as abas da Central se recolhem e voltam ao subir. */
(function () {
  if (window.cjCelular) return;
  var d = document, H = d.documentElement, mq = window.matchMedia ? window.matchMedia('(max-width: 900px)') : { matches: false };
  var dentro = false; try { dentro = window.parent !== window && !!window.parent.document.getElementById('content'); } catch (e) { /* outra origem */ }
  var ALVOS = 'body > header, .wrap > header, .filtros, .ctl, .barra, .fbar, #filtroBox', BUSCA = 'input[type=search], input[type=text], input:not([type])';
  var PERIODO = /^(mes|selMes|dias|dia|fPer)$/;
  var aberto = null, fundo = null;

  function txt(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  function visivel(x) { return x.style.display !== 'none' && !x.hidden; }
  function grupos(c) { return [].slice.call(c.querySelectorAll('#presets, #niveis, #xDims, .pills')).filter(function (g) { return g.querySelectorAll('button').length > 1; }); }
  function padrao(s) { var o0 = s.options[0]; return o0 && (o0.value === '' || /^tod[oa]s?\b/i.test(o0.text)) ? o0.value : null; }

  // etiquetas: o que esta valendo agora. Periodo sempre aparece; o resto so quando sai do padrao.
  function etiquetas(c) {
    var L = [];
    c.querySelectorAll('select').forEach(function (s) {
      if (!s.options.length || !visivel(s)) return;
      var p = padrao(s), o = s.options[s.selectedIndex]; if (!o) return;
      if (p === null) L.push({ t: txt(o.text), fixo: 1 }); else if (s.value !== p) L.push({ t: txt(o.text), tira: function () { s.value = p; s.dispatchEvent(new Event('change', { bubbles: true })); } });
    });
    c.querySelectorAll('input[type=date]').forEach(function (i) { if (i.value) L.push({ t: i.value.split('-').reverse().slice(0, 2).join('/'), fixo: 1 }); });
    grupos(c).forEach(function (g) {
      var bs = [].slice.call(g.querySelectorAll('button')), on = bs.filter(function (b) { return b.classList.contains('on'); })[0];
      if (on) L.push(on === bs[0] ? { t: txt(on.textContent), fixo: 1, calado: /^tod/i.test(txt(on.textContent)) } : { t: txt(on.textContent), tira: function () { bs[0].click(); } });
    });
    return L.filter(function (x) { return !x.calado; });
  }
  function fecha() { if (!aberto) return; aberto.classList.remove('cj-aberto'); aberto = null; if (fundo) fundo.classList.remove('on'); H.classList.remove('cj-trava'); varre(); }
  function abre(c) {
    fecha(); aberto = c; c.classList.add('cj-aberto'); H.classList.add('cj-trava');
    if (!fundo || !fundo.isConnected) { fundo = d.createElement('div'); fundo.className = 'cj-fundo'; fundo.onclick = fecha; d.body.appendChild(fundo); }
    fundo.classList.add('on');
  }
  function monta(c) {
    var b = d.createElement('div'); b.className = 'cj-barra'; c.parentNode.insertBefore(b, c); c._cjBarra = b; c.classList.add('cj-filtro');
    var l1 = d.createElement('div'); l1.className = 'cj-l1'; b.appendChild(l1);
    var busca = c.querySelector(BUSCA);
    if (busca) { b._busca = busca; busca._cjLugar = d.createComment('busca'); busca.parentNode.insertBefore(busca._cjLugar, busca); l1.appendChild(busca); var bb = c.querySelector('#bBusca'); if (bb) { bb._cjLugar = d.createComment('b'); bb.parentNode.insertBefore(bb._cjLugar, bb); l1.appendChild(bb); b._bb = bb; } }
    var ch = d.createElement('div'); ch.className = 'cj-etq'; b._ch = ch;
    var bt = d.createElement('button'); bt.type = 'button'; bt.className = 'cj-bt'; bt.onclick = function () { abre(c); }; b._bt = bt;
    if (busca) { l1.appendChild(bt); b.appendChild(ch); } else { l1.appendChild(ch); l1.appendChild(bt); }
    var info = c.querySelector('#info, #sub, #status');
    if (info) { info._cjLugar = d.createComment('info'); info.parentNode.insertBefore(info._cjLugar, info); info.classList.add('cj-info'); b.appendChild(info); b._info = info; info.addEventListener('click', function () { info.classList.toggle('tudo'); }); }
    var hd = d.createElement('div'); hd.className = 'cj-hd'; hd.innerHTML = '<b>Filtros</b><button type="button" aria-label="Fechar">✕</button>'; hd.lastChild.onclick = fecha; c.insertBefore(hd, c.firstChild);
    var ft = d.createElement('div'); ft.className = 'cj-ft'; ft.innerHTML = '<button type="button" class="cj-limpa">Limpar</button><button type="button" class="cj-ver">Ver resultado</button>';
    ft.firstChild.onclick = function () { etiquetas(c).forEach(function (x) { if (x.tira) x.tira(); }); if (b._busca && b._busca.value) { b._busca.value = ''; b._busca.dispatchEvent(new Event('input', { bubbles: true })); } };
    ft.lastChild.onclick = fecha; c.appendChild(ft); c._cj = [hd, ft];
  }
  function desmonta(c) {
    var b = c._cjBarra; if (!b) return;
    [b._busca, b._bb, b._info].forEach(function (x) { if (x && x._cjLugar && x._cjLugar.parentNode) { x._cjLugar.parentNode.replaceChild(x, x._cjLugar); x.classList.remove('cj-info'); } });
    c._cj.forEach(function (x) { x.remove(); }); b.remove(); c._cjBarra = null; c.classList.remove('cj-filtro', 'cj-aberto');
  }
  function pinta(c) {
    var b = c._cjBarra, L = etiquetas(c), n = L.filter(function (x) { return x.tira; }).length, sig = L.map(function (x) { return x.t + (x.tira ? 1 : 0); }).join('|');
    if (b._sig === sig) return; b._sig = sig;
    b._bt.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>Filtros' + (n ? ' <i>' + n + '</i>' : '');
    b._ch.innerHTML = ''; b._ch.style.display = L.length ? '' : 'none';
    L.forEach(function (x) { var e = d.createElement('button'); e.type = 'button'; e.className = x.tira ? 'on' : ''; e.textContent = x.t + (x.tira ? '  ✕' : ''); e.onclick = x.tira ? function () { x.tira(); setTimeout(varre, 30); } : function () { abre(c); }; b._ch.appendChild(e); });
  }
  function controles(c) { return c.querySelectorAll('select, input[type=date]').length + grupos(c).length; }

  // lista x ficha
  var yLista = 0, emFicha = false;
  function pai() { try { return dentro ? window.parent.document.documentElement : null; } catch (e) { return null; } }
  function vigiaFicha() {
    var f = !!d.querySelector('main.ficha, .split.ficha') && mq.matches;
    if (f === emFicha) return; emFicha = f; H.classList.toggle('cj-ficha', f); var p = pai(); if (p) p.classList.toggle('em-ficha', f);
    if (f) { window.scrollTo(0, 0); } else { var y = yLista; setTimeout(function () { window.scrollTo(0, y); }, 60); }
  }
  var volta = d.createElement('button'); volta.type = 'button'; volta.className = 'cj-volta'; volta.textContent = '‹ Lista';
  volta.onclick = function () { window.cjCelular.voltar(); };

  var marcado = false;
  function varre() {
    if (marcado) return; marcado = true; setTimeout(passo, 40);
  }
  function passo() {
      marcado = false; H.classList.toggle('cj-cel', mq.matches);
      if (!d.body) return;
      if (volta.parentNode !== d.body && dentro) d.body.insertBefore(volta, d.body.firstChild);
      d.querySelectorAll(ALVOS).forEach(function (c) {
        if (c.closest('.no-cel')) return;
        if (!mq.matches) { if (c._cjBarra) desmonta(c); return; }
        if (c._cjBarra && !c._cjBarra.isConnected) { c._cjBarra = null; }
        if (!c._cjBarra) { if (controles(c) >= (c.tagName === 'HEADER' ? 1 : 2)) monta(c); else return; }
        pinta(c);
      });
      if (aberto && !aberto.isConnected) { var id = aberto.id; aberto = null; if (fundo) fundo.classList.remove('on'); H.classList.remove('cj-trava'); if (id && d.getElementById(id)) abre(d.getElementById(id)); }
      vigiaFicha();
  }
  window.cjCelular = { voltar: function () { if (aberto) { fecha(); return true; } if (!emFicha) return false; var v = d.getElementById('volta'); if (v) v.click(); else if (window.fechaFicha) window.fechaFicha(); varre(); return true; }, varre: varre, agora: passo };

  // abas da Central recolhem ao descer
  var yAnt = 0, acum = 0;
  window.addEventListener('scroll', function () {
    var y = window.scrollY; if (!emFicha) yLista = y; if (!mq.matches) return; var p = pai(); if (!p) return;
    var dy = y - yAnt; yAnt = y; acum = (dy > 0) === (acum > 0) ? acum + dy : dy;
    if (y < 30 || acum < -50) p.classList.remove('rolando'); else if (acum > 50 && y > 120 && H.scrollHeight > window.innerHeight * 1.6) p.classList.add('rolando');
  }, { passive: true });

  if (!d.getElementById('cjCelCss')) { var l = d.createElement('link'); l.id = 'cjCelCss'; l.rel = 'stylesheet'; l.href = '/central-celular.css?v=1'; d.head.appendChild(l); }
  new MutationObserver(varre).observe(d.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  d.addEventListener('change', varre, true); d.addEventListener('click', function () { setTimeout(varre, 30); }, true);
  if (mq.addEventListener) mq.addEventListener('change', varre);
  var pp = pai(); if (pp) pp.classList.remove('rolando', 'em-ficha');
  varre();
})();
