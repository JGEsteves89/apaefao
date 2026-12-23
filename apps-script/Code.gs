// Google Apps Script — recebe as respostas dos formulários do site e guarda numa Google Sheet.
// Como instalar (por agora numa conta Google pessoal do Jose; depois mudar para apaefao@gmail.com):
// 1. A Google Sheet chama-se "Votacoes APAEF" (é lá que está este código).
// 2. Extensões → Apps Script → colar este código.
// 3. Implementar → Nova implementação → Tipo "Aplicação Web"
//    Executar como: Eu · Quem tem acesso: Qualquer pessoa.
// 4. Copiar o URL e colar em ENDPOINT no halloween.html e em js/config.js (votação).
// Depois de mudar este código: Implementar → Gerir implementações → editar → "Nova versão".
// Para esconder uma ideia nova: folha "ideias" → escrever "sim" na coluna "ocultar".

// A votação fecha no fim de 25/10/2026 (hora de Lisboa; nessa data Lisboa já está em UTC+0).
const VOTACAO_FECHA = new Date("2026-10-26T00:00:00Z");

function doPost(e) {
  const dados = JSON.parse(e.postData.contents);
  if (dados.evento === "ementa_voto") return guardarVotoEmenta(dados);
  if (dados.evento === "recorde") return guardarRecorde(dados);
  if (dados.evento === "advento_pintura") return guardarPinturaAdvento(dados);
  if (dados.evento === "advento_voto") return guardarVotoAdvento(dados);
  if (dados.evento === "perdido") return seguroPerdido(guardarPerdido, dados);
  if (dados.evento === "perdido_estado") return seguroPerdido(mudarPerdido, dados);
  if (dados.evento === "perdido_novo") return seguroPerdido(novoPerdido, dados);
  if (dados.evento === "perdido_resposta") return seguroPerdido(responderPerdido, dados);
  if (dados.evento === "perdido_escola") return seguroPerdido(escolaTemPerdido, dados);
  if (dados.evento === "tarefas") return seguroPerdido(listaTarefas, dados);
  if (dados.evento === "jantar_entrada") return seguroPerdido(listaEntradaJantar, dados);
  if (dados.evento === "jantar_entrou") return seguroPerdido(entrouJantar, dados);
  if (dados.evento === "tarefa") return seguroPerdido(mudarTarefa, dados);
  if (dados.evento === "cabaz") return seguroPerdido(listaCabaz, dados);
  if (dados.evento === "cabaz_item") return seguroPerdido(mudarCabaz, dados);
  if (dados.evento === "alerta_inscrever") return seguroPerdido(inscreverAlerta, dados);
  if (dados.evento === "alerta_sair") return seguroPerdido(sairAlerta, dados);
  if (dados.evento === "alerta_sair_email") return seguroPerdido(sairAlertaEmail, dados);
  if (dados.evento === "alerta_confirmar") return seguroPerdido(confirmarAlerta, dados);
  if (dados.evento === "alertas_temporizador") return seguroPerdido(temporizadorAlertas, dados);
  if (dados.evento === "alerta_partilha") return seguroPerdido(enviarPartilhaEmail, dados);
  limparCache();
  if (dados.evento === "votacao") return guardarVoto(dados);
  if (dados.evento === "responsavel") return guardarResponsavel(dados);
  if (dados.evento === "foto") return mudarFoto(dados);
  if (dados.evento === "doacao_meta") return guardarDoacaoMeta(dados);
  if (CAMPOS_FORMULARIO[dados.evento]) return guardarFormulario(dados);

  const folha = SpreadsheetApp.getActiveSpreadsheet();
  const nome = dados.evento || "Respostas";
  const aba = folha.getSheetByName(nome) || folha.insertSheet(nome);
  const campos = ["data", "nome", "telemovel", "criancas", "turma", "recebe", "rua", "ajuda"];
  if (aba.getLastRow() === 0) aba.appendRow(campos);
  aba.appendRow(campos.map(c => dados[c] || ""));
  return ContentService.createTextOutput("ok");
}

// Ficha de sócio e sugestões: uma linha por envio, cada um na sua folha, e um email de aviso.
// Os avisos vão para a caixa da apaefnoreply@gmail.com (3/12/2026).
const EMAIL_AVISOS = "apaefnoreply@gmail.com";
const CAMPOS_FORMULARIO = {
  socio: { folha: "socios", campos: ["aluno", "turma", "encarregado", "telefone", "email", "recibo", "nif", "reciboEmail", "imagem", "rgpd"] },
  // Jantar de Natal 12/12 (jantar.html): uma linha por reserva. A coluna "pago" é a tesoureira que marca.
  jantar: { folha: "jantar", campos: ["nome", "telefone", "alunos", "adultos", "criancas", "bebes", "carne", "peixe", "alergias", "pagamento", "total", "rgpd", "pago", "notas", "tipo", "ajudantes", "desconto", "grupo", "com"] },   // tipo = equipa: registo da equipa, funcionários e convidados (?equipa=1): uma linha por pessoa, ajudantes = 1, grupo = quem é, com = quem a registou (2/12/2026)
  sugestao: { folha: "sugestoes", campos: ["tema", "mensagem", "nome", "email", "resposta"] },
  // Retrospetiva do jantar de Natal (retrospetiva.html, 15/12/2026): anónima, sem nome. 7 respostas livres.
  retrospetiva: { folha: "retrospetiva", campos: ["correuBem", "correuMal", "minhaArea", "horarios", "pagamentosEntrada", "compras", "mudar"] },
  // Quero ajudar (ajudar.html): cada oferta é uma linha na folha "apoiantes" (ver novoApoiante).
  donativo: { folha: "apoiantes", campos: ["quem", "tipo", "oferta", "validade", "voucher", "para", "valor", "nif", "empresaOuParticular", "nome", "onde", "contacto", "angariadoPor", "mostrar"] },
};

// Jantar de Natal: limite de 220 pessoas. Contam adultos, crianças, convidados e equipa inscrita; NÃO contam os bebés (ao colo) nem a equipa que trabalha durante a ceia (coluna "durante" = sim na folha jantar). Os últimos 10 lugares ficam fora do limite do site (Jose, 4/12/2026).
const JANTAR_LIMITE = 220;
// Sem prazo: o limite de data foi retirado a 7/12/2026 (pedido do Jose). Só fecha quando não há lugares.
const JANTAR_LUGARES = ["adultos", "criancas", "ajudantes"];
// Regra (7/12/2026, pedido do Jose): aceita-se uma reserva se ainda há pelo menos 1 lugar livre (ocupados < 220) E ocupados + tamanho <= 230 (folga de 10 lugares). Fecha quando ocupados >= 220.
const JANTAR_FOLGA = 10;
function jantarAceita(reservados, precisa) {
  return precisa > 0 && reservados < JANTAR_LIMITE && reservados + precisa <= JANTAR_LIMITE + JANTAR_FOLGA;
}
function pessoasJantar(linha) {
  return JANTAR_LUGARES.reduce((t, c) => t + (parseInt(linha[c], 10) || 0), 0);
}
function lugaresJantar() {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("jantar");
  let reservados = 0;
  if (aba && aba.getLastRow() > 1) {
    const [cab, ...linhas] = aba.getDataRange().getValues();
    linhas.forEach(l => { const o = {}; cab.forEach((c, i) => { o[c] = l[i]; }); if (String(o.durante || "").trim().toLowerCase() !== "sim") reservados += pessoasJantar(o); });
  }
  return { limite: JANTAR_LIMITE, reservados, disponiveis: Math.max(0, JANTAR_LIMITE - reservados), fechado: false };
}

// Resumo do jantar (folha "jantar_resumo", refeita a cada reserva): quantas pessoas vamos ter, pratos, e a lista de nomes de quem não paga (equipa, funcionários, convidados).
function resumoJantar() {
  const livro = SpreadsheetApp.getActiveSpreadsheet();
  const aba = livro.getSheetByName("jantar");
  if (!aba || aba.getLastRow() < 2) return;
  const dados = aba.getDataRange().getValues(), cab = dados[0].map(c => String(c).trim());
  const v = (l, c) => { const i = cab.indexOf(c); return i < 0 ? "" : l[i]; };
  const n = (l, c) => parseInt(v(l, c), 10) || 0;
  const t = { adultos: 0, criancas: 0, bebes: 0, ajudantes: 0, carne: 0, peixe: 0, total: 0 };
  let durante = 0;
  const eq = { carne: 0, peixe: 0 }, grupos = {}, nomes = [];
  dados.slice(1).forEach(l => {
    Object.keys(t).forEach(c => { t[c] += n(l, c); });
    if (String(v(l, "durante")).trim().toLowerCase() === "sim") durante += n(l, "ajudantes");
    if (["equipa", "convidado"].indexOf(String(v(l, "tipo"))) < 0 || !n(l, "ajudantes")) return;
    eq.carne += n(l, "carne"); eq.peixe += n(l, "peixe");
    const g = String(v(l, "grupo") || "sem grupo");
    grupos[g] = (grupos[g] || 0) + n(l, "ajudantes");
    nomes.push([String(v(l, "nome")), n(l, "carne") ? "carne" : n(l, "peixe") ? "peixe" : "?", g, String(v(l, "com")), String(v(l, "alergias"))]);
  });
  const sentados = t.adultos + t.criancas;
  const linhas = [
    ["Resumo do jantar (automático, refeito a cada reserva)", ""],
    ["Pessoas sentadas que pagam (adultos + crianças)", sentados],
    ["   Adultos", t.adultos], ["   Crianças", t.criancas],
    ["Bebés (ao colo, grátis)", t.bebes],
    ["Trabalhadores e convidados (não pagam)", t.ajudantes]
  ].concat(Object.keys(grupos).sort().map(g => ["   " + g, grupos[g]]));
  const negrito = [linhas.length + 1, linhas.length + 4];
  linhas.push(
    ["TOTAL de pessoas no jantar", sentados + t.bebes + t.ajudantes],
    ["Pratos de carne (pá de porco assada)", t.carne], ["Pratos de peixe (bacalhau com natas)", t.peixe],
    ["TOTAL de pratos", t.carne + t.peixe],
    ["   dos quais para quem não paga: carne", eq.carne], ["   dos quais para quem não paga: peixe", eq.peixe],
    ["Dinheiro a receber (€)", t.total],
    ["   a trabalhar durante a ceia (não contam nos lugares)", durante],
    ["Lugares ocupados (adultos + crianças + quem não paga, sem os bebés e sem quem trabalha durante a ceia)", sentados + t.ajudantes - durante],
    ["Lugares livres (de " + JANTAR_LIMITE + ", igual ao site)", Math.max(0, JANTAR_LIMITE - sentados - t.ajudantes + durante)]
  );
  const r = livro.getSheetByName("jantar_resumo") || livro.insertSheet("jantar_resumo");
  r.clear();
  r.getRange(1, 1, linhas.length, 2).setValues(linhas);
  r.setColumnWidth(1, 420); r.getRange(1, 1, 1, 2).setFontWeight("bold").setBackground("#ebce58");
  negrito.forEach(i => r.getRange(i, 1, 1, 2).setFontWeight("bold"));
  // Lista de nomes de quem não paga (formulário ?equipa=1), ao lado dos números.
  const lista = [["Quem não paga: nome", "prato", "quem é", "registado por", "observações"]].concat(nomes);
  r.getRange(1, 4, lista.length, 5).setValues(lista);
  r.getRange(1, 4, 1, 5).setFontWeight("bold").setBackground("#ebce58");
  r.setColumnWidth(4, 240);
}

// Registo da equipa, funcionários e convidados (jantar.html?equipa=1): uma linha por pessoa (nome + prato), sem preços.
function pessoasEquipaJantar(dados) {
  const lista = (Array.isArray(dados.pessoas) ? dados.pessoas : []).slice(0, 10)
    .map(p => ({ nome: limpar(p && p.nome, 80), prato: p && p.prato === "peixe" ? "peixe" : "carne" })).filter(p => p.nome);
  return lista.map((p, i) => ({
    evento: "jantar", nome: p.nome, adultos: 0, criancas: 0, bebes: 0, carne: p.prato === "carne" ? 1 : 0, peixe: p.prato === "peixe" ? 1 : 0,
    alergias: i === 0 ? dados.alergias : "", pagamento: "não paga", total: 0, rgpd: true, tipo: dados.tipo === "convidado" ? "convidado" : "equipa", ajudantes: 1, desconto: "",
    grupo: i === 0 ? limpar(dados.grupo, 40) : (limpar(dados.grupoExtra, 40) || "acompanhante"), com: i === 0 ? "" : lista[0].nome
  }));
}

function guardarFormulario(dados) {
  if ((dados.evento === "socio" || dados.evento === "jantar") && dados.rgpd !== true) return json({ ok: false, erro: "sem rgpd" });
  // Jantar: uma reserva de cada vez (para não passar o limite), e recusa depois do prazo ou sem lugares (2/12/2026).
  if (dados.evento === "jantar") {
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try { return guardarFormularioJantar(dados); } finally { lock.releaseLock(); }
  }
  return guardarFormularioJantar(dados);
}
function guardarFormularioJantar(dados) {
  const f = CAMPOS_FORMULARIO[dados.evento];
  // Jantar, registo da equipa: uma linha por pessoa.
  const equipa = dados.evento === "jantar" && (dados.tipo === "equipa" || dados.tipo === "convidado") ? pessoasEquipaJantar(dados) : null;
  if (equipa && !equipa.length) return json({ ok: false, erro: "sem pessoas" });
  if (dados.evento === "jantar") {
    const lugares = lugaresJantar();
    const precisa = equipa ? equipa.length : pessoasJantar(dados);
    if (precisa > 0 && !jantarAceita(lugares.reservados, precisa)) return json({ ok: false, erro: lugares.reservados >= JANTAR_LIMITE ? "esgotado" : "grande", disponiveis: lugares.disponiveis });
  }
  if (equipa) dados = equipa[0];
  if (dados.evento === "jantar") dados.notas = "";
  const valores = f.campos.map(c => limpar(dados[c], (c === "mensagem" || dados.evento === "retrospetiva") ? 1500 : c === "oferta" ? 500 : (c === "alergias" || c === "alunos") ? 300 : 120));
  if (dados.evento === "donativo") novoApoiante(dados);
  else {
    const folha = SpreadsheetApp.getActiveSpreadsheet();
    const aba = folha.getSheetByName(f.folha) || folha.insertSheet(f.folha);
    if (aba.getLastRow() === 0) aba.appendRow(["timestamp"].concat(f.campos));
    // Jantar: cabeçalho sempre igual aos campos (se os campos mudarem, a linha 1 acompanha).
    const cab = ["timestamp"].concat(f.campos), linha1 = aba.getRange(1, 1, 1, cab.length);
    if (dados.evento === "jantar" && linha1.getValues()[0].join("|") !== cab.join("|")) linha1.setValues([cab]);
    aba.appendRow([new Date()].concat(valores.map(semFormula)));
    if (equipa) equipa.slice(1).forEach(p => aba.appendRow([new Date()].concat(f.campos.map(c => semFormula(limpar(p[c], c === "alergias" ? 300 : 120))))));
    if (dados.evento === "jantar") { try { resumoJantar(); } catch (e) { Logger.log("resumo jantar: " + e); } }
  }
  const assunto = dados.evento === "socio" ? "Nova ficha de sócio: " + valores[0] + " (" + valores[1] + ")"
    : dados.evento === "jantar" ? (equipa ? "Registo no jantar de Natal (não paga, " + equipa.length + (equipa.length === 1 ? " pessoa" : " pessoas") + ": " + equipa.map(p => p.nome + " = " + (p.carne ? "carne" : "peixe")).join("; ") + "): " + valores[17] : "Reserva jantar de Natal: " + valores[0] + " (" + valores[10] + " €)") + (valores[8] ? " — ALERGIAS/VEGETARIANO: " + valores[8] : "") + (valores[13] ? " — " + valores[13] : "")
    : dados.evento === "donativo" ? "Nova oferta: " + valores[9] + " — " + valores[1]
    : dados.evento === "retrospetiva" ? "Retrospetiva do jantar: nova resposta (anónima)"
    : "Nova sugestão: " + valores[0];
  let texto = f.campos.map((c, i) => c + ": " + valores[i]).join("\n");
  if (dados.evento === "donativo" && dados.mostrar === true) texto += "\n\nPara aparecer no site: folha \"apoiantes\" → marcar \"publicar\".";
  MailApp.sendEmail(EMAIL_AVISOS, "[APAEF site] " + assunto, texto);
  return json({ ok: true });
}

// ---------- Apoiantes e ofertas: uma só lista (folha "apoiantes") ----------
// Uma linha por apoiante ou oferta. Os apoiantes antigos e cada envio do "Quero ajudar" ficam na mesma folha.
// O site só mostra as linhas com "publicar" marcado (e nunca quem disse que não quer aparecer),
// e só nome, tipo de negócio (ícone), foto e link. O resto (oferta, valor, contacto, NIF…) fica só na folha.
// O tamanho do cartão vem do "valor estimado €": grande ≥ 50 €, alto 35–49 €, largo 25–34 €, pequeno < 25 €.
// "foto": caminho no site (img/apoiantes/x.jpg) ou link https. Sem foto → ícone do tipo de negócio.
const COLUNAS_APOIANTES = ["publicar", "nome", "tipo de negócio", "foto", "link", "oferta", "tipo de oferta",
  "valor estimado €", "para", "validade", "quem faz o voucher", "empresa ou particular", "onde",
  "contacto", "nif", "quem preencheu", "quem conseguiu", "aceita aparecer", "data"];

function abaApoiantes() {
  const folha = SpreadsheetApp.getActiveSpreadsheet();
  let aba = folha.getSheetByName("apoiantes");
  if (!aba) aba = folha.insertSheet("apoiantes");
  if (aba.getLastRow() === 0) { aba.appendRow(COLUNAS_APOIANTES); aba.setFrozenRows(1); }
  return aba;
}

function cabecalho(aba) {
  return aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0].map(c => String(c).trim().toLowerCase());
}

// Escreve uma linha pelos nomes das colunas (a ordem das colunas na folha pode mudar).
function juntarLinha(aba, linha) {
  const cab = cabecalho(aba);
  aba.appendRow(cab.map(c => c in linha ? semFormula(linha[c]) : ""));
  const col = cab.indexOf("publicar") + 1;
  if (col) aba.getRange(aba.getLastRow(), col).insertCheckboxes();
}

// Uma oferta do "Quero ajudar" → uma linha nova, sem visto em "publicar".
function linhaDoFormulario(d, data) {
  return {
    publicar: false, nome: limpar(d.nome, 80), "tipo de negócio": d.empresaOuParticular === "Particular" ? "particular" : "",
    oferta: limpar(d.oferta, 500), "tipo de oferta": limpar(d.tipo, 60), "valor estimado €": limpar(d.valor, 20),
    para: limpar(d.para, 60), validade: limpar(d.validade, 120), "quem faz o voucher": limpar(d.voucher, 60),
    "empresa ou particular": limpar(d.empresaOuParticular, 20), onde: limpar(d.onde, 120), contacto: limpar(d.contacto, 120),
    nif: limpar(d.nif, 20), "quem preencheu": limpar(d.quem, 40), "quem conseguiu": limpar(d.angariadoPor, 80),
    "aceita aparecer": d.mostrar === true || /^(true|sim)$/i.test(String(d.mostrar)) ? "sim" : "não", data: data || new Date(),
  };
}

function novoApoiante(d) {
  juntarLinha(abaApoiantes(), linhaDoFormulario(d));
  CacheService.getScriptCache().remove("apoiantes");
}

