/* Pracownia JUKA — galerie, próbki na stronie głównej i podgląd zdjęć.
   Zdjęcia i lista plików pochodzą z osobnego repozytorium (galeria),
   które samo buduje manifest.json po każdym dodaniu zdjęć. */

// Adres galerii (GitHub Pages repozytorium PracowniaJuka-galeria).
// Jeśli kiedyś przeniesiesz galerię pod własną domenę, zmień tylko tę linię.
const GALLERY_BASE = "https://mmaterski123.github.io/PracowniaJuka-galeria/";

const url = (rel) => rel.startsWith("assets/") ? rel : GALLERY_BASE + rel.split("/").map(encodeURIComponent).join("/");

let manifestPromise = null;
function loadManifest() {
  if (!manifestPromise) {
    manifestPromise = fetch(GALLERY_BASE + "manifest.json", { cache: "no-cache" })
      .then((r) => {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      });
  }
  return manifestPromise;
}

function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (n === 1) return one;
  if (m10 >= 2 && m10 <= 4 && !(m100 >= 12 && m100 <= 14)) return few;
  return many;
}

const fold = (s) =>
  (s || "").toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) node.append(c);
  return node;
}

/* ---------- Wybór modelu i wzoru (zapamiętany między stronami) ---------- */
// Wybór trzymamy w sessionStorage (do zamknięcia karty) i przekazujemy w adresie
// (?model=...&wzor=...), więc linki działają też po skopiowaniu.
const Choice = {
  key: "juka.wybor",
  get() {
    try { return JSON.parse(sessionStorage.getItem(this.key)) || {}; } catch { return {}; }
  },
  set(part) {
    const v = Object.assign(this.get(), part);
    try { sessionStorage.setItem(this.key, JSON.stringify(v)); } catch {}
    return v;
  },
  clear() {
    try { sessionStorage.removeItem(this.key); } catch {}
  },
};

const withParams = (pageName, params, hash = "") => {
  const q = new URLSearchParams({model: "", wzor: "", ...Choice.get(), ...params}).toString();
  return pageName + (q ? "?" + q : "") + hash;
};

(function ingestChoice() {
  const p = new URLSearchParams(location.search);
  const upd = {};
  if (p.has("model")) upd.model = p.get("model").slice(0, 120);
  if (p.has("wzor")) upd.wzor = p.get("wzor").slice(0, 120);
  if (Object.keys(upd).length) {
    Choice.set(upd);
    // Adres zapytania można udostępnić. Galeria po odświeżeniu korzysta z bieżącego wyboru.
    if (!document.querySelector("#zapytanie")) {
      history.replaceState(null, "", location.pathname + location.hash);
    }
  }
})();

function buildSubject(model, wzor) {
  if (model && wzor) return `Zapytanie: ${model} we wzorze „${wzor}”`;
  if (model) return `Zapytanie o model „${model}”`;
  if (wzor) return `Zapytanie o wzór „${wzor}”`;
  return "Szycie na zamówienie";
}

/* Pasek „Twój wybór” na stronach realizacji, katalogu i stuptutów */
function renderSelection() {
  const box = document.getElementById("twoj-wybor");
  if (!box) return;
  const c = Choice.get();
  if (!c.model && !c.wzor) { box.hidden = true; return; }
  box.hidden = false;
  const part = (label, value, href) => [
    el("span", {}, [label + ": ", el("strong", { text: value || "nie wybrano" })]),
    el("a", { href, text: value ? "zmień" : "wybierz" }),
  ];
  const clear = el("button", { type: "button", class: "tw-clear", text: "Wyczyść" });
  clear.addEventListener("click", () => { Choice.clear(); renderSelection(); productLinks(); });
  box.replaceChildren(
    el("b", { text: "Twój wybór" }),
    ...part("Model", c.model, "gotowe-produkty.html"),
    ...part("Wzór", c.wzor, "katalog-wzorow.html"),
    el("a", { class: "button", href: withParams("index.html", c, "#zapytanie"), text: "Zapytaj o ten wybór" }),
    clear,
  );
}
renderSelection();

/* ---------- Menu na telefonie ---------- */
const toggle = document.querySelector(".nav-toggle");
if (toggle) {
  const nav = document.getElementById("menu");
  toggle.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    toggle.setAttribute("aria-expanded", String(open));
  });
}

/* ---------- Galeria: układ kolumnowy ---------- */
function Gallery(root, items, opts) {
  this.root = root;
  this.all = items;
  this.view = items;
  this.opts = opts;
  this.cols = 0;
  this.render();
  let t;
  new ResizeObserver(() => {
    clearTimeout(t);
    t = setTimeout(() => this.cols !== this.colCount() && this.render(), 120);
  }).observe(root);
}

