// "Ajudou e não aparece na lista?": usa o mesmo envio do "Quero oferecer algo" (evento "donativo").
// Cai na folha "apoiantes" SEM visto em "publicar" e a Direção recebe um email: nada aparece no site sozinho.
(function () {
  const form = document.getElementById("form-pedido");
  if (!form) return;
  const ok = document.getElementById("pedido-ok");
  const erro = form.querySelector(".erro-form");
  form.addEventListener("submit", async e => {
    e.preventDefault();
    erro.textContent = "";
    if (!form.checkValidity()) { erro.textContent = "Escreve o nome e o que ofereceu."; form.reportValidity(); return; }
    const f = Object.fromEntries(new FormData(form));
    const msg = (f.mensagem || "").trim();
    const botao = form.querySelector("button[type=submit]");
    botao.disabled = true; botao.textContent = "A enviar…";
    const enviado = await enviar("donativo", {
      nome: f.nome, oferta: f.oferta + (msg ? " | Mensagem: " + msg : ""), contacto: f.contacto,
      quem: "Pedido na lista de apoiantes", mostrar: true,
    });
    botao.disabled = false; botao.textContent = "Enviar";
    if (!enviado) { erro.textContent = "Não foi possível enviar. Tenta outra vez."; return; }
    form.hidden = true; ok.hidden = false; ok.focus();
  });
})();