// Donativo para uma meta vindo do site (MB WAY / Multibanco). Entra sempre por confirmar: só conta na barra
// depois de a tesoureira marcar "confirmado". Não guarda o telemóvel de quem paga.
function guardarDoacaoMeta(d) {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("doacoes_metas");
  const valor = Math.round(numero(d.valor) * 100) / 100;
  if (!aba || !(valor > 0 && valor <= 5000)) return ContentService.createTextOutput("erro");
  const ab = aba.getRange(2, 1, Math.max(1, aba.getLastRow() - 1), 2).getValues();
  let livre = ab.findIndex(r => !String(r[0]).trim() && !String(r[1]).trim());
  livre = livre === -1 ? aba.getLastRow() + 1 : livre + 2;
  const via = "Site · " + ({ ref: "Multibanco", transf: "Transferência" }[d.metodo] || "MB WAY") + (d.demo ? " · DEMONSTRAÇÃO" : "");
  const nome = limpar(d.nome, 80);
  const origem = (nome || "Anónimo") + " (" + via + ")";
  if (!String(aba.getRange(1, 8).getValue()).trim()) aba.getRange(1, 8, 1, 2).setValues([["contacto", "agradecer em público"]]).setFontWeight("bold");
  aba.getRange(livre, 1, 1, 6).setValues([[new Date(), limpar(d.meta, 60), "entrada", valor, origem, limpar(d.nota, 200)]]);
  aba.getRange(livre, 7).setValue(false);
  aba.getRange(livre, 8, 1, 2).setValues([[semFormula(limpar(d.contacto, 80)), d.publico ? "sim" : "não"]]);
  return ContentService.createTextOutput("ok");
}

// Correr UMA vez no editor do Apps Script (escolher "juntarDonativos" → Executar):
// passa as linhas da folha antiga "donativos" para a lista "apoiantes", põe as caixas em "publicar" e apaga "donativos".
function juntarDonativos() {
  const folha = SpreadsheetApp.getActiveSpreadsheet();
  const aba = abaApoiantes();
  const antiga = folha.getSheetByName("donativos");
  let n = 0;
  if (antiga && antiga.getLastRow() > 1) {
    const linhas = antiga.getDataRange().getValues();
    const cab = linhas.shift().map(c => String(c).trim());
    linhas.forEach(l => {
      const d = Object.fromEntries(cab.map((c, i) => [c, l[i]]));
      if (!String(d.nome || d.oferta || "").trim()) return;
      juntarLinha(aba, linhaDoFormulario(d, d.timestamp));
      n++;
    });
  }
  const col = cabecalho(aba).indexOf("publicar") + 1;
  if (col && aba.getLastRow() > 1) aba.getRange(2, col, aba.getLastRow() - 1, 1).insertCheckboxes();
  if (antiga && n === Math.max(0, antiga.getLastRow() - 1)) folha.deleteSheet(antiga);
  CacheService.getScriptCache().remove("apoiantes");
  Logger.log(n + " ofertas passadas para a folha apoiantes.");
}

// Muda a "foto" e/ou o "link" de um apoiante (usado pelo assistente do Jose quando junta uma imagem ou um link ao site).
// Só funciona com a chave secreta: Apps Script → Definições do projeto → Propriedades do script → CHAVE_ADMIN.
// A chave nunca está neste ficheiro.
function mudarFoto(d) {
  const chave = PropertiesService.getScriptProperties().getProperty("CHAVE_ADMIN");
  if (!chave || d.chave !== chave) return json({ ok: false, erro: "sem autorização" });
  const foto = String(d.foto || "").trim(), link = String(d.link || "").trim();
  if (foto && !/^(img\/apoiantes\/[a-z0-9-]+\.(jpg|png)|https:\/\/\S+)$/.test(foto)) return json({ ok: false, erro: "foto inválida" });
  if (link && !/^https:\/\/\S+$/.test(link)) return json({ ok: false, erro: "link inválido" });
  if (!foto && !link) return json({ ok: false, erro: "nada para mudar" });
  const aba = abaApoiantes(), cab = cabecalho(aba);
  const cNome = cab.indexOf("nome"), cFoto = cab.indexOf("foto"), cLink = cab.indexOf("link");
  const nomes = aba.getRange(1, cNome + 1, aba.getLastRow(), 1).getValues().map(l => String(l[0]).trim().toLowerCase());
  const alvo = String(d.nome || "").trim().toLowerCase();
  const linhas = nomes.map((n, i) => n === alvo ? i + 1 : 0).filter(i => i > 1);
  if (!linhas.length) return json({ ok: false, erro: "não encontrei " + d.nome });
  linhas.forEach(l => {
    if (foto) aba.getRange(l, cFoto + 1).setValue(foto);
    if (link) aba.getRange(l, cLink + 1).setValue(link);
  });
  CacheService.getScriptCache().remove("apoiantes");
  return json({ ok: true, linhas: linhas.length });
}

function sim(v) { return v === true || /^(sim|s|x|true|verdadeiro)$/i.test(String(v).trim()); }

function tamanhoApoiante(valor) {
  const v = parseFloat(String(valor).replace(",", "."));
  return v >= 50 ? "grande" : v >= 35 ? "alto" : v >= 25 ? "largo" : "pequeno";
}

// Nível no jardim (jardim.html): pelo total do ano. O valor nunca sai da Sheet.
function nivelApoiante(valor) {
  const v = parseFloat(String(valor).replace(",", ".")) || 0;
  return v >= 250 ? "sol" : v >= 100 ? "girassol" : v >= 25 ? "flor" : "botao";
}

function apoiantes() {
  const cache = CacheService.getScriptCache();
  const guardado = cache.get("apoiantes");
  if (guardado) return JSON.parse(guardado);
  const linhas = abaApoiantes().getDataRange().getValues();
  const cab = linhas.shift().map(c => String(c).trim().toLowerCase());
  // Várias linhas com o mesmo nome (ex.: "Pais e amigos", ou uma loja que ajuda duas vezes) → um só cartão; os valores somam.
  const porNome = {};
  linhas.map(l => Object.fromEntries(cab.map((c, i) => [c, l[i]])))
    .filter(a => sim(a.publicar) && String(a.nome).trim() && !/^(não|nao|n|false)$/i.test(String(a["aceita aparecer"]).trim()))
    .forEach(a => {
      const nome = limpar(a.nome, 80), chave = nome.toLowerCase();
      const foto = String(a.foto || "").trim(), link = String(a.link || "").trim();
      const c = porNome[chave] = porNome[chave] || { nome, tipo: "", valor: 0, logo: "", maps_url: "" };
      c.tipo = c.tipo || limpar(a["tipo de negócio"], 30).toLowerCase();
      c.valor += parseFloat(String(a["valor estimado €"]).replace(",", ".")) || 0;
      c.logo = c.logo || (/^(img\/|https:\/\/)/.test(foto) ? foto : "");
      c.maps_url = c.maps_url || (/^https:\/\//.test(link) ? link : "");
    });
  const lista = Object.values(porNome).map(c => ({
    nome: c.nome, tipo: c.tipo, tamanho: tamanhoApoiante(c.valor), nivel: nivelApoiante(c.valor), logo: c.logo, maps_url: c.maps_url, publicar: true,
  }));
  cache.put("apoiantes", JSON.stringify(lista), 21600);
  return lista;
}

function doGet(e) {
  verificarVersao();
  if (e && e.parameter && e.parameter.acao === "versao") return json(estadoVersao());
  if (e && e.parameter && e.parameter.acao === "resultados") return json(resultados());
  if (e && e.parameter && e.parameter.acao === "responsaveis") return json(responsaveis());
  if (e && e.parameter && e.parameter.acao === "apoiantes") return json(apoiantes());
  if (e && e.parameter && e.parameter.acao === "metas") return json(metas());
  if (e && e.parameter && e.parameter.acao === "site") return json(site());
  if (e && e.parameter && e.parameter.acao === "avisos") return json(avisos());
  if (e && e.parameter && e.parameter.acao === "estatisticas") return json(estatisticas());
  if (e && e.parameter && e.parameter.acao === "ementa_votos") return json(votosEmenta(e.parameter.semana));
  if (e && e.parameter && e.parameter.acao === "advento") return json(advento());
  if (e && e.parameter && e.parameter.acao === "jantar") return json(lugaresJantar());
  if (e && e.parameter && e.parameter.acao === "perdidos") return json(perdidos());
  return json({ ok: true });
}

// Um voto por voterId: se já existe, a linha é substituída.
function guardarVoto(dados) {
  if (new Date() >= VOTACAO_FECHA) return json({ ok: false, fechado: true });
  if (!dados.voterId) return json({ ok: false, erro: "sem voterId" });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const aba = abaVotacao();
    const linha = [new Date(), dados.voterId, limpar(dados.nome, 80), limpar(dados.turma, 40), JSON.stringify(dados)];
    const ids = aba.getLastRow() > 1 ? aba.getRange(2, 2, aba.getLastRow() - 1, 1).getValues() : [];
    const i = ids.findIndex(r => r[0] === dados.voterId);
    if (i >= 0) aba.getRange(i + 2, 1, 1, linha.length).setValues([linha]);
    else aba.appendRow(linha);
    registarIdeias(dados);
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().remove("resultados");
  return json({ ok: true });
}

// Só totais, sem nomes. "novas" = ideias dos pais, que todos podem votar.
// Uma ideia só existe no boletim de quem a escreveu: só essa pessoa a pode apagar.
function resultados() {
  const cache = CacheService.getScriptCache();
  const guardado = cache.get("resultados");
  if (guardado) return JSON.parse(guardado);

  const aba = abaVotacao();
  const linhas = aba.getLastRow() > 1 ? aba.getRange(2, 5, aba.getLastRow() - 1, 1).getValues() : [];
  const r = { total: 0, porData: {}, ajudo: {}, ideias: [], novas: {}, fecha: VOTACAO_FECHA.toISOString() };
  const vistas = {}, escondidas = ideiasOcultas();
  linhas.forEach(([texto]) => {
    let v;
    try { v = JSON.parse(texto); } catch (err) { return; }
    r.total++;
    (v.votos || []).forEach(voto => {
      const porAtiv = r.porData[voto.data] = r.porData[voto.data] || {};
      (voto.atividades || []).slice(0, 3).forEach(a => { porAtiv[a] = (porAtiv[a] || 0) + 1; });
      if (voto.ajudo) r.ajudo[voto.data] = (r.ajudo[voto.data] || 0) + 1;
    });
    (v.ideias || []).forEach(i => {
      if (!i.texto) return;
      r.ideias.push(limpar(i.texto, 200));
      if (i.id && i.data && !vistas[i.id] && !escondidas[i.id]) {
        vistas[i.id] = true;
        (r.novas[i.data] = r.novas[i.data] || []).push({ id: limpar(i.id, 40), texto: limpar(i.texto, 200), criadaEm: limpar(i.criadaEm, 30) });
      }
    });
    if (v.comentario) r.ideias.push(limpar(v.comentario, 500));
  });
  cache.put("resultados", JSON.stringify(r), 60);
  return r;
}

// Folha "ideias": cada ideia nova fica numa linha. Para esconder uma ideia (ex.: texto ofensivo),
// a Direção escreve "sim" na coluna "ocultar". Deixa de aparecer a todos, no máximo 1 minuto depois.
function abaIdeias() {
  const folha = SpreadsheetApp.getActiveSpreadsheet();
  const aba = folha.getSheetByName("ideias") || folha.insertSheet("ideias");
  if (aba.getLastRow() === 0) aba.appendRow(["id", "data", "ideia", "ocultar (escrever sim)"]);
  return aba;
}

function registarIdeias(dados) {
  const novas = (dados.ideias || []).filter(i => i.id && i.texto);
  if (!novas.length) return;
  const aba = abaIdeias();
  const ids = aba.getLastRow() > 1 ? aba.getRange(2, 1, aba.getLastRow() - 1, 1).getValues().map(r => r[0]) : [];
  novas.forEach(i => { if (!ids.includes(i.id)) aba.appendRow([limpar(i.id, 40), limpar(i.data, 40), limpar(i.texto, 200), ""]); });
}

function ideiasOcultas() {
  const aba = abaIdeias(), r = {};
  if (aba.getLastRow() < 2) return r;
  aba.getRange(2, 1, aba.getLastRow() - 1, 4).getValues().forEach(([id, , , ocultar]) => {
    if (id && /^(sim|s|x|true)$/i.test(String(ocultar).trim())) r[id] = true;
  });
  return r;
}

function abaVotacao() {
  const folha = SpreadsheetApp.getActiveSpreadsheet();
  const aba = folha.getSheetByName("votacao") || folha.insertSheet("votacao");
  if (aba.getLastRow() === 0) aba.appendRow(["timestamp", "voterId", "nome", "turma", "json"]);
  return aba;
}

function limpar(texto, max) {
  return String(texto || "").trim().slice(0, max);
}

// O que vem dos formulários e começa por = + - @ (ex.: telefone "+351 9…") a Sheet lia como fórmula (#ERROR!). O ' à frente guarda como texto.
function semFormula(v) {
  return typeof v === "string" && /^[=+\-@]/.test(v) ? "'" + v : v;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- Halloween: responsáveis de cada percurso (página percursos-halloween) ----------
// Folha "responsaveis": uma linha por inscrição. O telemóvel só fica na folha (nunca aparece no site).
// Para tirar um nome da página: escrever "sim" na coluna "ocultar".
function abaResponsaveis() {
  const folha = SpreadsheetApp.getActiveSpreadsheet();
  const aba = folha.getSheetByName("responsaveis") || folha.insertSheet("responsaveis");
  if (aba.getLastRow() === 0) aba.appendRow(["timestamp", "percurso", "nome", "telemovel", "ocultar (escrever sim)"]);
  return aba;
}

function guardarResponsavel(dados) {
  const percurso = parseInt(dados.percurso, 10);
  const nome = limpar(dados.nome, 60);
  if (!percurso || percurso < 1 || percurso > 20 || !nome || dados.autoriza !== true) return json({ ok: false });
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    abaResponsaveis().appendRow([new Date(), percurso, nome, semFormula(limpar(dados.telemovel, 20)), ""]);
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().remove("responsaveis");
  MailApp.sendEmail(EMAIL_AVISOS, "[APAEF site] Responsável Halloween: percurso " + percurso, nome + (dados.telemovel ? " · " + limpar(dados.telemovel, 20) : ""));
  return json({ ok: true });
}

// Só nomes por percurso (sem telemóvel).
function responsaveis() {
  const cache = CacheService.getScriptCache();
  const guardado = cache.get("responsaveis");
  if (guardado) return JSON.parse(guardado);
  const aba = abaResponsaveis(), r = {};
  if (aba.getLastRow() > 1) {
    aba.getRange(2, 1, aba.getLastRow() - 1, 5).getValues().forEach(([, percurso, nome, , ocultar]) => {
      if (!percurso || !nome || /^(sim|s|x|true)$/i.test(String(ocultar).trim())) return;
      (r[percurso] = r[percurso] || []).push(limpar(nome, 60));
    });
  }
  cache.put("responsaveis", JSON.stringify(r), 30);
  return r;
}

// ---------- Metas (página metas.html) ----------
// Folha "metas": uma linha por meta (o que aparece no site).
//   estado: "a angariar" (barra), "a seguir" (fechada), "garantido" (já há dinheiro), "feito" (com foto e fatura).
//   prioridade: só interna (ordem e para onde vai o que sobra). imagens: "caminho | legenda ; caminho | legenda".
//   custos_detalhe: linhas separadas por ";". unidade ("ioiô|ioiôs": singular|plural) + preco_unidade: para o impacto ("10 € = 14 ioiôs").
// Folha "movimentos": o ÚNICO sítio com valores. Uma linha por movimento de dinheiro. Só contam as linhas com confirmado = sim.
//   tipo "entrada"  → entra dinheiro. destino "geral" (Halloween, quotas…) ou o id de uma meta (donativo com destino).
//   tipo "saída"    → sai dinheiro. destino = a meta onde foi gasto (ex.: bilhetes do cinema) ou "geral" (outras despesas).
//   tipo "passagem" → não mexe no banco: a Direção decide pôr dinheiro do fundo geral numa meta.
// Contas (sem divisões automáticas):
//   barra de uma meta = entradas + passagens dessa meta.   custo real de uma meta feita = saídas dessa meta.
//   fundo geral livre = (todas as entradas − todas as saídas) − o que está guardado nas metas ainda não feitas.
//   O que uma meta não juntou sozinha sai do fundo geral. O que sobra de uma meta feita volta ao fundo geral.
const META_COLS = ["id", "publicar", "prioridade", "estado", "emoji", "titulo", "frase", "grupo", "custo", "data_limite", "feito_em", "nota", "unidade", "preco_unidade", "imagens", "custos_detalhe", "fatura"];
const MOV_COLS = ["data", "tipo", "valor", "destino", "descrição", "como", "quem tratou", "comprovativo", "confirmado", "doador", "contacto", "agradecer em público", "nota"];

function numero(v) { return parseFloat(String(v).replace(/\s/g, "").replace(",", ".")) || 0; }
function dataISO(v) {
  if (v instanceof Date) return Utilities.formatDate(v, "Europe/Lisbon", "yyyy-MM-dd");
  return String(v || "").trim();
}
const r2 = v => Math.round(v * 100) / 100;
function tipoMov(t) {
  t = String(t || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  return /^sai/.test(t) ? "saida" : /^pass/.test(t) ? "passagem" : "entrada";
}

function linhasDe(nome) {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nome);
  if (!aba) return [];
  const linhas = aba.getDataRange().getValues();
  const cab = linhas.shift().map(c => String(c).trim().toLowerCase());
  return linhas.map(l => Object.fromEntries(cab.map((c, i) => [c, l[i]])));
}

function metas() {
  const cache = CacheService.getScriptCache();
  const guardado = cache.get("metas");
  if (guardado) return JSON.parse(guardado);
  const lista = linhasDe("metas").filter(m => String(m.id).trim() && sim(m.publicar)).map(m => ({
    id: limpar(m.id, 60), estado: limpar(m.estado, 20).toLowerCase(), prioridade: numero(m.prioridade) || 99,
    emoji: limpar(m.emoji, 8), titulo: limpar(m.titulo, 120), frase: limpar(m.frase, 300), grupo: limpar(m.grupo, 30),
    custo: numero(m.custo), data_limite: dataISO(m.data_limite), feito_em: dataISO(m.feito_em), nota: limpar(m.nota, 200),
    unidade: limpar(m.unidade, 40), preco_unidade: numero(m.preco_unidade),
    imagens: String(m.imagens || "").split(";").map(s => s.trim()).filter(Boolean).map(s => {
      const [src, legenda] = s.split("|").map(x => x.trim());
      return { src, legenda: legenda || "" };
    }).filter(i => /^(img\/|https:\/\/)/.test(i.src)),
    custos_detalhe: String(m.custos_detalhe || "").split(";").map(s => s.trim()).filter(Boolean),
    fatura: /^https:\/\//.test(String(m.fatura || "")) ? String(m.fatura).trim() : "",
    publicar: true,
  }));
  const resultado = calcularMetas(lista, linhasDe("movimentos"));
  cache.put("metas", JSON.stringify(resultado), 21600);
  return resultado;
}

// Lê os movimentos confirmados e diz, para cada meta, quanto juntou e quanto custou. Não divide nada sozinho.
function calcularMetas(lista, movimentos) {
  const ent = {}, pas = {}, sai = {}, doadores = {};
  let saldo = 0;
  movimentos.filter(d => sim(d.confirmado) && numero(d.valor) > 0).forEach(d => {
    const t = tipoMov(d.tipo), v = numero(d.valor);
    const dest = String(d.destino || "").trim().toLowerCase() || "geral";
    if (t === "entrada") {
      saldo += v; ent[dest] = (ent[dest] || 0) + v;
      if (dest !== "geral") (doadores[dest] = doadores[dest] || new Set()).add((String(d.doador || d["descrição"] || "anónimo").trim() + "|" + dataISO(d.data)).toLowerCase());
    } else if (t === "saida") { saldo -= v; sai[dest] = (sai[dest] || 0) + v; }
    else pas[dest] = (pas[dest] || 0) + v;
  });
  let guardado = 0;
  lista.forEach(m => {
    const id = m.id.toLowerCase();
    m.angariado = r2((ent[id] || 0) + (pas[id] || 0));
    m.gasto = r2(sai[id] || 0);
    m.apoiantes = doadores[id] ? doadores[id].size : 0;
    if (m.estado !== "feito") guardado += Math.max(0, m.angariado - m.gasto);
  });
  return { metas: lista, fundo_livre: r2(Math.max(0, saldo - guardado)) };
}

// Donativo para uma meta vindo do site. Entra sempre por confirmar: só conta para todos
// depois de a tesoureira marcar "confirmado" (quem pagou já vê a sua parte no próprio browser).
function guardarDoacaoMeta(d) {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("movimentos");
  const valor = r2(numero(d.valor));
  if (!aba || !(valor > 0 && valor <= 5000)) return ContentService.createTextOutput("erro");
  const abc = aba.getRange(2, 1, Math.max(1, aba.getLastRow() - 1), 3).getValues();
  let livre = abc.findIndex(r => r.every(c => !String(c).trim()));
  livre = livre === -1 ? aba.getLastRow() + 1 : livre + 2;
  const como = ({ ref: "Multibanco", transf: "Transferência" }[d.metodo] || "MB WAY") + " (site)" + (d.demo ? " · DEMONSTRAÇÃO" : "");
  aba.getRange(livre, 1, 1, MOV_COLS.length).setValues([[new Date(), "entrada", valor, limpar(d.meta, 60), "Donativo pelo site", como, "", "", false,
    semFormula(limpar(d.nome, 80)) || "Anónimo", semFormula(limpar(d.contacto, 80)), d.publico ? "sim" : "não", limpar(d.nota, 200)]]);
  return ContentService.createTextOutput("ok");
}

// Correr UMA vez no editor (▶ criarMovimentos): cria a folha "movimentos" com o que estava em "doacoes_metas"
// e muda o nome da folha antiga para "antigo_doacoes_metas" (pode ser apagada depois).
function criarMovimentos() {
  const folha = SpreadsheetApp.getActiveSpreadsheet();
  if (folha.getSheetByName("movimentos")) return;
  const aba = folha.insertSheet("movimentos", 1);
  const dados = [
    ["2026-09-01", "entrada", "", "geral", "Saldo da conta no fim de 2025/26", "conta", "Liliana", "extrato de 1/9", false, "", "", "", "Falta o valor (relatório de contas da AG)"],
    ["2026-09-01", "entrada", 1200, "geral", "Quotas 2026/27", "transferência / numerário", "Liliana", "", true, "", "", "", "ESTIMATIVA — trocar pelo valor certo"],
    ["2026-09-01", "saída", 430, "geral", "Outras despesas (rifas, roll-up, …)", "", "", "", true, "", "", "", "ESTIMATIVA — separar em linhas, uma por fatura"],
    ["2026-10-31", "entrada", 487.33, "geral", "Halloween: mealheiros dos 7 grupos", "numerário", "Daniela", "", true, "", "", "", "Valor anunciado no grupo a 1/11"],
    ["2026-11-05", "saída", 310, "cinema-2026", "Bilhetes de cinema para as crianças (Esposende 2000)", "", "Daniela", "", true, "", "", "", "ESTIMATIVA — confirmar com a fatura"],
    ["2026-11-09", "entrada", 100, "presentes-natal-2026", "DFB Construções paga parte dos presentes", "paga a fatura ao fornecedor", "Catarina", "", true, "DFB Construções", "", "sim", "Não passa pela conta. Quando houver fatura, juntar também a saída de 100 €"],
    ["2026-11-11", "passagem", 120, "castanhas-2026", "A Direção guarda dinheiro do fundo geral para a assadora", "", "Direção", "", true, "", "", "", "ESTIMATIVA. Quando pagar: juntar a saída com a fatura"],
  ];
  aba.getRange(1, 1, 1, MOV_COLS.length).setValues([MOV_COLS]).setFontWeight("bold").setBackground("#ebce58");
  aba.getRange(2, 1, dados.length, MOV_COLS.length).setValues(dados);
  aba.getRange(2, 9, 300, 1).insertCheckboxes();
  aba.getRange(2, 9, dados.length, 1).setValues(dados.map(d => [d[8]]));
  aba.getRange(2, 2, 300, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["entrada", "saída", "passagem"], true).setAllowInvalid(false).build());
  const ids = linhasDe("metas").map(m => String(m.id).trim()).filter(Boolean);
  aba.getRange(2, 4, 300, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["geral"].concat(ids), true).setAllowInvalid(true).build());
  aba.getRange(2, 3, 300, 1).setNumberFormat("#,##0.00 €");
  aba.getRange(1, 2).setNote("entrada: entra dinheiro\nsaída: sai dinheiro\npassagem: a Direção põe dinheiro do fundo geral numa meta (não mexe no banco)");
  aba.getRange(1, 4).setNote("geral, ou o id de uma meta (folha metas)");
  aba.getRange(1, 9).setNote("Só as linhas confirmadas contam no site");
  aba.setFrozenRows(1);
  const antiga = folha.getSheetByName("doacoes_metas");
  if (antiga) antiga.setName("antigo_doacoes_metas");
  CacheService.getScriptCache().remove("metas");
}

