// O Advento da Lumi (advento.html): 24 números sobre o cenário; cada dia abre um desenho para pintar com o dedo.
// Pintar: tocar numa zona do SVG enche-a com a cor escolhida. As cores ficam no telemóvel (localStorage "advento-v4").
// Depois: guardar (PNG), imprimir (pintado ou por pintar) ou enviar para o mural (Sheet; aparece logo, o Jose esconde com "não" em publicar).
// Testes: ?dia=7 (simula 7 de dezembro; ?dia=0 antes, ?dia=30 depois) · ?editar=1 (pôr os números) · ?mural-teste (6 exemplos).
// SPEC: notas/projetos/website/advento/SPEC_advento.md

(() => {
const N_DIAS = 24;
const P = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const ler = (k, def) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } };
const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

// ---------- Datas (Lisboa) ----------
// fase: "antes" (até 30/11) · "durante" (1–24/12) · "depois" (25/12–6/1: tudo aberto) · "fim" (até ao próximo Natal)
function quando() {
  const d = P.get("dia");
  if (d !== null && /^\d+$/.test(d)) {
    const n = Number(d);
    if (n === 0) return { fase: "antes", dia: 0, texto: "30 de novembro" };
    if (n <= N_DIAS) return { fase: "durante", dia: n, texto: n + " de dezembro" };
    return { fase: "depois", dia: N_DIAS, texto: Math.min(n, 31) + " de dezembro" };
  }
  const [, m, dd] = hojeISO().split("-").map(Number);
  const texto = dd + " de " + MESES[m - 1];
  if (m === 12 && dd <= N_DIAS) return { fase: "durante", dia: dd, texto };
  if ((m === 12) || (m === 1 && dd <= 6)) return { fase: "depois", dia: N_DIAS, texto };
  if (m === 11) return { fase: "antes", dia: 0, texto };
  return { fase: "fim", dia: 0, texto };
}
const Q = quando();
const aberto = n => (Q.fase === "durante" && n <= Q.dia) || Q.fase === "depois";
const diasDoMural = Q.fase === "durante" ? Q.dia : Q.fase === "antes" ? 0 : N_DIAS;

// ---------- Cores guardadas ----------
const CHAVE = "advento-v4";
const pinturas = () => ler(CHAVE, {});
const CHAVE_TRACOS = "advento-tracos-v4";   // pincel: { "7": "#e53935|10,20 14,25;#1e5bd8|…" }
const pintou = n => (pinturas()[n] || []).some(c => c && c.toLowerCase() !== "#fff" && c.toLowerCase() !== "#ffffff") || !!ler(CHAVE_TRACOS, {})[n];

// O mesmo "votante" da ementa (um id por telemóvel). Se não existir, cria.
function votante() {
  let id = null;
  try { id = localStorage.getItem("ementa-votante"); } catch (e) {}
  if (!id) { id = Math.random().toString(36).slice(2) + Date.now().toString(36); try { localStorage.setItem("ementa-votante", id); } catch (e) {} }
  return id;
}

// ---------- Desenhos (SVG) ----------
const desenhos = {};
const ficheiro = n => "img/advento/desenhos/dia-" + String(n).padStart(2, "0") + ".svg?v=4";   // v4 (24/11): 1 área = 1 zona — as cores antigas não servem
function desenho(n) {
  if (!desenhos[n]) desenhos[n] = fetch(ficheiro(n)).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); });
  return desenhos[n];
}
// Cria o <svg> do dia com as cores dadas. Zonas por ordem z1, z2… (é o que se guarda).
// Pincel: os traços ficam numa camada entre as zonas e as linhas pretas (as linhas ficam sempre por cima).
const NS = "http://www.w3.org/2000/svg", TAMANHOS = [12, 26, 48];   // pincel: fino, médio, grosso (unidades do desenho 600×800)
let nClip = 0;
function caminho(pts) { return pts.length ? "M" + pts.map(p => p.join(" ")).join(" L") + (pts.length === 1 ? " L" + pts[0].join(" ") : "") : ""; }
function novoTraco(camada, cor, pts, w = 22) {
  const p = document.createElementNS(NS, "path");
  p.setAttribute("fill", "none"); p.setAttribute("stroke", cor); p.setAttribute("stroke-width", w); p.dataset.w = w;
  p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round");
  p.dataset.cor = cor; p.pontos = pts; p.setAttribute("d", caminho(pts));
  camada.appendChild(p);
  return p;
}
// Texto de cada traço: "#cor,largura|x,y x,y …" (os antigos não têm largura: 22).
// Balde por cima do pincel: um "remendo" com a forma da zona (sem as zonas que estão por cima dela), na camada do pincel.
// Assim o balde tapa a tinta do pincel dentro dessa zona. No texto guardado: "#cor,0|índice da zona".
function novoRemendo(svg, camada, zonas, i, cor) {
  const z = zonas[i];
  if (!z) return null;
  const id = "adv-m-" + (++nClip), mask = document.createElementNS(NS, "mask");
  mask.id = id; mask.setAttribute("maskUnits", "userSpaceOnUse");
  [["x", 0], ["y", 0], ["width", 600], ["height", 800]].forEach(([k, v]) => mask.setAttribute(k, v));
  zonas.slice(i).forEach((o, k) => {
    const c = o.cloneNode(false); c.removeAttribute("id"); c.removeAttribute("class"); c.setAttribute("fill", k ? "#000" : "#fff");
    mask.appendChild(c);
  });
  svg.querySelector("defs").appendChild(mask);
  const r = document.createElementNS(NS, "rect");
  [["x", 0], ["y", 0], ["width", 600], ["height", 800]].forEach(([k, v]) => r.setAttribute(k, v));
  r.setAttribute("fill", cor); r.setAttribute("mask", `url(#${id})`);
  r.dataset.cor = cor; r.dataset.remendo = i;
  camada.appendChild(r);
  return r;
}
const pedacoTexto = (p, passo = 1) => p.dataset.remendo != null ? p.dataset.cor + ",0|" + p.dataset.remendo
  : p.dataset.cor + "," + p.dataset.w + "|" + p.pontos.filter((q, i, a) => i % passo === 0 || i === a.length - 1).map(q => q.join(",")).join(" ");
