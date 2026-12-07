// Alertas por email: o sino 🔔 no Calendário abre uma janela para pedir (ou deixar) os alertas.
// true = o sino aparece a todos os visitantes (aberto a 7/12/2026). Para voltar só à equipa: false (e o sino só aparece com ?alertas=1).
const ALERTAS_PARA_TODOS = true;
// Enquanto for false, o sino só aparece com o parâmetro ?alertas=1 no endereço do calendário (equipa).
const ALERTAS_VISIVEL = ALERTAS_PARA_TODOS || /[?&]alertas=1(&|$)/.test(location.search);

(function () {
  const css = `
  .al-linha { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin: 0 0 8px; }
  .al-linha .intro { margin: 0; }
  .al-sino { display: inline-flex; align-items: center; gap: 8px; background: var(--cartao); color: var(--tinta); font-weight: 800; font-size: 16px; line-height: 1; font-family: inherit;
    padding: 10px 16px; border: 2px solid var(--tinta); border-radius: 999px; cursor: pointer; box-shadow: 3px 3px 0 var(--tinta); }
  .al-sino:hover { transform: translate(1px, 1px); box-shadow: 2px 2px 0 var(--tinta); }
  .al-sino:focus-visible, .al-dlg button:focus-visible, .al-dlg input:focus-visible { outline: 3px solid var(--sol-escuro); outline-offset: 2px; }
  .al-dlg { box-sizing: border-box; width: min(440px, calc(100vw - 32px)); max-height: calc(100dvh - 32px); overflow: auto; padding: 0; margin: auto;
    background: var(--cartao); color: var(--tinta); border: 3px solid var(--tinta); border-radius: var(--raio); box-shadow: 5px 5px 0 var(--tinta); }
  .al-dlg::backdrop { background: rgba(31, 26, 20, .55); }
  .al-corpo { position: relative; box-sizing: border-box; padding: 24px; display: grid; gap: 18px; }
  .al-x { position: absolute; top: 12px; right: 12px; width: 40px; height: 40px; display: flex; align-items: center; justify-content: center; padding: 0;
    background: #fff; color: var(--tinta); border: 2px solid var(--tinta); border-radius: 50%; font-weight: 800; font-size: 18px; line-height: 1; font-family: inherit; cursor: pointer; }
  .al-corpo h2 { margin: 0; padding-right: 52px; font-size: 24px; line-height: 1.2; }
  .al-corpo p { margin: 0; line-height: 1.45; }
  .al-corpo form { display: grid; gap: 18px; margin: 0; }
  .al-corpo label.al-campo { display: grid; gap: 6px; font-weight: 800; }
  .al-corpo input[type=email] { box-sizing: border-box; width: 100%; padding: 12px 14px; font-weight: 600; font-size: 16px; line-height: 1.2; font-family: inherit; color: var(--tinta);
    background: #fff; border: 2px solid var(--tinta); border-radius: 12px; }
  .al-corpo label.al-check { display: flex; align-items: flex-start; gap: 12px; font-weight: 600; font-size: 15px; line-height: 1.45; cursor: pointer; }
  .al-corpo label.al-check input { flex: none; width: 22px; height: 22px; margin: 1px 0 0; accent-color: var(--tinta); }
  .al-erro { color: #b4432a; font-weight: 800; min-height: 0; }
  .al-erro:empty { display: none; }
  .al-corpo .botao { width: 100%; box-sizing: border-box; font-family: inherit; }
  .al-link { justify-self: center; background: none; border: 0; padding: 6px 4px; font-weight: 700; font-size: 15px; line-height: 1.3; font-family: inherit; color: var(--tinta); text-decoration: underline; cursor: pointer; }
  `;
  const estilo = document.createElement("style");
  estilo.textContent = css;
  document.head.appendChild(estilo);

  const post = d => fetch(ENDPOINT, { method: "POST", body: JSON.stringify(d), signal: AbortSignal.timeout(30000) }).then(r => r.json());
  const emailOk = e => /^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i.test(e);
  const esc = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  let dlg = null, corpo = null;
  function janela() {
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.className = "al-dlg";
    dlg.setAttribute("aria-labelledby", "al-titulo");
    dlg.innerHTML = '<div class="al-corpo"><button class="al-x" type="button" aria-label="Fechar">✕</button><div id="al-vista" style="display:grid;gap:18px"></div></div>';
    corpo = dlg.querySelector("#al-vista");
    dlg.querySelector(".al-x").addEventListener("click", () => dlg.close());
    dlg.addEventListener("click", ev => { if (ev.target === dlg) dlg.close(); });   // toque fora da janela
    document.body.appendChild(dlg);
    return dlg;
  }
  function abrir(vista) {
    janela();
    desenhar(vista || "pedir");
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", ""); }
  }

  function desenhar(vista) {
    if (vista === "pedir") {
      corpo.innerHTML = `
        <h2 id="al-titulo">🔔 Alertas por email</h2>
        <p>Recebe um email quando houver um papel novo ou uma atividade nova.</p>
        <form novalidate>
          <label class="al-campo">O teu email
            <input name="email" type="email" maxlength="120" autocomplete="email" inputmode="email" required>
          </label>
          <input name="site_web" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px">
          <label class="al-check"><input type="checkbox" name="rgpd">
            <span>Pode usar o meu email só para isto. Posso sair quando quiser.</span></label>
          <p class="al-erro" role="alert"></p>
          <button class="botao" type="submit">Quero receber alertas</button>
        </form>
        <button class="al-link" type="button" data-vista="sair">Já não quero receber alertas</button>`;
      const f = corpo.querySelector("form"), erro = f.querySelector(".al-erro"), b = f.querySelector("button");
      f.addEventListener("submit", async ev => {
        ev.preventDefault(); erro.textContent = "";
        const email = f.email.value.trim();
        if (!emailOk(email)) { erro.textContent = "Escreve um email certo, por favor."; return; }
        if (!f.rgpd.checked) { erro.textContent = "Marca a caixa para dizeres que queres receber alertas."; return; }
        b.disabled = true; b.textContent = "A enviar…";
        try {
          const r = await post({ evento: "alerta_inscrever", email, rgpd: true, site_web: f.site_web.value });
          if (!r.ok) throw new Error(r.erro || "erro");
          desenhar(r.ja ? "ja" : "confirmar-email");
        } catch (e) {
          erro.textContent = e.message === "limite" ? "Hoje já enviámos muitos emails. Tenta outra vez amanhã, por favor." : "Não foi possível agora. Tenta outra vez daqui a pouco.";
          b.disabled = false; b.textContent = "Quero receber alertas";
        }
      });
    } else if (vista === "confirmar-email") {
      corpo.innerHTML = `<h2 id="al-titulo">Quase pronto!</h2><p>Enviámos-te um email. Abre-o e carrega em “Sim, quero os alertas” para confirmares. Só depois começas a receber alertas.</p><p>Não chegou? Vê o spam.</p>
        <button class="botao" type="button" data-fechar>Fechar</button>`;
    } else if (vista === "ja") {
      corpo.innerHTML = `<h2 id="al-titulo">Já estás na lista</h2><p>Este email já recebe os alertas.</p><button class="botao" type="button" data-fechar>Fechar</button>`;
    } else if (vista === "confirmado") {
      corpo.innerHTML = `<h2 id="al-titulo">Confirmado!</h2><p>Vais receber um email quando houver um papel novo ou uma atividade nova. Em cada email há um link para sair.</p><button class="botao" type="button" data-fechar>Fechar</button>`;
    } else if (vista === "pronto") {
      corpo.innerHTML = `<h2 id="al-titulo">Pronto!</h2><p>Obrigado! Vais receber um email quando houver novidades.</p>
        <button class="botao" type="button" data-fechar>Fechar</button>`;
    } else if (vista === "sair") {
      corpo.innerHTML = `
        <h2 id="al-titulo">Deixar de receber alertas</h2>
        <p>Escreve o email onde recebes os alertas. Vamos apagá-lo.</p>
        <form novalidate>
          <label class="al-campo">O teu email
            <input name="email" type="email" maxlength="120" autocomplete="email" inputmode="email" required>
          </label>
          <p class="al-erro" role="alert"></p>
          <button class="botao" type="submit">Apagar o meu email</button>
        </form>
        <button class="al-link" type="button" data-vista="pedir">Voltar</button>`;
      const f = corpo.querySelector("form"), erro = f.querySelector(".al-erro"), b = f.querySelector("button");
      f.addEventListener("submit", async ev => {
        ev.preventDefault(); erro.textContent = "";
        const email = f.email.value.trim();
        if (!emailOk(email)) { erro.textContent = "Escreve um email certo, por favor."; return; }
        b.disabled = true; b.textContent = "A apagar…";
        try {
          const r = await post({ evento: "alerta_sair_email", email });
          if (!r.ok) throw new Error(r.erro || "erro");
          desenhar("saiu");
        } catch (e) {
          erro.textContent = "Não foi possível agora. Tenta outra vez daqui a pouco.";
          b.disabled = false; b.textContent = "Apagar o meu email";
        }
      });
    } else if (vista === "saiu") {
      corpo.innerHTML = `<h2 id="al-titulo">Feito</h2><p>Já não recebes alertas.</p><button class="botao" type="button" data-fechar>Fechar</button>`;
    } else if (vista === "a-sair") {
      corpo.innerHTML = `<h2 id="al-titulo">A tratar do teu pedido…</h2>`;
    } else if (vista === "link-mau") {
      corpo.innerHTML = `<h2 id="al-titulo">Este link não funciona</h2><p>Podes pedir aqui para apagarmos o teu email.</p>
        <button class="botao" type="button" data-vista="sair">Deixar de receber alertas</button>`;
    }
  }

  document.addEventListener("click", ev => {
    const sino = ev.target.closest("[data-alertas-abrir]");
    if (sino) { abrir("pedir"); return; }
    if (!dlg || !dlg.contains(ev.target)) return;
    const v = ev.target.closest("[data-vista]");
    if (v) { desenhar(v.dataset.vista); return; }
    if (ev.target.closest("[data-fechar]")) dlg.close();
  });

  // O link "Já não quero" de cada email: calendario.html?sair=1&e=…&c=… (funciona para toda a gente, mesmo sem o sino).
  const q = new URLSearchParams(location.search);
  if (q.get("confirmar") === "1") {
    const confirmar = () => {
      abrir("a-sair");
      post({ evento: "alerta_confirmar", email: q.get("e") || "", codigo: q.get("c") || "" })
        .then(r => { if (r.ok) desenhar("confirmado"); else { corpo.innerHTML = '<h2 id="al-titulo">Este link não funciona</h2><p>Pede os alertas outra vez no sino do calendário.</p>'; } })
        .catch(() => { corpo.innerHTML = '<h2 id="al-titulo">Não foi possível agora</h2><p>Tenta outra vez daqui a pouco.</p>'; });
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", confirmar); else confirmar();
  }
  if (q.get("sair") === "1") {
    const correr = () => {
      abrir("a-sair");
      post({ evento: "alerta_sair", email: q.get("e") || "", codigo: q.get("c") || "" })
        .then(r => desenhar(r.ok ? "saiu" : "link-mau"))
        .catch(() => { corpo.innerHTML = '<h2 id="al-titulo">Não foi possível agora</h2><p>Tenta outra vez daqui a pouco.</p>'; });
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", correr); else correr();
  }
})();