// ===== Site: todos os dados do site vêm desta Google Sheet (16/11/2026). =====
// O site pede ?acao=site e recebe: agenda, calendario, noticias, documentos, links, orgaos, recreio.
// Cada parte é uma folha: uma linha por item, a 1.ª linha tem os nomes das colunas.
// Regras para quem edita a Sheet:
//  - sim/não: escrever "sim" (ou deixar vazio).
//  - Listas (fotos, ordem de trabalhos, projetos): um item por linha dentro da célula (Alt+Enter);
//    partes de cada item separadas por " | ". Ex. fotos: img/foto.jpg | Legenda da foto
//  - Linha com "publicar" = não → não aparece.

const SITE_FOLHAS = {
  agenda: "agenda", calendario: "calendario", noticias: "noticias", documentos: "documentos", links: "links",
  orgaos: "orgaos", representantes: "representantes",
  recreio_areas: "recreio_areas", recreio_fases: "recreio_fases", recreio_zonas: "recreio_zonas"
};
const SITE_LISTAS = { imagens: ["src", "legenda"], ordem: null, linhas: null, projetos: ["id", "emoji", "titulo", "custo", "peca", "pecas", "imagem"] };
const SITE_SIM_NAO = ["confirmar", "destaque", "publicar", "rascunho", "largo"];
const SITE_NUMEROS = ["duracao", "num", "x", "y", "custo", "pecas"];

// 24/11/2026: prazos do lembrete de Natal. Junta à aba "calendario" as linhas que ainda não existem
// (procura por inicio + nome). Corre uma só vez (marca nas Script Properties) e limpa a cache do site.
const PRAZOS_NATAL_2026 = [
  ["escola", "2026-11-27", "Entregar a ficha do ATL (férias de Natal)", "Ficha ATL", "📌", "Obrigatório, mesmo que a criança não frequente. Último dia para levar produtos para a Feirinha."],
  ["escola", "2026-11-30", "Entregar a autorização da Foto de Natal", "Autorização foto", "📌", "Seguiu com os meninos a 24/11."],
  ["escola", "2026-12-01", "Abrem as inscrições do Jantar de Natal", "Inscrições jantar", "🍽️", "Partilhamos o link. Lugares limitados ao espaço da cantina."],
  ["escola", "2026-12-04", "Sessão fotográfica de Natal (manhã)", "Foto de Natal", "📸", ""],
  ["escola", "2026-12-09", "Entregar decoração de Natal, rifas e reserva do jantar", "Entregas", "📌", "Decoração com nome e turma. Todas as rifas (vendidas ou não) com canhotos e dinheiro. Reserva e pagamento do jantar no site."],
  ["escola", "2026-12-15", "Entregar a autorização da visita «Rapunzel»", "Autorização Rapunzel", "📌", "Ao professor, assinada e com o valor pedido."]
];
function garantirPrazosNatal() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty("prazos_natal_2026") === "feito") return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    if (props.getProperty("prazos_natal_2026") === "feito") return;
    const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("calendario");
    if (!aba) return;
    const dados = aba.getDataRange().getDisplayValues();
    const cab = dados[0].map(c => String(c).trim().toLowerCase());
    const col = n => cab.indexOf(n);
    if (col("tipo") < 0 || col("inicio") < 0 || col("nome") < 0) return;
    const existe = new Set(dados.slice(1).map(l => l[col("inicio")] + "|" + String(l[col("nome")]).trim()));
    const novas = PRAZOS_NATAL_2026.filter(p => !existe.has(p[1] + "|" + p[2])).map(p => {
      const l = cab.map(() => "");
      const pos = { tipo: p[0], inicio: p[1], nome: p[2], curto: p[3], emoji: p[4], texto: p[5] };
      Object.keys(pos).forEach(k => { if (col(k) >= 0) l[col(k)] = pos[k]; });
      return l;
    });
    if (novas.length) {
      const r = aba.getLastRow() + 1;
      if (col("inicio") >= 0) aba.getRange(r, col("inicio") + 1, novas.length, 1).setNumberFormat("@");
      aba.getRange(r, 1, novas.length, cab.length).setValues(novas);
    }
    props.setProperty("prazos_natal_2026", "feito");
    CacheService.getScriptCache().remove("site");
  } finally { lock.releaseLock(); }
}

function site() {
  try { garantirPrazosNatal(); } catch (e) { Logger.log("prazos: " + e); }
  const cache = CacheService.getScriptCache();
  const guardado = cache.get("site");
  if (guardado) return JSON.parse(guardado);
  const ler = nome => siteLinhas(SITE_FOLHAS[nome]);
  const orgaos = [];
  ler("orgaos").forEach(l => {
    let o = orgaos.find(x => x.nome === l.orgao);
    if (!o) orgaos.push(o = { nome: l.orgao, membros: [] });
    o.membros.push({ cargo: l.cargo || "", nome: l.nome || "", publicar: l.publicar !== false });
  });
  const dados = {
    agenda: ler("agenda"),
    calendario: ler("calendario"),
    noticias: ler("noticias"),
    documentos: ler("documentos"),
    links: ler("links"),
    orgaos: { orgaos: orgaos, representantes: ler("representantes").map(l => ({ turma: l.turma || "", nome: l.nome || "", publicar: l.publicar !== false })) },
    recreio: { areas: ler("recreio_areas"), fases: ler("recreio_fases"), zonas: ler("recreio_zonas") }
  };
  dados.metas = metas();
  dados.apoiantes = apoiantes();
  dados.recordes = recordes();
  cache.put("site", JSON.stringify(dados), 21600);
  return dados;
}

function siteLinhas(nome) {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nome);
  if (!aba || aba.getLastRow() < 2) return [];
  const valores = aba.getDataRange().getValues();
  const cab = valores[0].map(c => String(c).trim());
  return valores.slice(1).filter(l => l.some(v => v !== "")).map(l => {
    const o = {};
    cab.forEach((c, i) => {
      if (!c) return;
      let v = l[i];
      if (v instanceof Date) v = Utilities.formatDate(v, "Europe/Lisbon", "yyyy-MM-dd");
      if (SITE_SIM_NAO.indexOf(c) >= 0) { if (v !== "") o[c] = sim(v); return; }
      if (v === "" || v === null) return;
      if (SITE_NUMEROS.indexOf(c) >= 0) { o[c] = numero(v); return; }
      if (c in SITE_LISTAS) {
        const partes = SITE_LISTAS[c];
        o[c] = String(v).split("\n").map(s => s.trim()).filter(Boolean).map(s => {
          if (!partes) return s;
          const p = s.split("|").map(x => x.trim()), item = {};
          partes.forEach((k, n) => { if (p[n]) item[k] = SITE_NUMEROS.indexOf(k) >= 0 ? numero(p[n]) : p[n]; });
          return item;
        });
        return;
      }
      o[c] = String(v);
    });
    if (o.publicar === false) return null;
    delete o.avisar; delete o.avisado;   // alertas por email: só para a equipa
    return o;
  }).filter(Boolean);
}

// Só uma vez: copiar os dados que estavam no site (data/*.json) para folhas novas. Não apaga nada.
function importarSite() {
  const url = n => JSON.parse(UrlFetchApp.fetch("https://apaefao.pt/data/" + n + ".json?x=" + Date.now()).getContentText());
  const rec = url("recreio"), org = url("orgaos");
  const orgLinhas = [];
  org.orgaos.forEach(o => o.membros.forEach(m => orgLinhas.push({ orgao: o.nome, cargo: m.cargo, nome: m.nome, publicar: m.publicar })));
  const partes = {
    agenda: url("agenda"), noticias: url("noticias"), documentos: url("documentos"), links: url("links"),
    orgaos: orgLinhas, representantes: org.representantes,
    recreio_areas: rec.areas, recreio_fases: rec.fases, recreio_zonas: rec.zonas
  };
  const livro = SpreadsheetApp.getActiveSpreadsheet(), feito = [];
  Object.keys(partes).forEach(nome => {
    if (livro.getSheetByName(nome)) { feito.push(nome + ": já existia, saltei"); return; }
    const lista = partes[nome], cab = [];
    lista.forEach(o => Object.keys(o).forEach(k => { if (cab.indexOf(k) < 0) cab.push(k); }));
    const linhas = lista.map(o => cab.map(k => siteCelula(k, o[k])));
    const aba = livro.insertSheet(nome);
    aba.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight("bold");
    if (linhas.length) aba.getRange(2, 1, linhas.length, cab.length).setNumberFormat("@").setValues(linhas);
    aba.setFrozenRows(1);
    feito.push(nome + ": " + linhas.length + " linhas");
  });
  CacheService.getScriptCache().remove("site");
  Logger.log(feito.join("\n"));
}

function siteCelula(k, v) {
  if (v === undefined || v === null) return "";
  if (typeof v === "boolean") return v ? "sim" : "não";
  if (Array.isArray(v)) {
    const partes = SITE_LISTAS[k];
    return v.map(i => typeof i === "object" ? (partes || Object.keys(i)).map(p => i[p] === undefined ? "" : i[p]).join(" | ") : String(i)).join("\n");
  }
  return String(v);
}

// Ajuda: lista as folhas (nome, linhas, colunas e cabeçalho).
function listarFolhas() {
  SpreadsheetApp.getActiveSpreadsheet().getSheets().forEach(a => {
    const c = a.getLastColumn();
    const cab = c ? a.getRange(1, 1, 1, c).getValues()[0].join(", ") : "";
    const ult = a.getLastRow() > 1 ? a.getRange(a.getLastRow(), 1, 1, Math.min(c, 4)).getDisplayValues()[0].join(" ; ") : "";
    Logger.log(a.getName() + " [" + (a.getLastRow() - 1) + " linhas" + (a.isSheetHidden() ? ", escondida" : "") + "] " + cab + "  ||  última: " + ult.slice(0, 120));
  });
}


// ===== Arrumar a Sheet (16/11/2026): página "Início", estilo das tabelas e notas em cada coluna. =====
// Correr "arrumarSheet" sempre que se junta uma folha ou coluna nova (não mexe nos dados).
// As notas aparecem ao passar o rato pelo cabeçalho (triângulo preto no canto da célula).

const FOLHAS_INFO = [
  ["agenda", "Site", "Atividades do ano. Página Agenda e 'A seguir' na página inicial.", "Direção (à mão)"],
  ["calendario", "Site", "Datas da escola: períodos, férias, feriados e dias temáticos. Página Calendário.", "Direção (à mão)"],
  ["noticias", "Site", "Notícias do site, com fotos.", "Direção (à mão)"],
  ["documentos", "Site", "Convocatórias, atas, estatutos e documentos do Agrupamento.", "Direção (à mão)"],
  ["links", "Site", "Página 'Links úteis' (portais da escola, contactos).", "Direção (à mão)"],
  ["avisos", "Site", "Avisos urgentes: barra no topo de todas as páginas + cartão na página inicial. Uma linha = uma atualização.", "Direção (à mão)"],
  ["orgaos", "Site", "Órgãos sociais (Direção, AG, Conselho Fiscal). Página Quem somos.", "Direção (à mão)"],
  ["representantes", "Site", "Representantes de cada turma. Página Quem somos.", "Direção (à mão)"],
  ["recreio_areas", "Recreio", "Comparação 'Hoje / O projeto' no topo da página do recreio.", "Direção (à mão)"],
  ["recreio_zonas", "Recreio", "Os números do mapa do recreio (uma linha por zona).", "Direção (à mão)"],
  ["recreio_fases", "Recreio", "As fases do projeto do recreio e o que entra em cada uma.", "Direção (à mão)"],
  ["metas", "Dinheiro", "Metas de angariação (página Metas). O valor angariado vem de 'movimentos'.", "Direção (à mão)"],
  ["movimentos", "Dinheiro", "Todo o dinheiro que entra e sai. É a base das metas e da transparência.", "Tesoureira + site (donativos)"],
  ["apoiantes", "Pessoas", "Empresas e amigos que apoiam. Página Apoiantes e formulário 'Quero oferecer algo'.", "Direção + formulário do site"],
  ["socios", "Pessoas", "Fichas de sócio enviadas pelo site. DADOS PESSOAIS: não partilhar.", "Formulário do site"],
  ["sugestoes", "Pessoas", "Sugestões e reclamações enviadas pelo site.", "Formulário do site"],
  ["jantar", "Pessoas", "Reservas do Jantar de Natal (12/12) enviadas pelo site. Marcar 'pago' quando pagarem. DADOS PESSOAIS: não partilhar.", "Formulário do site"],
  ["perdidos", "Site", "Perdidos e achados (perdidos.html): 'encontrei' e 'perdi'. Fotos na pasta do Drive 'APAEF perdidos'. Nome e email NUNCA aparecem no site.", "Pais (site) + escola (perdidos-novo.html)"],
  ["perdidos_respostas", "Pessoas", "Respostas aos perdidos ('É meu', 'Está aqui', 'Está na escola'). DADOS PESSOAIS: não partilhar.", "Site"]
];