Gallery.prototype.colCount = function () {
  const w = this.root.clientWidth || 320;
  return Math.max(2, Math.min(6, Math.floor((w + 16) / (this.opts.minCard + 16))));
};

Gallery.prototype.render = function () {
  this.cols = this.colCount();
  if (document.body.dataset.collection === "wzory") {
    const grid = el("div", {class:"samples"}, this.view.map((item,i)=>this.card(item,i)));
    this.root.replaceChildren(grid);
    this.root.setAttribute("aria-busy","false");
    return;
  }
  const heights = new Array(this.cols).fill(0);
  const cols = heights.map(() => el("div", { class: "col" }));
  this.view.forEach((item, idx) => {
    let k = 0;
    for (let i = 1; i < this.cols; i++) if (heights[i] < heights[k]) k = i;
    cols[k].append(this.card(item, idx));
    heights[k] += item.h / item.w + (this.opts.captions ? 0.22 : 0.04);
  });
  const wrap = el("div", { class: "columns" }, cols);
  this.root.replaceChildren(wrap);
  this.root.setAttribute("aria-busy", "false");
};

Gallery.prototype.card = function (item, idx) {
  const img = el("img", {
    src: url(item.thumb),
    alt: item.name || this.opts.fallbackAlt,
    width: item.w, height: item.h, loading: "lazy", decoding: "async",
  });
  const btn = el("button", { type: "button", class: "card-btn", "aria-label": "Powiększ: " + (item.name || this.opts.fallbackAlt) }, img);
  btn.addEventListener("click", () => Lightbox.open(this.view, idx, this.opts, btn));
  const fig = el("figure", { class: "card" }, btn);
  if (this.opts.captions && item.name) fig.append(el("figcaption", { text: item.name }));
  return fig;
};

Gallery.prototype.filter = function (q) {
  const f = fold(q.trim());
  this.view = f ? this.all.filter((i) => fold(i.name).includes(f)) : this.all;
  this.render();
  return this.view.length;
};

/* ---------- Podgląd zdjęcia (lightbox) ---------- */
const Lightbox = {
  dlg: null, items: [], i: 0, opts: null, opener: null, token: 0,

  build() {
    const d = el("dialog", { class: "lightbox", "aria-label": "Podgląd zdjęcia" });
    d.innerHTML =
      '<button type="button" class="lb-btn lb-close" aria-label="Zamknij">×</button>' +
      '<button type="button" class="lb-btn lb-prev" aria-label="Poprzednie zdjęcie">‹</button>' +
      '<button type="button" class="lb-btn lb-next" aria-label="Następne zdjęcie">›</button>' +
      '<div class="lb-inner"><div class="lb-stage"><img alt=""></div>' +
      '<div class="lb-bar"><p class="lb-title"></p><div class="lb-actions"></div></div></div>';
    document.body.append(d);
    d.querySelector(".lb-close").onclick = () => d.close();
    d.querySelector(".lb-prev").onclick = () => this.go(-1);
    d.querySelector(".lb-next").onclick = () => this.go(1);
    d.addEventListener("click", (e) => {
      if (e.target === d || e.target.classList.contains("lb-inner") || e.target.classList.contains("lb-stage")) d.close();
    });
    d.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") this.go(-1);
      if (e.key === "ArrowRight") this.go(1);
    });
    d.addEventListener("close", () => {
      document.body.style.overflow = "";
      if (this.opener) this.opener.focus();
    });
    let x0 = null;
    d.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    d.addEventListener("touchend", (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 50) this.go(dx < 0 ? 1 : -1);
      x0 = null;
    });
    this.dlg = d;
  },

  open(items, i, opts, opener) {
    if (!this.dlg) this.build();
    this.items = items; this.i = i; this.opts = opts; this.opener = opener;
    document.body.style.overflow = "hidden";
    this.dlg.showModal();
    this.show();
  },

  go(step) {
    const n = this.items.length;
    this.i = (this.i + step + n) % n;
    this.show();
  },

  show() {
    const item = this.items[this.i];
    const d = this.dlg, img = d.querySelector(".lb-stage img");
    const title = item.name || "";
    const single = this.items.length < 2;
    d.querySelector(".lb-prev").hidden = single;
    d.querySelector(".lb-next").hidden = single;
    const t = d.querySelector(".lb-title");
    t.textContent = title; t.hidden = !title;

    // najpierw miniatura (jest już w pamięci), potem pełna jakość
    const mine = ++this.token;
    img.alt = title || this.opts.fallbackAlt;
    img.src = url(item.thumb);
    const big = new Image();
    big.onload = () => { if (mine === this.token) img.src = big.src; };
    big.src = url(item.full);
    [1, -1].forEach((s) => {
      const nb = this.items[(this.i + s + this.items.length) % this.items.length];
      if (nb) new Image().src = url(nb.full);
    });

    // przyciski akcji zależą od galerii (zapytanie, wybór wzoru, ...)
    d.querySelector(".lb-actions").replaceChildren(
      ...this.opts.actions(item).map((a) =>
        el("a", { class: "button" + (a.primary ? "" : " button-ghost"), href: a.href, text: a.label })));
  },
};

