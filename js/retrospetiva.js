// Retrospetiva do jantar de Natal (retrospetiva.html): respostas anónimas para a folha "retrospetiva".
(function () {
  const form = document.getElementById("form-retro");
  const ok = document.getElementById("retro-ok");
  const erro = form.querySelector(".erro-form");
  form.addEventListener("submit", async e => {
    e.preventDefault();
    erro.textContent = "";
    const dados = Object.fromEntries(new FormData(form));
    if (!Object.values(dados).some(v => String(v).trim())) {
      erro.textContent = "Escreve pelo menos uma resposta.";
      return;
    }
    const botao = form.querySelector("button[type=submit]");
    botao.disabled = true;
    const enviado = await enviar("retrospetiva", dados);
    botao.disabled = false;
    if (!enviado) { erro.textContent = "Não conseguimos enviar. Tenta outra vez."; return; }
    form.hidden = true;
    ok.hidden = false;
    ok.focus();
  });
})();