const tracosTexto = (camada, passo) => [...camada.children].map(p => pedacoTexto(p, passo)).join(";");
function lerTracos(texto) {
  return String(texto || "").split(";").filter(Boolean).map(t => {
    const [corW, pts] = t.split("|"), [cor, w] = String(corW).split(",");
    const lista = String(pts || "").split(" ").filter(Boolean).map(q => q.split(",").map(Number));
    if (Number(w) === 0) return { cor, remendo: Math.floor(Number(pts)), pts: [[0]] };
    return { cor, w: Math.min(80, Math.max(4, Number(w) || 22)), pts: lista };
  }).filter(t => /^#[0-9a-f]{3,6}$/i.test(t.cor) && t.pts.length && (t.remendo == null || t.remendo >= 0));
}
function montar(texto, cores, tracos) {
  const doc = new DOMParser().parseFromString(texto, "image/svg+xml");
  const svg = document.importNode(doc.documentElement, true);
  const zonas = [...svg.querySelectorAll(".zona")].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
  zonas.forEach((z, i) => { if (cores && cores[i]) z.setAttribute("fill", cores[i]); });
  // camada do pincel, cortada pela moldura do desenho (zona z1)
  const id = "adv-clip-" + (++nClip), defs = document.createElementNS(NS, "defs"), clip = document.createElementNS(NS, "clipPath");
  clip.id = id;
  if (zonas[0]) { const forma = zonas[0].cloneNode(false); forma.removeAttribute("id"); forma.removeAttribute("class"); clip.appendChild(forma); } defs.appendChild(clip); svg.insertBefore(defs, svg.firstChild);
  const camada = document.createElementNS(NS, "g");
  camada.setAttribute("class", "tracos"); camada.setAttribute("pointer-events", "none"); camada.setAttribute("clip-path", `url(#${id})`);
  const linhas = svg.querySelector("#linhas");
  svg.insertBefore(camada, linhas);
  lerTracos(tracos).forEach(t => t.remendo != null ? novoRemendo(svg, camada, zonas, t.remendo, t.cor) : novoTraco(camada, t.cor, t.pts, t.w));
  const meta = svg.querySelector("metadata");
  let info = {};
  try { info = JSON.parse(meta ? meta.textContent : "{}"); } catch (e) {}
  if (meta) meta.remove();
  svg.removeAttribute("width"); svg.removeAttribute("height");
  return { svg, zonas, info, camada };
}

// ---------- Calendário ----------
const cena = $("adv-cena"), numeros = $("adv-numeros"), balao = $("adv-balao");
const pc = matchMedia("(min-width: 768px)");
let posicoes = null;

function provisorias() {   // se o JSON falhar: grelha espalhada
  const l = [];
  for (let i = 0; i < N_DIAS; i++) l.push({ dia: i + 1, x: 10 + (i % 6) * 16 + (Math.floor(i / 6) % 2) * 8, y: 14 + Math.floor(i / 6) * 22 });
  return { pc: l, telemovel: l };
}

function desenharNumeros() {
  if (EDITAR) return;
  const lista = (posicoes && posicoes[pc.matches ? "pc" : "telemovel"]) || [];
  numeros.innerHTML = "";
  lista.forEach(p => {
    const n = p.dia, b = document.createElement("button");
    b.type = "button"; b.className = "adv-num"; b.textContent = n; b.dataset.dia = n;
    b.style.left = p.x + "%"; b.style.top = p.y + "%";
    if (Q.fase === "durante" && n === Q.dia) { b.classList.add("hoje"); b.setAttribute("aria-label", "Dia " + n + ", hoje"); }
    else if (aberto(n)) {
      b.classList.add("passado"); b.setAttribute("aria-label", "Dia " + n + (pintou(n) ? ", já pintado" : ""));
      if (pintou(n)) b.insertAdjacentHTML("beforeend", '<span class="feito" aria-hidden="true">✓</span>');
    } else {
      b.classList.add("futuro"); b.setAttribute("aria-label", "Dia " + n + ", ainda fechado");   // esbatido chega (sem cadeado)
    }
    b.addEventListener("click", () => aberto(n) ? abrir(n) : aindaNao(b, n));
    numeros.appendChild(b);
  });
}

let balaoT = 0;
function aindaNao(b, n) {
  b.classList.remove("abana"); void b.offsetWidth; b.classList.add("abana");
  const txt = Q.fase === "antes" ? "Ainda não! O Advento começa a 1 de dezembro." : Q.fase === "fim" ? "Até ao próximo Natal!" : "Ainda não! Volta no dia " + n + ".";
  balao.querySelector("span").textContent = txt;
  // O balão fica sempre todo dentro do cenário (largura fixa, centrado no número quando cabe).
  const w = cena.clientWidth, meio = Math.min(w - 8 - 115, Math.max(8 + 115, parseFloat(b.style.left) / 100 * w));
  balao.style.left = meio + "px"; balao.style.top = b.style.top;
  if (parseFloat(b.style.top) < 22) balao.style.transform = "translate(-50%, 36px)"; else balao.style.transform = "";
  balao.hidden = false;
  clearTimeout(balaoT); balaoT = setTimeout(() => { balao.hidden = true; }, 2600);
}

function cabecalho() {
  $("adv-data").textContent = Q.texto;
  const estado = $("adv-estado"), botao = $("adv-abrir-hoje");
  if (Q.fase === "antes") { estado.textContent = "O Advento começa a 1 de dezembro!"; estado.hidden = false; }
  if (Q.fase === "fim") { estado.textContent = "Até ao próximo Natal! O mural continua aqui em baixo."; estado.hidden = false; }
  if (Q.fase === "durante") { botao.textContent = "Abrir o dia " + Q.dia + " →"; botao.hidden = false; botao.onclick = () => abrir(Q.dia); }
  if (Q.fase === "depois") { estado.textContent = "Os 24 desenhos estão abertos. Escolhe um!"; estado.hidden = false; }
}

// ---------- Ecrã de pintar ----------
const CORES = [
  ["#e53935", "vermelho"], ["#2e7d32", "verde-escuro"], ["#8bc34a", "verde-claro"], ["#fdd835", "amarelo"], ["#fb8c00", "laranja"],
  ["#1e5bd8", "azul"], ["#64b5f6", "azul-claro"], ["#8e44ad", "roxo"], ["#f48fb1", "rosa"], ["#8d5a3b", "castanho"],
  ["#f6c9a0", "pele"], ["#9e9e9e", "cinzento"], ["#ffffff", "branco"], ["#d4a017", "dourado"], ["#1f1a14", "preto"],
];
const ecra = $("adv-pintar"), folha = $("adv-folha"), paleta = $("adv-paleta");
let atual = null;   // { dia, zonas, svg, cores, pilha }
let corEscolhida = ler("advento-cor", CORES[0][0]);
let som = ler("advento-som", true);

CORES.forEach(([c, nome]) => {
  const b = document.createElement("button");
  b.type = "button"; b.className = "adv-cor"; b.setAttribute("role", "radio"); b.setAttribute("aria-label", nome); b.dataset.cor = c;
  b.innerHTML = `<i style="background:${c}${c === "#d4a017" ? ";background-image:linear-gradient(135deg,#f7e08a,#d4a017 55%,#9c7410)" : ""}"></i>`;
  b.addEventListener("click", () => escolherCor(c));
  paleta.appendChild(b);
});
function escolherCor(c) {
  corEscolhida = c; gravar("advento-cor", c);
  document.querySelectorAll(".adv-ferramenta .adv-ponto").forEach(p => { p.style.background = c; });
  paleta.querySelectorAll(".adv-cor").forEach(b => {
    const sim = b.dataset.cor === c;
    b.setAttribute("aria-checked", sim);
    b.querySelector("i").textContent = sim ? "✓" : "";
    b.querySelector("i").style.color = ["#ffffff", "#fdd835", "#f6c9a0", "#8bc34a", "#64b5f6", "#f48fb1"].includes(b.dataset.cor) ? "#1f1a14" : "#fff";
  });
}
escolherCor(corEscolhida);

// Som curto gerado (sem ficheiros). Cada cor tem a sua nota.
let audio = null;
function tocar(i = 0, festa = false) {
  if (!som) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const notas = festa ? [523, 659, 784, 1047] : [392 + i * 22];
    notas.forEach((f, k) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + k * .09;
      o.type = "triangle"; o.frequency.value = f;
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.18, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + .22);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .25);
    });
  } catch (e) {}
}
function mostrarSom() { $("adv-som").textContent = som ? "🔊" : "🔇"; $("adv-som").setAttribute("aria-label", som ? "Som ligado" : "Som desligado"); }
$("adv-som").addEventListener("click", () => { som = !som; gravar("advento-som", som); mostrarSom(); });
mostrarSom();