/* ---------- Strony galerii ---------- */
const CONFIG = {
  wzory: {
    minCard: 170, captions: true, fallbackAlt: "Wzór",
    actions: (i) => [{
      label: Choice.get().model ? "Wybierz ten wzór" : "Zapytaj o ten wzór",
      href: withParams("index.html", { wzor: i.name || "" }, "#zapytanie"), primary: true,
    }],
    nouns: ["wzór", "wzory", "wzorów"], empty: "Wzory pojawią się tutaj wkrótce.",
  },
  produkty: {
    minCard: 230, captions: true, fallbackAlt: "Produkt Pracowni JUKA",
    actions: (i) => {
      const a = [
        { label: "Zapytaj o ten produkt", href: withParams("index.html", { model: i.name || "" }, "#zapytanie"), primary: true },
        { label: "Wybierz inny wzór", href: withParams("katalog-wzorow.html", { model: i.name || "" }) },
      ];
      if (/^stuptuty/i.test(i.name || "")) a.push({ label: "Cena i rozmiar", href: withParams("stuptuty.html", { model: i.name }) });
      return a;
    },
    nouns: ["zdjęcie", "zdjęcia", "zdjęć"], empty: "Gotowe produkty pojawią się tutaj wkrótce.",
  },
};

async function initGallery(name) {
  const cfg = CONFIG[name];
  const host = document.getElementById("galeria");
  const counter = document.getElementById("licznik");
  let items;
  try {
    items = name === "produkty"
      ? await fetch("assets/przymiarka.json?v=2").then(r => r.json())
      : (await loadManifest()).collections[name] || [];
  } catch (e) {
    host.setAttribute("aria-busy", "false");
    host.replaceChildren(el("p", { class: "gallery-note" }, [
      "Nie udało się wczytać galerii. Odśwież stronę za chwilę albo ",
      el("a", { href: "index.html#kontakt", text: "napisz do mnie" }), ".",
    ]));
    return;
  }
  if (!items.length) {
    host.setAttribute("aria-busy", "false");
    host.replaceChildren(el("p", { class: "gallery-note", text: cfg.empty }));
    return;
  }

  if (name === "produkty") {
    const categories = new Map([
      ["pokrowce", ["Pokrowce na kije", /^Pokrowiec na kije/i]],
      ["nerki", ["Nerki", /^Nerka /i]],
      ["torby", ["Torby", /^Torba /i]],
      ["kominy-opaski", ["Kominy i opaski", /komin|opaska/i]]
    ]);
    const category = categories.get(new URLSearchParams(location.search).get("kategoria"));
    if (category) {
      const [title, matches] = category;
      items = items.filter(item => matches.test(item.name));
      document.querySelector("h1").textContent = title;
      document.title = title + " — Pracownia JUKA";
      document.querySelector(".category-back").hidden = false;
      document.querySelector(".draft-note").hidden = false;
      document.querySelector("#gallery-intro").hidden = true;
      if (!items.length) {
        host.setAttribute("aria-busy", "false");
        host.replaceChildren(el("a", {
          class: "button", text: "Zapytaj o " + title.toLowerCase(),
          href: withParams("index.html", {model: title === "Pokrowce na kije" ? "Pokrowiec na kije" : title}, "#zapytanie")
        }));
        return;
      }
    }
  }
  const gallery = new Gallery(host, items, cfg);
  const [one, few, many] = cfg.nouns;
  const total = items.length;
  counter.textContent = `${total} ${plural(total, one, few, many)}`;

  const search = document.getElementById("szukaj");
  if (search) {
    search.addEventListener("input", () => {
      const n = gallery.filter(search.value);
      if (!search.value.trim()) counter.textContent = `${total} ${plural(total, one, few, many)}`;
      else if (n) counter.textContent = `Znaleziono ${n} z ${total}`;
      else counter.textContent = "";
      if (!n) {
        host.replaceChildren(el("p", { class: "gallery-note" }, [
          "Nie ma takiego wzoru w katalogu. Masz własny projekt? ",
          el("a", { href: "jak-zamawiac.html", text: "Zobacz, jak zamawiać" }), ".",
        ]));
      }
    });
  }
}

const page = document.body.dataset;

if (page.collection) initGallery(page.collection);

