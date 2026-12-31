// Tela Configurações: uma tecla para cada comando do chat.
(function () {
  const estado = { lista: [], msg: '', capturando: '' };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function textoTecla(tecla) {
    return String(tecla || '').replace(/CommandOrControl/g, 'Ctrl');
  }

  function montar() {
    const vista = $('vistaConfig');
    if (!vista || vista.dataset.pronto) return;
    vista.dataset.pronto = '1';
    vista.innerHTML =
      '<div class="config-corpo">' +
        '<p class="craft-passo">Uma tecla, um comando.</p>' +
        '<p>A tecla só vale com o Path of Exile 2 na frente. Nos outros programas ela continua normal.</p>' +
        '<p class="craft-nota">@last é quem te mandou a última mensagem. O jogo coloca o nome. Exemplo: /invite @last ou @last já vou!</p>' +
        '<div id="comandoLista"></div>' +
        '<p class="craft-nota" id="comandoMsg" aria-live="polite"></p>' +
        '<form id="comandoNovo" class="comando-novo">' +
          '<input id="comandoTexto" maxlength="200" autocomplete="off" spellcheck="false" placeholder="Novo comando: /played">' +
          '<button type="submit">Adicionar</button>' +
        '</form>' +
      '</div>';
    $('comandoLista').addEventListener('click', onLista);
    $('comandoLista').addEventListener('keydown', onTecla);
    $('comandoNovo').addEventListener('submit', onNovo);
  }

  function desenhar() {
    const box = $('comandoLista');
    if (!box) return;
    box.innerHTML = estado.lista.map(c => {
      const nome = c.nome || c.texto;
      const acao = c.pronto ? (c.tecla ? 'Tirar a tecla' : '') : 'Remover';
      const tecla = estado.capturando === c.id ? 'Aperte a tecla' : (textoTecla(c.tecla) || '');
      return '<div class="comando-linha">' +
        '<span><b>' + esc(nome) + '</b><small>' + esc(c.texto) + '</small></span>' +
        '<button type="button" class="comando-tecla" data-cmd="' + esc(c.id) + '">' + esc(tecla || 'sem tecla') + '</button>' +
        (acao ? '<button type="button" class="comando-tirar" data-tirar="' + esc(c.id) + '" title="' + esc(acao) + '">' + (c.pronto ? 'Tirar' : 'Remover') + '</button>' : '<i></i>') +
        '</div>';
    }).join('');
    $('comandoMsg').textContent = estado.msg;
  }

  function amostra() {
    const motor = window.WorkbenchComandos;
    return motor ? motor.normalizar([]) : [];
  }

  async function carregar() {
    montar();
    if (!window.app || !window.app.listarComandos) {
      estado.lista = amostra();
      estado.msg = 'Prévia dos comandos. No app, a tecla vale com o jogo na frente.';
      desenhar();
      return;
    }
    const r = await window.app.listarComandos();
    estado.lista = (r && r.lista) || [];
    desenhar();
  }

  async function onLista(ev) {
    const tirar = ev.target.closest('button[data-tirar]');
    if (tirar) {
      if (!window.app || !window.app.tirarComando) {
        const id = tirar.dataset.tirar;
        const i = estado.lista.findIndex(c => c.id === id);
        if (i >= 0 && estado.lista[i].pronto) estado.lista[i].tecla = '';
        else if (i >= 0) estado.lista.splice(i, 1);
        estado.msg = '';
        desenhar();
        return;
      }
      const r = await window.app.tirarComando(tirar.dataset.tirar);
      estado.lista = (r && r.lista) || estado.lista;
      estado.msg = (r && r.ok) ? '' : ((r && r.error) || 'Não consegui alterar esse comando.');
      desenhar();
      return;
    }
    const tecla = ev.target.closest('button[data-cmd]');
    if (!tecla) return;
    estado.capturando = tecla.dataset.cmd;
    estado.msg = 'Aperte a tecla. Esc cancela. Use F1 a F24, ou Ctrl, Alt ou Shift junto com outra tecla.';
    if (window.app && window.app.pausarAtalhos) await window.app.pausarAtalhos();
    desenhar();
    const botao = $('comandoLista').querySelector('[data-cmd="' + estado.capturando + '"]');
    if (botao) botao.focus();
  }

  async function encerrarCaptura() {
    estado.capturando = '';
    if (window.app && window.app.retomarAtalhos) await window.app.retomarAtalhos();
  }

  async function onTecla(ev) {
    if (!estado.capturando) return;
    if (ev.key === 'Tab') return;
    ev.preventDefault();
    if (ev.key === 'Escape') {
      await encerrarCaptura();
      estado.msg = '';
      desenhar();
      return;
    }
    if (ev.key === 'Control' || ev.key === 'Alt' || ev.key === 'Shift' || ev.key === 'Meta') return;
    const partes = [];
    if (ev.ctrlKey || ev.metaKey) partes.push('CommandOrControl');
    if (ev.altKey) partes.push('Alt');
    if (ev.shiftKey) partes.push('Shift');
    let tecla = '';
    if (/^F([1-9]|1[0-9]|2[0-4])$/.test(ev.key)) tecla = ev.key;
    else if (ev.code === 'Space') tecla = 'Space';
    else if (ev.code && /^Key[A-Z]$/.test(ev.code)) tecla = ev.code.slice(3);
    else if (ev.code && /^Digit[0-9]$/.test(ev.code)) tecla = ev.code.slice(5);
    const motor = window.WorkbenchComandos;
    const acelerador = partes.length ? partes.join('+') + '+' + tecla : tecla;
    if (!tecla || !motor || !motor.teclaOk(acelerador)) {
      estado.msg = 'Use F1 a F24, ou Ctrl, Alt ou Shift junto com uma letra, número ou F1 a F24.';
      desenhar();
      const deNovo = $('comandoLista').querySelector('[data-cmd="' + estado.capturando + '"]');
      if (deNovo) deNovo.focus();
      return;
    }
    const id = estado.capturando;
    await encerrarCaptura();
    if (!window.app || !window.app.definirTeclaComando) {
      const item = estado.lista.find(c => c.id === id);
      if (item) item.tecla = acelerador;
      estado.msg = 'Tecla salva na prévia.';
      desenhar();
      return;
    }
    const r = await window.app.definirTeclaComando(id, acelerador);
    estado.lista = (r && r.lista) || estado.lista;
    estado.msg = (r && r.ok) ? 'Tecla salva.' : ((r && r.error) || 'Não consegui salvar essa tecla.');
    desenhar();
  }

  async function onNovo(ev) {
    ev.preventDefault();
    const texto = $('comandoTexto').value;
    if (!window.app || !window.app.adicionarComando) {
      const motor = window.WorkbenchComandos;
      const limpo = motor ? motor.limparTexto(texto) : '';
      if (!limpo) estado.msg = 'Escreva o comando.';
      else if (!motor.plano(limpo)) estado.msg = 'Use @last só no começo ou no fim do comando.';
      else if (estado.lista.filter(c => !c.pronto).length >= motor.MAX) estado.msg = 'A lista já tem 40 comandos. Remova algum antes.';
      else {
        estado.lista.push({ id: 'c' + Date.now().toString(36), texto: limpo, nome: '', pronto: false, tecla: '' });
        estado.msg = 'Adicionado. Clique em “sem tecla” e aperte a tecla.';
        $('comandoTexto').value = '';
      }
      desenhar();
      return;
    }
    const r = await window.app.adicionarComando(texto);
    estado.lista = (r && r.lista) || estado.lista;
    estado.msg = (r && r.ok) ? 'Adicionado. Clique em “sem tecla” e aperte a tecla.' : ((r && r.error) || 'Não consegui adicionar.');
    if (r && r.ok) $('comandoTexto').value = '';
    desenhar();
  }

  document.querySelectorAll('button[data-vista="config"]').forEach(btn => btn.addEventListener('click', () => carregar()));
  window.abrirConfig = carregar;
})();