async function abrir(n, semHistoria) {
  fecharFolhas();
  $("adv-dia").textContent = "Dia " + n;
  folha.innerHTML = "";
  ecra.hidden = false;
  document.documentElement.classList.add("adv-aberto");
  if (!semHistoria) history.pushState({ advento: n }, "");
  atual = { dia: n, zonas: [], svg: null, pilha: [], festejado: false, versao: 0 }; foto = null;
  let texto;
  try { texto = await desenho(n); }
  catch (e) {
    folha.innerHTML = '<div class="adv-a-chegar"><img src="img/mascote/pensa.webp" alt="" width="110" height="136">Desenho a chegar 🎨<br><small>Volta mais logo!</small></div>';
    paleta.parentElement.hidden = true;
    return;
  }
  paleta.parentElement.hidden = false;
  const guardadas = pinturas()[n] || [];
  const m = montar(texto, guardadas, ler(CHAVE_TRACOS, {})[n]);
  atual.svg = m.svg; atual.zonas = m.zonas; atual.info = m.info; atual.camada = m.camada;
  atual.festejado = completo();
  // Passos do Desfazer guardados: [i, corAntes] = balde na zona i; ["t"] = um traço do pincel (os últimos traços, por ordem).
  const passos = ler(CHAVE_PASSOS, {})[n] || [], tracos = [...m.camada.children];
  let k = tracos.length - passos.filter(x => x[0] === "t").length;
  // ["t"] = traço; ["t", i, corAntes] = balde por cima do pincel (remendo + cor da zona); [i, corAntes] = balde.
  atual.pilha = passos.map(x => x[0] === "t" ? (tracos[k] ? { t: tracos[k++], z: x[1] != null ? m.zonas[x[1]] : undefined, antes: x[2] } : null) : (m.zonas[x[0]] ? { z: m.zonas[x[0]], antes: x[1] } : null)).filter(Boolean);
  m.svg.setAttribute("width", 600); m.svg.setAttribute("height", 800);   // tamanho próprio: o desenho cabe sem bordas a mais
  m.svg.setAttribute("role", "img"); m.svg.setAttribute("aria-label", m.info.titulo || "Desenho do dia " + n);
  folha.appendChild(m.svg);
  m.svg.addEventListener("pointerdown", e => ferramenta === "pincel" ? comecarTraco(e) : baldeToque(e));
  m.svg.addEventListener("contextmenu", e => e.preventDefault());
}

// ---------- Lupa ----------
// Dedo em cima do desenho mais de 300 ms → aparece uma lupa por cima do dedo, com uma cruz no ponto exato.
// Só com toque longo: o dedo fica parado 300 ms. Se o dedo mexe antes disso, não há lupa nesse toque.
// Balde: toque rápido pinta logo; toque longo → a lupa aparece, pode-se deslizar para acertar, e pinta ao levantar.
// Pincel: pinta como sempre; com toque longo a lupa aparece e segue o dedo. Desaparece ao levantar o dedo.
// Rápida: no início do toque tira-se uma "fotografia" do desenho (2 imagens: cores e linhas pretas);
// a lupa só corta e aumenta essa imagem num <canvas>, uma vez por ecrã (requestAnimationFrame).
const LUPA_D = 120, LUPA_ZOOM = 2.5, LUPA_ESPERA = 300, PARADO = 10, FOTO = 3;   // PARADO: px que o dedo pode mexer e ainda ser toque longo   // fotografia a 1800×2400
const lupa = document.createElement("canvas"), dpr = Math.min(3, window.devicePixelRatio || 1);
lupa.className = "adv-lupa"; lupa.hidden = true; lupa.setAttribute("aria-hidden", "true");
lupa.width = lupa.height = Math.round(LUPA_D * dpr); lupa.style.width = lupa.style.height = LUPA_D + "px";
document.body.appendChild(lupa);
const cl = lupa.getContext("2d");
let foto = null, geo = null, alvoLupa = null, quadroLupa = 0;
function imagemSVG(svg, soLinhas) {
  const c = svg.cloneNode(true), l = c.querySelector("#linhas");
  c.setAttribute("width", 600 * FOTO); c.setAttribute("height", 800 * FOTO);
  if (soLinhas) [...c.children].forEach(k => { if (k !== l && k.tagName.toLowerCase() !== "defs") k.remove(); });
  else if (l) l.remove();
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(c)], { type: "image/svg+xml" }));
  const img = new Image();
  img.onload = () => { URL.revokeObjectURL(url); img.pronta = true; if (!lupa.hidden && !quadroLupa) quadroLupa = requestAnimationFrame(desenharLupa); };
  img.src = url;
  return img;
}
// No início de cada toque: medidas do desenho no ecrã + fotografia (só se o desenho mudou).
function prepararLupa() {
  const m = atual.svg.getScreenCTM(), caixa = atual.svg.getBoundingClientRect();
  geo = m && caixa.width ? { inv: m.inverse(), escala: caixa.width / 600 } : null;
  if (!foto || foto.v !== atual.versao) {
    const v = atual.versao, svg = atual.svg;
    foto = { v };
    setTimeout(() => { if (foto && foto.v === v && atual && atual.svg === svg) { foto.base = imagemSVG(svg, false); foto.linhas = imagemSVG(svg, true); } }, 0);
  }
}
function mostrarLupa(x, y, traco) {
  if (!geo) return;
  alvoLupa = { x, y, traco };
  let cy = y - 110; if (cy - LUPA_D / 2 < 4) cy = y + 110;   // por cima do dedo; sem espaço em cima, fica por baixo
  const cx = Math.min(innerWidth - LUPA_D / 2 - 4, Math.max(LUPA_D / 2 + 4, x));
  lupa.style.transform = `translate3d(${cx - LUPA_D / 2}px, ${cy - LUPA_D / 2}px, 0)`;
  lupa.hidden = false;
  if (!quadroLupa) quadroLupa = requestAnimationFrame(desenharLupa);
}
function desenharLupa() {
  quadroLupa = 0;
  const a = alvoLupa;
  if (!a || lupa.hidden || !geo) return;
  const q = new DOMPoint(a.x, a.y).matrixTransform(geo.inv), lado = LUPA_D / geo.escala / LUPA_ZOOM, k = lupa.width / lado;
  const sx = q.x - lado / 2, sy = q.y - lado / 2;
  cl.setTransform(1, 0, 0, 1, 0, 0); cl.fillStyle = "#fff"; cl.fillRect(0, 0, lupa.width, lupa.height);
  cl.setTransform(k, 0, 0, k, -sx * k, -sy * k);   // a partir daqui, desenha-se em unidades do desenho (600×800)
  const pedaco = img => { if (img && img.pronta) cl.drawImage(img, sx * FOTO, sy * FOTO, lado * FOTO, lado * FOTO, sx, sy, lado, lado); };
  pedaco(foto && foto.base);
  const t = a.traco;
  if (t && t.pontos.length) {   // o traço que se está a fazer (a fotografia não o tem todo)
    cl.strokeStyle = t.dataset.cor; cl.lineWidth = Number(t.dataset.w); cl.lineCap = cl.lineJoin = "round";
    cl.beginPath(); t.pontos.forEach(([px, py], i) => i ? cl.lineTo(px, py) : cl.moveTo(px, py));
    if (t.pontos.length === 1) cl.lineTo(t.pontos[0][0] + 0.01, t.pontos[0][1]);
    cl.stroke();
  }
  pedaco(foto && foto.linhas);
  // cruz no centro (preta com contorno branco)
  cl.setTransform(1, 0, 0, 1, 0, 0);
  const c = lupa.width / 2, r = 9 * dpr;
  cl.lineCap = "butt";
  [["#fff", 4.5 * dpr], ["#1f1a14", 2 * dpr]].forEach(([cor, w]) => {
    cl.strokeStyle = cor; cl.lineWidth = w; cl.beginPath();
    cl.moveTo(c - r, c); cl.lineTo(c + r, c); cl.moveTo(c, c - r); cl.lineTo(c, c + r); cl.stroke();
  });
}
function esconderLupa() { lupa.hidden = true; alvoLupa = null; }
// Balde: espera para saber se é toque rápido ou dedo carregado.
function baldeToque(e) {
  if (!atual || !atual.svg) return;
  e.preventDefault();
  const svg = atual.svg, x0 = e.clientX, y0 = e.clientY;
  let x = x0, y = y0, comLupa = false;
  try { svg.setPointerCapture(e.pointerId); } catch (z) {}
  prepararLupa();
  const abrirLupa = () => { if (!comLupa) { comLupa = true; mostrarLupa(x, y); } };
  const espera = setTimeout(abrirLupa, LUPA_ESPERA);
  const mexe = ev => {
    if (ev.pointerId !== e.pointerId) return;
    x = ev.clientX; y = ev.clientY;
    if (!comLupa && Math.hypot(x - x0, y - y0) > PARADO) clearTimeout(espera);   // mexeu antes dos 300 ms: não é toque longo, sem lupa
    if (comLupa) mostrarLupa(x, y);
  };
  const fim = ev => {
    if (ev.pointerId !== e.pointerId) return;
    clearTimeout(espera); esconderLupa();
    svg.removeEventListener("pointermove", mexe); svg.removeEventListener("pointerup", fim); svg.removeEventListener("pointercancel", fim);
    if (ev.type === "pointercancel") return;
    const alvo = comLupa ? document.elementFromPoint(x, y) : e.target;
    const z = alvo && svg.contains(alvo) ? alvo.closest(".zona") : null;
    if (z) pintarZona(z);
  };
  svg.addEventListener("pointermove", mexe); svg.addEventListener("pointerup", fim); svg.addEventListener("pointercancel", fim);
}