const NOTAS = {
  perdidos: {
    numero: "Número do pedido (automático).",
    data: "Quando foi publicado (automático).",
    pedido: "encontrei = alguém tem a coisa e procura o dono; perdi = alguém procura a coisa.",
    tipo: "casaco, camisola, garrafa, lancheira, mochila, chapéu, calçado ou outro.",
    cor: "Cor (opcional).",
    descricao: "Descrição curta (opcional). Aparece no site.",
    onde: "Só no 'encontrei': escola (na caixa dos perdidos) ou comigo (está com quem encontrou).",
    foto: "Id da foto no Google Drive (automático). Fica vazio quando a foto é apagada.",
    estado: "aberto = aparece no site. resolvido / entregue / doado / expirado / apagado / oculto = não aparece. Para esconder um pedido: oculto.",
    sai_a: "Dia em que sai do site (AAAA-MM-DD, automático). Na escola = dia da doação. Podes mudar à mão.",
    na_escola: "Só no 'perdi': dia em que a escola disse 'Está na escola'.",
    nome: "Nome de quem publicou. NUNCA aparece no site.",
    email: "Email de quem publicou. NUNCA aparece no site. Usado para os avisos.",
    token: "Código do link 'resolvido' enviado por email (automático).",
    notas: "Notas internas (não aparecem no site)."
  },
  perdidos_respostas: {
    resposta: "e_meu (num encontrei), esta_aqui (num perdi) ou na_escola (a escola disse que tem).",
    email: "Email de quem respondeu. DADOS PESSOAIS: não partilhar."
  },
  agenda: {
    avisar: "sim = enviar UM email de alerta aos subscritores (corre de 10 em 10 minutos). Só com este visto e \"avisado\" vazio.",
    avisado: "Preenchido sozinho com a hora do envio. Não escrever. Vazio = ainda não avisou. Apagar para avisar outra vez.",
    fim: "Último dia da atividade (AAAA-MM-DD). Depois deste dia fica esbatida no site.",
    quando: "Texto da data como aparece no site. Ex.: Sábado, 14 nov · 15h",
    etiqueta: "Pequena etiqueta ao lado da data. Ex.: novo!, adiado",
    confirmar: "sim = a etiqueta fica em amarelo (data ainda por confirmar).",
    titulo: "Nome da atividade.",
    texto: "Uma ou duas frases sobre a atividade.",
    imagem: "Foto principal (ficheiro na pasta img/ do site). Ex.: img/magusto.jpg",
    alt: "Descrição da foto, para quem não vê (leitores de ecrã).",
    emoji: "Emoji mostrado quando não há foto.",
    imagens: "Fotos depois da atividade (galeria). Uma por linha (Alt+Enter): img/foto.jpg | Legenda"
  },
  noticias: {
    titulo: "Título da notícia.",
    data: "Data da notícia (AAAA-MM-DD). As mais recentes aparecem primeiro.",
    texto: "Texto da notícia. Sem valores em dinheiro.",
    imagem: "Foto principal (img/…). Sem caras de crianças.",
    alt: "Descrição da foto principal.",
    imagens: "Galeria. Uma foto por linha (Alt+Enter): img/foto.jpg | Legenda",
    id: "Identificador curto e único (sem espaços). Ex.: halloween-2026",
    link: "Link extra no fim da notícia (opcional).",
    link_texto: "Texto do botão do link. Ex.: Ver o vídeo"
  },
  documentos: {
    id: "Identificador curto e único (sem espaços).",
    titulo: "Nome do documento.",
    tipo: "convocatoria, ata, estatutos, agrupamento…",
    data: "Data (AAAA-MM-DD).",
    hora: "Hora da reunião (só convocatórias). Ex.: 21h00",
    duracao: "Duração em minutos (só convocatórias).",
    local: "Local da reunião.",
    resumo: "Uma frase sobre o documento.",
    ordem: "Ordem de trabalhos: um ponto por linha (Alt+Enter).",
    nota: "Nota extra (opcional).",
    ficheiro: "Ficheiro (docs/…) ou link para o documento.",
    destaque: "sim = aparece em destaque na página inicial.",
    rascunho: "sim = ainda não é a versão final.",
    avisar: "sim = enviar UM email de alerta aos subscritores (corre de 10 em 10 minutos). Só com este visto e \"avisado\" vazio.",
    avisado: "Preenchido sozinho com a hora do envio. Não escrever. Vazio = ainda não avisou. Apagar para avisar outra vez.",
    inicio: "Calendário: 1.º dia da atividade (AAAA-MM-DD). Vazio + 'mes' = dia a definir.",
    mes: "Calendário: só o mês (AAAA-MM), quando ainda não há dia. Ex.: 2027-01",
    curto: "Calendário: nome curto para a grelha (opcional)."
  },
  calendario: {
    avisar: "sim = enviar UM email de alerta aos subscritores (corre de 10 em 10 minutos). Só com este visto e \"avisado\" vazio.",
    avisado: "Preenchido sozinho com a hora do envio. Não escrever. Vazio = ainda não avisou. Apagar para avisar outra vez.",
    tipo: "periodo, ferias, feriado ou escola (dia temático da escola).",
    inicio: "1.º dia (AAAA-MM-DD).",
    fim: "Último dia (AAAA-MM-DD). Vazio = o mesmo dia.",
    nome: "Nome. Ex.: Férias de Natal",
    curto: "Nome curto para a grelha (opcional).",
    emoji: "Um emoji. Ex.: 🎄",
    texto: "Frase curta (opcional).",
    confirmar: "sim = data ainda por confirmar.",
    publicar: "não = não aparece no site."
  },
  avisos: {
    atualizado: "Data e hora desta atualização. Ex.: 20/11/2026 09:20",
    titulo: "Nome do aviso. Mesmo título = mesmo aviso (as linhas antigas aparecem em 'Antes').",
    texto: "O que os pais precisam de saber (1–2 frases).",
    nivel: "urgente = vermelho. Vazio ou info = amarelo.",
    quando: "Opcional. Ex.: Sexta, 20 de novembro",
    ate: "O aviso desaparece às 00:00 deste dia. Ex.: 21/11/2026",
    fonte: "Opcional. Ex.: Escola"
  },
  links: {
    titulo: "Nome do link.",
    descricao: "Uma frase sobre para que serve.",
    url: "Endereço completo (https://… ou mailto:…).",
    icone: "Emoji do link.",
    categoria: "Grupo onde aparece na página Links.",
    linhas: "Texto extra: uma linha por parágrafo (Alt+Enter).",
    largo: "sim = o cartão ocupa a largura toda."
  },
  orgaos: {
    orgao: "Direção, Assembleia Geral ou Conselho Fiscal.",
    cargo: "Cargo da pessoa.",
    nome: "Nome como aparece no site.",
    publicar: "não = não aparece no site."
  },
  representantes: {
    turma: "Turma ou sala. Ex.: 1.º A, Pré Sala D",
    nome: "Nome do representante.",
    publicar: "não = não aparece no site."
  },
  recreio_areas: {
    titulo: "Nome da zona. Ex.: Recreio da pré",
    frase: "Uma frase sobre o que muda.",
    hoje: "Foto de hoje (img/metas/recreio/…).",
    projeto: "Imagem da simulação do projeto (mesmo ângulo da foto de hoje)."
  },
  recreio_zonas: {
    num: "Número no mapa (1, 2, 3…).",
    grupo: "Pré-escolar ou 1.º ciclo.",
    titulo: "Nome da zona.",
    frase: "O que vamos fazer nesta zona.",
    nota: "Nota curta por cima do texto (opcional).",
    projeto: "Imagem da simulação.",
    x: "Posição do número no mapa, da esquerda (0 a 100 %).",
    y: "Posição do número no mapa, de cima (0 a 100 %).",
    hoje: "Foto de hoje desta zona."
  },
  recreio_fases: {
    titulo: "Nome da fase. Ex.: Fase 1 · Pré-escolar",
    hoje: "Foto de hoje.",
    projeto: "Imagem do projeto.",
    projetos: "O que entra nesta fase, um por linha: id | emoji | título | custo | peça | n.º de peças | imagem da peça"
  },
  metas: {
    id: "Identificador único (sem espaços). Liga a meta aos movimentos (coluna destino).",
    publicar: "Desmarcar = a meta não aparece no site.",
    prioridade: "Ordem no site: 1 aparece primeiro.",
    estado: "a angariar · a seguir · garantido · feito",
    emoji: "Emoji da meta.",
    titulo: "Nome da meta.",
    frase: "Uma frase sobre a meta.",
    grupo: "Atividades, Recreio ou Natal (filtros da página).",
    custo: "Custo total em euros (só o número).",
    data_limite: "Data limite (AAAA-MM-DD), se houver.",
    feito_em: "Data em que foi feito (para metas 'feito').",
    nota: "Nota mostrada quando está feita. Ex.: Obrigado a todos!",
    unidade: "Nome de cada parte: singular|plural. Ex.: lugar no passeio|lugares no passeio",
    preco_unidade: "Preço de cada parte, em euros.",
    imagens: "Fotos (JSON ou uma por linha).",
    custos_detalhe: "Lista de custos que aparece em 'Ver custos'.",
    fatura: "Link para a fatura (quando está feito)."
  },
  movimentos: {
    data: "Data do movimento.",
    tipo: "entrada · saída · passagem",
    valor: "Valor em euros (sempre positivo).",
    destino: "id da meta (ver folha metas) ou vazio = fundo geral.",
    "descrição": "O que foi.",
    como: "MB WAY, transferência, dinheiro…",
    "quem tratou": "Quem da APAEF tratou.",
    comprovativo: "Link para o comprovativo/fatura.",
    confirmado: "Marcar quando a tesoureira confirmou o valor.",
    doador: "Quem deu (se for um donativo).",
    contacto: "Contacto do doador (privado).",
    "agradecer em público": "sim = pode aparecer o nome no site.",
    nota: "Nota interna."
  },
  apoiantes: {
    publicar: "Marcar = aparece no site.",
    nome: "Nome da empresa ou pessoa.",
    "tipo de negócio": "Ex.: café, farmácia, ginásio.",
    foto: "Logótipo/foto (img/apoiantes/…).",
    link: "Site, Facebook ou Google Maps.",
    oferta: "O que ofereceu.",
    "tipo de oferta": "produto, serviço, dinheiro, voucher…",
    "valor estimado €": "Valor aproximado. Define o tamanho do cartão no site (não aparece o valor).",
    para: "Para que atividade (rifas, cabaz, magusto…).",
    validade: "Validade do voucher, se houver.",
    "quem faz o voucher": "APAEF ou a empresa.",
    "empresa ou particular": "empresa · particular",
    onde: "Morada ou localidade.",
    contacto: "Contacto (privado, não vai para o site).",
    nif: "NIF, para a fatura/recibo (privado).",
    "quem preencheu": "Quem preencheu o formulário.",
    "quem conseguiu": "Quem da APAEF conseguiu o apoio.",
    "aceita aparecer": "não = não aparece no site.",
    data: "Data em que entrou.",
    "prémio usado": "Para onde foi o prémio (rifas, cabaz…)."
  },
  socios: {
    timestamp: "Quando a ficha foi enviada (automático).",
    aluno: "Nome do aluno.", turma: "Turma ou sala.", encarregado: "Encarregado de educação.",
    telefone: "Telefone (privado).", email: "Email (privado).", recibo: "Quer recibo?",
    nif: "NIF para o recibo.", reciboEmail: "Email para o recibo.", imagem: "Autoriza fotos do filho/a?",
    rgpd: "Aceitou a política de dados (obrigatório)."
  },
  jantar: {
    timestamp: "Quando a reserva foi enviada (automático).", nome: "Quem reservou.", telefone: "Telefone (privado).",
    alunos: "Aluno(s) e sala/turma. Ex.: Maria (3.º A); João (Pré-escolar Sala B)",
    adultos: "N.º de adultos (15 €).", criancas: "N.º de crianças 3–12 anos (5 €).", bebes: "N.º de bebés até 2 anos (grátis, não contam para os lugares).",
    carne: "Pratos de carne (pá de porco assada).", peixe: "Pratos de peixe (bacalhau com natas).",
    alergias: "Texto livre: alergias ou vegetarianos. Ler e, se preciso, ligar.",
    pagamento: "Transferência ou envelope ao professor.", total: "Total a pagar (€).",
    rgpd: "Aceitou a política de dados.", pago: "A tesoureira marca quando o dinheiro chega.", notas: "Notas (automático: ACIMA DO LIMITE).",
    tipo: "sentado = reserva normal; equipa = reserva com adultos da equipa a trabalhar (0 €).", ajudantes: "N.º de adultos da equipa a trabalhar (linha separada, não estão em adultos; só em tipo equipa).",
    desconto: "€ que a equipa pagaria como adultos (informativo; a equipa paga 0 €)."
  },
  sugestoes: {
    timestamp: "Quando foi enviada (automático).", tema: "Cantina, Recreio, Atividades, Transporte, Outro.",
    mensagem: "A sugestão ou reclamação.", nome: "Nome (opcional).", email: "Email (opcional).",
    resposta: "TRUE = a pessoa quer resposta."
  }
};

function arrumarSheet() {
  const livro = SpreadsheetApp.getActiveSpreadsheet();
  FOLHAS_INFO.forEach(([nome]) => {
    const aba = livro.getSheetByName(nome);
    if (!aba || aba.getLastColumn() === 0) return;
    const nc = aba.getLastColumn(), nl = Math.max(aba.getLastRow(), 2);
    const cab = aba.getRange(1, 1, 1, nc);
    aba.getBandings().forEach(b => b.remove());
    aba.getRange(1, 1, nl, nc).applyRowBanding(SpreadsheetApp.BandingTheme.YELLOW, true, false);
    cab.setFontWeight("bold").setBackground("#f6d55c").setFontColor("#1f1a14").setVerticalAlignment("middle").setWrap(true);
    aba.setRowHeight(1, 34);
    aba.setFrozenRows(1);
    aba.getRange(2, 1, nl - 1, nc).setVerticalAlignment("top").setWrap(true);
    const notas = NOTAS[nome] || {};
    cab.getValues()[0].forEach((c, i) => {
      const n = notas[String(c).trim()];
      aba.getRange(1, i + 1).setNote(n || "");
      aba.setColumnWidth(i + 1, /texto|frase|resumo|descri|mensagem|oferta|projetos|imagens/.test(c) ? 320 : 150);
    });
  });
  inicio(livro);
  CacheService.getScriptCache().remove("site");
}

function inicio(livro) {
  const aba = livro.getSheetByName("Início") || livro.insertSheet("Início", 0);
  livro.setActiveSheet(aba); livro.moveActiveSheet(1);
  aba.getBandings().forEach(b => b.remove());
  aba.clear();
  aba.getRange("A1").setValue("APAEF — dados do site").setFontSize(18).setFontWeight("bold");
  aba.getRange("A2:E2").merge().setValue("Esta Sheet é a ÚNICA fonte de dados do site apaefao.pt. Muda aqui e o site atualiza em ~1 minuto. Passa o rato pelo cabeçalho de cada folha para ver o que vai em cada coluna.").setWrap(true);
  aba.setRowHeight(2, 44);
  const linhas = [["Folha", "Grupo", "Para quê", "Quem escreve", "Linhas"]];
  FOLHAS_INFO.forEach(([nome, grupo, para, quem]) => {
    const f = livro.getSheetByName(nome);
    if (!f) return;
    linhas.push(['=HYPERLINK("#gid=' + f.getSheetId() + '","' + nome + '")', grupo, para, quem, Math.max(0, f.getLastRow() - 1)]);
  });
  aba.getRange(4, 1, linhas.length, 5).setValues(linhas).setVerticalAlignment("middle").setWrap(true);
  aba.getRange(4, 1, linhas.length, 5).applyRowBanding(SpreadsheetApp.BandingTheme.YELLOW, true, false);
  aba.getRange(4, 1, 1, 5).setFontWeight("bold").setBackground("#f6d55c");
  aba.getRange(5, 1, linhas.length - 1, 1).setFontWeight("bold");
  [160, 100, 460, 200, 70].forEach((w, i) => aba.setColumnWidth(i + 1, w));
  const r = 6 + linhas.length;
  aba.getRange(r, 1, 4, 1).setValues([["Regras"], ["• sim/não: escrever sim (ou deixar vazio)."], ["• Listas numa célula (fotos, pontos): um item por linha com Alt+Enter; partes separadas por | (ex.: img/foto.jpg | Legenda)."], ["• Fotos: o ficheiro tem de estar na pasta img/ do site. Sem caras de crianças."]]);
  aba.getRange(r, 1).setFontWeight("bold");
}

// Volta a copiar só a folha recreio_fases (faltavam as peças). Só uma vez.
function corrigirFases() {
  const livro = SpreadsheetApp.getActiveSpreadsheet();
  const f = livro.getSheetByName("recreio_fases");
  if (f) livro.deleteSheet(f);
  importarSite();
}

// Cache de 6 horas: limpa-se sempre que alguém edita a Sheet (onEdit) ou o site envia um formulário (doPost).
function limparCache() {
  CacheService.getScriptCache().removeAll(["site", "metas", "apoiantes", "avisos", "advento", "perdidos"]);
}
function onEdit(e) { limparCache(); }
// O MCP "sheets" grava a hora de cada escrita nos metadados da Sheet (chave "versao").
// Se mudou, a cache deita-se fora. Verifica no máximo 1 vez por minuto.
function verificarVersao() {
  const c = CacheService.getScriptCache();
  if (c.get("versao_ok")) return;
  try {
    const m = SpreadsheetApp.getActiveSpreadsheet().createDeveloperMetadataFinder().withKey("versao").find();
    const v = m.length ? String(m[0].getValue()) : "";
    if (v !== (c.get("versao") || "")) { limparCache(); c.put("versao", v, 21600); }
  } catch (err) { Logger.log("versao: " + err); c.put("versao_erro", String(err), 3600); }
  c.put("versao_ok", "1", 60);
}
function estadoVersao() {
  const c = CacheService.getScriptCache();
  let v = null, erro = null;
  try { v = SpreadsheetApp.getActiveSpreadsheet().createDeveloperMetadataFinder().withKey("versao").find().map(m => m.getValue()); } catch (err) { erro = String(err); }
  return { metadados: v, erro: erro, guardada: c.get("versao"), ok: c.get("versao_ok"), ultimoErro: c.get("versao_erro"), temSite: !!c.get("site") };
}

// Limpeza de 16/11/2026: verifica e apaga folhas antigas. VERIFICAR=true só mostra o que faria.
function verificarLimpeza() { limpezaAntiga(true); }
function fazerLimpeza() { limpezaAntiga(false); }
function limpezaAntiga(soVer) {
  const livro = SpreadsheetApp.getActiveSpreadsheet(), log = [];
  const chave = (n, o) => (String(n || "").trim() + "|" + String(o || "").trim()).toLowerCase();
  // 1) donativos: só apaga se todas as linhas com nome/oferta já estão em apoiantes
  const don = livro.getSheetByName("donativos");
  let donOk = false;
  if (don) {
    const ap = abaApoiantes().getDataRange().getValues(); const cabA = ap.shift().map(c => String(c).trim().toLowerCase());
    const iN = cabA.indexOf("nome"), iO = cabA.indexOf("oferta");
    const existe = new Set(ap.map(l => chave(l[iN], l[iO])));
    const nomes = new Set(ap.map(l => String(l[iN]).trim().toLowerCase()));
    const dl = don.getDataRange().getValues(); const cabD = dl.shift().map(c => String(c).trim());
    const dN = cabD.indexOf("nome"), dO = cabD.indexOf("oferta");
    const reais = dl.filter(l => String(l[dN] || l[dO] || "").trim());
    const falta = reais.filter(l => !existe.has(chave(l[dN], l[dO])) && !nomes.has(String(l[dN]).trim().toLowerCase()));
    donOk = falta.every(l => !String(l[dN]).trim());   // só linhas sem nome (lixo) em falta
    log.push("donativos: " + reais.length + " ofertas; em falta nos apoiantes: " + falta.length + (falta.length ? " -> " + falta.map(l => l[dN] + " (" + l[dO] + ")").join("; ") : ""));
  }
  // 2) folhas a apagar
  const apagar = ["antigo_doacoes_metas", "votacao", "ideias", "responsaveis"].concat(donOk ? ["donativos"] : []);
  apagar.forEach(n => { const f = livro.getSheetByName(n); if (!f) return;
    const cheias = f.getDataRange().getValues().slice(1).filter(l => l.some(v => v !== "" && v !== false)).length;
    log.push((soVer ? "apagaria " : "apaguei ") + n + " (" + cheias + " linhas com dados)");
    if (!soVer) livro.deleteSheet(f); });
  // 3) sugestoes: linha de teste
  const sug = livro.getSheetByName("sugestoes");
  if (sug) { const v = sug.getDataRange().getValues();
    for (let i = v.length - 1; i >= 1; i--) if (/\(Teste\)/i.test(String(v[i].join(" ")))) { log.push((soVer ? "apagaria" : "apaguei") + " sugestão de teste: " + v[i][2]); if (!soVer) sug.deleteRow(i + 1); } }
  // 4) movimentos: linhas vazias no fim
  const mov = livro.getSheetByName("movimentos");
  if (mov) { const v = mov.getDataRange().getValues(); let ult = 1;
    v.forEach((l, i) => { if (i && l.some(x => x !== "" && x !== false)) ult = i + 1; });
    const max = mov.getMaxRows(), vazias = max - Math.max(ult, 1) - 20;
    log.push("movimentos: " + (ult - 1) + " linhas com dados; " + (soVer ? "apagaria " : "apaguei ") + Math.max(0, vazias) + " linhas vazias (ficam 20 livres)");
    if (!soVer && vazias > 0) mov.deleteRows(ult + 21, vazias); }
  if (!soVer) { limparCache(); arrumarSheet(); }
  Logger.log(log.join("\n"));
}

// ---------- Ementa da cantina: 👍/👎 (página ementa.html, 18/11/2026) ----------
// Folha "ementa_votos": uma linha por telemóvel (voterId) e por dia. Votar outra vez muda o voto.
// Aceita dias até 7 dias para trás e até 7 dias para a frente (pode votar-se nos dias da semana que aí vêm).
function abaEmentaVotos() {
  const folha = SpreadsheetApp.getActiveSpreadsheet();
  const aba = folha.getSheetByName("ementa_votos") || folha.insertSheet("ementa_votos");
  if (aba.getLastRow() === 0) aba.appendRow(["timestamp", "data", "voto", "prato", "proteina", "voterId"]);
  return aba;
}

