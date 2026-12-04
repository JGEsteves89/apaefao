// Entrada do jantar (entrada.html): lista de quem vem, com "Entrou" que fica guardado na Sheet (aba "jantar").
// Só com o código da equipa (vem do link #chave=… ou escreve-se; fica guardado neste telemóvel). Sem código, o Apps Script recusa.
(function () {
  const $ = id => document.getElementById(id);
  const CHAVE_LS = "apaef-jantar-chave";
  const ler = k => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } };
  const guardar = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) { /* sem armazenamento */ } };
  const daMorada = (location.hash.match(/chave=([^&]+)/) || [])[1];
  if (daMorada) { guardar(CHAVE_LS, decodeURIComponent(daMorada)); history.replaceState(null, "", location.pathname); }
  let chave = ler(CHAVE_LS);
  let lista = [], aGuardar = 0;

  const post = async dados => {
    const r = await fetch(ENDPOINT, { method: "POST", body: JSON.stringify(Object.assign({ chave }, dados)), signal: AbortSignal.timeout(30000) });
    return r.json();
  };
  const semAcentos = t => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const num = x => parseInt(x, 10) || 0;
  const pessoas = p => num(p.adultos) + num(p.criancas) + num(p.ajudantes);   // sem bebés (ao colo)
  const estado = t => { $("en-estado").textContent = t || ""; };
  const plural = (n, um, varios) => n + " " + (n === 1 ? um : varios);

  function mostrarCodigo(msg) {
    $("en-tudo").hidden = true; $("en-codigo").hidden = false; $("en-erro").textContent = msg || "";
  }
  $("en-codigo").addEventListener("submit", e => {
    e.preventDefault();
    chave = $("en-chave").value.trim();
    if (!chave) return;
    guardar(CHAVE_LS, chave);
    $("en-codigo").hidden = true;
    carregar();
  });
  $("en-sair").addEventListener("click", e => { e.preventDefault(); guardar(CHAVE_LS, ""); chave = ""; lista = []; $("en-chave").value = ""; mostrarCodigo(""); });

  async function carregar(silencioso) {
    if (!chave) return mostrarCodigo("");
    $("en-tudo").hidden = false; $("en-codigo").hidden = true;
    if (!silencioso) estado("A atualizar…");
    try {
      const r = await post({ evento: "jantar_entrada" });
      if (!r.ok) {
        if (r.erro === "chave") { guardar(CHAVE_LS, ""); chave = ""; return mostrarCodigo("O código não está certo. Tenta outra vez."); }
        return estado("Não foi possível carregar. Tenta outra vez.");
      }
      lista = r.lista || [];
      const d = new Date();
      $("en-atualizado").textContent = "Atualizado às " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
      estado("");
      desenhar();
    } catch (e) { estado("Sem ligação. Tenta outra vez."); }
  }

  function filtrada() {
    const q = semAcentos($("en-procurar").value.trim());
    const fe = $("en-f-entrada").value, fq = $("en-f-quem").value, fp = $("en-f-pago").value;
    const pago = p => String(p.pago).trim().toLowerCase() === "pago";
    const grat = p => p.tipo !== "sentado";
    const v = lista.filter(p =>
      (!q || semAcentos(p.nome + " " + p.alunos).includes(q)) &&
      (!fe || (fe === "sim") === p.entrou) &&
      (!fq || (p.tipo || "sentado") === fq) &&
      (!fp || (fp === "pago" ? pago(p) : fp === "gratis" ? grat(p) : (!pago(p) && !grat(p)))));
    const o = $("en-ordem").value, cmp = (a, b) => String(a).localeCompare(String(b), "pt");
    v.sort((a, b) =>
      o === "aluno" ? ((a.alunos ? 0 : 1) - (b.alunos ? 0 : 1)) || cmp(a.alunos, b.alunos) || cmp(a.nome, b.nome)
      : o === "entrou" ? (a.entrou - b.entrou) || (a.entrou ? cmp(b.hora, a.hora) : cmp(a.nome, b.nome))
      : cmp(a.nome, b.nome));
    return v;
  }

  function linhaPessoas(p) {
    const partes = [];
    if (num(p.adultos)) partes.push(plural(num(p.adultos), "adulto", "adultos"));
    if (num(p.criancas)) partes.push(plural(num(p.criancas), "criança", "crianças"));
    if (num(p.ajudantes)) partes.push(p.tipo === "equipa" ? "1 pessoa da equipa" : "1 pessoa");
    if (num(p.bebes)) partes.push(plural(num(p.bebes), "bebé", "bebés"));
    return partes.join(" · ");
  }
  function pratos(p) {
    const c = num(p.carne), x = num(p.peixe), t = [];
    if (c) t.push(c + " carne");
    if (x) t.push(x + " peixe");
    return t.join(" · ");
  }

  function desenhar() {
    const total = lista.reduce((t, p) => t + pessoas(p), 0);
    const dentro = lista.reduce((t, p) => t + (p.entrou ? pessoas(p) : 0), 0);
    $("en-total").textContent = `Entraram ${dentro} de ${total} pessoas`;
    $("en-grupos").textContent = `${lista.filter(p => p.entrou).length} de ${lista.length} listas · bebés não contam`;
    $("en-progresso").style.width = total ? Math.round(100 * dentro / total) + "%" : "0";
    const v = filtrada();
    $("en-lista").innerHTML = v.length ? v.map(p => {
      const pago = String(p.pago).trim().toLowerCase() === "pago";
      const etiquetas =
        (p.tipo === "equipa" ? '<span class="en-tag">Equipa</span>' : p.tipo === "convidado" ? '<span class="en-tag">Convidado</span>' : "") +
        (String(p.durante).trim().toLowerCase() === "sim" ? '<span class="en-tag">A trabalhar</span>' : "") +
        (p.tipo === "sentado" || !p.tipo ? (pago ? '<span class="en-tag pago">Pago</span>' : '<span class="en-tag pagar">Por pagar</span>') : "");
      const pr = pratos(p), pe = linhaPessoas(p);
      return `<li class="en-item${p.entrou ? " entrou" : ""}">
        <input class="en-check" type="checkbox" data-linha="${p.linha}" aria-label="Entrou: ${escapar(p.nome)}"${p.entrou ? " checked" : ""}>
        <div class="en-corpo">
          <div class="en-nome">${escapar(p.nome)}${etiquetas}</div>
          ${p.alunos ? `<div class="en-linha">Aluno(s): ${escapar(p.alunos)}</div>` : ""}
          ${pe ? `<div class="en-linha"><b>${escapar(pe)}</b></div>` : ""}
          ${pr ? `<div class="en-linha">Pratos: ${escapar(pr)}</div>` : ""}
          ${p.entrou && p.hora ? `<div class="en-linha">Entrou às ${escapar(p.hora.slice(11))}</div>` : ""}
        </div></li>`;
    }).join("") : '<li class="vazio">Ninguém com este filtro.</li>';
  }

  $("en-lista").addEventListener("change", async e => {
    const caixa = e.target.closest(".en-check");
    if (!caixa) return;
    const p = lista.find(x => String(x.linha) === caixa.dataset.linha);
    if (!p) return;
    const quer = caixa.checked;
    caixa.disabled = true; aGuardar++;
    try {
      const r = await post({ evento: "jantar_entrou", linha: p.linha, nome: p.nome, entrou: quer });
      if (!r.ok) throw new Error(r.erro || "erro");
      p.entrou = r.entrou; p.hora = r.hora || "";
      estado("");
    } catch (err) {
      caixa.checked = !quer;
      estado("Não ficou guardado. Tenta outra vez.");
    }
    aGuardar--;
    desenhar();
  });

  ["en-procurar", "en-f-entrada", "en-f-quem", "en-f-pago", "en-ordem"].forEach(id => $(id).addEventListener(id === "en-procurar" ? "input" : "change", desenhar));
  $("en-atualizar").addEventListener("click", () => carregar());
  // Outros telemóveis também marcam: atualiza sozinho de minuto a minuto (só com a página à vista e sem nada a guardar).
  setInterval(() => { if (!document.hidden && !aGuardar && chave) carregar(true); }, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !aGuardar && chave) carregar(true); });
  carregar();
})();
