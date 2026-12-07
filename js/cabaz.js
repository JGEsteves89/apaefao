// Cabaz do 4.º ano (cabaz.html): lista privada da Catarina e da Raquel, guardada na aba "cabaz" da Sheet.
// A chave vem no link (#chave=…) e fica guardada neste telemóvel. Sem chave, o Apps Script recusa.
(function () {
  const $ = id => document.getElementById(id);
  const CHAVE_LS = "apaef-cabaz-chave";
  const ler = k => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } };
  const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento */ } };
  const daMorada = (location.hash.match(/chave=([A-Za-z0-9]+)/) || [])[1];
  if (daMorada) { guardar(CHAVE_LS, daMorada); history.replaceState(null, "", location.pathname); }
  const chave = daMorada || ler(CHAVE_LS);
  if (!chave) { $("cb-sem-chave").hidden = false; return; }
  $("cb-tudo").hidden = false;

  // Lista de pedidos (mensagem da Catarina de 7/12). "palavras": se o item de uma linha tem uma destas, conta como pedido.
  const DESEJOS = [
    ["Queijo curado", ["queijo"]], ["Bacalhau", ["bacalhau"]], ["Salpicão", ["salpic"]],
    ["Chouriço (carne, cebola ou sangue)", ["chouri"]], ["Azeite", ["azeite"]], ["Azeitonas", ["azeitona"]],
    ["Conservas de atum ou sardinha, ou patê", ["conserva", "atum", "sardinha", "patê", "pate"]], ["Tostas", ["tosta"]],
    ["Caixa de bolachas sortidas", ["bolacha"]], ["Caixa de bombons", ["bombom", "bombons"]],
    ["Tablete de chocolate ou torrão de amêndoa", ["tablete", "torr"]], ["Marmelada", ["marmelada"]],
    ["Doce ou geleia", ["compota", "geleia", "doce"]], ["Mel", ["mel"]],
    ["Broas castelares, broas de mel ou bolo de mel", ["broa", "bolo de mel"]],
    ["Nozes, amêndoas ou avelãs", ["noz", "nozes", "amêndoa", "amendoa", "avelã", "avela"]],
    ["Figos secos, tâmaras ou passas", ["figo", "tâmara", "tamara", "passas"]], ["Aletria", ["aletria"]],
    ["Arroz (agulha, basmati ou risoto)", ["arroz"]], ["Massa", ["massa", "esparguete"]], ["Farinha", ["farinha"]],
    ["Ovos", ["ovos"]], ["Vinho tinto", ["tinto"]], ["Vinho branco", ["vinho branco"]],
    ["Vinho do Porto ou licor", ["porto", "licor"]], ["Café, chá ou chocolate em pó", ["café", "cafe", "chá", "cha ", "chocolate em pó"]]
  ];
  let lista = [], editar = "";

  async function post(dados) {
    const r = await fetch(ENDPOINT, { method: "POST", body: JSON.stringify(Object.assign({ chave }, dados)), signal: AbortSignal.timeout(30000) });
    return r.json();
  }
  const erro = e => ({ chave: "A chave não é válida. Pede o link novo.", texto: "Escreve o item." }[e] || "Não foi possível guardar. Tenta outra vez.");
  const estado = t => { $("cb-estado-msg").textContent = t || ""; };
  const norm = s => s.toLowerCase();

  async function carregar() {
    try {
      const r = await post({ evento: "cabaz" });
      if (!r.ok) { $("cb-lista").innerHTML = `<p class="vazio">${escapar(erro(r.erro))}</p>`; $("cb-contas").textContent = ""; return; }
      lista = r.lista || [];
      desenhar();
    } catch (e) { $("cb-lista").innerHTML = '<p class="vazio">Não foi possível carregar. Tenta daqui a pouco.</p>'; }
  }

  const opcoes = v => ["Prometido", "Entregue"].map(o => `<option${o === v ? " selected" : ""}>${o}</option>`).join("");

  function itemHTML(t) {
    if (editar === t.id) return `
      <li class="tf-item tf-editar" data-id="${escapar(t.id)}">
        <input type="text" class="cb-e-item" value="${escapar(t.item)}" maxlength="120" aria-label="Item">
        <div class="tf-linha">
          <input type="text" class="cb-e-quem" value="${escapar(t.quem)}" maxlength="80" aria-label="Quem dá" placeholder="Quem dá">
          <input type="text" class="cb-e-turma" value="${escapar(t.turma)}" maxlength="10" aria-label="Turma" placeholder="Turma">
          <select class="cb-e-estado" aria-label="Estado">${opcoes(t.estado)}</select>
        </div>
        <input type="text" class="cb-e-notas" value="${escapar(t.notas)}" maxlength="300" aria-label="Notas" placeholder="Notas">
        <div class="tf-acoes">
          <button type="button" class="botao tf-pequeno" data-acao="guardar">Guardar</button>
          <button type="button" class="tf-link" data-acao="cancelar">Cancelar</button>
          <button type="button" class="tf-link tf-perigo" data-acao="apagar">Apagar</button>
        </div>
      </li>`;
    const entregue = t.estado === "Entregue";
    const quem = [t.quem, t.turma].filter(Boolean).join(" · ");
    return `
      <li class="tf-item${entregue ? " cb-entregue" : ""}" data-id="${escapar(t.id)}">
        <div class="tf-corpo">
          <span class="tf-texto">${escapar(t.item)}</span>
          <span class="tf-info">${quem ? `<span class="tf-quem">${escapar(quem)}</span>` : ""}${t.notas ? `<span>${escapar(t.notas)}</span>` : ""}</span>
        </div>
        <button type="button" class="cb-estado cb-${entregue ? "ok" : "prom"}" data-acao="estado" aria-label="Mudar estado">${t.estado}</button>
        <button type="button" class="tf-seta" data-acao="editar" aria-label="Editar">✎</button>
      </li>`;
  }

  function desenhar() {
    const ent = lista.filter(t => t.estado === "Entregue").length;
    $("cb-contas").innerHTML = `<b>${lista.length}</b> ${lista.length === 1 ? "item" : "itens"} · ${ent} entregue${ent === 1 ? "" : "s"} · ${lista.length - ent} prometido${lista.length - ent === 1 ? "" : "s"}`;
    $("cb-tem-n").textContent = lista.length + " no total";
    $("cb-lista").innerHTML = lista.length ? `<ul class="tf-ul">${lista.map(itemHTML).join("")}</ul>` : '<p class="vazio">Ainda não há nada. Junta o primeiro abaixo.</p>';
    const texto = norm(lista.map(t => t.item).join("\n"));
    const falta = DESEJOS.filter(d => !d[1].some(p => texto.includes(p)));
    $("cb-falta-caixa").hidden = !falta.length;
    $("cb-falta-n").textContent = falta.length + " de " + DESEJOS.length;
    $("cb-falta").innerHTML = falta.map(d => `<button type="button" class="cb-desejo" data-item="${escapar(d[0])}">${escapar(d[0])}</button>`).join("");
  }

  const achar = id => lista.find(t => t.id === id);
  async function enviar(dados) {
    const r = await post(dados).catch(() => ({}));
    if (!r.ok) { estado(erro(r.erro)); carregar(); }
    return r;
  }

  $("cb-falta").addEventListener("click", e => {
    const b = e.target.closest(".cb-desejo");
    if (!b) return;
    $("cb-item").value = b.dataset.item;
    $("cb-form").scrollIntoView({ block: "center" });
    $("cb-quem").focus();
  });

  $("cb-lista").addEventListener("click", e => {
    const b = e.target.closest("[data-acao]");
    if (!b) return;
    const li = b.closest(".tf-item"), t = achar(li.dataset.id), acao = b.dataset.acao;
    if (acao === "editar") { editar = t.id; desenhar(); return; }
    if (acao === "cancelar") { editar = ""; desenhar(); return; }
    if (acao === "estado") {
      t.estado = t.estado === "Entregue" ? "Prometido" : "Entregue";
      desenhar();
      enviar({ evento: "cabaz_item", op: "mudar", id: t.id, estado: t.estado });
      return;
    }
    if (acao === "guardar") {
      const novo = { item: li.querySelector(".cb-e-item").value.trim(), quem: li.querySelector(".cb-e-quem").value.trim(),
        turma: li.querySelector(".cb-e-turma").value.trim(), estado: li.querySelector(".cb-e-estado").value, notas: li.querySelector(".cb-e-notas").value.trim() };
      if (!novo.item) return;
      Object.assign(t, novo); editar = ""; desenhar();
      enviar(Object.assign({ evento: "cabaz_item", op: "mudar", id: t.id }, novo));
      return;
    }
    if (acao === "apagar") {
      if (!b.dataset.confirmar) { b.dataset.confirmar = "1"; b.textContent = "Tocar outra vez para apagar"; return; }
      lista = lista.filter(x => x !== t); editar = ""; desenhar();
      enviar({ evento: "cabaz_item", op: "apagar", id: t.id });
    }
  });

  $("cb-form").addEventListener("submit", async e => {
    e.preventDefault();
    const nova = { item: $("cb-item").value.trim(), quem: $("cb-quem").value.trim(), turma: $("cb-turma").value.trim(),
      estado: $("cb-estado").value, notas: $("cb-notas").value.trim() };
    if (!nova.item) { estado("Escreve o item."); return; }
    const botao = $("cb-juntar");
    botao.disabled = true; estado("A guardar…");
    const r = await post(Object.assign({ evento: "cabaz_item", op: "nova" }, nova)).catch(() => ({}));
    botao.disabled = false;
    if (!r.ok) { estado(erro(r.erro)); return; }
    lista.push(Object.assign({ id: r.id }, nova));
    ["cb-item", "cb-quem", "cb-turma", "cb-notas"].forEach(i => { $(i).value = ""; });
    estado("Juntado.");
    desenhar();
  });

  carregar();
})();