function cores() { return atual.zonas.map(z => z.getAttribute("fill") || "#fff"); }
// As cores e os passos do Desfazer ficam no telemóvel: ao reabrir o desenho, o Desfazer continua a funcionar.
const CHAVE_PASSOS = "advento-passos-v4";
function guardarCores() {
  atual.versao++;   // a lupa sabe que tem de tirar outra "fotografia" do desenho
  const t = pinturas(); t[atual.dia] = cores(); gravar(CHAVE, t);
  const tr = ler(CHAVE_TRACOS, {}), txt = tracosTexto(atual.camada);
  if (txt) tr[atual.dia] = txt; else delete tr[atual.dia];
  gravar(CHAVE_TRACOS, tr);
  const p = ler(CHAVE_PASSOS, {}); p[atual.dia] = atual.pilha.slice(-200).map(x => x.t ? (x.z ? ["t", atual.zonas.indexOf(x.z), x.antes] : ["t"]) : [atual.zonas.indexOf(x.z), x.antes]); gravar(CHAVE_PASSOS, p);
}

// ---------- Pincel ----------
// Ferramentas: balde, ou pincel em 3 tamanhos (os botões com um ponto pequeno, médio e grande).
let ferramenta = ler("advento-ferramenta", "balde"), tamanho = ler("advento-tamanho", TAMANHOS[1]);
if (!TAMANHOS.includes(tamanho)) tamanho = TAMANHOS[1];
function escolherFerramenta(f, w) {
  ferramenta = f; gravar("advento-ferramenta", f);
  if (w) { tamanho = w; gravar("advento-tamanho", w); }
  document.querySelectorAll(".adv-ferramenta button").forEach(b => b.setAttribute("aria-checked", String(b.dataset.f === f && (f === "balde" || Number(b.dataset.w) === tamanho))));
  folha.classList.toggle("com-pincel", f === "pincel");
}
document.querySelectorAll(".adv-ferramenta button").forEach(b => b.addEventListener("click", () => escolherFerramenta(b.dataset.f, Number(b.dataset.w) || 0)));
escolherFerramenta(ferramenta);
function pontoSVG(e) {
  const m = atual.svg.getScreenCTM();
  if (!m) return null;
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  return [Math.round(p.x), Math.round(p.y)];
}
function comecarTraco(e) {
  if (!atual || !atual.svg) return;
  e.preventDefault();
  const svg = atual.svg, inicio = pontoSVG(e);
  if (!inicio) return;
  const traco = novoTraco(atual.camada, corEscolhida, [inicio], tamanho);
  try { svg.setPointerCapture(e.pointerId); } catch (x) {}
  prepararLupa();
  const ponto = c => { if (!geo) return pontoSVG(c); const p = new DOMPoint(c.clientX, c.clientY).matrixTransform(geo.inv); return [Math.round(p.x), Math.round(p.y)]; };
  let comLupa = false, ultimo = [e.clientX, e.clientY];
  const espera = setTimeout(() => { comLupa = true; mostrarLupa(ultimo[0], ultimo[1], traco); }, LUPA_ESPERA);
  const mexe = ev => {
    if (ev.pointerId !== e.pointerId) return;
    ultimo = [ev.clientX, ev.clientY];
    if (!comLupa && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > PARADO) clearTimeout(espera);   // a pintar a mexer: sem lupa
    (ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev]).forEach(c => {
      const q = ponto(c), u = traco.pontos[traco.pontos.length - 1];
      if (q && Math.hypot(q[0] - u[0], q[1] - u[1]) >= 3) traco.pontos.push(q);
    });
    traco.setAttribute("d", caminho(traco.pontos));
    if (comLupa) mostrarLupa(ev.clientX, ev.clientY, traco);
  };
  const fim = ev => {
    if (ev.pointerId !== e.pointerId) return;
    clearTimeout(espera); esconderLupa();
    svg.removeEventListener("pointermove", mexe); svg.removeEventListener("pointerup", fim); svg.removeEventListener("pointercancel", fim);
    atual.pilha.push({ t: traco });
    tocar(CORES.findIndex(c => c[0] === corEscolhida));
    guardarCores();
  };
  svg.addEventListener("pointermove", mexe); svg.addEventListener("pointerup", fim); svg.addEventListener("pointercancel", fim);
}
const branco = c => !c || /^#f{3}(f{3})?$/i.test(c);
const completo = () => atual.zonas.length > 0 && atual.zonas.every(z => !branco(z.getAttribute("fill")));

