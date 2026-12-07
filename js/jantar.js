// Jantar de Natal 12/12: reserva online (folha "jantar" da Sheet), total calculado e dados para pagar.
// O limite de lugares está no Code.gs (JANTAR_LIMITE).
// Sem prazo de data (retirado a 7/12/2026): o formulário só fecha quando esgotam os lugares.
const PRECO_ADULTO = 15, PRECO_CRIANCA = 5;
// Registo da equipa: apaefao.pt/jantar.html?equipa=1 = formulário só para contar (equipa APAEF, funcionários da escola, convidados): nome + prato por pessoa, sem preços. Uma linha por pessoa na folha "jantar" (tipo = equipa).
// Convidados: apaefao.pt/jantar.html?convidados=1 = igual, mas para convidados (só o próprio, sem acompanhante). 2/12/2026.
const CONVIDADOS = /(^|[?&])(convidados?)(=|&|$)/.test(location.search);
const EQUIPA = CONVIDADOS || /(^|[?&])(equipa|ajudantes|trabalhadores)(=|&|$)/.test(location.search);
const MODO = CONVIDADOS
  ? { titulo: "Registo dos convidados", intro: "Para os <b>convidados</b> da APAEF. Diz o teu nome e o prato. <b>Não há nada a pagar.</b>", grupo: "convidado", grupoExtra: "acompanhante de convidado", botao: "+ Levo um convidado", nomeExtra: "Nome de quem vai contigo", max: 0 }   // max 0 = o convidado regista-se só a si (pedido da Daniela e do Jose, 2/12/2026)
  : { titulo: "Registo de quem trabalha", intro: "Para quem vai <b>trabalhar no jantar</b>. Serve só para contarmos as pessoas e os pratos. Podes registar outros trabalhadores aqui também. <b>Não há nada a pagar.</b>", grupo: "trabalhador", grupoExtra: "trabalhador", botao: "+ Junta outro trabalhador", nomeExtra: "Nome do trabalhador", max: 9 };

// Envia ao Apps Script e lê a resposta: o servidor recusa se já não há lugares ("esgotado") ou se passou o prazo ("fechado").
async function enviarJantar(dados) {
  if (MODO_TESTE) return { ok: await enviar("jantar", dados) };
  try {
    const res = await fetch(ENDPOINT, { method: "POST", body: JSON.stringify(Object.assign({ evento: "jantar", enviadoEm: new Date().toISOString() }, dados)) });
    return await res.json();
  } catch (e) {
    return { ok: false, erro: "rede" };
  }
}
// Lista de espera (7/12/2026, ideia da Raquel): texto + botão de e-mail, quando está cheio ou a reserva é demasiado grande.
const TEXTO_ESPERA = "Já atingimos a lotação da sala, mas não queremos deixar ninguém de fora! 💛 Envia-nos um e-mail com o número de pessoas e na sexta-feira, dia 11, confirmamos o lugar, depois da montagem da sala.";
const MAILTO_ESPERA = "mailto:apaefao@gmail.com?subject=" + encodeURIComponent("Jantar de Natal - lista de espera") + "&body=" + encodeURIComponent("Olá! Queria entrar na lista de espera do Jantar de Natal.\n\nNome:\nTurma da criança:\nNúmero de adultos:\nNúmero de crianças:\n");
function mostrarListaEspera(el) {
  el.textContent = TEXTO_ESPERA + " ";
  const a = document.createElement("a");
  a.className = "botao";
  a.href = MAILTO_ESPERA;
  a.textContent = "Enviar e-mail";
  el.appendChild(a);
  el.hidden = false;
}
// Fecha o formulário com o aviso da lista de espera.
function fecharJantar(f, esgotado) {
  f.hidden = true;
  mostrarListaEspera(document.getElementById("jantar-fechado"));
}
// Erro do envio: mostra a mensagem certa (e fecha o formulário se esgotou ou passou o prazo).
function erroJantar(r, f, caixaErro) {
  if (r.erro === "fechado") return fecharJantar(f, false);
  if (r.erro === "grande") {
    mostrarListaEspera(caixaErro);
    return;
  }
  if (r.erro === "esgotado") {
    if (!r.disponiveis) return fecharJantar(f, true);
    caixaErro.textContent = "Já só há " + r.disponiveis + (r.disponiveis === 1 ? " lugar livre" : " lugares livres") + ". Tira algumas pessoas, por favor.";
    return;
  }
  caixaErro.textContent = "Não conseguimos enviar. Tenta outra vez, ou escreve para apaefao@gmail.com.";
}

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
      caixa.querySelector(".lugares-barra span").style.width = Math.min(100, Math.round(100 * r.reservados / r.limite)) + "%";
      caixa.hidden = false;
      if (r.fechado) fecharJantar(form, false);
      else if (livres <= 0) fecharJantar(form, true);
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
    const r = await enviarJantar(dados);
    botao.disabled = false; botao.textContent = "Reservar";

    if (!r.ok) { erroJantar(r, form, erro); return; }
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
    fe.hidden = false;
    // Ao abrir: se já não há lugares ou passou o prazo, fecha logo.
    if (!MODO_TESTE) fetch(ENDPOINT + "?acao=jantar", { signal: AbortSignal.timeout(15000) }).then(r => r.json()).then(r => {
      if (r.fechado) fecharJantar(fe, false);
      else if (typeof r.disponiveis === "number" && r.disponiveis <= 0) fecharJantar(fe, true);
    }).catch(() => {});
    const mais = document.getElementById("mais-pessoa");
    mais.textContent = MODO.botao;
    const verMais = () => { mais.hidden = caixa.children.length >= MODO.max; };
    verMais();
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
      const r = await enviarJantar(dados);
      botao.disabled = false; botao.textContent = "Registar";
      if (!r.ok) { erroJantar(r, fe, erroE); return; }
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
