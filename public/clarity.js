// Microsoft Clarity — Central JOTA (Projeto: ztkchw31gm)
// Roda apenas no documento topo (window.self === window.top) para evitar sessoes duplicadas dentro de iframes da Central.
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.self !== window.top) return;
  if (window.__cjClarityInit) return;
  window.__cjClarityInit = true;
  (function (c, l, a, r, i, t, y) {
    c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
    t = l.createElement(r); t.async = 1; t.src = 'https://www.clarity.ms/tag/' + i;
    y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
  })(window, document, 'clarity', 'script', 'ztkchw31gm');
  try {
    var pg = (location.pathname || '/').replace(/^\/|\.html$/g, '') || 'home';
    window.clarity('set', 'pagina', pg);
  } catch (e) {}
})();