function pintarZona(z) {
  const antes = z.getAttribute("fill") || "#fff";
  const comPincel = atual.camada.children.length > 0;   // há tinta do pincel: o balde tapa-a nesta zona
  if (!comPincel && antes.toLowerCase() === corEscolhida.toLowerCase()) return;
  const remendo = comPincel ? novoRemendo(atual.svg, atual.camada, atual.zonas, atual.zonas.indexOf(z), corEscolhida) : null;
  atual.pilha.push(remendo ? { t: remendo, z, antes } : { z, antes });
  z.setAttribute("fill", corEscolhida);
  if (MOVIMENTO && z.animate) z.animate([{ transform: "scale(1)" }, { transform: "scale(1.04)" }, { transform: "scale(1)" }], { duration: 150 });
  tocar(CORES.findIndex(c => c[0] === corEscolhida));
  guardarCores();
  if (!atual.festejado && completo()) { atual.festejado = true; setTimeout(festa, 250); }
}

function desfazer() {
  if (!atual || !atual.pilha.length) return;
  const passo = atual.pilha.pop();
  if (passo.t) passo.t.remove();
  if (passo.z) passo.z.setAttribute("fill", passo.antes);
  guardarCores();
}
function recomecar() {
  fecharMenu();
  if (!atual || !atual.zonas.length) return;
  if (!confirm("Começar de novo?")) return;
  atual.zonas.forEach(z => z.setAttribute("fill", "#fff"));
  atual.camada.innerHTML = "";
  atual.pilha = []; atual.festejado = false;
  guardarCores();
}
// Desfazer: toque = um passo; manter carregado (0,8 s) = começar de novo.
let carregado = 0, longo = false;
$("adv-desfazer").addEventListener("pointerdown", () => { longo = false; carregado = setTimeout(() => { longo = true; recomecar(); }, 800); });
["pointerup", "pointerleave", "pointercancel"].forEach(t => $("adv-desfazer").addEventListener(t, () => clearTimeout(carregado)));
$("adv-desfazer").addEventListener("click", () => { if (!longo) desfazer(); });
$("adv-desfazer").addEventListener("contextmenu", e => e.preventDefault());

function fecharMenu() { $("adv-menu").hidden = true; $("adv-mais").setAttribute("aria-expanded", "false"); }
$("adv-mais").addEventListener("click", () => { const m = $("adv-menu"); m.hidden = !m.hidden; $("adv-mais").setAttribute("aria-expanded", String(!m.hidden)); });
$("adv-recomecar").addEventListener("click", recomecar);

function fecharFolhas() { ["adv-festa", "adv-form", "adv-imagem"].forEach(id => { $(id).hidden = true; }); ecra.classList.remove("com-folha"); fecharMenu(); }
// Com um cartão aberto (Que bonito!, mural, guardar) o desenho fica bloqueado: só se volta a pintar com "Continuar a pintar".
function mostrarFolha(id) { fecharFolhas(); $(id).hidden = false; ecra.classList.add("com-folha"); }
function fechar(daHistoria) {
  if (ecra.hidden) return;
  ecra.hidden = true; fecharFolhas();
  document.documentElement.classList.remove("adv-aberto");
  atual = null;
  desenharNumeros();   // ✓ nos dias pintados
  if (!daHistoria && history.state && history.state.advento) history.back();
}
$("adv-fechar").addEventListener("click", () => fechar());
addEventListener("popstate", () => fechar(true));
// Esc: primeiro fecha o cartão aberto (volta a pintar); só depois fecha o desenho.
addEventListener("keydown", e => { if (e.key !== "Escape" || ecra.hidden) return; if (ecra.classList.contains("com-folha")) fecharFolhas(); else fechar(); });
// ✕ dos cartões: volta a pintar. (Tocar no desenho esbatido não faz nada: o desenho fica bloqueado.)
document.querySelectorAll("[data-voltar]").forEach(b => b.addEventListener("click", fecharFolhas));

// ---------- Festa ----------
function festa() {
  if (!atual || !atual.svg) return;
  mostrarFolha("adv-festa");
  confetti();
  tocar(0, true);
  const l = document.querySelector(".adv-salta");
  l.classList.remove("salta"); void l.offsetWidth; if (MOVIMENTO) l.classList.add("salta");
}
$("adv-acabei").addEventListener("click", festa);
$("adv-continuar").addEventListener("click", fecharFolhas);

// ---------- Guardar (PNG) ----------
function svgTexto(svg, pintado) {
  const c = svg.cloneNode(true);
  c.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  c.setAttribute("width", 600); c.setAttribute("height", 800);
  c.removeAttribute("style");
  if (!pintado) { c.querySelectorAll(".zona").forEach(z => z.setAttribute("fill", "#fff")); c.querySelectorAll(".tracos > *").forEach(p => p.remove()); }
  return new XMLSerializer().serializeToString(c);
}
function imagemPNG() {
  return new Promise((ok, falha) => {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svgTexto(atual.svg, true)], { type: "image/svg+xml" }));
    img.onload = () => {
      const cv = document.createElement("canvas"); cv.width = 1200; cv.height = 1600;
      const g = cv.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, 1200, 1600);
      g.drawImage(img, 60, 30, 1080, 1440);
      g.fillStyle = "#1f1a14"; g.font = "600 34px Fredoka, Nunito, sans-serif"; g.textAlign = "center";
      g.fillText("Advento da Lumi · dia " + atual.dia + " · apaefao.pt", 600, 1550);
      URL.revokeObjectURL(url);
      cv.toBlob(b => b ? ok({ blob: b, url: cv.toDataURL("image/png") }) : falha(new Error("png")), "image/png");
    };
    img.onerror = falha;
    img.src = url;
  });
}
$("adv-guardar").addEventListener("click", async () => {
  if (!atual || !atual.svg) return;
  let png;
  try { png = await imagemPNG(); } catch (e) { return; }
  const nome = "advento-lumi-dia-" + atual.dia + ".png";
  const file = typeof File === "function" ? new File([png.blob], nome, { type: "image/png" }) : null;
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: "O Advento da Lumi — dia " + atual.dia }); return; }
    catch (e) { if (e.name === "AbortError") return; }
  }
  if (/iPhone|iPad|iPod/.test(navigator.userAgent)) {   // plano B: tocar e manter o dedo na imagem
    $("adv-imagem-img").src = png.url; mostrarFolha("adv-imagem"); return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(png.blob); a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
});
$("adv-imagem-fechar").addEventListener("click", () => mostrarFolha("adv-festa"));

// ---------- Imprimir ----------
const impressao = $("adv-impressao");
function imprimir(pintado) {
  fecharMenu();
  if (!atual || !atual.svg) return;
  impressao.innerHTML = svgTexto(atual.svg, pintado) + `<p>O Advento da Lumi · dia ${atual.dia} · apaefao.pt</p>`;
  document.body.classList.add("adv-a-imprimir");
  setTimeout(() => window.print(), 50);
}
addEventListener("afterprint", () => { document.body.classList.remove("adv-a-imprimir"); impressao.innerHTML = ""; });
$("adv-imprimir").addEventListener("click", () => imprimir(true));
$("adv-imprimir-branco").addEventListener("click", () => imprimir(false));
$("adv-imprimir-branco2").addEventListener("click", () => imprimir(false));

