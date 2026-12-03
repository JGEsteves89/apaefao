// Documentos: a próxima convocatória em destaque (dia, hora e local em texto) e o arquivo por tipo.
// Dados na Google Sheet, folha documentos.json. "rascunho": true esconde um documento.

const TIPOS = {
  papeis: "Papéis para imprimir",
  convocatoria: "Convocatórias",
  plano: "Planos de atividades",
  contas: "Contas",
  ata: "Atas",
  estatutos: "Estatutos",
  agrupamento: "Documentos do Agrupamento",
  outro: "Outros",
};

function hojeMeiaNoite() {
  const d = new Date(); d.setHours(0, 0, 0, 0); return d;
}

function dataDe(iso) {
  return new Date(iso + "T00:00:00");
}

function dataLonga(iso) {
  const t = dataDe(iso).toLocaleDateString("pt-PT", { weekday: "long", day: "numeric", month: "long" });
  return t[0].toUpperCase() + t.slice(1);
}

function dataCurta(iso) {
  return iso ? dataDe(iso).toLocaleDateString("pt-PT", { day: "numeric", month: "long", year: "numeric" }) : "";
}

// Ficheiro .ics para o calendário do telemóvel (hora local de Portugal).
function ficheiroICS(d) {
  const [h, m] = d.hora.split(":").map(Number);
  const dia = d.data.replace(/-/g, "");
  const hhmm = min => String(Math.floor(min / 60)).padStart(2, "0") + String(min % 60).padStart(2, "0") + "00";
  const esc = t => String(t).replace(/[\\;,]/g, c => "\\" + c);
  const dobrar = linha => linha.match(/.{1,60}/g).join("\r\n ");
  const agora = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const descricao = "Ordem de trabalhos: " + (d.ordem || []).map((o, i) => (i + 1) + ") " + o).join(" ") +
    " Mais em https://apaefao.pt/documentos.html";
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//APAEF//apaefao.pt//PT", "BEGIN:VEVENT",
    "UID:" + d.id + "@apaefao.pt", "DTSTAMP:" + agora,
    "DTSTART:" + dia + "T" + hhmm(h * 60 + m), "DTEND:" + dia + "T" + hhmm(h * 60 + m + (d.duracao || 90)),
    dobrar("SUMMARY:" + esc("APAEF: " + d.titulo)), dobrar("LOCATION:" + esc(d.local)),
    dobrar("DESCRIPTION:" + esc(descricao)), "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
}

function mostrarDestaque(el, d) {
  const dias = Math.round((dataDe(d.data) - hojeMeiaNoite()) / 864e5);
  const faltam = dias === 0 ? "É hoje! 🎉" : dias === 1 ? "É amanhã!" : "Faltam <b>" + dias + "</b> dias";
  const mes = dataDe(d.data).toLocaleDateString("pt-PT", { month: "short" }).replace(".", "").toUpperCase();
  const wa = "*" + d.titulo + " da APAEF*\n" + dataLonga(d.data) + ", às " + d.hora + "\n" + d.local +
    "\n\nTudo aqui: https://apaefao.pt/documentos.html";

  el.innerHTML = `
    <article class="convoca anima">
      <span class="selo">📣 Convocatória</span>
      <h2>${escapar(d.titulo)}</h2>
      <div class="convoca-topo">
        <div class="calendario" aria-hidden="true">
          <div class="cal-folha"><span class="cal-mes">${escapar(mes)}</span><span class="cal-dia">${dataDe(d.data).getDate()}</span></div>
        </div>
        <dl class="convoca-dados">
          <div><dt>Dia</dt><dd>${escapar(dataLonga(d.data))}</dd></div>
          <div><dt>Hora</dt><dd>${escapar(d.hora)}</dd></div>
          <div><dt>Local</dt><dd>${escapar(d.local)}</dd></div>
        </dl>
      </div>
      <p class="faltam">${faltam}</p>
      ${d.ordem ? `<h3>Ordem de trabalhos</h3><ol>${d.ordem.map(o => `<li>${escapar(o)}</li>`).join("")}</ol>` : ""}
      ${d.nota ? `<p class="pequeno">${escapar(d.nota)}</p>` : ""}
      <div class="botoes">
        <button class="botao" type="button" id="ics">📅 Adicionar ao calendário</button>
        <a class="botao botao-wa" href="https://wa.me/?text=${encodeURIComponent(wa)}" target="_blank" rel="noopener">Partilhar no WhatsApp</a>
        ${d.ficheiro ? `<a class="link-forte" href="${escapar(d.ficheiro)}" target="_blank" rel="noopener">Ver a convocatória original</a>` : ""}
      </div>
    </article>`;

  el.querySelector("#ics").addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([ficheiroICS(d)], { type: "text/calendar" }));
    const a = document.createElement("a");
    a.href = url; a.download = d.id + ".ics";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}