function guardarVotoEmenta(dados) {
  const data = String(dados.data || "");
  const voto = Number(dados.voto);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || (voto !== 1 && voto !== -1) || !dados.voterId) return json({ ok: false, erro: "dados" });
  const ate = Utilities.formatDate(new Date(Date.now() + 7 * 864e5), "Europe/Lisbon", "yyyy-MM-dd");
  const desde = Utilities.formatDate(new Date(Date.now() - 7 * 864e5), "Europe/Lisbon", "yyyy-MM-dd");
  if (data > ate || data < desde) return json({ ok: false, erro: "data" });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const aba = abaEmentaVotos();
    const id = limpar(dados.voterId, 60);
    const linha = [new Date(), "'" + data, voto, limpar(dados.prato, 200), limpar(dados.proteina, 20), id];
    const valores = aba.getLastRow() > 1 ? aba.getRange(2, 2, aba.getLastRow() - 1, 5).getDisplayValues() : [];
    const i = valores.findIndex(r => r[0] === data && r[4] === id);
    if (i >= 0) aba.getRange(i + 2, 1, 1, linha.length).setValues([linha]);
    else aba.appendRow(linha);
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().remove("ementa_votos");
  return json({ ok: true });
}

// Totais por dia de uma semana: { "2026-11-16": { up: 30, down: 7 }, ... }. Sem nomes nem ids.
function votosEmenta(semana) {
  const cache = CacheService.getScriptCache();
  const guardado = cache.get("ementa_votos");
  const todos = guardado ? JSON.parse(guardado) : contarVotosEmenta();
  if (!guardado) cache.put("ementa_votos", JSON.stringify(todos), 300);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(semana || ""))) return todos;
  const r = {}, inicio = new Date(semana + "T12:00:00Z");
  for (let n = 0; n < 7; n++) {
    const d = Utilities.formatDate(new Date(inicio.getTime() + n * 864e5), "UTC", "yyyy-MM-dd");
    if (todos[d]) r[d] = todos[d];
  }
  return r;
}

function contarVotosEmenta() {
  const aba = abaEmentaVotos(), r = {};
  if (aba.getLastRow() < 2) return r;
  aba.getRange(2, 2, aba.getLastRow() - 1, 2).getDisplayValues().forEach(([data, voto]) => {
    if (!data) return;
    const t = r[data] = r[data] || { up: 0, down: 0 };
    if (Number(voto) === 1) t.up++; else if (Number(voto) === -1) t.down++;
  });
  return r;
}

// ---------- Avisos urgentes (barra em todas as páginas + cartão na página inicial, 18/11/2026) ----------
// Aba "avisos": uma linha = uma atualização. Linhas com o mesmo título = o mesmo aviso.
// Colunas: atualizado | titulo | texto | nivel (urgente/info) | quando | ate | fonte
// O aviso desaparece às 00:00 do dia "ate" (Lisboa). Cache de só 60 s (não entra no ?acao=site, que guarda 6 h).
function avisos() {
  const cache = CacheService.getScriptCache();
  const guardado = cache.get("avisos");
  if (guardado) return JSON.parse(guardado);
  const hoje = Utilities.formatDate(new Date(), "Europe/Lisbon", "yyyy-MM-dd");
  const grupos = {};
  linhasDe("avisos").forEach(l => {
    const hora = dataAviso(l.atualizado, true), titulo = limpar(l.titulo, 80), texto = limpar(l.texto, 400);
    if (!hora || !titulo || !texto) return;
    const chave = titulo.toLowerCase();
    (grupos[chave] = grupos[chave] || []).push({ hora, titulo, texto, l });
  });
  const lista = Object.keys(grupos).map(k => {
    const g = grupos[k].sort((a, b) => a.hora < b.hora ? 1 : -1), novo = g[0].l;
    return {
      titulo: g[0].titulo,
      nivel: String(novo.nivel || "").trim().toLowerCase() === "urgente" ? "urgente" : "info",
      quando: limpar(novo.quando, 80),
      ate: dataAviso(novo.ate, false),
      fonte: limpar(novo.fonte, 60),
      atualizacoes: g.map(x => ({ hora: x.hora, texto: x.texto })),
    };
  }).filter(a => a.ate && a.ate > hoje)
    .sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "urgente" ? -1 : 1) || (a.atualizacoes[0].hora < b.atualizacoes[0].hora ? 1 : -1));
  cache.put("avisos", JSON.stringify(lista), 60);
  return lista;
}

// Data da Sheet (data ou texto "20/11/2026 09:20" / "2026-11-20 09:20") → "2026-11-20T09:20" ou "2026-11-20".
function dataAviso(v, comHora) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, "Europe/Lisbon", comHora ? "yyyy-MM-dd'T'HH:mm" : "yyyy-MM-dd");
  const s = String(v || "").trim();
  let m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:[ T]+(\d{1,2})[:h](\d{2}))?/);
  if (m) m = [m[3], m[2], m[1], m[4], m[5]];
  else {
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]+(\d{1,2})[:h](\d{2}))?/);
    if (m) m = m.slice(1);
  }
  if (!m) return "";
  const d = m[0] + "-" + ("0" + m[1]).slice(-2) + "-" + ("0" + m[2]).slice(-2);
  return comHora ? d + "T" + ("0" + (m[3] || "0")).slice(-2) + ":" + (m[4] || "00") : d;
}

// Correr UMA vez (▶ prepararAvisos): cria a aba "avisos" com as colunas e põe o link da Ementa na aba "links".
function prepararAvisos() {
  const livro = SpreadsheetApp.getActiveSpreadsheet(), feito = [];
  let aba = livro.getSheetByName("avisos");
  if (aba) feito.push("avisos: já existia, não mexi");
  else {
    aba = livro.insertSheet("avisos");
    const cols = ["atualizado", "titulo", "texto", "nivel", "quando", "ate", "fonte"];
    aba.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight("bold").setBackground("#ebce58");
    aba.getRange(1, 1, 1, cols.length).setNotes([cols.map(c => NOTAS.avisos[c])]);
    aba.setFrozenRows(1);
    aba.getRange("A2:A").setNumberFormat("dd/mm/yyyy hh:mm");
    aba.getRange("F2:F").setNumberFormat("dd/mm/yyyy");
    [140, 140, 420, 80, 180, 100, 100].forEach((w, i) => aba.setColumnWidth(i + 1, w));
    aba.getRange("D2:D").setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["urgente", "info"], true).setAllowInvalid(true).build());
    feito.push("avisos: criada");
  }
  const links = livro.getSheetByName("links");
  if (links && links.getLastRow() > 1) {
    const dados = links.getDataRange().getValues(), cab = dados[0].map(c => String(c).trim().toLowerCase());
    const t = cab.indexOf("titulo"), u = cab.indexOf("url");
    const i = dados.findIndex((l, n) => n > 0 && /ementa/i.test(String(l[t])));
    if (t < 0 || u < 0) feito.push("links: não encontrei as colunas titulo/url");
    else if (i < 0) feito.push("links: não encontrei nenhum link com 'Ementa' no título");
    else { links.getRange(i + 1, u + 1).setValue("https://apaefao.pt/ementa"); feito.push("links: '" + dados[i][t] + "' → https://apaefao.pt/ementa"); }
  }
  limparCache();
  Logger.log(feito.join("\n"));
}

// Correr UMA vez (▶ prepararCalendario): cria a aba "calendario" com as datas de 2026/27 e
// junta à aba "agenda" as colunas inicio / mes / curto, preenchidas para as atividades que já lá estão.
// Não apaga nada. Se a aba "calendario" já existir, não mexe nela.
function prepararCalendario() {
  const livro = SpreadsheetApp.getActiveSpreadsheet(), feito = [];
  const COLS = ["tipo", "inicio", "fim", "nome", "curto", "emoji", "texto", "confirmar", "publicar"];
  const L = (tipo, inicio, fim, nome, curto, emoji, texto, confirmar) => [tipo, inicio, fim || "", nome, curto || "", emoji || "", texto || "", confirmar ? "sim" : "", ""];
  const linhas = [
    L("periodo", "2026-09-14", "2026-12-15", "1.º período"), L("periodo", "2027-01-04", "2027-03-19", "2.º período"), L("periodo", "2027-04-05", "2027-06-30", "3.º período"),
    L("ferias", "2026-12-16", "2027-01-03", "Férias de Natal", "Natal", "🎄"), L("ferias", "2027-02-08", "2027-02-10", "Férias do Carnaval", "Carnaval", "🎭"),
    L("ferias", "2027-03-22", "2027-04-02", "Férias da Páscoa", "Páscoa", "🐣"),
    L("feriado", "2026-10-05", "", "Implantação da República"), L("feriado", "2026-11-01", "", "Todos os Santos"),
    L("feriado", "2026-12-01", "", "Restauração da Independência"), L("feriado", "2026-12-08", "", "Imaculada Conceição"),
    L("feriado", "2026-12-25", "", "Natal"), L("feriado", "2027-01-01", "", "Ano Novo"), L("feriado", "2027-03-26", "", "Sexta-feira Santa"),
    L("feriado", "2027-03-28", "", "Páscoa"), L("feriado", "2027-04-25", "", "Dia da Liberdade"), L("feriado", "2027-05-01", "", "Dia do Trabalhador"),
    L("feriado", "2027-05-27", "", "Corpo de Deus"), L("feriado", "2027-06-10", "", "Dia de Portugal"),
    L("escola", "2026-09-14", "", "Primeiro dia de aulas", "", "🎒"),
    L("escola", "2026-09-23", "2026-09-30", "Semana Europeia do Desporto", "Semana do Desporto", "⚽"),
    L("escola", "2026-10-16", "", "Dia Mundial da Alimentação", "Dia da Alimentação", "🍎"),
    L("escola", "2026-11-20", "", "Dia do Pijama", "", "🧸", "Dia dos Direitos da Criança. Vem de pijama!"),
    L("escola", "2026-12-03", "", "Dia das Pessoas com Deficiência", "Dia da Inclusão", "🤝", "Palestra na escola."),
    L("escola", "2026-12-15", "", "Último dia de aulas · Pai Natal", "Último dia · Pai Natal", "🎅", "O Pai Natal chega no carro dos bombeiros.", true),
    L("escola", "2027-01-04", "", "Voltamos às aulas", "", "🎒"),
    L("escola", "2027-01-05", "", "Espetáculo no gelo (Porto)", "Espetáculo no gelo", "⛸️"),
    L("escola", "2027-02-09", "", "Carnaval", "", "🎭"), L("escola", "2027-02-14", "", "Dia dos Afetos", "", "💛"),
    L("escola", "2027-04-05", "", "Voltamos às aulas", "", "🎒"),
    L("escola", "2027-06-03", "", "Dia da Bicicleta", "", "🚲", "", true),
    L("escola", "2027-06-25", "", "Festa de Final de Ano", "", "🎉", "", true),
    L("escola", "2027-06-30", "", "Último dia de aulas", "", "☀️")
  ];
  if (livro.getSheetByName("calendario")) feito.push("calendario: já existia, não mexi");
  else {
    const aba = livro.insertSheet("calendario");
    aba.getRange("B:C").setNumberFormat("@");   // datas como texto AAAA-MM-DD
    aba.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight("bold").setBackground("#ebce58");
    aba.getRange(1, 1, 1, COLS.length).setNotes([COLS.map(c => NOTAS.calendario[c])]);
    aba.getRange(2, 1, linhas.length, COLS.length).setValues(linhas);
    aba.setFrozenRows(1);
    feito.push("calendario: criada com " + linhas.length + " linhas");
  }

  // agenda: novas colunas + valores para as atividades que já existem (procura pelo título)
  const ag = livro.getSheetByName("agenda");
  if (!ag) { feito.push("agenda: não encontrei a aba"); Logger.log(feito.join("\n")); return; }
  let cab = ag.getRange(1, 1, 1, ag.getLastColumn()).getValues()[0].map(c => String(c).trim().toLowerCase());
  ["inicio", "mes", "curto", "emoji"].forEach(c => {
    if (cab.indexOf(c) >= 0) return;
    ag.getRange(1, cab.length + 1).setValue(c).setNote(NOTAS.agenda[c] || "");
    cab.push(c);
    feito.push("agenda: coluna nova '" + c + "'");
  });
  const col = c => cab.indexOf(c) + 1;
  ag.getRange(2, col("inicio"), Math.max(ag.getMaxRows() - 1, 1), 1).setNumberFormat("@");
  ag.getRange(2, col("mes"), Math.max(ag.getMaxRows() - 1, 1), 1).setNumberFormat("@");
  // [palavra do título, inicio, mes, curto, emoji]  (Espetáculo no Gelo, Dia da Bicicleta e Festa de Final de Ano já estão no "calendario")
  const MAPA = [
    [/^dia do cinema/i, "2026-11-05", "", "", "🎬"], [/^magusto$/i, "2026-11-12", "", "Magusto da escola", "🌰"],
    [/^magusto do mercado/i, "2026-11-14", "", "Magusto do Mercado", "🌰"], [/^feirinha de outono/i, "2026-11-27", "", "", "🍂"],
    [/^jantar de natal/i, "2026-12-12", "", "", "🎄"], [/^cantar as janeiras/i, "", "2027-01", "", "👑"],
    [/^noite das sopas/i, "2027-02-05", "", "", "🍲"], [/baile de m[aá]scaras/i, "", "2027-02", "Baile de Máscaras", "🎭"],
    [/^p[aá]scoa$/i, "2027-03-15", "", "Semana da Páscoa", "🐣"], [/^dia da [aá]rvore/i, "2027-03-19", "", "", "🌳"],
    [/^marchas luminosas/i, "2027-04-02", "", "", "✨"], [/^feira do livro/i, "", "2027-04", "Feira do Livro", "📚"],
    [/^dia da fam[ií]lia/i, "2027-05-15", "", "", "👨‍👩‍👧"], [/^dia mundial da crian[cç]a/i, "2027-06-01", "", "Dia da Criança", "🧒"]
  ];
  const dados = ag.getDataRange().getValues(), t = cab.indexOf("titulo");
  MAPA.forEach(([rx, inicio, mes, curto, emoji]) => {
    const i = dados.findIndex((l, n) => n > 0 && rx.test(String(l[t]).trim()));
    if (i < 0) { feito.push("agenda: não encontrei " + rx); return; }
    const por = (c, v) => { if (v && !String(dados[i][col(c) - 1] || "").trim()) ag.getRange(i + 1, col(c)).setValue(v); };
    por("inicio", inicio); por("mes", mes); por("curto", curto); por("emoji", emoji);
    // um só dia (a Páscoa é a semana toda): o "fim" passa a ser o mesmo dia, para não aparecer em vários dias
    const fimDia = /p[aá]scoa/i.test(String(dados[i][t])) ? "2027-03-19" : inicio;
    if (fimDia && cab.indexOf("fim") >= 0) ag.getRange(i + 1, col("fim")).setValue(fimDia);
    feito.push("agenda: " + dados[i][t] + " → " + (inicio || mes));
  });
  // Feira da Primavera e Caminhada: ainda não estava na agenda
  if (!dados.some((l, n) => n > 0 && /feira da primavera/i.test(String(l[t])))) {
    const nova = cab.map(c => ({ titulo: "Feira da Primavera e Caminhada", quando: "maio", mes: "2027-05", emoji: "🌸", fim: "2027-05-31" }[c] || ""));
    ag.appendRow(nova);
    feito.push("agenda: nova linha 'Feira da Primavera e Caminhada'");
  }
  limparCache();
  Logger.log(feito.join("\n"));
}

// Correr UMA vez (▶ confirmarDatas, 18/11/2026): datas decididas pelo Jose deixam de estar "a confirmar".
// Pai Natal: 15/12 na escola (último dia de aulas) e 12/12 no Jantar de Natal (entrega os presentes).
function confirmarDatas() {
  const livro = SpreadsheetApp.getActiveSpreadsheet(), feito = [];
  function mudar(nomeAba, colTitulo, rx, valores) {
    const aba = livro.getSheetByName(nomeAba);
    if (!aba) { feito.push(nomeAba + ": não encontrei a aba"); return; }
    const dados = aba.getDataRange().getValues(), cab = dados[0].map(c => String(c).trim().toLowerCase());
    const i = dados.findIndex((l, n) => n > 0 && rx.test(String(l[cab.indexOf(colTitulo)]).trim()));
    if (i < 0) { feito.push(nomeAba + ": não encontrei " + rx); return; }
    Object.keys(valores).forEach(c => { if (cab.indexOf(c) >= 0) aba.getRange(i + 1, cab.indexOf(c) + 1).setValue(valores[c]); });
    feito.push(nomeAba + ": " + dados[i][cab.indexOf(colTitulo)] + " ✓");
  }
  mudar("calendario", "nome", /pai natal/i, { nome: "Último dia de aulas · Pai Natal na escola", texto: "De manhã, o Pai Natal chega à escola no carro dos bombeiros.", confirmar: "" });
  mudar("calendario", "nome", /^dia da bicicleta/i, { confirmar: "" });
  mudar("calendario", "nome", /^festa de final de ano/i, { confirmar: "" });
  mudar("agenda", "titulo", /^jantar de natal/i, { titulo: "Jantar de Natal · Pai Natal", curto: "Jantar · Pai Natal" });
  mudar("agenda", "titulo", /^noite das sopas/i, { quando: "Sexta, 5 fev", confirmar: "" });
  mudar("agenda", "titulo", /^dia da fam[ií]lia/i, { quando: "Sábado, 15 mai", confirmar: "" });
  limparCache();
  Logger.log(feito.join("\n"));
}


// Jogo "Onde está a Lumi?" (jardim.html): recordes. Uma linha por jogo, só com o primeiro nome.
// Aparece logo no site (23/11, Jose). Para esconder um recorde: "não" na coluna "publicar". Top 10 do mês.
const PALAVROES = ["merda", "caralh", "foda", "fodi", "puta", "cabrao", "porra", "bosta", "cona", "piroca", "paneleir", "rabeta"];
function abaRecordes() {
  const livro = SpreadsheetApp.getActiveSpreadsheet();
  let aba = livro.getSheetByName("recordes");
  if (!aba) { aba = livro.insertSheet("recordes"); aba.appendRow(["data", "nome", "vezes", "publicar"]); aba.setFrozenRows(1); }
  return aba;
}
function guardarRecorde(d) {
  const nome = String(d.nome || "").trim(), vezes = Math.floor(Number(d.vezes));
  const simples = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/^[A-Za-zÀ-ÖØ-öø-ÿ]{2,12}$/.test(nome) && vezes >= 1 && vezes <= 500 && !PALAVROES.some(p => simples.indexOf(p) >= 0))
    abaRecordes().appendRow([new Date(), nome, vezes, ""]);
  return ContentService.createTextOutput("ok");
}
function recordes() {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("recordes");
  if (!aba || aba.getLastRow() < 2) return [];
  const mes = Utilities.formatDate(new Date(), "Europe/Lisbon", "yyyy-MM");
  return aba.getDataRange().getValues().slice(1)
    .filter(l => l[0] instanceof Date && Utilities.formatDate(l[0], "Europe/Lisbon", "yyyy-MM") === mes && !/^(não|nao|n|false)$/i.test(String(l[3]).trim()))
    .map(l => ({ nome: limpar(l[1], 12), vezes: Number(l[2]) || 0 }))
    .sort((a, b) => b.vezes - a.vezes).slice(0, 10);
}


// ===== Estatísticas do site (estatisticas.html) =====
// Lê os números do GoatCounter pela API. A chave fica em Project Settings → Script Properties → GOATCOUNTER_TOKEN
// (nunca no código). Guarda o resultado 1 hora em cache.
const GC_SITE = "https://apaefao.goatcounter.com/api/v0";
const GC_INICIO = "2026-10-15";
const GC_NOMES = { "/": "Início", "/apoiantes.html": "Apoiantes", "/agenda.html": "Agenda", "/quem-somos.html": "Quem somos",
  "/noticias.html": "Notícias", "/documentos.html": "Documentos", "/socios.html": "Ser sócio", "/ajudar.html": "Quero oferecer algo",
  "/sugestoes.html": "Sugestões", "/votar.html": "Votação das atividades", "/links.html": "Links úteis", "/recreio.html": "O novo recreio",
  "/metas.html": "Metas", "/ementa.html": "Ementa", "/calendario.html": "Calendário", "/halloween.html": "Halloween",
  "/jardim.html": "Jardim dos apoiantes", "/estatisticas.html": "Estatísticas", "/advento.html": "Advento da Lumi" };

