// Jantar de Natal 12/12: reserva online (folha "jantar" da Sheet), total calculado e dados para pagar.
// Para fechar as reservas mais cedo: mudar JANTAR_FECHA para a data de hoje. O limite de lugares está no Code.gs (JANTAR_LIMITE).
const JANTAR_FECHA = new Date("2026-12-07T00:00:00Z"); // fecha no fim de domingo 6/12 (Lisboa = UTC+0 em dezembro)
const PRECO_ADULTO = 15, PRECO_CRIANCA = 5;
// Registo da equipa: apaefao.pt/jantar.html?equipa=1 = formulário só para contar (equipa APAEF, funcionários da escola, convidados): nome + prato por pessoa, sem preços. Uma linha por pessoa na folha "jantar" (tipo = equipa).
// Convidados: apaefao.pt/jantar.html?convidados=1 = igual, mas para convidados (podem levar 1 pessoa). 2/12/2026.
const CONVIDADOS = /(^|[?&])(convidados?)(=|&|$)/.test(location.search);
const EQUIPA = CONVIDADOS || /(^|[?&])(equipa|ajudantes|trabalhadores)(=|&|$)/.test(location.search);
const MODO = CONVIDADOS
  ? { titulo: "Registo dos convidados", intro: "Para os <b>convidados</b> da APAEF. Diz o teu nome e o prato. Se levas alguém, junta essa pessoa. <b>Não há nada a pagar.</b>", grupo: "convidado", grupoExtra: "acompanhante de convidado", botao: "+ Levo um convidado", nomeExtra: "Nome de quem vai contigo", max: 1 }
  : { titulo: "Registo de quem trabalha", intro: "Para quem vai <b>trabalhar no jantar</b>. Serve só para contarmos as pessoas e os pratos. Podes registar outros trabalhadores aqui também. <b>Não há nada a pagar.</b>", grupo: "trabalhador", grupoExtra: "trabalhador", botao: "+ Junta outro trabalhador", nomeExtra: "Nome do trabalhador", max: 9 };

