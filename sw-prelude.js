// GVPS — trecho colocado no início do sw.js pelo build (ver vite.config.ts).
// A hospedagem entrega a página inicial conforme o cookie `__dpl` (fixação de
// publicação), mas o sw.js sempre da publicação atual. Por isso o Service Worker
// busca os arquivos do próprio app SEM cookies e só aceita a página inicial que
// pertence a esta mesma publicação. Se não for a certa, a instalação falha e a
// versão que já está no aparelho continua valendo. Nada é apagado aqui.
(function () {
  var ENTRY = "__GVPS_ENTRY__";
  var nativeFetch = self.fetch.bind(self);
  self.fetch = function (input, init) {
    var req;
    var isIndex = false;
    try {
      req = input instanceof Request && !init ? input : new Request(input, init);
      var url = new URL(req.url);
      if (req.method !== "GET" || url.origin !== self.location.origin) return nativeFetch(input, init);
      isIndex = /\/index\.html$/.test(url.pathname);
      req = new Request(req, { credentials: "omit" });
    } catch (e) {
      return nativeFetch(input, init);
    }
    return nativeFetch(req).then(function (res) {
      if (!isIndex || !res.ok) return res;
      return res.clone().text().then(function (html) {
        if (html.indexOf(ENTRY) === -1) throw new TypeError("GVPS: página inicial de outra publicação");
        return res;
      });
    });
  };
})();