function estatisticas() {
  const cache = CacheService.getScriptCache();
  const guardado = cache.get("estatisticas");
  if (guardado) return JSON.parse(guardado);
  const token = PropertiesService.getScriptProperties().getProperty("GOATCOUNTER_TOKEN");
  if (!token) return { erro: "sem chave" };
  const agora = new Date();
  const q = "start=" + GC_INICIO + "T00:00:00Z&end=" + agora.toISOString();
  const pedir = caminho => {
    Utilities.sleep(600); // o GoatCounter tem limite de pedidos por segundo
    return JSON.parse(UrlFetchApp.fetch(GC_SITE + caminho, { headers: { Authorization: "Bearer " + token } }).getContentText());
  };

  const total = pedir("/stats/total?" + q);
  const paginas = pedir("/stats/hits?" + q + "&limit=100").hits;
  const refs = pedir("/stats/toprefs?" + q + "&limit=100").stats;
  const tamanhos = pedir("/stats/sizes?" + q).stats;
  const locais = pedir("/stats/locations?" + q + "&limit=100").stats;

  const dias = total.stats.map(s => [s.day, s.daily]);
  const horas = Array(24).fill(0), semana = Array(7).fill(0);
  total.stats.forEach(s => {
    (s.hourly || []).forEach((v, h) => horas[h] += v);
    semana[(new Date(s.day + "T12:00:00Z").getUTCDay() + 6) % 7] += s.daily;
  });

  const pag = paginas
    .filter(p => !p.event && p.count > 0 && !/não encontrada/i.test(p.title || ""))
    .map(p => [GC_NOMES[p.path] || String(p.title || p.path).replace(/\s*[—-]\s*APAEF.*$/, "").replace(/\s*\(teste\)/, ""), p.count])
    .sort((a, b) => b[1] - a[1]);

  const org = {};
  refs.forEach(r => {
    const n = r.name === "" ? "Link direto ou WhatsApp" : r.name === "Google" ? "Google" : /facebook/i.test(r.name) ? "Facebook" : /instagram/i.test(r.name) ? "Instagram" : "Outros sites";
    org[n] = (org[n] || 0) + r.count;
  });

  const ap = {};
  const nomeAp = { phone: "Telemóvel", tablet: "Tablet", desktop: "Computador", desktophd: "Computador" };
  tamanhos.forEach(t => { if (nomeAp[t.id]) ap[nomeAp[t.id]] = (ap[nomeAp[t.id]] || 0) + t.count; });
  const ordenar = o => Object.entries(o).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);

  const res = {
    gerado: Utilities.formatDate(agora, "Europe/Lisbon", "yyyy-MM-dd HH:mm"),
    inicio: dias[0][0], fim: dias[dias.length - 1][0],
    dias, paginas: pag, origens: ordenar(org), horas, semana, aparelhos: ordenar(ap),
    portugal: (locais.find(l => l.id === "PT") || { count: 0 }).count,
    paises_total: locais.reduce((s, l) => s + l.count, 0),
  };
  cache.put("estatisticas", JSON.stringify(res), 3600);
  return res;
}

// Para testar no editor: corre esta função e vê o registo.
function testarEstatisticas() {
  CacheService.getScriptCache().remove("estatisticas");
  Logger.log(JSON.stringify(estatisticas()).slice(0, 2000));
}


// ===== O Advento da Lumi (advento.html, dezembro 2026) =====
// Aba "advento_pinturas": uma linha por desenho enviado para o mural. Aparece logo no site (20/11, pedido do Jose);
// para tirar um desenho do mural: escrever "não" em "publicar".
// Votos (24/11, pedido do Jose): tudo na mesma aba, só a coluna "votos" (total do desenho). Dar coração = +1, tirar = -1.
// Não se guarda quem votou: é o telemóvel que se lembra do coração que deu. A aba antiga "advento_votos" e a
// coluna antiga "votantes" são passadas para "votos" e apagadas (1 vez).
// O site guarda só as cores de cada zona do desenho (o desenho em si está no site: img/advento/desenhos/dia-NN.svg).
const ADVENTO_COLS = ["data", "id", "dia", "nome", "idade", "cores", "publicar", "voterId", "tracos", "votos"];
const ADVENTO_NOTAS = {
  data: "Quando foi enviado", id: "Código curto da pintura (não mudar)", dia: "Dia do Advento (1 a 24)",
  nome: "Primeiro nome da criança", idade: "Idade (opcional)", cores: "Cores das zonas do desenho (não mudar)",
  publicar: "Vazio = aparece no mural. Escrever \"não\" para tirar do mural", voterId: "Telemóvel que enviou (para o limite de 3 por dia)",
  tracos: "Traços do pincel (não mudar)", votos: "Número de corações do desenho (+1 quando alguém dá, -1 quando tira)" };
function abaAdvento() {
  const livro = SpreadsheetApp.getActiveSpreadsheet();
  let aba = livro.getSheetByName("advento_pinturas");
  if (!aba) {
    aba = livro.insertSheet("advento_pinturas");
    aba.getRange("A2:A").setNumberFormat("dd/mm/yyyy hh:mm");
    aba.setFrozenRows(1);
  }
  if (adventoAntigo(aba)) {
    const cab = aba.getRange(1, 1, 1, ADVENTO_COLS.length);
    cab.setValues([ADVENTO_COLS]).setFontWeight("bold").setBackground("#ebce58");
    cab.setNotes([ADVENTO_COLS.map(c => ADVENTO_NOTAS[c] || "")]);
    migrarVotosAdvento(aba);
  }
  return aba;
}
// A aba ainda está no formato antigo? (sem "votos" na coluna J, ou com a coluna "votantes" na K)
function adventoAntigo(aba) {
  return aba.getRange(1, 10).getValue() !== "votos" || (aba.getMaxColumns() >= 11 && aba.getRange(1, 11).getValue() === "votantes");
}
// Uma vez: tira a coluna "votantes" (os totais em "votos" ficam) e passa os corações da aba antiga "advento_votos".
function migrarVotosAdvento(aba) {
  if (aba.getMaxColumns() >= 11 && aba.getRange(1, 11).getValue() === "votantes") aba.deleteColumn(11);
  const livro = SpreadsheetApp.getActiveSpreadsheet(), velha = livro.getSheetByName("advento_votos");
  if (!velha) return;
  const quem = {};
  if (velha.getLastRow() > 1) velha.getRange(2, 2, velha.getLastRow() - 1, 2).getValues().forEach(([id, v]) => {
    id = String(id); v = String(v); if (!id || !v) return;
    (quem[id] = quem[id] || new Set()).add(v);
  });
  if (aba.getLastRow() > 1) {
    const ids = aba.getRange(2, 2, aba.getLastRow() - 1, 1).getValues().map(l => String(l[0]));
    aba.getRange(2, 10, ids.length, 1).setValues(ids.map(id => [quem[id] ? quem[id].size : 0]));
  }
  livro.deleteSheet(velha);
}

function guardarPinturaAdvento(d) {
  const nome = String(d.nome || "").trim(), dia = Math.floor(Number(d.dia));
  const simples = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const idade = d.idade === "" || d.idade == null ? "" : Math.floor(Number(d.idade));   // o site já não pede a idade (20/11); fica a coluna
  const cores = Array.isArray(d.cores) ? d.cores.map(String) : [];
  const voter = limpar(d.voterId, 60);
  if (!(dia >= 1 && dia <= 24)) return json({ ok: false, erro: "dados" });   // sem a caixa "sou adulto" (pedido do Jose, 20/11)
  if (!/^[A-Za-zÀ-ÖØ-öø-ÿ]{2,12}$/.test(nome) || PALAVROES.some(p => simples.indexOf(p) >= 0)) return json({ ok: false, erro: "nome" });
  if (idade !== "" && !(idade >= 2 && idade <= 12)) return json({ ok: false, erro: "idade" });
  if (!cores.length || cores.length > 200 || !cores.every(c => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c))) return json({ ok: false, erro: "cores" });
  const tracos = String(d.tracos || "");
  if (tracos.length > 45000 || !/^[#0-9a-fA-F|,; -]*$/.test(tracos)) return json({ ok: false, erro: "tracos" });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const aba = abaAdvento();
    // Limite: no máximo 3 pinturas por telemóvel por dia.
    if (voter && aba.getLastRow() > 1) {
      const hoje = Utilities.formatDate(new Date(), "Europe/Lisbon", "yyyy-MM-dd");
      const n = aba.getRange(2, 1, aba.getLastRow() - 1, 8).getValues()
        .filter(l => l[7] === voter && l[0] instanceof Date && Utilities.formatDate(l[0], "Europe/Lisbon", "yyyy-MM-dd") === hoje).length;
      if (n >= 3) return json({ ok: false, erro: "limite" });
    }
    aba.appendRow([new Date(), Utilities.getUuid().slice(0, 8), dia, nome, idade, JSON.stringify(cores), "", voter, tracos, 0]);
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().remove("advento");
  return json({ ok: true });
}

// Dar coração (+1) ou tirar (-1). Só muda o número na coluna "votos"; nunca fica abaixo de 0.
function guardarVotoAdvento(d) {
  const id = limpar(d.id, 20);
  const voto = Number(d.voto) === -1 ? -1 : 1;   // sem "voto" (site antigo) = +1
  if (!/^[0-9a-f-]{4,20}$/i.test(id)) return json({ ok: false, erro: "dados" });
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  let votos = null;
  try {
    const aba = abaAdvento();
    if (aba.getLastRow() < 2) return json({ ok: false, erro: "id" });
    const ids = aba.getRange(2, 2, aba.getLastRow() - 1, 1).getValues().map(l => String(l[0]));
    const i = ids.indexOf(id);
    if (i < 0) return json({ ok: false, erro: "id" });
    const cel = aba.getRange(i + 2, 10);
    votos = Math.max(0, (Number(cel.getValue()) || 0) + voto);
    cel.setValue(votos);
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().remove("advento");
  return json({ ok: true, votos });
}

// Mural: todas as pinturas, menos as com "não" em "publicar". coracoes = votos; t = quando foi enviado.
function advento() {
  const cache = CacheService.getScriptCache();
  const guardado = cache.get("advento");
  if (guardado) return JSON.parse(guardado);
  let aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("advento_pinturas");
  if (aba && adventoAntigo(aba)) aba = abaAdvento();   // passa para o formato novo (1 vez)
  const pinturas = [];
  if (aba && aba.getLastRow() > 1) {
    aba.getRange(2, 1, aba.getLastRow() - 1, 10).getValues().forEach(l => {
      if (/^(n|nao|não|no|esconder)$/i.test(String(l[6]).trim())) return;
      let cores = [];
      try { cores = JSON.parse(l[5]); } catch (e) {}
      pinturas.push({ id: String(l[1]), dia: Number(l[2]), nome: limpar(l[3], 12), idade: l[4] === "" ? "" : Number(l[4]), cores, coracoes: Number(l[9]) || 0, tracos: String(l[8] || ""), t: l[0] instanceof Date ? l[0].getTime() : 0 });
    });
  }
  const res = { pinturas };
  // A cache do Apps Script só aceita 100 KB: com muitos desenhos fica sem cache (lê a Sheet de cada vez).
  try { cache.put("advento", JSON.stringify(res), 300); } catch (e) {}
  return res;
}

// ---------- Perdidos e achados (perdidos.html e perdidos-novo.html, 27/11/2026) ----------
// Duas listas: "encontrei" (alguém tem uma coisa que precisa de dono) e "perdi" (alguém procura uma coisa).
// Qualquer pai publica (nome + email, que nunca aparecem no site). A escola usa perdidos-novo.html com a chave.
// Respostas por email: entre dois pais, os DOIS recebem email com o contacto do outro.
// Quando o objeto está na escola, só o pai recebe email (a escola não).
// Sem passos manuais: pasta do Drive e abas criam-se sozinhas; a chave está na aba "config" (perdidos_chave);
// a limpeza corre uma vez por dia, quando alguém abre a página.
const PERDIDOS_CAB = ["numero", "data", "pedido", "tipo", "cor", "descricao", "onde", "foto", "estado", "sai_a", "na_escola", "nome", "email", "token", "notas"];
const PERDIDOS_TIPOS = ["casaco", "camisola", "garrafa", "lancheira", "mochila", "chapéu", "calçado", "outro"];
const PERDIDOS_MIN_DIAS = 14;    // objeto na escola: pelo menos 2 semanas no site antes da doação
const PERDIDOS_DIAS_FORA = 45;   // pedidos que não estão na escola: saem do site ao fim de 45 dias
const PERDIDOS_FOTO_DIAS = 30;   // fotos apagadas do Drive 30 dias depois de o pedido sair
const PERDIDOS_SITE = "https://apaefao.pt/perdidos.html";
// Emails dos perdidos: NUNCA com a apaefao@gmail.com em cópia (pedido do Jose, 27/11/2026).

function abaPerdidos() {
  const livro = SpreadsheetApp.getActiveSpreadsheet();
  let aba = livro.getSheetByName("perdidos");
  if (!aba) aba = livro.insertSheet("perdidos");
  if (aba.getLastRow() <= 1) {   // vazia: cabeçalho sempre atual
    aba.getRange(1, 1, 1, PERDIDOS_CAB.length).setValues([PERDIDOS_CAB]);
    aba.getRange(1, PERDIDOS_CAB.indexOf("sai_a") + 1, aba.getMaxRows(), 1).setNumberFormat("@");
  }
  return aba;
}

function abaRespostasPerdidos() {
  const livro = SpreadsheetApp.getActiveSpreadsheet();
  let aba = livro.getSheetByName("perdidos_respostas");
  if (!aba) { aba = livro.insertSheet("perdidos_respostas"); aba.appendRow(["data", "numero", "resposta", "nome", "email", "mensagem"]); }
  return aba;
}

function pastaPerdidos() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty("PASTA_PERDIDOS");
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* apagada: cria outra */ } }
  const pasta = DriveApp.createFolder("APAEF perdidos");
  props.setProperty("PASTA_PERDIDOS", pasta.getId());
  return pasta;
}

// Aba "config": coluna A = nome, coluna B = valor (ex.: perdidos_chave). Escrita pelo Jose ou pelo assistente.
function configValor(nome) {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("config");
  if (!aba || aba.getLastRow() < 1) return "";
  const l = aba.getRange(1, 1, aba.getLastRow(), 2).getValues().find(x => String(x[0]).trim() === nome);
  return l ? String(l[1]).trim() : "";
}
function chavePerdidosOk(c) {
  const chave = configValor("perdidos_chave");
  return chave.length >= 12 && String(c || "") === chave;
}

const emailOk = e => /^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i.test(String(e || "").trim());
const abertoPerdido = o => ["aberto", "achado", ""].indexOf(String(o.estado || "").trim().toLowerCase()) >= 0;
const naEscola = o => String(o.onde || "").trim().toLowerCase() === "escola";

// Doação (objetos na escola): última sexta-feira do mês (em dezembro: a última até 15/12, antes das férias do Natal).
// Se faltam menos de 2 semanas, passa para o mês seguinte. Férias do verão: mudar sai_a à mão na Sheet.
function ultimaSexta(ano, mes) {
  const d = (mes % 12 + 12) % 12 === 11 ? new Date(ano, mes, 15, 12) : new Date(ano, mes + 1, 0, 12);
  d.setDate(d.getDate() - ((d.getDay() + 2) % 7));
  return d;
}
function saiPerdido(data, escola) {
  let d;
  if (escola) {
    d = ultimaSexta(data.getFullYear(), data.getMonth());
    if ((d - data) / 86400000 < PERDIDOS_MIN_DIAS) d = ultimaSexta(data.getFullYear(), data.getMonth() + 1);
  } else d = new Date(data.getTime() + PERDIDOS_DIAS_FORA * 86400000);
  return Utilities.formatDate(d, "Europe/Lisbon", "yyyy-MM-dd");
}

// Lê a folha como objetos, com o número da linha (_l).
function linhasPerdidos() {
  const aba = abaPerdidos(), v = aba.getDataRange().getValues();
  const cab = v.shift().map(c => String(c).trim().toLowerCase());
  return { aba, cab, linhas: v.map((l, i) => Object.assign(Object.fromEntries(cab.map((c, k) => [c, l[k]])), { _l: i + 2 })) };
}
function mudarCelula(t, linha, coluna, valor) {
  const c = t.cab.indexOf(coluna);
  if (c >= 0) t.aba.getRange(linha, c + 1).setValue(valor);
}

function guardarFotoPerdido(foto, n) {
  const f = pastaPerdidos().createFile(Utilities.newBlob(Utilities.base64Decode(foto), "image/jpeg", "perdido-" + n + ".jpg"));
  f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return f.getId();
}
const fotoValida = f => !f || (f.length <= 2000000 && /^[A-Za-z0-9+/=]+$/.test(f));

// Cria uma linha nova. campos: pedido, tipo, cor, descricao, onde, foto (base64), nome, email.
function criarPerdido(c) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = linhasPerdidos();
    const n = Math.max(0, ...t.linhas.map(l => Number(l.numero) || 0)) + 1;
    const fotoId = c.foto ? guardarFotoPerdido(c.foto, n) : "";
    const agora = new Date(), sai = saiPerdido(agora, c.pedido === "encontrei" && c.onde === "escola");
    const token = Utilities.getUuid().replace(/-/g, "").slice(0, 12);
    const val = { numero: n, data: agora, pedido: c.pedido, tipo: c.tipo, cor: semFormula(c.cor), descricao: semFormula(c.descricao),
      onde: c.onde, foto: fotoId, estado: "aberto", sai_a: sai, na_escola: "", nome: semFormula(c.nome), email: c.email, token, notas: "" };
    t.aba.appendRow(t.cab.map(k => val[k] !== undefined ? val[k] : ""));
    CacheService.getScriptCache().remove("perdidos");
    return { numero: n, sai_a: sai, token, foto: fotoId };
  } finally { lock.releaseLock(); }
}

function camposPerdido(d) {
  const tipo = String(d.tipo || "").trim().toLowerCase();
  if (PERDIDOS_TIPOS.indexOf(tipo) < 0) return { erro: "tipo" };
  const foto = String(d.foto || "");
  if (!fotoValida(foto)) return { erro: "foto" };
  return { tipo, foto, cor: limpar(d.cor, 30), descricao: limpar(d.descricao, 200) };
}

// Escola (com chave): objeto encontrado e guardado na escola.
function guardarPerdido(d) {
  if (!chavePerdidosOk(d.chave)) return json({ ok: false, erro: "chave" });
  const c = camposPerdido(d);
  if (c.erro) return json({ ok: false, erro: c.erro });
  if (!c.foto) return json({ ok: false, erro: "foto" });
  const r = criarPerdido(Object.assign(c, { pedido: "encontrei", onde: "escola", nome: "Escola", email: "" }));
  return json({ ok: true, numero: r.numero, sai_a: r.sai_a });
}

// Pais (sem chave): "encontrei" (foto obrigatória; está na escola ou comigo) ou "perdi" (foto opcional).
function novoPerdido(d) {
  if (d.site_web) return json({ ok: true, numero: 0 });   // armadilha para robôs
  const pedido = d.pedido === "perdi" ? "perdi" : d.pedido === "encontrei" ? "encontrei" : "";
  const nome = limpar(d.nome, 60), email = limpar(d.email, 120).toLowerCase();
  if (!pedido) return json({ ok: false, erro: "pedido" });
  if (!nome || !emailOk(email)) return json({ ok: false, erro: "contacto" });
  if (d.rgpd !== true) return json({ ok: false, erro: "rgpd" });
  const c = camposPerdido(d);
  if (c.erro) return json({ ok: false, erro: c.erro });
  if (pedido === "encontrei" && !c.foto) return json({ ok: false, erro: "foto" });
  const hoje = Utilities.formatDate(new Date(), "Europe/Lisbon", "yyyy-MM-dd");
  if (linhasPerdidos().linhas.filter(l => String(l.email).toLowerCase() === email && dataISO(l.data) === hoje).length >= 5) return json({ ok: false, erro: "limite" });
  const onde = pedido === "encontrei" && d.onde === "escola" ? "escola" : pedido === "encontrei" ? "comigo" : "";
  const r = criarPerdido(Object.assign(c, { pedido, onde, nome, email }));
  const oQue = c.tipo + (c.cor ? " " + c.cor : "");
  emailPerdido(email, "Perdidos e achados: publicámos o teu pedido #" + r.numero,
    "Olá " + nome + ",\n\nO teu pedido já está no site: " + (pedido === "perdi" ? "perdeste " : "encontraste ") + oQue + " (#" + r.numero + ").\n" +
    PERDIDOS_SITE + "\n\nQuando alguém responder, recebes um email.\n" +
    "Quando estiver resolvido, carrega aqui para tirar do site:\n" + PERDIDOS_SITE + "#resolver=" + r.numero + "-" + r.token + "\n\nAPAEF Fão", null, r.foto);
  try {
    MailApp.sendEmail(EMAIL_AVISOS, "[APAEF site] Perdidos: novo #" + r.numero + " (" + pedido + ")",
      nome + " <" + email + ">\n" + pedido + ": " + oQue + (c.descricao ? "\n" + c.descricao : "") + (onde ? "\nonde: " + onde : "") +
      "\n\nPara esconder: folha perdidos, estado = oculto.");
  } catch (e) { Logger.log("aviso perdido: " + e); }
  return json({ ok: true, numero: r.numero });
}