(function () {
  avisoTeste();
  aoAparecer();

  const form = document.getElementById("form-jantar");
  const ok = document.getElementById("jantar-ok");
  const erro = form.querySelector(".erro-form");
  const ref = document.getElementById("referencia");
  const mail = document.getElementById("mail-comprovativo");
  const avisoPratos = document.getElementById("pratos-aviso");

  if (EQUIPA) {
    document.getElementById("reserva-titulo").textContent = MODO.titulo;
    document.getElementById("equipa-intro").innerHTML = MODO.intro;
    document.getElementById("equipa-intro").hidden = false;
    document.querySelectorAll(".so-normal").forEach(x => { x.hidden = true; x.classList.add("escondido-equipa"); });
    document.title = MODO.titulo + " · Jantar de Natal · APAEF Fão";
    form.hidden = true;
    registoEquipa();
    return;
  }

  if (new Date() >= JANTAR_FECHA) {
    form.hidden = true;
    document.getElementById("jantar-fechado").hidden = false;
  }

  // Alunos: nome + sala; "+ Outro aluno" junta mais uma linha.
  const alunos = document.getElementById("alunos");
  const modelo = alunos.querySelector(".aluno-linha").cloneNode(true);
  document.getElementById("mais-aluno").addEventListener("click", () => {
    const l = modelo.cloneNode(true);
    const tirar = document.createElement("button");
    tirar.type = "button"; tirar.className = "tirar-aluno"; tirar.textContent = "Tirar este aluno";
    tirar.addEventListener("click", () => l.remove());
    l.append(tirar);
    alunos.append(l);
    l.querySelector(".f-aluno").focus();
  });
  const listaAlunos = () => [...alunos.querySelectorAll(".aluno-linha")]
    .map(l => l.querySelector(".f-aluno").value.trim() + " (" + l.querySelector(".f-sala").value + ")").join("; ");

  // Contadores − / +: pessoas (adultos, crianças, bebés) e pratos (carne, peixe).
  const conta = {};
  form.querySelectorAll(".conta-pessoas").forEach(c => {
    const out = c.querySelector("output");
    conta[out.dataset.campo] = 0;
    const mudar = d => { conta[out.dataset.campo] = Math.min(20, Math.max(0, conta[out.dataset.campo] + d)); out.textContent = conta[out.dataset.campo]; atualizar(); };
    c.querySelector(".menos").addEventListener("click", () => mudar(-1));
    c.querySelector(".mais").addEventListener("click", () => mudar(1));
  });
  const valor = () => conta.adultos * PRECO_ADULTO + conta.criancas * PRECO_CRIANCA;
  const lugares = () => conta.adultos + conta.criancas; // sentados; os bebés vão ao colo
  const comem = () => lugares(); // um prato por pessoa sentada
  const pratos = () => conta.carne + conta.peixe;

  // Lugares: limite menos os já reservados (Apps Script ?acao=jantar, conta a folha "jantar").
  let livres = null;
  async function verLugares() {
    try {
      const r = await fetch(ENDPOINT + "?acao=jantar", { signal: AbortSignal.timeout(15000) }).then(r => r.json());
      if (typeof r.disponiveis !== "number") return;
      livres = r.disponiveis;
      const caixa = document.querySelector(".lugares");
      caixa.querySelector(".lugares-livres").textContent = livres;
      caixa.querySelector(".lugares-limite").textContent = r.limite;
      caixa.querySelector(".lugares-barra span").style.width = Math.round(100 * r.reservados / r.limite) + "%";
      caixa.hidden = false;
      if (livres <= 0) {
        form.hidden = true;
        const f = document.getElementById("jantar-fechado");
        f.textContent = "Esgotado! Já não há lugares. Obrigado a todos.";
        f.hidden = false;
      }
    } catch (e) { /* sem ligação: o formulário continua a funcionar */ }
  }
  if (!form.hidden && !MODO_TESTE) verLugares();

  // Alergénios: tocar num ícone mostra e esconde o nome (funciona no telemóvel).
  form.querySelectorAll(".alergenos-botao").forEach(b => b.addEventListener("click", () => {
    const t = b.nextElementSibling, abrir = t.hidden;
    form.querySelectorAll(".alergenos-texto").forEach(x => { x.hidden = true; });
    form.querySelectorAll(".alergenos-botao").forEach(x => x.setAttribute("aria-expanded", "false"));
    t.hidden = !abrir; b.setAttribute("aria-expanded", String(abrir));
  }));
  document.addEventListener("click", e => {
    if (!e.target.closest(".alergenos")) form.querySelectorAll(".alergenos-texto").forEach(x => { x.hidden = true; });
  });

  function atualizar() {
    const v = valor() + " €";
    document.getElementById("total").textContent = v;
    form.querySelectorAll(".pagar-info .valor").forEach(b => { b.textContent = v; });
    const falta = comem() - pratos();
    avisoPratos.textContent = !comem() ? "" : falta > 0 ? "Falta escolher " + falta + (falta === 1 ? " prato." : " pratos.")
      : falta < 0 ? "Há " + (-falta) + " prato(s) a mais: são " + comem() + " pessoas (adultos + crianças)." : "Pratos certos.";
    const quem = form.nome.value.trim() || "O teu nome";
    ref.textContent = "JANTAR " + quem;
    mail.href = "mailto:apaefao@gmail.com?subject=" + encodeURIComponent("Comprovativo jantar de Natal " + quem);
    // A ajuda do pagamento aparece logo a seguir à escolha, só a do método escolhido.
    form.querySelectorAll(".pagar-info").forEach(d => { d.hidden = d.dataset.para !== form.pagamento.value; });
  }
  form.addEventListener("input", atualizar);
  form.addEventListener("change", atualizar);
  atualizar();
  document.querySelectorAll("[data-copiar]").forEach(b => b.addEventListener("click", () =>
    copiar(document.getElementById(b.dataset.copiar).textContent, b)));

  form.addEventListener("submit", async e => {
    e.preventDefault();
    erro.textContent = "";
    if (!comem()) {
      erro.textContent = "Escolhe pelo menos 1 adulto ou 1 criança.";
      return;
    }
    if (pratos() !== comem()) {
      erro.textContent = "O número de pratos (carne + peixe) tem de ser igual ao de adultos + crianças (" + comem() + ").";
      return;
    }
    if (livres !== null && comem() > livres) {
      erro.textContent = "Só há " + livres + " lugares livres. Tira algumas pessoas, por favor.";
      return;
    }
    if (!form.checkValidity()) {
      erro.textContent = form.rgpd.checked
        ? "Falta preencher alguma coisa."
        : "Falta preencher alguma coisa, e aceitar a última caixa.";
      form.reportValidity();
      return;
    }
    const dados = Object.assign(Object.fromEntries(new FormData(form)), conta);
    dados.alunos = listaAlunos();
    dados.rgpd = form.rgpd.checked;
    dados.total = valor();
    dados.tipo = "sentado";

    const botao = form.querySelector("button[type=submit]");
    botao.disabled = true; botao.textContent = "A enviar…";
    const enviado = await enviar("jantar", dados);
    botao.disabled = false; botao.textContent = "Reservar";

    if (!enviado) {
      erro.textContent = "Não conseguimos enviar. Tenta outra vez, ou escreve para apaefao@gmail.com.";
      return;
    }
    document.getElementById("total-ok").textContent = valor() + " €";
    // O mesmo bloco de pagamento fica visível depois de enviar.
    const info = form.querySelector('.pagar-info[data-para="' + form.pagamento.value + '"]');
    if (info) ok.after(info);
    form.hidden = true;
    ok.hidden = false;
    ok.focus();
    confetti();
    if (!MODO_TESTE) setTimeout(verLugares, 3000);
  });

  // Registo da equipa (?equipa=1): nome + grupo + prato; "+ Levo mais alguém" junta outra pessoa (nome + prato). Sem preços.
  function registoEquipa() {
    const fe = document.getElementById("form-equipa");
    const erroE = fe.querySelector(".erro-form");
    const caixa = document.getElementById("acompanhantes");
    let n = 0;
    if (new Date() >= JANTAR_FECHA) { document.getElementById("jantar-fechado").hidden = false; return; }
    fe.hidden = false;
    const mais = document.getElementById("mais-pessoa");
    mais.textContent = MODO.botao;
    const verMais = () => { mais.hidden = caixa.children.length >= MODO.max; };
    mais.addEventListener("click", () => {
      if (caixa.children.length >= MODO.max) return;
      n++;
      const d = document.createElement("div");
      d.className = "acompanhante";
      d.innerHTML = '<div class="campos"><label class="largo">' + MODO.nomeExtra + '<input class="f-nome" required maxlength="80" autocomplete="off"></label></div>'
        + '<fieldset class="escolha"><legend>Prato desta pessoa</legend>'
        + '<label><input type="radio" name="prato' + n + '" value="carne" required> Carne: pá de porco assada</label>'
        + '<label><input type="radio" name="prato' + n + '" value="peixe"> Peixe: bacalhau com natas</label></fieldset>'
        + '<button type="button" class="tirar-aluno">Tirar esta pessoa</button>';
      d.querySelector(".tirar-aluno").addEventListener("click", () => { d.remove(); verMais(); });
      caixa.append(d);
      verMais();
      d.querySelector(".f-nome").focus();
    });
    fe.addEventListener("submit", async e => {
      e.preventDefault();
      erroE.textContent = "";
      if (!fe.checkValidity()) {
        erroE.textContent = fe.rgpd.checked ? "Falta preencher alguma coisa (nome ou prato)." : "Falta preencher alguma coisa, e aceitar a última caixa.";
        fe.reportValidity();
        return;
      }
      const prato = x => (x.querySelector('input[type="radio"][name^="prato"]:checked') || {}).value;
      const pessoas = [{ nome: fe.nome.value.trim(), prato: fe.prato0.value }]
        .concat([...caixa.children].map(d => ({ nome: d.querySelector(".f-nome").value.trim(), prato: prato(d) })));
      const dados = { tipo: CONVIDADOS ? "convidado" : "equipa", nome: fe.nome.value.trim(), grupo: MODO.grupo, grupoExtra: MODO.grupoExtra, pessoas: pessoas, alergias: fe.alergias.value, rgpd: true };
      const botao = fe.querySelector("button[type=submit]");
      botao.disabled = true; botao.textContent = "A enviar…";
      const enviado = await enviar("jantar", dados);
      botao.disabled = false; botao.textContent = "Registar";
      if (!enviado) { erroE.textContent = "Não conseguimos enviar. Tenta outra vez, ou escreve para apaefao@gmail.com."; return; }
      document.getElementById("ok-normal").hidden = true;
      document.getElementById("ok-equipa").hidden = false;
      document.getElementById("ok-equipa").textContent = "O registo chegou: " + pessoas.length + (pessoas.length === 1 ? " pessoa" : " pessoas") + ". Não há nada a pagar. Até dia 12!";
      fe.hidden = true;
      ok.hidden = false;
      ok.focus();
      confetti();
    });
  }
})();