function cartaoDoc(d) {
  const tag = d.ficheiro ? "a" : "div";
  const link = d.ficheiro ? ` href="${escapar(d.ficheiro)}" target="_blank" rel="noopener"` : "";
  const quando = dataCurta(d.data);
  return `
    <${tag} class="doc${d.ficheiro ? "" : " sem-ficheiro"}"${link}>
      <span class="doc-pasta" aria-hidden="true"><span class="folha"></span></span>
      <span class="doc-texto">
        <b>${escapar(d.titulo)}</b>
        <small>${quando ? escapar(quando) + " · " : ""}${escapar(d.resumo || "")}</small>
      </span>
      ${d.ficheiro ? '<span class="doc-acao">Abrir ›</span>' : '<span class="etiqueta confirmar">em breve</span>'}
    </${tag}>`;
}

// Alertas por email (teste da equipa). O formulário só aparece com documentos.html?alertas=1.
// O link "já não quero" dos emails (?sair=1&e=…&c=…) funciona sempre.
(function () {
  const caixa = document.getElementById("alertas");
  if (!caixa) return;
  const q = new URLSearchParams(location.search);
  const post = dados => fetch(ENDPOINT, { method: "POST", body: JSON.stringify(dados), signal: AbortSignal.timeout(30000) }).then(r => r.json());
  const cartao = html => { caixa.innerHTML = `<section class="convoca anima visivel">${html}</section>`; };

  if (q.get("sair") === "1") {
    cartao("<h2>A tratar do teu pedido…</h2>");
    post({ evento: "alerta_sair", email: q.get("e") || "", codigo: q.get("c") || "" }).then(r => {
      cartao(r.ok ? "<h2>Feito</h2><p>Já não vais receber alertas da APAEF por email. O teu email foi apagado.</p>"
                  : "<h2>Este link não funciona</h2><p>Se ainda recebes emails da APAEF e não queres, responde a um deles e apagamos o teu email.</p>");
    }).catch(() => cartao("<h2>Não foi possível agora</h2><p>Tenta outra vez daqui a pouco.</p>"));
    return;
  }
  if (q.get("alertas") !== "1") return;

  caixa.innerHTML = `<section class="convoca">
    <h2>Quero receber alertas</h2>
    <form id="form-alertas" class="formulario" novalidate>
      <label>O teu email
        <input name="email" type="email" maxlength="120" autocomplete="email" inputmode="email" required>
      </label>
      <input name="site_web" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px">
      <label class="check"><input type="checkbox" name="rgpd" required>
        <span>Quero receber um email curto sempre que a APAEF puser um papel novo no site. A APAEF usa o meu email só para isto e apaga-o quando eu pedir. Em cada email há um link para sair.</span></label>
      <p class="erro-form" role="alert"></p>
      <button class="botao botao-grande" type="submit">Quero receber alertas</button>
    </form></section>`;
  const f = document.getElementById("form-alertas"), erro = f.querySelector(".erro-form"), botao = f.querySelector("button");
  f.addEventListener("submit", async ev => {
    ev.preventDefault(); erro.textContent = "";
    const email = f.email.value.trim();
    if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i.test(email)) { erro.textContent = "Escreve um email certo, por favor."; return; }
    if (!f.rgpd.checked) { erro.textContent = "Marca a caixa para dizeres que queres receber alertas."; return; }
    botao.disabled = true; botao.textContent = "A enviar…";
    try {
      const r = await post({ evento: "alerta_inscrever", email, rgpd: true, site_web: f.site_web.value });
      if (!r.ok) throw new Error(r.erro || "erro");
      cartao("<h2>Pronto!</h2><p>" + (r.ja ? "Este email já estava na lista." : "Vais receber um email quando houver um papel novo.") + " Podes sair a qualquer momento por um link no email.</p>");
    } catch (e) {
      erro.textContent = "Não foi possível agora. Tenta outra vez daqui a pouco.";
      botao.disabled = false; botao.textContent = "Quero receber alertas";
    }
  });
})();

(async function () {
  const destaque = document.getElementById("destaque");
  const arquivo = document.getElementById("arquivo");
  const lista = await carregarDados("documentos", arquivo);
  if (!lista) return;
  desenhar(lista);
  aoMudar("documentos", d => { if (Array.isArray(d.documentos)) semAnimar(document.querySelector("main") || document.body, () => desenhar(d.documentos)); });

  function desenhar(lista) {
  const visiveis = lista.filter(d => !d.rascunho);

  const hoje = hojeMeiaNoite();
  const proxima = visiveis
    .filter(d => d.tipo === "convocatoria" && d.destaque && d.data && dataDe(d.data) >= hoje)
    .sort((a, b) => a.data < b.data ? -1 : 1)[0];
  destaque.innerHTML = "";
  if (proxima) mostrarDestaque(destaque, proxima);

  arquivo.innerHTML = Object.keys(TIPOS).map(tipo => {
    const docs = visiveis.filter(d => (TIPOS[d.tipo] ? d.tipo : "outro") === tipo)
      .sort((a, b) => (a.data || "") < (b.data || "") ? 1 : -1);
    if (!docs.length) return "";
    return `<section class="tipo-docs anima"><h2>${TIPOS[tipo]}</h2>${docs.map(cartaoDoc).join("")}</section>`;
  }).join("");

  aoAparecer();
  }
})();