// Email para um pai, com a foto do objeto (se houver) dentro do email.
function emailPerdido(para, assunto, texto, responderA, fotoId) {
  const esc = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  let html = esc(texto).replace(/(https:\/\/\S+)/g, '<a href="$1">$1</a>').replace(/\n/g, "<br>");
  const o = { to: para, subject: assunto, body: texto, name: "APAEF Fão" };
  if (fotoId) {
    try {
      o.inlineImages = { foto: DriveApp.getFileById(String(fotoId)).getBlob() };
      html += '<br><br><img src="cid:foto" alt="Foto do objeto" style="max-width:100%;width:400px;border-radius:12px">';
    } catch (e) { Logger.log("foto no email " + fotoId + ": " + e); }
  }
  o.htmlBody = '<div style="font-family:sans-serif;font-size:15px;line-height:1.5">' + html + "</div>";
  if (responderA) o.replyTo = responderA;
  MailApp.sendEmail(o);
}

function registarRespostaPerdido(numero, resposta, nome, email, mensagem) {
  abaRespostasPerdidos().appendRow([new Date(), numero, resposta, semFormula(nome), email, semFormula(mensagem)]);
}

// Pais: "É meu!" (num encontrei) ou "Está aqui!" (num perdi).
function responderPerdido(d) {
  if (d.site_web) return json({ ok: true });
  const nome = limpar(d.nome, 60), email = limpar(d.email, 120).toLowerCase(), msg = limpar(d.mensagem, 500);
  if (!nome || !emailOk(email)) return json({ ok: false, erro: "contacto" });
  if (d.rgpd !== true) return json({ ok: false, erro: "rgpd" });
  const t = linhasPerdidos(), o = t.linhas.find(l => Number(l.numero) === Number(d.numero));
  if (!o || !abertoPerdido(o)) return json({ ok: false, erro: "numero" });
  const hoje = Utilities.formatDate(new Date(), "Europe/Lisbon", "yyyy-MM-dd");
  const resp = abaRespostasPerdidos().getDataRange().getValues();
  if (resp.filter(l => String(l[4]).toLowerCase() === email && dataISO(l[0]) === hoje).length >= 10) return json({ ok: false, erro: "limite" });
  const oQue = String(o.tipo) + (o.cor ? " " + o.cor : "") + " (#" + o.numero + ")";
  const extra = msg ? "\n\nMensagem:\n" + msg : "";
  if (o.pedido === "encontrei" && naEscola(o)) {
    // Está na escola: só o pai recebe email.
    registarRespostaPerdido(o.numero, "e_meu", nome, email, msg);
    emailPerdido(email, "Perdidos e achados: o " + oQue + " está na escola",
      "Olá " + nome + ",\n\nO " + oQue + " está na escola, na caixa dos perdidos.\nPede-o à funcionária pelo número #" + o.numero +
      ", ou procura na caixa à saída.\n\nQuando o tiveres, carrega aqui para tirar do site:\n" + PERDIDOS_SITE + "#resolver=" + o.numero + "-" + o.token + "\n\nAPAEF Fão", null, o.foto);
    return json({ ok: true, escola: true });
  }
  if (!emailOk(o.email)) return json({ ok: false, erro: "numero" });
  const tipo = o.pedido === "encontrei" ? "e_meu" : "esta_aqui";
  registarRespostaPerdido(o.numero, tipo, nome, email, msg);
  const quem = (n, e) => n + " (" + e + ")";
  if (tipo === "e_meu") {
    emailPerdido(o.email, "Perdidos e achados: alguém diz que o " + oQue + " é seu",
      "Olá " + o.nome + ",\n\n" + quem(nome, email) + " diz que o " + oQue + " que encontraste é seu." + extra +
      "\n\nResponde a este email para combinar a entrega.\nQuando estiver resolvido, carrega aqui para tirar do site:\n" + PERDIDOS_SITE + "#resolver=" + o.numero + "-" + o.token + "\n\nAPAEF Fão", email, o.foto);
    emailPerdido(email, "Perdidos e achados: avisámos quem encontrou o " + oQue,
      "Olá " + nome + ",\n\nAvisámos " + quem(o.nome, o.email) + ", que encontrou o " + oQue + ".\nResponde a este email para combinar a entrega.\n\nAPAEF Fão", o.email, o.foto);
  } else {
    emailPerdido(o.email, "Perdidos e achados: alguém tem o " + oQue,
      "Olá " + o.nome + ",\n\n" + quem(nome, email) + " diz que tem o " + oQue + " que perdeste." + extra +
      "\n\nResponde a este email para combinar a entrega.\nQuando estiver resolvido, carrega aqui para tirar do site:\n" + PERDIDOS_SITE + "#resolver=" + o.numero + "-" + o.token + "\n\nAPAEF Fão", email, o.foto);
    emailPerdido(email, "Perdidos e achados: avisámos quem perdeu o " + oQue,
      "Olá " + nome + ",\n\nAvisámos " + quem(o.nome, o.email) + ", que perdeu o " + oQue + ".\nResponde a este email para combinar a entrega.\n\nAPAEF Fão", o.email, o.foto);
  }
  return json({ ok: true });
}

// Escola (com chave): "Está na escola" num pedido "perdi". Só o pai recebe email.
function escolaTemPerdido(d) {
  if (!chavePerdidosOk(d.chave)) return json({ ok: false, erro: "chave" });
  const t = linhasPerdidos(), o = t.linhas.find(l => Number(l.numero) === Number(d.numero));
  if (!o || o.pedido !== "perdi" || !abertoPerdido(o)) return json({ ok: false, erro: "numero" });
  mudarCelula(t, o._l, "na_escola", Utilities.formatDate(new Date(), "Europe/Lisbon", "yyyy-MM-dd"));
  registarRespostaPerdido(o.numero, "na_escola", "Escola", "", "");
  const oQue = String(o.tipo) + (o.cor ? " " + o.cor : "") + " (#" + o.numero + ")";
  if (emailOk(o.email)) emailPerdido(o.email, "Perdidos e achados: o " + oQue + " está na escola",
    "Olá " + o.nome + ",\n\nA escola diz que tem o " + oQue + " que perdeste. Está na caixa dos perdidos.\nPede-o à funcionária ou procura na caixa à saída.\n\n" +
    "Quando o tiveres, carrega aqui para tirar do site:\n" + PERDIDOS_SITE + "#resolver=" + o.numero + "-" + o.token + "\n\nAPAEF Fão", null, o.foto);
  CacheService.getScriptCache().remove("perdidos");
  return json({ ok: true });
}

// Escola (chave): entregue / apagado. Quem publicou (token do email): resolvido.
function mudarPerdido(d) {
  const t = linhasPerdidos(), o = t.linhas.find(l => Number(l.numero) === Number(d.numero));
  if (!o) return json({ ok: false, erro: "numero" });
  let estado;
  if (d.token) {
    if (!o.token || String(d.token) !== String(o.token)) return json({ ok: false, erro: "token" });
    estado = "resolvido";
  } else {
    if (!chavePerdidosOk(d.chave)) return json({ ok: false, erro: "chave" });
    estado = String(d.estado || "");
    if (["entregue", "apagado"].indexOf(estado) < 0) return json({ ok: false, erro: "estado" });
  }
  mudarCelula(t, o._l, "estado", estado);
  if (estado === "apagado" && o.foto) apagarFotoPerdido(t, o._l, o.foto);
  CacheService.getScriptCache().remove("perdidos");
  return json({ ok: true, estado });
}

function apagarFotoPerdido(t, linha, id) {
  try { DriveApp.getFileById(String(id)).setTrashed(true); } catch (e) { Logger.log("foto " + id + ": " + e); }
  mudarCelula(t, linha, "foto", "");
}

// Lista pública: só pedidos abertos e dentro do prazo. Nunca nome, email nem token.
function perdidos() {
  const cache = CacheService.getScriptCache();
  const guardado = cache.get("perdidos");
  if (guardado) return JSON.parse(guardado);
  const hoje = Utilities.formatDate(new Date(), "Europe/Lisbon", "yyyy-MM-dd");
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty("perdidos_limpo") !== hoje) {
    try { limparPerdidos(); } catch (e) { Logger.log("limparPerdidos: " + e); }
    props.setProperty("perdidos_limpo", hoje);
  }
  const lista = linhasPerdidos().linhas
    .filter(l => Number(l.numero) && abertoPerdido(l) && dataISO(l.sai_a) >= hoje)
    .map(l => ({ numero: Number(l.numero), data: dataISO(l.data), pedido: String(l.pedido || "encontrei").trim().toLowerCase(),
      tipo: limpar(l.tipo, 20).toLowerCase(), cor: limpar(l.cor, 30), descricao: limpar(l.descricao, 200),
      onde: String(l.onde || "").trim().toLowerCase(), foto: String(l.foto || "").trim(), sai_a: dataISO(l.sai_a), na_escola: !!String(l.na_escola || "").trim() }))
    .sort((a, b) => b.numero - a.numero);
  const res = { lista, hoje };
  cache.put("perdidos", JSON.stringify(res), 300);
  return res;
}

// Uma vez por dia (chamada por perdidos()): pedidos fora do prazo saem (na escola: "doado"; os outros: "expirado");
// 30 dias depois, a foto vai para o lixo do Drive.
function limparPerdidos() {
  const t = linhasPerdidos();
  const hoje = new Date(), hojeISO = Utilities.formatDate(hoje, "Europe/Lisbon", "yyyy-MM-dd");
  const limite = Utilities.formatDate(new Date(hoje.getTime() - PERDIDOS_FOTO_DIAS * 86400000), "Europe/Lisbon", "yyyy-MM-dd");
  t.linhas.forEach(o => {
    const sai = dataISO(o.sai_a);
    if (!sai) return;
    if (abertoPerdido(o) && sai < hojeISO) mudarCelula(t, o._l, "estado", o.pedido === "encontrei" && naEscola(o) ? "doado" : "expirado");
    if (o.foto && sai < limite) apagarFotoPerdido(t, o._l, o.foto);
  });
}

// Erros dos perdidos voltam ao site como {ok:false, erro:"servidor"} (em vez de uma página de erro).
function seguroPerdido(fn, dados) {
  try { return fn(dados); } catch (err) { Logger.log(fn.name + ": " + err); return json({ ok: false, erro: "servidor", detalhe: String(err).slice(0, 200) }); }
}

// ---------- Tarefas da equipa (tarefas.html, 2/12/2026) ----------
// Página interna: só com a chave dos perdidos (aba "config", perdidos_chave). Tudo por POST (a chave não vai no URL).
// Aba "tarefas": id, ordem, grupo, quando (JÁ / SEM / DIA / DEPOIS), texto, quem, feito. Cria-se sozinha.
const TAREFAS_CAMPOS = ["id", "ordem", "grupo", "quando", "texto", "quem", "feito"];
function abaTarefas() {
  const livro = SpreadsheetApp.getActiveSpreadsheet();
  let aba = livro.getSheetByName("tarefas");
  if (!aba) { aba = livro.insertSheet("tarefas"); aba.appendRow(TAREFAS_CAMPOS); }
  return aba;
}
function lerTarefas(aba) {
  const v = aba.getDataRange().getValues(), cab = v[0].map(c => String(c).trim());
  return v.slice(1).map((l, i) => { const o = { _l: i + 2 }; cab.forEach((c, j) => { o[c] = l[j]; }); return o; })
    .filter(o => String(o.id || "").trim() !== "");
}
const feitoTarefa = v => v === true || String(v).trim().toLowerCase() === "true";
function listaTarefas(d) {
  if (!chavePerdidosOk(d.chave)) return json({ ok: false, erro: "chave" });
  const lista = lerTarefas(abaTarefas()).map(o => ({
    id: String(o.id), ordem: Number(o.ordem) || 0, grupo: String(o.grupo || ""), quando: String(o.quando || ""),
    texto: String(o.texto || ""), quem: String(o.quem || ""), feito: feitoTarefa(o.feito)
  })).sort((a, b) => a.ordem - b.ordem);
  return json({ ok: true, lista });
}
// op: nova (texto, grupo, quando, quem) · mudar (id + campos) · apagar (id) · trocar (a, b: troca a ordem)
function mudarTarefa(d) {
  if (!chavePerdidosOk(d.chave)) return json({ ok: false, erro: "chave" });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const aba = abaTarefas();
    const cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0].map(c => String(c).trim());
    const col = c => cab.indexOf(c) + 1;
    const lista = lerTarefas(aba);
    const achar = id => lista.find(o => String(o.id) === String(id));
    const max = { texto: 300, grupo: 50, quando: 10, quem: 60 };
    if (d.op === "nova") {
      const o = { id: Utilities.getUuid().slice(0, 8), ordem: lista.reduce((m, x) => Math.max(m, Number(x.ordem) || 0), 0) + 1, feito: false };
      Object.keys(max).forEach(c => { o[c] = semFormula(limpar(d[c], max[c])); });
      if (!o.texto) return json({ ok: false, erro: "texto" });
      aba.appendRow(cab.map(c => (c in o ? o[c] : "")));
      return json({ ok: true, id: o.id, ordem: o.ordem });
    }
    if (d.op === "trocar") {
      const a = achar(d.a), b = achar(d.b);
      if (!a || !b) return json({ ok: false, erro: "id" });
      aba.getRange(a._l, col("ordem")).setValue(b.ordem);
      aba.getRange(b._l, col("ordem")).setValue(a.ordem);
      return json({ ok: true });
    }
    const t = achar(d.id);
    if (!t) return json({ ok: false, erro: "id" });
    if (d.op === "apagar") { aba.deleteRow(t._l); return json({ ok: true }); }
    if (d.op === "mudar") {
      Object.keys(max).forEach(c => { if (c in d) aba.getRange(t._l, col(c)).setValue(semFormula(limpar(d[c], max[c]))); });
      if ("feito" in d) aba.getRange(t._l, col("feito")).setValue(!!d.feito);
      return json({ ok: true });
    }
    return json({ ok: false, erro: "op" });
  } finally { lock.releaseLock(); }
}


// ---------- Cabaz do 4.º ano (cabaz.html, 7/12/2026) ----------
// Página privada da Catarina e da Raquel. Chave própria na aba "config" (cabaz_chave). Tudo por POST.
// Aba "cabaz": id, item, quem, turma, estado (Prometido / Entregue), notas. Cria-se sozinha.
const CABAZ_CAMPOS = ["id", "item", "quem", "turma", "estado", "notas"];
function chaveCabazOk(c) {
  const chave = configValor("cabaz_chave");
  return chave.length >= 12 && String(c || "") === chave;
}
function abaCabaz() {
  const livro = SpreadsheetApp.getActiveSpreadsheet();
  let aba = livro.getSheetByName("cabaz");
  if (!aba) { aba = livro.insertSheet("cabaz"); aba.appendRow(CABAZ_CAMPOS); }
  return aba;
}
function listaCabaz(d) {
  if (!chaveCabazOk(d.chave)) return json({ ok: false, erro: "chave" });
  const lista = lerTarefas(abaCabaz()).map(o => ({
    id: String(o.id), item: String(o.item || ""), quem: String(o.quem || ""), turma: String(o.turma || ""),
    estado: String(o.estado || "") === "Entregue" ? "Entregue" : "Prometido", notas: String(o.notas || "")
  }));
  return json({ ok: true, lista });
}
// op: nova (item, quem, turma, estado, notas) · mudar (id + campos) · apagar (id)
function mudarCabaz(d) {
  if (!chaveCabazOk(d.chave)) return json({ ok: false, erro: "chave" });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const aba = abaCabaz();
    const cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0].map(c => String(c).trim());
    const col = c => cab.indexOf(c) + 1;
    const lista = lerTarefas(aba);
    const max = { item: 120, quem: 80, turma: 10, notas: 300 };
    const estadoOk = v => (String(v) === "Entregue" ? "Entregue" : "Prometido");
    if (d.op === "nova") {
      const o = { id: Utilities.getUuid().slice(0, 8), estado: estadoOk(d.estado) };
      Object.keys(max).forEach(c => { o[c] = semFormula(limpar(d[c], max[c])); });
      if (!o.item) return json({ ok: false, erro: "texto" });
      aba.appendRow(cab.map(c => (c in o ? o[c] : "")));
      return json({ ok: true, id: o.id });
    }
    const t = lista.find(o => String(o.id) === String(d.id));
    if (!t) return json({ ok: false, erro: "id" });
    if (d.op === "apagar") { aba.deleteRow(t._l); return json({ ok: true }); }
    if (d.op === "mudar") {
      Object.keys(max).forEach(c => { if (c in d) aba.getRange(t._l, col(c)).setValue(semFormula(limpar(d[c], max[c]))); });
      if ("estado" in d) aba.getRange(t._l, col("estado")).setValue(estadoOk(d.estado));
      return json({ ok: true });
    }
    return json({ ok: false, erro: "op" });
  } finally { lock.releaseLock(); }
}


// ---------- Alertas por email (teste da equipa, 3/12/2026) ----------
// Pais deixam o email num formulário no sino do calendário (calendario.html?alertas=1). Quando a equipa põe "sim" em
// "avisar" numa linha das folhas "documentos", "agenda" ou "calendario", um temporizador (de 10 em 10 minutos) manda UM email a cada
// subscritor e escreve a hora em "avisado". Uma linha nunca é avisada duas vezes.
// Folha "alertas_subscritores": email, data, estado, codigo (código secreto do link para sair). Nada mais.
// Folha "alertas_registo": o que cada envio fez (sem emails).
// Definições na folha "config": alertas_nome (nome do remetente, por defeito "APAEF"), alertas_responder (opcional).
// Instalar o temporizador: correr instalarAlertas() uma vez no editor. Parar: correr pararAlertas().
const ALERTAS_ABA = "alertas_subscritores";
const ALERTAS_CAB = ["email", "data", "estado", "codigo"];
const ALERTAS_REGISTO = "alertas_registo";
const ALERTAS_FOLHAS = ["documentos", "agenda", "calendario"];
const ALERTAS_MAX = 300;                    // máximo de subscritores
const ALERTAS_RESERVA = 15;                 // mails que ficam sempre livres para os outros avisos do site
const ALERTAS_SITE = "https://apaefao.pt/";

function abaAlertas() {
  const livro = SpreadsheetApp.getActiveSpreadsheet();
  let aba = livro.getSheetByName(ALERTAS_ABA);
  if (!aba) { aba = livro.insertSheet(ALERTAS_ABA); aba.appendRow(ALERTAS_CAB); aba.setFrozenRows(1); }
  return aba;
}
function abaRegistoAlertas() {
  const livro = SpreadsheetApp.getActiveSpreadsheet();
  let aba = livro.getSheetByName(ALERTAS_REGISTO);
  if (!aba) { aba = livro.insertSheet(ALERTAS_REGISTO); aba.appendRow(["quando", "folha", "id", "titulo", "enviados", "falhas", "nota"]); aba.setFrozenRows(1); }
  return aba;
}
function agoraLisboa() { return Utilities.formatDate(new Date(), "Europe/Lisbon", "yyyy-MM-dd HH:mm"); }