// ---------- Enviar para o mural ----------
const PALAVROES = ["merda", "caralh", "foda", "fodi", "puta", "cabrao", "porra", "bosta", "cona", "piroca", "paneleir", "rabeta"];
// Envia o desenho e lê a resposta da Sheet (2/12: antes não se via quando a Sheet recusava, e o desenho
// aparecia no mural só neste telemóvel e sumia 10 min depois).
const ERROS_ENVIO = {
  limite: "Já enviaste 3 desenhos hoje. Volta amanhã!",
  nome: "Escreve só o primeiro nome (2 a 12 letras).",
};
async function enviarPintura(dados) {
  if (MODO_TESTE) return { ok: await enviar("advento_pintura", dados) };
  const corpo = JSON.stringify(Object.assign({ evento: "advento_pintura", enviadoEm: new Date().toISOString() }, dados));
  try {
    const res = await fetch(ENDPOINT, { method: "POST", body: corpo });
    return await res.json();
  } catch (e) {
    return { ok: false, erro: "rede" };
  }
}
$("adv-enviar").addEventListener("click", () => { $("adv-erro").textContent = ""; mostrarFolha("adv-form"); $("adv-nome").focus(); });
$("adv-agora-nao").addEventListener("click", () => mostrarFolha("adv-festa"));
$("adv-form").addEventListener("submit", async e => {
  e.preventDefault();
  const erro = $("adv-erro"), nome = $("adv-nome").value.trim();
  const simples = nome.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (!/^[A-Za-zÀ-ÖØ-öø-ÿ]{2,12}$/.test(nome) || PALAVROES.some(p => simples.includes(p))) { erro.textContent = "Escreve só o primeiro nome (2 a 12 letras)."; return; }
  const botao = e.target.querySelector("[type=submit]"); botao.disabled = true;
  let tracos = tracosTexto(atual.camada);
  for (let passo = 2; tracos.length > 40000 && passo < 64; passo *= 2) {   // desenho muito grande: menos pontos por traço
    tracos = tracosTexto(atual.camada, passo);
  }
  if (tracos.length > 40000) tracos = "";
  const r = await enviarPintura({ dia: atual.dia, nome, cores: cores(), tracos, voterId: votante() });
  botao.disabled = false;
  if (!r.ok) { erro.textContent = ERROS_ENVIO[r.erro] || "Não foi possível enviar. Tenta daqui a pouco."; return; }
  // Enviado: o desenho entra logo no mural (neste telemóvel) e a página vai para lá, com o obrigado.
  const meus = ler(CHAVE_MEUS, []);
  meus.push({ id: "meu-" + Date.now().toString(36), dia: atual.dia, nome, cores: cores(), tracos, coracoes: 1, t: Date.now() });   // 1 = o meu coração (dado por defeito)
  gravar(CHAVE_MEUS, meus);
  mostrarMural(ultimoMural);
  setTimeout(carregarMural, 5000);   // a Sheet já deve ter a linha nova
  $("adv-nome").value = "";
  fechar();
  $("adv-obrigado").hidden = false;
  setTimeout(() => $("mural").scrollIntoView({ behavior: MOVIMENTO ? "smooth" : "auto", block: "start" }), 250);
});

// ---------- Mural ----------
const EXEMPLOS = () => {
  const p = ["#e53935", "#2e7d32", "#fdd835", "#1e5bd8", "#f48fb1", "#fb8c00", "#8e44ad", "#64b5f6", "#d4a017", "#8bc34a"];
  const cor = (s, n) => Array.from({ length: n }, (_, i) => p[(i * 3 + s) % p.length]);
  return [
    { id: "ex1", dia: 1, nome: "Alba", idade: 5, cores: cor(1, 12), coracoes: 7, meu: true, t: Date.now() },
    { id: "ex2", dia: 1, nome: "Tomás", idade: 7, cores: cor(2, 12), coracoes: 2, t: Date.now() - 1e6 },
    { id: "ex3", dia: 2, nome: "Leonor", idade: "", cores: cor(3, 13), coracoes: 12, t: Date.now() - 2e6 },
    { id: "ex4", dia: 2, nome: "Rui", idade: 4, cores: cor(4, 13), coracoes: 0, t: Date.now() - 3e6 },
    { id: "ex5", dia: 3, nome: "Matilde", idade: 8, cores: cor(5, 13), coracoes: 5, t: Date.now() - 4e6 },
    { id: "ex6", dia: 3, nome: "Gaspar", idade: 6, cores: cor(6, 13), coracoes: 1, t: Date.now() - 5e6 },
  ];
};
const CHAVE_MURAL = "advento-mural", CHAVE_GOSTOS = "advento-coracoes-v2", CHAVE_MEUS = "advento-meus", CHAVE_MEUS_IDS = "advento-meus-ids", CHAVE_VISTOS = "advento-vistos";
let mural = [], filtro = "todos", ultimoMural = null;
const gostos = ler(CHAVE_GOSTOS, {});      // { id: ... } = desenhos a que este telemóvel deu coração
const pendentes = ler("advento-pendentes", {}); // { id: [número da Sheet quando toquei, número a mostrar] } até a Sheet mudar
const VER_VOTOS = P.has("votos");          // advento.html?votos=1 mostra o número de votos (para o Jose)
const vistos = ler(CHAVE_VISTOS, {});      // { id: corações que vi da última vez no meu desenho }

