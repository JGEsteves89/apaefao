// Jantar de Natal 12/12: reserva online (folha "jantar" da Sheet), total calculado e dados para pagar.
// Para fechar as reservas mais cedo: mudar JANTAR_FECHA para a data de hoje. O limite de lugares está no Code.gs (JANTAR_LIMITE).
const JANTAR_FECHA = new Date("2026-12-10T00:00:00Z"); // fecha no fim de quarta 9/12 (Lisboa = UTC+0 em dezembro)
const PRECO_ADULTO = 15, PRECO_CRIANCA = 5;
// Reserva da equipa: apaefao.pt/jantar.html?equipa=1 = o mesmo formulário + linha separada "adultos da equipa a trabalhar" (0 €, não contam nos adultos sentados; tipo = equipa na folha "jantar").
const EQUIPA = /(^|[?&])(equipa|ajudantes|trabalhadores)(=|&|$)/.test(location.search);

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
    document.getElementById("reserva-titulo").textContent = "Reserva da equipa";
    document.getElementById("equipa-intro").hidden = false;
    form.querySelectorAll(".so-equipa").forEach(x => { x.hidden = false; });
    form.querySelector(".rotulo-adultos").textContent = "Adultos sentados";
    document.title = "Reserva da equipa · Jantar de Natal · APAEF Fão";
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
  const desconto = () => EQUIPA ? conta.ajudantes * PRECO_ADULTO : 0; // só para o resumo: o que a equipa pagaria (a equipa paga 0 €)
  const valor = () => conta.adultos * PRECO_ADULTO + conta.criancas * PRECO_CRIANCA;
  const lugares = () => conta.adultos + conta.criancas; // sentados; os bebés vão ao colo
  const comem = () => lugares() + (EQUIPA ? conta.ajudantes : 0); // a equipa também come: um prato cada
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
    document.getElementById("total-desconto").textContent = EQUIPA && conta.ajudantes ? "(+ " + conta.ajudantes + " da equipa a 0 €)" : "";
    form.querySelectorAll('input[name="pagamento"]').forEach(x => { x.required = valor() > 0; });
    form.querySelectorAll(".pagar-info .valor").forEach(b => { b.textContent = v; });
    const falta = comem() - pratos();
    avisoPratos.textContent = !comem() ? "" : falta > 0 ? "Falta escolher " + falta + (falta === 1 ? " prato." : " pratos.")
      : falta < 0 ? "Há " + (-falta) + " prato(s) a mais: são " + comem() + " pessoas (adultos + crianças" + (EQUIPA ? " + equipa" : "") + ")." : "Pratos certos.";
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
      erro.textContent = "O número de pratos (carne + peixe) tem de ser igual ao de adultos + crianças" + (EQUIPA ? " + equipa" : "") + " (" + comem() + ").";
      return;
    }
    if (livres !== null && lugares() > livres) {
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
    dados.tipo = EQUIPA ? "equipa" : "sentado";
    dados.ajudantes = EQUIPA ? conta.ajudantes : 0;
    dados.desconto = desconto();
    if (valor() === 0) dados.pagamento = "nada a pagar (equipa)";

    const botao = form.querySelector("button[type=submit]");
    botao.disabled = true; botao.textContent = "A enviar…";
    const enviado = await enviar("jantar", dados);
    botao.disabled = false; botao.textContent = "Reservar";

    if (!enviado) {
      erro.textContent = "Não conseguimos enviar. Tenta outra vez, ou escreve para apaefao@gmail.com.";
      return;
    }
    document.getElementById("total-ok").textContent = valor() + " €";
    document.getElementById("ok-normal").hidden = valor() === 0;
    document.getElementById("ok-equipa").hidden = valor() !== 0;
    // O mesmo bloco de pagamento fica visível depois de enviar (se não há nada a pagar, não há bloco).
    const info = valor() === 0 ? null : form.querySelector('.pagar-info[data-para="' + form.pagamento.value + '"]');
    if (info) ok.after(info);
    form.hidden = true;
    ok.hidden = false;
    ok.focus();
    confetti();
    if (!MODO_TESTE) setTimeout(verLugares, 3000);
  });
})();