// Site: pessoa pede alertas.
function inscreverAlerta(d) {
  if (d.site_web) return json({ ok: true });
  const email = limpar(d.email, 120).toLowerCase();
  if (!emailOk(email)) return json({ ok: false, erro: "email" });
  if (d.rgpd !== true) return json({ ok: false, erro: "rgpd" });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const aba = abaAlertas();
    const v = aba.getDataRange().getValues();
    // Pedidos que ninguém confirmou em 7 dias saem da lista.
    for (let i = v.length - 1; i >= 1; i--) {
      if (String(v[i][2]).trim() === "por confirmar" && (new Date() - new Date(String(v[i][1]).replace(" ", "T") + ":00")) > 7 * 864e5) { aba.deleteRow(i + 1); v.splice(i, 1); }
    }
    const linhas = v.slice(1);
    const l = linhas.find(x => String(x[0]).toLowerCase() === email);
    if (l && String(l[2]).trim() === "ativo") return json({ ok: true, ja: true });
    if (!l && linhas.length >= ALERTAS_MAX) return json({ ok: false, erro: "cheio" });
    if (MailApp.getRemainingDailyQuota() < ALERTAS_RESERVA + 20) return json({ ok: false, erro: "limite" });   // fica sempre folga para os outros avisos do site
    if (l) {
      // Já pediu e ainda não confirmou: manda outra vez o email, no máximo uma vez por hora.
      if ((new Date() - new Date(String(l[1]).replace(" ", "T") + ":00")) < 36e5) return json({ ok: true, confirmar: true });
      enviarConfirmacaoAlerta(email, String(l[3]));
      const n = linhas.indexOf(l) + 2;
      aba.getRange(n, 2).setNumberFormat("@").setValue(agoraLisboa());
      return json({ ok: true, confirmar: true });
    }
    const codigo = Utilities.getUuid().replace(/-/g, "");
    aba.appendRow([email, agoraLisboa(), "por confirmar", codigo]);
    enviarConfirmacaoAlerta(email, codigo);
    return json({ ok: true, confirmar: true });
  } finally { lock.releaseLock(); }
}

function enviarConfirmacaoAlerta(email, codigo) {
  const nome = configValor("alertas_nome") || "APAEF";
  const ok = ALERTAS_SITE + "calendario.html?confirmar=1&e=" + encodeURIComponent(email) + "&c=" + encodeURIComponent(codigo);
  const texto = "Olá!\n\nAlguém pediu alertas da APAEF com este email. Se foste tu, confirma aqui (um clique):\n" + ok +
    "\n\nSe não foste tu, não faças nada: não vamos enviar mais nenhum email.\n";
  const html = '<div style="font-family:sans-serif;font-size:16px;line-height:1.5;max-width:520px"><p>Olá!</p>' +
    "<p>Alguém pediu alertas da APAEF com este email. Se foste tu, confirma aqui:</p>" +
    '<p><a href="' + ok + '" style="background:#f4c20d;color:#222;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:bold">Sim, quero os alertas</a></p>' +
    '<p style="font-size:14px;color:#666">Se não foste tu, não faças nada: não vamos enviar mais nenhum email.</p></div>';
  const o = { to: email, subject: "APAEF: confirma o teu email", body: texto, htmlBody: html, name: nome };
  const resp = configValor("alertas_responder");
  if (resp) o.replyTo = resp;
  MailApp.sendEmail(o);
}

// Site: link "Sim, quero os alertas" do email de confirmação.
function confirmarAlerta(d) {
  const email = limpar(d.email, 120).toLowerCase(), codigo = limpar(d.codigo, 64);
  if (!emailOk(email) || codigo.length < 16) return json({ ok: false, erro: "link" });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const aba = abaAlertas();
    const v = aba.getDataRange().getValues();
    for (let i = 1; i < v.length; i++) {
      if (String(v[i][0]).toLowerCase() === email && String(v[i][3]) === codigo) {
        aba.getRange(i + 1, 3).setValue("ativo");
        return json({ ok: true });
      }
    }
    return json({ ok: false, erro: "link" });
  } finally { lock.releaseLock(); }
}

// Site: link "não quero mais alertas" (email + código). Apaga a linha.
function sairAlerta(d) {
  const email = limpar(d.email, 120).toLowerCase(), codigo = limpar(d.codigo, 64);
  if (!emailOk(email) || codigo.length < 16) return json({ ok: false, erro: "link" });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const aba = abaAlertas();
    const v = aba.getDataRange().getValues();
    for (let i = v.length - 1; i >= 1; i--) {
      if (String(v[i][0]).toLowerCase() === email && String(v[i][3]) === codigo) { aba.deleteRow(i + 1); return json({ ok: true, removido: true }); }
    }
    return json({ ok: true, removido: false });   // já tinha saído
  } finally { lock.releaseLock(); }
}

// Site: "Já não quero receber alertas" → a pessoa escreve o email. Resposta igual esteja ou não na lista.
function sairAlertaEmail(d) {
  const email = limpar(d.email, 120).toLowerCase();
  if (!emailOk(email)) return json({ ok: false, erro: "email" });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const aba = abaAlertas();
    const v = aba.getDataRange().getValues();
    for (let i = v.length - 1; i >= 1; i--) if (String(v[i][0]).toLowerCase() === email) aba.deleteRow(i + 1);
    return json({ ok: true });
  } finally { lock.releaseLock(); }
}

function dataPT(v) {
  const meses = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const d = v instanceof Date ? v : /^\d{4}-\d{2}-\d{2}/.test(String(v)) ? new Date(String(v).slice(0, 10) + "T12:00:00") : null;
  return d ? d.getDate() + " de " + meses[d.getMonth()] : String(v || "").trim();
}

function linkAlerta(ficheiro) {
  const f = String(ficheiro || "").trim();
  if (!f) return ALERTAS_SITE + "documentos.html";
  return /^https?:/i.test(f) ? f : ALERTAS_SITE + f.split("/").map(encodeURIComponent).join("/");
}

function enviarAlerta(email, codigo, a) {
  // a = { titulo, resumo, quando, abrir, todos, atividade }
  const nome = configValor("alertas_nome") || "APAEF";
  const sair = ALERTAS_SITE + "calendario.html?sair=1&e=" + encodeURIComponent(email) + "&c=" + encodeURIComponent(codigo);
  const intro = a.atividade ? "Há uma atividade nova no calendário da APAEF:" : "Há um papel novo no site da APAEF:";
  const linhaDois = a.atividade ? a.quando : a.resumo;
  const maisTexto = a.todos && a.todos !== a.abrir ? "\n" + (a.atividade ? "Calendário: " : "Todos os papéis: ") + a.todos : "";
  const texto = "Olá!\n\n" + intro + "\n\n" + a.titulo + (linhaDois ? "\n" + linhaDois : "") +
    "\n\n" + (a.atividade ? "Ver no calendário: " : "Abrir: ") + a.abrir + maisTexto +
    "\n\n--\nRecebes este email porque pediste alertas no site da APAEF.\nJá não queres? Sai aqui (um clique): " + sair + "\n";
  const esc = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const html = '<div style="font-family:sans-serif;font-size:16px;line-height:1.5;max-width:520px">' +
    "<p>Olá!</p><p>" + esc(intro) + "</p>" +
    '<p style="font-size:18px"><b>' + esc(a.titulo) + "</b>" + (linhaDois ? "<br>" + esc(linhaDois) : "") + "</p>" +
    '<p><a href="' + esc(a.abrir) + '" style="background:#f4c20d;color:#222;padding:10px 16px;border-radius:10px;text-decoration:none;font-weight:bold">' + (a.atividade ? "Ver no calendário" : "Abrir") + "</a></p>" +
    (a.todos && a.todos !== a.abrir ? '<p><a href="' + esc(a.todos) + '">' + (a.atividade ? "Calendário" : "Todos os papéis") + "</a></p>" : "") +
    '<hr style="border:none;border-top:1px solid #ddd"><p style="font-size:13px;color:#666">Recebes este email porque pediste alertas no site da APAEF. ' +
    '<a href="' + esc(sair) + '">Já não quero receber</a>.</p></div>';
  const o = { to: email, subject: (a.atividade ? "APAEF: atividade nova — " : "APAEF: papel novo no site — ") + a.titulo, body: texto, htmlBody: html, name: nome };
  const resp = configValor("alertas_responder");
  if (resp) o.replyTo = resp;
  MailApp.sendEmail(o);
}

// O que vai no email de cada linha: papel (título, resumo, ficheiro) ou atividade/data (título, quando, calendário).
function dadosAlerta(folha, l, col, titulo) {
  const v = n => col(n) >= 0 ? l[col(n)] : "";
  if (folha === "documentos") return { titulo: titulo, resumo: String(v("resumo") || "").trim(), abrir: linkAlerta(v("ficheiro")), todos: ALERTAS_SITE + "documentos.html", atividade: false };
  let quando = String(v("quando") || "").trim();
  if (!quando && v("inicio")) {
    quando = dataPT(v("inicio"));
    if (v("fim") && dataPT(v("fim")) !== quando) quando += " a " + dataPT(v("fim"));
  }
  if (!quando && v("mes")) quando = String(v("mes")).slice(0, 7) + " (dia por definir)";
  return { titulo: titulo, quando: quando, abrir: ALERTAS_SITE + "calendario.html", todos: ALERTAS_SITE + "calendario.html", atividade: true };
}

// Temporizador (de 10 em 10 min). Seguro contra duas corridas ao mesmo tempo e contra enviar duas vezes.
function verificarAlertas() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    const livro = SpreadsheetApp.getActiveSpreadsheet();
    ALERTAS_FOLHAS.forEach(nome => {
      const aba = livro.getSheetByName(nome);
      if (!aba || aba.getLastRow() < 2) return;
      const cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0].map(c => String(c).trim());
      const col = n => cab.indexOf(n);
      const cAvisar = col("avisar"), cAvisado = col("avisado");
      if (cAvisar < 0 || cAvisado < 0) return;
      const valores = aba.getDataRange().getValues();
      for (let i = 1; i < valores.length; i++) {
        const l = valores[i];
        if (!sim(l[cAvisar]) || String(l[cAvisado]).trim() !== "") continue;
        if (col("rascunho") >= 0 && sim(l[col("rascunho")])) continue;
        if (col("publicar") >= 0 && String(l[col("publicar")]).trim() !== "" && !sim(l[col("publicar")])) continue;   // "não" = fora do site
        const get = n => col(n) >= 0 ? String(l[col(n)] === null ? "" : l[col(n)]).trim() : "";
        const atividade = nome !== "documentos";
        const titulo = get("titulo") || get("nome"), id = get("id") || titulo;
        if (!titulo) continue;
        const marca = (txt) => { aba.getRange(i + 1, cAvisado + 1).setNumberFormat("@").setValue(txt); SpreadsheetApp.flush(); };
        const subs = abaAlertas().getDataRange().getValues().slice(1).filter(s => String(s[2]).trim() === "ativo" && emailOk(s[0]));
        const registo = (env, fal, nota) => abaRegistoAlertas().appendRow([agoraLisboa(), nome, id, titulo, env, fal, nota]);
        if (!subs.length) { marca("Ninguém para avisar (" + agoraLisboa() + ")"); registo(0, 0, "sem subscritores"); continue; }
        const resta = MailApp.getRemainingDailyQuota();
        if (subs.length > resta - ALERTAS_RESERVA) {
          const nota = "NÃO ENVIADO: " + subs.length + " subscritores e só restam " + resta + " emails hoje. Apagar esta célula para tentar outra vez (outro dia).";
          marca(nota); registo(0, 0, nota); continue;
        }
        marca("A enviar… " + agoraLisboa());      // marca ANTES de enviar: se algo falhar a meio, nunca avisa duas vezes
        let env = 0, fal = 0;
        subs.forEach(s => {
          try { enviarAlerta(String(s[0]).toLowerCase(), String(s[3]), dadosAlerta(nome, l, col, titulo)); env++; }
          catch (err) { fal++; Logger.log("alerta " + id + ": " + err); }
        });
        marca(agoraLisboa() + (fal ? " (" + fal + " falharam)" : ""));
        registo(env, fal, fal ? "algumas falhas: ver Execuções do Apps Script" : "ok");
      }
    });
  } finally { lock.releaseLock(); }
}

function instalarAlertas() {
  pararAlertas();
  ScriptApp.newTrigger("verificarAlertas").timeBased().everyMinutes(10).create();
}
function pararAlertas() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === "verificarAlertas").forEach(t => ScriptApp.deleteTrigger(t));
}

// Instalar/parar o temporizador sem abrir o editor (com a chave da aba "config", como as tarefas). dados.acao: "instalar" | "parar" | "ver" | "correr".
function temporizadorAlertas(d) {
  if (!chavePerdidosOk(d.chave)) return json({ ok: false, erro: "chave" });
  if (d.acao === "correr") { const antes = MailApp.getRemainingDailyQuota(); verificarAlertas(); return json({ ok: true, correu: true, emails_enviados_agora: antes - MailApp.getRemainingDailyQuota(), restam_hoje: MailApp.getRemainingDailyQuota() }); }   // o mesmo que o temporizador faz
  if (d.acao === "instalar") instalarAlertas();
  else if (d.acao === "parar") pararAlertas();
  const n = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === "verificarAlertas").length;
  return json({ ok: true, temporizadores: n });
}

// Partilha por email (teste, 7/12/2026): a mesma mensagem que vai para os grupos, em email, com a imagem.
// Só com a chave da equipa e só para UM email que esteja na lista de subscritores (ativo). Nunca para mais ninguém.
// dados: chave, para, assunto, paragrafos (lista de textos), botao_texto, botao_link, imagem (base64 jpg), teste (true = nota de teste no fim).
function enviarPartilhaEmail(d) {
  if (!chavePerdidosOk(d.chave)) return json({ ok: false, erro: "chave" });
  const para = String(d.para || "").trim().toLowerCase();
  const sub = abaAlertas().getDataRange().getValues().slice(1).find(s => String(s[0]).trim().toLowerCase() === para && String(s[2]).trim() === "ativo");
  if (!emailOk(para) || !sub) return json({ ok: false, erro: "nao_subscritor" });
  const esc = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const paragrafos = (d.paragrafos || []).map(String);
  const sair = ALERTAS_SITE + "calendario.html?sair=1&e=" + encodeURIComponent(para) + "&c=" + encodeURIComponent(String(sub[3]));
  const nome = configValor("alertas_nome") || "APAEF";
  const texto = (d.grande ? d.grande + (d.data ? "\n" + d.data : "") : "Olá!") + "\n\n" + paragrafos.join("\n\n") + (d.botao_link ? "\n\n" + (d.botao_texto || "Abrir") + ": " + d.botao_link : "") +
    "\n\n--\nRecebes este email porque pediste alertas no site da APAEF.\nJá não queres? Sai aqui (um clique): " + sair + "\n" + (d.teste ? "(Email de teste: só foi enviado a ti.)\n" : "");
  const lembrete = d.grande ? '<p style="font-size:26px;line-height:1.25;font-weight:bold;margin:0 0 6px">' + esc(d.grande) + "</p>" +
    (d.data ? '<p style="font-size:18px;color:#555;margin:0">' + esc(d.data) + "</p>" : "") : "";
  const html = '<div style="background:#f3ecd9;padding:16px 8px;font-family:Arial,Helvetica,sans-serif">' +
    '<div style="max-width:520px;margin:0 auto;background:#fffaee;border:2px solid #222;border-radius:16px;overflow:hidden">' +
    (d.grande ? "" : '<div style="background:#f4c20d;padding:12px 18px;font-weight:bold;font-size:18px;color:#222;border-bottom:2px solid #222">APAEF · Fão</div>') +
    '<div style="padding:' + (d.grande ? "22px 18px" : "18px") + ';font-size:16px;line-height:1.5;color:#222">' + lembrete +
    (d.imagem ? '<p style="margin:0 0 14px"><img src="cid:partilha" alt="" style="width:100%;max-width:484px;border-radius:12px;display:block"></p>' : "") +
    (d.grande ? "" : "<p>Olá!</p>") + paragrafos.map(p => "<p>" + esc(p) + "</p>").join("") +
    (d.botao_link ? '<p style="margin:20px 0"><a href="' + esc(d.botao_link) + '" style="background:#f4c20d;color:#222;padding:12px 20px;border:2px solid #222;border-radius:12px;text-decoration:none;font-weight:bold;display:inline-block">' + esc(d.botao_texto || "Abrir") + "</a></p>" : "") +
    '</div><div style="padding:12px 18px;border-top:1px solid #e0d6bd;font-size:13px;color:#666">Recebes este email porque pediste alertas no site da APAEF. <a href="' + esc(sair) + '" style="color:#666">Já não quero receber</a>.' +
    (d.teste ? "<br>Email de teste: só foi enviado a ti." : "") + "</div></div></div>";
  const o = { to: para, subject: String(d.assunto || "APAEF"), body: texto, htmlBody: html, name: nome };
  if (d.imagem) o.inlineImages = { partilha: Utilities.newBlob(Utilities.base64Decode(String(d.imagem)), "image/jpeg", "partilha.jpg") };
  const resp = configValor("alertas_responder");
  if (resp) o.replyTo = resp;
  MailApp.sendEmail(o);
  return json({ ok: true, enviado_para: para, restam_hoje: MailApp.getRemainingDailyQuota() });
}

// ---------- Lista de entrada do jantar (entrada.html, 4/12/2026) ----------
// Página interna, só com a chave da equipa (aba "config", jantar_chave). Tudo por POST (a chave não vai no URL).
// Nunca devolve telefones, emails nem notas. "entrou" e "entrou_hora" são colunas novas da aba "jantar" (criam-se sozinhas, no fim).
const JANTAR_ENTRADA_CAMPOS = ["nome", "alunos", "tipo", "grupo", "adultos", "criancas", "bebes", "ajudantes", "carne", "peixe", "pago", "durante"];
function chaveJantarOk(c) {
  const chave = configValor("jantar_chave");
  return chave.length >= 8 && String(c || "").trim() === chave;
}
function colunaJantar(aba, nome) {
  const cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0].map(c => String(c).trim());
  let i = cab.indexOf(nome) + 1;
  if (!i) { i = cab.length + 1; aba.getRange(1, i).setValue(nome); }
  return i;
}
function listaEntradaJantar(d) {
  if (!chaveJantarOk(d.chave)) return json({ ok: false, erro: "chave" });
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("jantar");
  if (!aba || aba.getLastRow() < 2) return json({ ok: true, lista: [] });
  const cEntrou = colunaJantar(aba, "entrou"), cHora = colunaJantar(aba, "entrou_hora");
  const [cab, ...linhas] = aba.getDataRange().getDisplayValues();
  const lista = [];
  linhas.forEach((l, i) => {
    const o = {};
    cab.forEach((c, j) => { o[String(c).trim()] = l[j]; });
    if (!String(o.nome || "").trim()) return;
    const r = { linha: i + 2 };
    JANTAR_ENTRADA_CAMPOS.forEach(c => { r[c] = String(o[c] || "").trim(); });
    r.entrou = String(o.entrou || "").trim().toLowerCase() === "sim";
    r.hora = r.entrou ? String(o.entrou_hora || "").trim() : "";
    lista.push(r);
  });
  return json({ ok: true, lista });
}
// Marca ou desmarca a entrada de uma linha. O nome serve para confirmar que a linha é a certa.
function entrouJantar(d) {
  if (!chaveJantarOk(d.chave)) return json({ ok: false, erro: "chave" });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("jantar");
    const linha = parseInt(d.linha, 10);
    if (!aba || !(linha >= 2) || linha > aba.getLastRow()) return json({ ok: false, erro: "linha" });
    const cNome = colunaJantar(aba, "nome");
    if (String(aba.getRange(linha, cNome).getValue()).trim() !== String(d.nome || "").trim()) return json({ ok: false, erro: "linha" });
    const cEntrou = colunaJantar(aba, "entrou"), cHora = colunaJantar(aba, "entrou_hora");
    const hora = d.entrou ? Utilities.formatDate(new Date(), "Europe/Lisbon", "yyyy-MM-dd HH:mm") : "";
    aba.getRange(linha, cEntrou).setValue(d.entrou ? "sim" : "");
    aba.getRange(linha, cHora).setNumberFormat("@").setValue(hora);
    return json({ ok: true, entrou: !!d.entrou, hora });
  } finally { lock.releaseLock(); }
}