// Votos: tocar no coração dá +1; tocar outra vez tira o voto (-1). O número só aparece com ?votos=1.
// Enquanto a Sheet não devolve um número novo, mostra-se o número que se via + ou - 1 (24/11: antes podia saltar 2).
const total = p => {
  const n = p.coracoes || 0, pend = pendentes[p.id];
  if (pend && pend[0] === n) return pend[1];
  if (pend) { delete pendentes[p.id]; gravar("advento-pendentes", pendentes); }
  return n;
};
function cartaoMural(p) {
  const el = document.createElement("article");
  el.className = "adv-cartao" + (p.meu ? " meu" : ""); el.dataset.id = p.id;
  const quem = escapar(p.nome) + (p.idade ? ", " + escapar(String(p.idade)) : "");
  el.innerHTML = `${p.meu ? '<span class="adv-teu">O teu desenho</span>' : ""}<div class="adv-mini" role="img" aria-label="Desenho do dia ${p.dia} pintado por ${quem}"></div>
    <div class="adv-pe"><span class="adv-quem">${quem}<small>Dia ${p.dia}</small></span><button class="adv-coracao" type="button"></button></div>`;
  const b = el.querySelector(".adv-coracao");
  // Os meus desenhos têm o meu coração por defeito (24/11, pedido do Jose); posso tirá-lo e voltar a dar.
  const local = /^meu-/.test(p.id);   // ainda à espera da Sheet: mostra o coração, mas só se vota quando tiver código
  const mostrar = n => {
    const dei = local || gostos[p.id] != null;
    // Sem números (pedido do Jose), menos com ?votos=1.
    b.innerHTML = `<span class="adv-c-ico">${dei ? "♥" : "♡"}</span>${VER_VOTOS ? `<span class="adv-c-n">${n}</span>` : ""}`;
    b.setAttribute("aria-pressed", String(dei));
    b.setAttribute("aria-label", dei ? "Tirar o teu coração" : "Dar um coração");
  };
  if (p.meu) {
    const antes = vistos[p.id] != null ? vistos[p.id] : 0, agora = total(p);
    mostrar(antes);
    el.animarMeu = () => { animarCoracoes(el, b, antes, agora, mostrar); vistos[p.id] = agora; gravar(CHAVE_VISTOS, vistos); };
    observarMeus.observe(el);
  } else mostrar(total(p));
  if (local) b.disabled = true;
  else b.addEventListener("click", () => {
    const tirar = gostos[p.id] != null;
    pendentes[p.id] = [p.coracoes || 0, Math.max(0, total(p) + (tirar ? -1 : 1))];
    if (tirar) delete gostos[p.id]; else gostos[p.id] = 1;
    gravar(CHAVE_GOSTOS, gostos); gravar("advento-pendentes", pendentes);
    if (p.meu) { vistos[p.id] = total(p); gravar(CHAVE_VISTOS, vistos); }   // não "voar" corações por causa do meu toque
    b.classList.remove("pop"); void b.offsetWidth; if (MOVIMENTO && !tirar) b.classList.add("pop");
    document.querySelectorAll(`.adv-cartao[data-id="${CSS.escape(p.id)}"] .adv-coracao`).forEach(x => x.atualizar && x.atualizar());
    if (!/^ex/.test(p.id)) enviar("advento_voto", { id: p.id, voterId: votante(), voto: tirar ? -1 : 1 });
  });
  b.atualizar = () => mostrar(total(p));
  observar.observe(el);
  return el;
}
// Os corações novos "voam" para o teu desenho e o número sobe. Sem corações novos: o coração só pulsa.
function animarCoracoes(el, b, de, ate, mostrar) {
  if (!MOVIMENTO || ate <= de) {
    mostrar(ate);
    if (MOVIMENTO) { b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); }
    return;
  }
  const novos = ate - de, n = Math.min(novos, 8);
  for (let i = 0; i < n; i++) {
    const c = document.createElement("span");
    c.className = "adv-voa"; c.textContent = "♥";
    c.style.left = 15 + Math.random() * 70 + "%"; c.style.animationDelay = i * 110 + "ms";
    el.appendChild(c);
    setTimeout(() => c.remove(), 1600 + i * 110);
  }
  const t0 = performance.now(), dur = 600 + n * 110;
  (function passo(t) {
    const k = Math.min(1, (t - t0) / dur);
    mostrar(Math.round(de + (ate - de) * k));
    if (k < 1) requestAnimationFrame(passo);
    else { b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); }
  })(t0 + 300);
}
const observarMeus = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  observarMeus.unobserve(e.target); setTimeout(() => e.target.animarMeu && e.target.animarMeu(), 250);
}), { threshold: 0.6 }) : { observe: el => el.animarMeu && el.animarMeu() };
// Só desenha a miniatura quando o cartão aparece no ecrã.
const observar = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  observar.unobserve(e.target); miniatura(e.target);
}), { rootMargin: "200px" }) : { observe: el => miniatura(el), unobserve() {} };
function miniatura(el) {
  const p = mural.find(x => x.id === el.dataset.id) || EXEMPLOS().find(x => x.id === el.dataset.id);
  if (!p) return;
  desenho(p.dia).then(t => { const m = montar(t, p.cores, p.tracos); m.svg.setAttribute("aria-hidden", "true"); el.querySelector(".adv-mini").appendChild(m.svg); })
    .catch(() => { el.querySelector(".adv-mini").innerHTML = '<div class="adv-vazio">🎨</div>'; });
}

function chips() {
  const el = $("adv-chips");
  const ops = ["todos"].concat(Array.from({ length: diasDoMural }, (_, i) => i + 1));
  el.innerHTML = ops.map(o => `<button type="button" role="tab" data-f="${o}" aria-selected="${String(o) === String(filtro)}">${o === "todos" ? "Todos" : "Dia " + o}</button>`).join("");
  el.onclick = e => { const b = e.target.closest("button"); if (!b) return; filtro = b.dataset.f; chips(); grelha(); };
}
function grelha() {
  const el = $("adv-grelha");
  const lista = mural.filter(p => filtro === "todos" || String(p.dia) === String(filtro));
  el.innerHTML = "";
  if (!lista.length) {
    el.innerHTML = `<p class="adv-vazio"><img src="img/mascote/presente.webp" alt="" width="90" height="111">${mural.length ? "Ainda não há desenhos deste dia." : "Ainda não há desenhos no mural. Pinta o de hoje e envia!"}</p>`;
    return;
  }
  lista.forEach(p => el.appendChild(cartaoMural(p)));
}
// "Os preferidos da semana" (24/11, pedido do Jose): desenhos enviados esta semana (segunda a domingo):
// os 2 com mais corações + o desenho com mais corações deste telemóvel (se não tiver nenhum: só os 2).
// Empate: ganha o mais recente. O resto do mural segue a mesma ordem.
const ordem = (a, b) => total(b) - total(a) || (b.t || 0) - (a.t || 0);
function inicioSemana() {
  const hoje = new Date(hojeISO() + "T00:00:00"), dow = (hoje.getDay() + 6) % 7;   // 0 = segunda
  return hoje.getTime() - dow * 864e5;
}
function preferidos() {
  const caixa = $("adv-preferidos"), g = $("adv-preferidos-grelha");
  const desde = inicioSemana();
  const semana = mural.filter(p => (p.t || 0) >= desde).sort(ordem);
  const melhores = semana.slice(0, 2);
  const meu = semana.filter(p => p.meu && !melhores.includes(p))[0];
  const lista = melhores.concat(meu ? [meu] : []);
  caixa.hidden = !lista.length;
  g.innerHTML = "";
  lista.forEach(p => g.appendChild(cartaoMural(p)));
}
// Os desenhos que este telemóvel enviou aparecem logo, até a Sheet os devolver (no máximo 1 dia).
// Os desenhos que este telemóvel enviou: aparecem logo (até a Sheet os devolver) e ficam marcados como "meus".
function juntarMeus(lista, fresco) {
  const igual = (a, b) => a.dia === b.dia && a.nome === b.nome && JSON.stringify(a.cores) === JSON.stringify(b.cores) && (a.tracos || "") === (b.tracos || "");
  const ids = new Set(ler(CHAVE_MEUS_IDS, []));
  const locais = ler(CHAVE_MEUS, []).filter(m => {
    const ja = lista.find(p => igual(p, m) && !ids.has(p.id));
    if (ja) { ids.add(ja.id); if (vistos[m.id] != null) { vistos[ja.id] = vistos[m.id]; gravar(CHAVE_VISTOS, vistos); } return false; }
    // Com a resposta nova da Sheet: se o desenho não veio (foi apagado ou escondido), sai daqui também passados 10 minutos.
    return Date.now() - m.t < (fresco ? 6e5 : 864e5);
  });
  gravar(CHAVE_MEUS, locais); gravar(CHAVE_MEUS_IDS, [...ids]);
  // O meu coração nos meus desenhos (24/11): dá-se 1 vez, sozinho, quando o desenho chega da Sheet.
  const feitos = new Set(ler("advento-meus-coracao", []));
  lista.filter(p => ids.has(p.id) && !feitos.has(p.id)).forEach(p => {
    feitos.add(p.id);
    if (gostos[p.id] != null) return;
    gostos[p.id] = 1; pendentes[p.id] = [p.coracoes || 0, (p.coracoes || 0) + 1];
    if (vistos[p.id] != null) vistos[p.id] += 1;
    enviar("advento_voto", { id: p.id, voterId: votante(), voto: 1 });
  });
  gravar("advento-meus-coracao", [...feitos]); gravar(CHAVE_GOSTOS, gostos); gravar("advento-pendentes", pendentes); gravar(CHAVE_VISTOS, vistos);
  return locais.map(m => ({ ...m, meu: true })).concat(lista.map(p => ({ ...p, meu: ids.has(p.id) })));
}
// Ordem do mural (24/11, pedido do Jose): mais corações primeiro; empate: o mais recente.
function ordenar(lista) {
  return lista.slice().sort(ordem);
}
function mostrarMural(d, fresco) {
  ultimoMural = d;
  const lista = (d && Array.isArray(d.pinturas) ? d.pinturas : []).filter(p => p && p.id && p.dia >= 1 && p.dia <= N_DIAS && Array.isArray(p.cores));
  mural = ordenar(MODO_TESTE || P.has("mural-teste") ? lista : juntarMeus(lista, fresco));
  preferidos(); chips(); grelha();
}
// Como o resto do site: mostra logo a cópia guardada e atualiza quando a Sheet responder (só se mudou).
function carregarMural() {
  if (MODO_TESTE || P.has("mural-teste")) { mostrarMural({ pinturas: ultimoMural ? ultimoMural.pinturas : EXEMPLOS() }); return; }
  const c = ler(CHAVE_MURAL, null);
  let visto = c ? JSON.stringify(c) : null;
  mostrarMural(c);
  fetch(ENDPOINT + "?acao=advento", { signal: AbortSignal.timeout(15000) })
    .then(r => r.json())
    .then(d => {
      if (!d || !Array.isArray(d.pinturas)) return;
      gravar(CHAVE_MURAL, d);
      visto = JSON.stringify(d);
      mostrarMural(d, true);   // sempre: assim saem também os "meus" que a Sheet já não tem
    }).catch(() => {});
}

