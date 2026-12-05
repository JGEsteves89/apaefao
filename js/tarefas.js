// Tarefas da equipa (tarefas.html): checklist do Jantar de Natal, guardada na aba "tarefas" da Sheet.
// Juntar, editar, apagar, marcar feito e mudar a ordem (▲▼). A chave é a dos perdidos: vem no link (#chave=…)
// e fica guardada neste telemóvel. Sem chave, o Apps Script recusa.
(function () {
  const $ = id => document.getElementById(id);
  const CHAVE_LS = "apaef-perdidos-chave", NOME_LS = "apaef-tarefas-nome";
  const ler = k => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } };
  const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento */ } };
  const daMorada = (location.hash.match(/chave=([A-Za-z0-9]+)/) || [])[1];
  if (daMorada) { guardar(CHAVE_LS, daMorada); history.replaceState(null, "", location.pathname); }
  const chave = daMorada || ler(CHAVE_LS);
  if (!chave) { $("tf-sem-chave").hidden = false; return; }
  $("tf-tudo").hidden = false;

  const QUANDO = ["JÁ", "SEM", "DIA", "DEPOIS"];
  const QUANDO_NOME = { "JÁ": "Já (urgente)", SEM: "Semana de 7 a 11/12", DIA: "No dia (sábado 12/12)", DEPOIS: "Depois do jantar", "": "Sem data" };
  let lista = [], ver = "quando", editar = "";

  async function post(dados) {
    const r = await fetch(ENDPOINT, { method: "POST", body: JSON.stringify(Object.assign({ chave }, dados)), signal: AbortSignal.timeout(30000) });
    return r.json();
  }
  const erro = e => ({ chave: "A chave não é válida. Pede o link novo à APAEF.", texto: "Escreve a tarefa." }[e] || "Não foi possível guardar. Tenta outra vez.");
  const estado = t => { $("tf-estado").textContent = t || ""; };

  async function carregar() {
    try {
      const r = await post({ evento: "tarefas" });
      if (!r.ok) { $("tf-lista").innerHTML = `<p class="vazio">${escapar(erro(r.erro))}</p>`; return; }
      lista = r.lista || [];
      desenhar();
    } catch (e) { $("tf-lista").innerHTML = '<p class="vazio">Não foi possível carregar. Tenta daqui a pouco.</p>'; }
  }

  // Grupos pela ordem em que aparecem; "quando" pela ordem fixa.
  function grupos() {
    const g = [];
    lista.forEach(t => { if (!g.includes(t.grupo)) g.push(t.grupo); });
    return g;
  }
  function visiveis() {
    const esconder = $("tf-esconder").checked, nome = $("tf-minhas").checked ? $("tf-nome").value.trim().toLowerCase() : "";
    return lista.filter(t => !(esconder && t.feito) && !(nome && !t.quem.toLowerCase().includes(nome)));
  }
  function seccoes() {
    const vs = visiveis();
    const chaves = ver === "quando" ? QUANDO.concat(lista.some(t => !QUANDO.includes(t.quando)) ? [""] : []) : grupos();
    return chaves.map(k => ({
      titulo: ver === "quando" ? QUANDO_NOME[k] : (k || "Sem grupo"),
      itens: vs.filter(t => ver === "quando" ? (QUANDO.includes(t.quando) ? t.quando === k : k === "") : t.grupo === k)
    })).filter(s => s.itens.length);
  }

  function itemHTML(t, i, n) {
    if (editar === t.id) return `
      <li class="tf-item tf-editar" data-id="${escapar(t.id)}">
        <input type="text" class="tf-e-texto" value="${escapar(t.texto)}" maxlength="300" aria-label="Tarefa">
        <div class="tf-linha">
          <input type="text" class="tf-e-grupo" value="${escapar(t.grupo)}" list="tf-grupos" maxlength="50" aria-label="Grupo" placeholder="Grupo">
          <select class="tf-e-quando" aria-label="Quando">${opcoesQuando(t.quando)}</select>
          <input type="text" class="tf-e-quem" value="${escapar(t.quem)}" maxlength="60" aria-label="Quem" placeholder="Quem">
        </div>
        <div class="tf-acoes">
          <button type="button" class="botao tf-pequeno" data-acao="guardar">Guardar</button>
          <button type="button" class="tf-link" data-acao="cancelar">Cancelar</button>
          <button type="button" class="tf-link tf-perigo" data-acao="apagar">Apagar</button>
        </div>
      </li>`;
    const outro = ver === "quando" ? t.grupo : t.quando;
    return `
      <li class="tf-item${t.feito ? " feito" : ""}" data-id="${escapar(t.id)}">
        <input type="checkbox" class="tf-feito" ${t.feito ? "checked" : ""} aria-label="Feito">
        <div class="tf-corpo">
          <span class="tf-texto${/^URGENTE/i.test(t.texto) ? " urgente" : ""}">${escapar(t.texto)}</span>
          <span class="tf-info">${outro ? `<span class="tf-etiqueta">${escapar(outro)}</span>` : ""}${t.quem ? `<span class="tf-quem">${escapar(t.quem)}</span>` : ""}</span>
        </div>
        <div class="tf-mover">
          <button type="button" class="tf-seta" data-acao="cima" aria-label="Subir" ${i === 0 ? "disabled" : ""}>▲</button>
          <button type="button" class="tf-seta" data-acao="baixo" aria-label="Descer" ${i === n - 1 ? "disabled" : ""}>▼</button>
          <button type="button" class="tf-seta" data-acao="editar" aria-label="Editar">✎</button>
        </div>
      </li>`;
  }
  const opcoesQuando = v => ['<option value="">Sem data</option>'].concat(QUANDO.map(q => `<option value="${q}"${q === v ? " selected" : ""}>${q}</option>`)).join("");

  function desenhar() {
    const ss = seccoes();
    const feitas = lista.filter(t => t.feito).length;
    $("tf-contas").textContent = feitas + " de " + lista.length + " feitas";
    $("tf-grupos").innerHTML = grupos().filter(Boolean).map(g => `<option value="${escapar(g)}">`).join("");
    $("tf-lista").innerHTML = ss.length ? ss.map(s => `
      <section class="tf-seccao">
        <h2 class="tf-titulo">${escapar(s.titulo)} <small>${s.itens.filter(t => !t.feito).length} por fazer</small></h2>
        <ul class="tf-ul">${s.itens.map((t, i) => itemHTML(t, i, s.itens.length)).join("")}</ul>
      </section>`).join("") : '<p class="vazio">Não há tarefas para mostrar.</p>';
  }

  const achar = id => lista.find(t => t.id === id);
  async function enviar(dados) {
    const r = await post(dados).catch(() => ({}));
    if (!r.ok) { alertar(erro(r.erro)); carregar(); }
    return r;
  }
  function alertar(t) { estado(t); $("tf-estado").scrollIntoView({ block: "nearest" }); }

  $("tf-lista").addEventListener("change", e => {
    if (!e.target.classList.contains("tf-feito")) return;
    const t = achar(e.target.closest(".tf-item").dataset.id);
    t.feito = e.target.checked;
    desenhar();
    enviar({ evento: "tarefa", op: "mudar", id: t.id, feito: t.feito });
  });

  $("tf-lista").addEventListener("click", e => {
    const b = e.target.closest("[data-acao]");
    if (!b) return;
    const li = b.closest(".tf-item"), t = achar(li.dataset.id), acao = b.dataset.acao;
    if (acao === "editar") { editar = t.id; desenhar(); return; }
    if (acao === "cancelar") { editar = ""; desenhar(); return; }
    if (acao === "guardar") {
      const novo = { texto: li.querySelector(".tf-e-texto").value.trim(), grupo: li.querySelector(".tf-e-grupo").value.trim(),
        quando: li.querySelector(".tf-e-quando").value, quem: li.querySelector(".tf-e-quem").value.trim() };
      if (!novo.texto) return;
      Object.assign(t, novo); editar = ""; desenhar();
      enviar(Object.assign({ evento: "tarefa", op: "mudar", id: t.id }, novo));
      return;
    }
    if (acao === "apagar") {
      if (!b.dataset.confirmar) { b.dataset.confirmar = "1"; b.textContent = "Tocar outra vez para apagar"; return; }
      lista = lista.filter(x => x !== t); editar = ""; desenhar();
      enviar({ evento: "tarefa", op: "apagar", id: t.id });
      return;
    }
    // ▲▼: troca com a tarefa ao lado, na mesma secção.
    const itens = seccoes().find(s => s.itens.includes(t)).itens;
    const outra = itens[itens.indexOf(t) + (acao === "cima" ? -1 : 1)];
    if (!outra) return;
    [t.ordem, outra.ordem] = [outra.ordem, t.ordem];
    lista.sort((a, c) => a.ordem - c.ordem);
    desenhar();
    enviar({ evento: "tarefa", op: "trocar", a: t.id, b: outra.id });
  });

  document.querySelector(".pa-abas").addEventListener("click", e => {
    const b = e.target.closest(".pa-aba");
    if (!b) return;
    ver = b.dataset.ver;
    document.querySelectorAll(".pa-aba").forEach(x => x.setAttribute("aria-selected", x === b));
    desenhar();
  });
  $("tf-nome").value = ler(NOME_LS);
  $("tf-esconder").addEventListener("change", desenhar);
  $("tf-minhas").addEventListener("change", desenhar);
  $("tf-nome").addEventListener("input", () => { guardar(NOME_LS, $("tf-nome").value.trim()); if ($("tf-minhas").checked) desenhar(); });

  $("tf-quando").innerHTML = opcoesQuando("JÁ");
  $("tf-form").addEventListener("submit", async e => {
    e.preventDefault();
    const nova = { texto: $("tf-texto").value.trim(), grupo: $("tf-grupo").value.trim(), quando: $("tf-quando").value, quem: $("tf-quem").value.trim() };
    if (!nova.texto) { estado("Escreve a tarefa."); return; }
    const botao = $("tf-juntar");
    botao.disabled = true; estado("A guardar…");
    const r = await post(Object.assign({ evento: "tarefa", op: "nova" }, nova)).catch(() => ({}));
    botao.disabled = false;
    if (!r.ok) { estado(erro(r.erro)); return; }
    lista.push(Object.assign({ id: r.id, ordem: r.ordem, feito: false }, nova));
    $("tf-texto").value = ""; $("tf-quem").value = "";
    estado("Juntada.");
    desenhar();
  });

  carregar();
})();