const form = document.querySelector("#zapytanie");
if (form) {
  const f = form.elements;

  const notesKey = "juka.uwagi";
  let generated;
  function refresh() {
    const {model = "", wzor = ""} = Choice.get();
    f.model.value = model;
    f.wzor.value = wzor;
    try { f.wiadomosc.value = sessionStorage.getItem(notesKey) || ""; } catch {}
    const legacy = new URLSearchParams(location.search).get("temat");
    generated = (!model && !wzor && legacy) ? legacy.slice(0, 220) : buildSubject(model, wzor);
    f.temat.value = generated;
  }
  refresh();
  function updateChoice() {
    const model = f.model.value.trim(), wzor = f.wzor.value.trim();
    Choice.set({model, wzor});
    const automatic = !f.temat.value || f.temat.value === generated;
    generated = buildSubject(model, wzor);
    if (automatic) f.temat.value = generated;
    const url = new URL(location.href);
    for (const [key, value] of Object.entries({model, wzor})) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    url.searchParams.delete("temat");
    history.replaceState(null, "", url);
  }
  f.model.addEventListener("input", updateChoice);
  f.wzor.addEventListener("input", updateChoice);
  f.wiadomosc.addEventListener("input", () => {
    try { sessionStorage.setItem(notesKey, f.wiadomosc.value); } catch {}
  });
  document.getElementById("reset-choice").onclick = () => {
    f.model.value = f.wzor.value = "";
    updateChoice();
    status.textContent = "Wybór wyczyszczony.";
  };
  const resetAll = document.getElementById("reset-all");
  if (resetAll) {
    resetAll.disabled = false;
    resetAll.onclick = () => {
      form.reset();
      updateChoice();
      Choice.clear();
      try { sessionStorage.removeItem(notesKey); } catch {}
      status.textContent = "Formularz wyczyszczony.";
    };
  }
  window.addEventListener("pageshow", e => { if (e.persisted) refresh(); });
  const status = form.querySelector("[role=status]");
  form.querySelector("button[type=submit]").disabled = false;
  form.onsubmit = event => {
    event.preventDefault();
    // Po podłączeniu wysyłki czyść formularz dopiero po potwierdzeniu odbioru.
    status.textContent = "To tylko makieta. Wiadomość nie została wysłana.";
  };
  form.addEventListener("input", () => { status.textContent = ""; });
}

/* Strona stuptutów: przyciski ustawiają model „Stuptuty”, jeśli nie wybrano innego zdjęcia stuptutów */
function productLinks() {
  const {model = ""} = Choice.get();
  document.querySelectorAll("[data-default-model]").forEach(a => {
    const target = new URL(a.href);
    a.href = withParams(target.pathname, {
      model: /^stuptuty/i.test(model) ? model : a.dataset.defaultModel
    }, target.hash);
  });
}
productLinks();
window.addEventListener("pageshow", e => {
  if (e.persisted) {
    renderSelection();
    productLinks();
  }
});

/* Warianty zdjęć w wersji beta */
const collage = document.querySelector(".hero-media");
if (collage) {
  const sets = {
    stuptuty: Array.from(collage.querySelectorAll("img"), img => [img.getAttribute("src").slice(7), img.alt]),
    teren: [["las.jpg","Na leśnej ścieżce"],["woda.jpg","Różowa kurtka nad wodą"],["laka.jpg","Na łące z kijkami"]],
    detale: [["juka-4.webp","Nerka z górskim krajobrazem"],["trasa45.jpg","Stuptuty na trasie"],["juka-20.webp","Stuptuty z granatowym lasem we mgle"]]
  };
  const selectSet = key => {
    if (!Object.hasOwn(sets,key)) return;
    collage.dataset.set = key;
    collage.querySelectorAll("img").forEach((img,i) => {
      const [file,alt] = sets[key][i];
      img.src = "assets/" + file;
      img.alt = alt;
    });
    document.querySelectorAll(".variants button").forEach(btn =>
      btn.setAttribute("aria-pressed",String(btn.dataset.set === key)));
  };
  const variants = document.querySelector(".variants");
  selectSet(new URLSearchParams(location.search).get("kadr") || "stuptuty");
  variants.onclick = e => {
    const key = e.target.dataset.set;
    if (!key) return;
    selectSet(key);
    const target = new URL(location.href);
    target.searchParams.set("kadr",key);
    history.replaceState(null,"",target);
  };
}

const homeLink = document.querySelector(".site-header .brand");
if (homeLink) {
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") homeLink.classList.add("tip-off");
  });
  for (const event of ["pointerenter", "focus"]) {
    homeLink.addEventListener(event, () => homeLink.classList.remove("tip-off"));
  }
}