// ---------- Modo de edição (?editar=1): o Jose põe os 24 números no sítio ----------
const EDITAR = P.get("editar") === "1";
function modoEditar() {
  let qual = pc.matches ? "pc" : "telemovel";
  const pos = { pc: (posicoes.pc || []).slice(), telemovel: (posicoes.telemovel || []).slice() };
  const img = $("adv-img"), source = document.querySelector(".adv-cena source");
  const painel = document.createElement("div");
  painel.className = "adv-editar";
  painel.innerHTML = `<p id="adv-ed-txt"></p>
    <button type="button" data-a="desfazer">Desfazer</button><button type="button" data-a="limpar">Limpar</button>
    <button type="button" data-a="trocar"></button><button type="button" data-a="copiar">Copiar JSON</button>`;
  cena.before(painel);
  cena.classList.add("adv-editando");
  const proximo = () => { for (let n = 1; n <= N_DIAS; n++) if (!pos[qual].some(p => p.dia === n)) return n; return 0; };
  function pintar() {
    // Força a imagem do modo escolhido (pc ou telemóvel), seja qual for o ecrã.
    source.media = qual === "pc" ? "all" : "not all";
    img.src = "img/advento/cenario-" + (qual === "pc" ? "pc" : "telemovel") + ".webp";
    const n = proximo();
    $("adv-ed-txt").innerHTML = (n ? `Toca na imagem para pôr o dia <b>${n}</b>.` : "Os 24 estão postos.") + ` Arrasta para acertar. (${qual === "pc" ? "computador" : "telemóvel"})`;
    painel.querySelector('[data-a="trocar"]').textContent = qual === "pc" ? "Ver telemóvel" : "Ver computador";
    numeros.innerHTML = "";
    pos[qual].forEach(p => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "adv-num"; b.textContent = p.dia;
      b.style.left = p.x + "%"; b.style.top = p.y + "%";
      b.addEventListener("pointerdown", ev => {
        ev.stopPropagation(); b.setPointerCapture(ev.pointerId);
        const mexe = e2 => { const r = numeros.getBoundingClientRect();
          p.x = Math.round(Math.min(100, Math.max(0, (e2.clientX - r.left) / r.width * 100)) * 10) / 10;
          p.y = Math.round(Math.min(100, Math.max(0, (e2.clientY - r.top) / r.height * 100)) * 10) / 10;
          b.style.left = p.x + "%"; b.style.top = p.y + "%"; };
        b.addEventListener("pointermove", mexe);
        b.addEventListener("pointerup", () => b.removeEventListener("pointermove", mexe), { once: true });
      });
      numeros.appendChild(b);
    });
  }
  numeros.addEventListener("pointerdown", e => {
    if (e.target !== numeros) return;
    const n = proximo(); if (!n) return;
    const r = numeros.getBoundingClientRect();
    pos[qual].push({ dia: n, x: Math.round((e.clientX - r.left) / r.width * 1000) / 10, y: Math.round((e.clientY - r.top) / r.height * 1000) / 10 });
    pintar();
  });
  painel.addEventListener("click", e => {
    const a = e.target.dataset.a; if (!a) return;
    if (a === "desfazer") { const n = proximo() || N_DIAS + 1; const ult = pos[qual].reduce((m, p) => p.dia > m ? p.dia : m, 0); pos[qual] = pos[qual].filter(p => p.dia !== ult); void n; }
    if (a === "limpar" && confirm("Tirar todos os números deste cenário?")) pos[qual] = [];
    if (a === "trocar") qual = qual === "pc" ? "telemovel" : "pc";
    if (a === "copiar") {
      const ord = l => l.slice().sort((x, y) => x.dia - y.dia).map(p => ({ dia: p.dia, x: p.x, y: p.y }));
      copiar(JSON.stringify({ pc: ord(pos.pc), telemovel: ord(pos.telemovel) }), e.target);
      e.target.textContent = "Copiado ✓"; setTimeout(() => { e.target.textContent = "Copiar JSON"; }, 2000);
    }
    pintar();
  });
  pintar();
}

// ---------- Arrancar ----------
cabecalho();
fetch("data/advento-numeros.json", { cache: "no-cache" }).then(r => r.json()).catch(() => provisorias())
  .then(d => { posicoes = d && d.pc ? d : provisorias(); if (EDITAR) modoEditar(); else desenharNumeros(); });
pc.addEventListener ? pc.addEventListener("change", desenharNumeros) : pc.addListener(desenharNumeros);
carregarMural();
avisoTeste();
// ?abrir=7 abre logo o dia (para links partilhados), se já estiver aberto.
const pedido = Number(P.get("abrir"));
if (pedido && aberto(pedido)) abrir(pedido);
})();
