(function () {
  var STOP = {it:1,much:1,are:1,be:1,there:1,when:1,where:1,why:1,you:1,your:1,a:1,an:1,and:1,app:1,apps:1,application:1,for:1,from:1,in:1,is:1,my:1,of:1,on:1,or:1,the:1,to:1,what:1,with:1,how:1,do:1,i:1,can:1,does:1};
  var SYN = {};

  function near(a, b) {
    if (a === b) return true;
    if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
    var i = 0, j = 0, miss = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++miss > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return miss + (a.length - i) + (b.length - j) <= 1;
  }

  function has(words, t) {
    if (words.indexOf(t) >= 0) return true;
    for (var i = 0; i < words.length; i++) {
      if (words[i].indexOf(t) === 0 && t.length >= 3) return true;
      if (near(words[i], t)) return true;
    }
    return false;
  }

  function words(text) { return (text || "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean); }

  function phrase(hay, needle) {
    if (needle.length < 2) return false;
    for (var i = 0; i + needle.length <= hay.length; i++) {
      var j = 0;
      while (j < needle.length && hay[i + j] === needle[j]) j++;
      if (j === needle.length) return true;
    }
    return false;
  }

  function rank(index, q, syn) {
    var asked = words(q);
    var terms = words(q).filter(function (t) { return !STOP[t]; });
    if (!terms.length) return [];
    var need = terms.length === 1 ? 1 : Math.ceil(terms.length * 0.5);
    var docs = index.map(function (p) {
      return { p: p, title: words(p.t), head: words(p.h), body: words(p.k + " " + p.u + " " + (p.x || "")), vocab: words(p.v) };
    });
    function weight(alt) {
      var parts = words(alt), df = 0;
      docs.forEach(function (d) {
        if (parts.every(function (x) { return has(d.title, x) || has(d.head, x) || has(d.body, x) || has(d.vocab, x); })) df++;
      });
      var idf = Math.log(1 + docs.length / Math.max(df, 1));
      return idf * idf;
    }
    return docs.map(function (d) {
      var p = d.p, title = d.title, head = d.head, body = d.body, vocab = d.vocab;
      var score = 0, hit = 0;
      terms.forEach(function (t) {
        var alts = [t].concat((syn && syn[t]) || []);
        var best = 0;
        alts.forEach(function (alt) {
          var parts = words(alt), w = 0;
          if (parts.every(function (x) { return has(title, x); })) w = 6;
          else if (parts.every(function (x) { return has(head, x); })) w = 3;
          else if (parts.every(function (x) { return has(body, x); })) w = 1;
          else if (parts.every(function (x) { return has(vocab, x); })) w = 0.5;
          if (alt !== t && w) w = w * 0.9;
          if (w) w = w * weight(alt);
          if (w > best) best = w;
        });
        if (best) { hit++; score += best; }
      });
      if (hit >= need) score += phrase(title, asked) ? 4 : phrase(head, asked) ? 2 : 0;
      return hit >= need ? { p: p, s: score + hit * 2 } : null;
    }).filter(Boolean).sort(function (a, b) { return b.s - a.s || (a.p.u < b.p.u ? -1 : 1); }).slice(0, 8).map(function (x) { return x.p; });
  }

  if (typeof module !== "undefined" && module.exports) { module.exports = { rank: rank }; return; }

  var LANG = (document.documentElement.getAttribute("lang") || "en").toLowerCase();
  var UI = (document.getElementById("m") || { dataset: {} }).dataset;
  var SECTION = /^\/(?:[a-z]{2}(?:-[a-z]+)?\/)?jvc\//.test(location.pathname) ? "jvc" : null;
  var INDEX_URL = "/assets/search-index" + (SECTION ? "." + SECTION : "") + (LANG === "en" ? "" : "." + LANG) + ".json";
  var idx = null, loading = false;

  var css = document.createElement("style");
  css.textContent =
    ".site-search{position:relative;display:flex;align-items:center}" +
    ".site-search input{width:150px;max-width:44vw;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);color:#f4efe9;border-radius:999px;padding:7px 12px;font:inherit;font-size:.9rem;outline:none;transition:width .18s,border-color .18s}" +
    ".site-search input:focus{width:210px;border-color:#ff8a4d}" +
    ".site-search input::placeholder{color:rgba(244,239,233,.5)}" +
    ".ss-panel{position:absolute;top:calc(100% + 8px);right:0;width:min(360px,86vw);background:#1b1512;border:1px solid rgba(255,255,255,.14);border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.55);padding:6px;z-index:200;max-height:min(70vh,460px);overflow:auto;display:none}" +
    ".ss-panel.open{display:block}" +
    ".ss-panel a{display:block;padding:10px 12px;border-radius:10px;color:#f4efe9;text-decoration:none}" +
    ".ss-panel a:hover,.ss-panel a.ss-active{background:rgba(255,138,77,.14)}" +
    ".ss-panel a b{color:#ff8a4d;font-weight:600;display:block;font-size:.95rem}" +
    ".ss-panel a span{color:rgba(244,239,233,.62);font-size:.82rem;display:block;margin-top:2px;line-height:1.35}" +
    ".ss-empty{padding:14px 12px;color:rgba(244,239,233,.55);font-size:.88rem}";
  document.head.appendChild(css);

  function decode(s) {
    var t = document.createElement("textarea");
    t.innerHTML = s;
    return t.value;
  }

  function load(cb) {
    if (idx) return cb(idx);
    if (loading) return;
    loading = true;
    var syn = LANG === "en" ? fetch("/assets/search-synonyms.json").then(function (r) { return r.json(); }).catch(function () { return {}; }) : Promise.resolve({});
    Promise.all([fetch(INDEX_URL).then(function (r) { return r.json(); }), syn]).then(function (v) {
      idx = v[0]; SYN = v[1]; loading = false; cb(idx);
    }).catch(function () { loading = false; });
  }

  function search(q) { return rank(idx, q, SYN); }

  function build() {
    var nav = document.querySelector("header.nav .wrap") || document.querySelector("header .wrap");
    if (!nav) return;
    var box = document.createElement("div");
    box.className = "site-search";
    var input = document.createElement("input");
    input.type = "search";
    input.placeholder = UI.i18nSearch || "Search the guide...";
    input.setAttribute("aria-label", UI.i18nSearch || "Search the Projector Pilot guide");
    var panel = document.createElement("div");
    panel.className = "ss-panel";
    box.appendChild(input);
    box.appendChild(panel);
    nav.appendChild(box);

    var active = -1, results = [];
    function render() {
      var q = input.value.trim();
      if (!q) { panel.classList.remove("open"); panel.innerHTML = ""; return; }
      results = search(q);
      active = -1;
      if (!results.length) {
        panel.innerHTML = '<div class="ss-empty">' + (UI.i18nEmpty || "No matches for") + ' &ldquo;' + q.replace(/</g, "&lt;") + '&rdquo;</div>';
      } else {
        panel.innerHTML = results.map(function (p) {
          return '<a href="' + p.u + '"><b>' + decode(p.t) + "</b><span>" + decode(p.d) + "</span></a>";
        }).join("");
      }
      panel.classList.add("open");
    }
    input.addEventListener("input", function () { load(render); });
    input.addEventListener("focus", function () { if (input.value.trim()) load(render); });
    input.addEventListener("keydown", function (e) {
      var links = panel.querySelectorAll("a");
      if (e.key === "ArrowDown") { e.preventDefault(); active = Math.min(active + 1, links.length - 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); active = Math.max(active - 1, 0); }
      else if (e.key === "Enter") { if (active >= 0 && links[active]) { window.location = links[active].getAttribute("href"); } return; }
      else if (e.key === "Escape") { panel.classList.remove("open"); input.blur(); return; }
      links.forEach(function (l, i) { l.classList.toggle("ss-active", i === active); });
    });
    document.addEventListener("click", function (e) { if (!box.contains(e.target)) panel.classList.remove("open"); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();
