// Aba Economia: sinais de leitura e tabelas do poe.ninja.
(function () {
  const CATS = [
    ['Leitura', [
      ['Sinais', 'Sinais']
    ]],
    ['Geral', [
      ['Currency', 'Moedas'], ['Fragments', 'Fragmentos'], ['Abyss', 'Ossos abissais'],
      ['UncutGems', 'Gemas brutas'], ['LineageSupportGems', 'Gemas de linhagem'], ['Essences', 'Essências'],
      ['SoulCores', 'Núcleos de alma'], ['Idols', 'Ídolos'], ['Runes', 'Runas'], ['Ritual', 'Presságios'],
      ['Expedition', 'Expedição'], ['Delirium', 'Emoções líquidas'], ['Breach', 'Catalisadores'], ['Verisium', 'Verisium']
    ]],
    ['Equipamento', [
      ['UniqueWeapons', 'Armas únicas'], ['UniqueArmours', 'Armaduras únicas'], ['UniqueAccessories', 'Acessórios únicos'],
      ['UniqueFlasks', 'Frascos únicos'], ['UniqueCharms', 'Patuás únicos'], ['UniqueJewels', 'Joias únicas'],
      ['UniqueTablets', 'Tábuas únicas'], ['UniqueSanctumRelics', 'Relíquias únicas']
    ]]
  ];
  const FAIXAS = [
    ['queda', 'Queda com liquidez'],
    ['alta', 'Alta com liquidez'],
    ['fraco', 'Preço pouco confiável']
  ];
  const estado = {
    tipo: 'Sinais', dados: null, busca: null, sinais: null, erro: '', carregando: false, pedido: 0,
    q: '', mostrar: 'auto', liga: '', ligas: [], carga: '',
    ordem: { chave: 'valor', dir: -1 },
    faixa: 'queda', grupo: 'tudo', piso: 0.1,
    escolhido: '', historico: null, historicoPedido: 0, icones: {}, iconesPedidos: {}
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function plano(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }
  function iconeSeguro(url) {
    const s = String(url || '');
    if (estado.icones[s]) return estado.icones[s];
    if (/^data:image\/(?:webp|png|jpeg|gif);base64,[A-Za-z0-9+/=]+$/.test(s)) return s;
    return /^https:\/\/(?:assets\.poe\.ninja|web\.poecdn\.com)\//.test(s) ? s : '';
  }
  function numero(n, casas) {
    return Number(n).toLocaleString('pt-BR', { maximumFractionDigits: casas, minimumFractionDigits: 0 });
  }
  function textoValor(linha, rates) {
    const d = Number(linha.valor) || 0;
    if (!(d > 0)) return 'sem preço';
    if (estado.mostrar === 'divine' || !rates || !rates.exalted) return numero(d, d >= 10 ? 1 : 2) + ' Divine';
    if (estado.mostrar === 'exalted') return numero(d * rates.exalted, 1) + ' Exalted';
    if (estado.mostrar === 'chaos' && rates.chaos) return numero(d * rates.chaos, 1) + ' Chaos';
    if (linha.id === 'divine') return numero(rates.exalted, 0) + ' Exalted';
    if (d >= 1) return numero(d, d >= 10 ? 1 : 2) + ' Divine';
    const ex = d * rates.exalted;
    if (ex >= 1) return numero(ex, 1) + ' Exalted';
    if (rates.chaos) return numero(d * rates.chaos, 1) + ' Chaos';
    return numero(d, 3) + ' Divine';
  }
  function spark(s, largo) {
    const dados = (s && s.data) || [];
    const pts = dados.map((v, i) => (v == null ? null : [i, Number(v)])).filter(Boolean);
    if (pts.length < 2) return '';
    const ys = pts.map(p => p[1]);
    const min = Math.min.apply(null, ys);
    const max = Math.max.apply(null, ys);
    const span = max - min || 1;
    const w = largo ? 280 : 72, h = largo ? 92 : 22;
    const d = pts.map((p, i) => {
      const x = (p[0] / Math.max(1, dados.length - 1)) * w;
      const y = h - ((p[1] - min) / span) * (h - 2) - 1;
      return (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    }).join(' ');
    const sobe = (s.change || 0) >= 0;
    return '<svg class="' + (largo ? 'sinal-grafico' : 'eco-spark') + '" viewBox="0 0 ' + w + ' ' + h + '"' + (largo ? ' preserveAspectRatio="none"' : '') + ' aria-hidden="true"><path d="' + d + '" fill="none" stroke="' + (sobe ? '#8fd9a8' : '#ff8f86') + '" stroke-width="' + (largo ? '2.2' : '1.6') + '"/></svg>';
  }
  function sparkValores(pontos, sobe) {
    const pts = (pontos || []).map((p, i) => [i, Number(p.valor)]).filter(p => p[1] > 0);
    if (pts.length < 2) return '';
    const ys = pts.map(p => p[1]);
    const min = Math.min.apply(null, ys);
    const max = Math.max.apply(null, ys);
    const span = max - min || 1;
    const w = 280, h = 92;
    const d = pts.map((p, i) => {
      const x = (p[0] / Math.max(1, pts.length - 1)) * w;
      const y = h - ((p[1] - min) / span) * (h - 2) - 1;
      return (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    }).join(' ');
    return '<svg class="sinal-grafico" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true"><path d="' + d + '" fill="none" stroke="' + (sobe ? '#8fd9a8' : '#ff8f86') + '" stroke-width="2.2"/></svg>';
  }
  function mudanca(s) {
    if (!s || s.change == null) return '';
    const n = Number(s.change) || 0;
    const txt = (n > 0 ? '+' : '') + numero(n, 1) + '%';
    return '<span class="' + (n >= 0 ? 'eco-sobe' : 'eco-desce') + '">' + txt + '</span>';
  }
  function chaveItem(item) {
    return item.tipo + '|' + item.id;
  }

  function montar() {
    const vista = $('vistaEconomia');
    if (!vista || vista.dataset.pronto) return;
    vista.dataset.pronto = '1';
    vista.innerHTML =
      '<div class="eco">' +
        '<nav class="eco-nav" id="ecoNav" aria-label="Categorias da economia"></nav>' +
        '<div class="eco-lado">' +
          '<div class="eco-cabeca">' +
            '<h2 id="ecoTitulo">Sinais</h2>' +
            '<p id="ecoFonte"></p>' +
          '</div>' +
          '<div class="eco-barra" id="ecoBarra">' +
            '<input id="ecoBusca" type="search" placeholder="Buscar em todas as classes (EN ou PT)" autocomplete="off" aria-label="Buscar em todas as classes">' +
            '<label>Mostrar<select id="ecoMoeda"><option value="auto">Automático</option><option value="divine">Divine</option><option value="exalted">Exalted</option><option value="chaos">Chaos</option></select></label>' +
            '<label>Liga<select id="ecoLiga"></select></label>' +
            '<button type="button" class="mini" id="ecoNinja">poe.ninja</button>' +
            '<button type="button" class="mini" id="ecoAtualizar" title="Atualizar">Atualizar</button>' +
          '</div>' +
          '<div class="eco-barra oculto" id="ecoBarraSinais">' +
            '<label>Valor mínimo<select id="sinalPiso"><option value="0">Qualquer valor</option><option value="0.1" selected>0,1 Divine</option><option value="0.5">0,5 Divine</option><option value="1">1 Divine</option></select></label>' +
            '<label>Itens<select id="sinalGrupo"><option value="tudo">Tudo</option><option value="troca">Troca</option><option value="unicos">Únicos</option></select></label>' +
          '</div>' +
          '<p class="eco-nota" id="ecoNota"></p>' +
          '<div class="eco-lista" id="ecoLista"></div>' +
          '<div class="sinais oculto" id="ecoSinais"></div>' +
        '</div>' +
      '</div>';
    $('ecoNav').innerHTML = CATS.map(([grupo, lista]) =>
      '<h2>' + esc(grupo) + '</h2>' + lista.map(([id, nome]) =>
        '<button type="button" data-eco="' + id + '">' + esc(nome) + '</button>'
      ).join('')
    ).join('');
    $('ecoNav').addEventListener('click', ev => {
      const b = ev.target.closest('button[data-eco]');
      if (!b) return;
      estado.tipo = b.dataset.eco;
      estado.q = '';
      if ($('ecoBusca')) $('ecoBusca').value = '';
      carregar(false);
    });
    $('ecoBusca').addEventListener('input', () => {
      const tinhaBusca = modoBusca();
      estado.q = $('ecoBusca').value;
      if (modoBusca()) {
        if (estado.busca) {
          desenharNav();
          desenharLista();
          if ($('ecoNota')) $('ecoNota').textContent = 'Digite o nome em português ou em inglês. A busca olha todas as classes.';
        } else if (!(estado.carregando && estado.carga === 'busca')) {
          carregar(false);
        } else {
          desenharNav();
          desenharLista();
        }
      } else if (tinhaBusca) {
        carregar(false);
      }
    });
    $('ecoMoeda').addEventListener('change', () => {
      estado.mostrar = $('ecoMoeda').value;
      if (modoBusca() || !modoSinais()) desenharLista();
      else desenharSinais();
    });
    $('ecoLiga').addEventListener('change', () => {
      estado.liga = $('ecoLiga').value;
      estado.busca = null;
      estado.dados = null;
      estado.sinais = null;
      carregar(false);
    });
    $('ecoAtualizar').addEventListener('click', () => {
      if (modoBusca()) estado.busca = null;
      carregar(true);
    });
    $('ecoNinja').addEventListener('click', () => {
      if (window.app && window.app.abrirEconomiaSite) window.app.abrirEconomiaSite(estado.liga, estado.tipo);
    });
    $('sinalPiso').addEventListener('change', () => { estado.piso = Number($('sinalPiso').value) || 0; estado.escolhido = ''; desenharSinais(); });
    $('sinalGrupo').addEventListener('change', () => { estado.grupo = $('sinalGrupo').value; estado.escolhido = ''; desenharSinais(); });
    $('ecoLista').addEventListener('click', ev => {
      const th = ev.target.closest('button[data-ordem]');
      if (th) {
        const chave = th.dataset.ordem;
        if (estado.ordem.chave === chave) estado.ordem.dir *= -1;
        else estado.ordem = { chave, dir: chave === 'nome' ? 1 : -1 };
        desenharLista();
        return;
      }
      const trade = ev.target.closest('button[data-trade]');
      if (trade && window.app && window.app.abrirTradeUnico) {
        const d = dadosLista();
        const linha = d && d.linhas[Number(trade.dataset.trade)];
        if (linha) window.app.abrirTradeUnico(estado.liga, linha.nome, linha.base);
      }
      const tabela = ev.target.closest('button[data-tabela]');
      if (tabela) {
        const d = dadosLista();
        const linha = d && d.linhas[Number(tabela.dataset.tabela)];
        if (!linha || !linha.tipo) return;
        estado.tipo = linha.tipo;
        estado.q = '';
        if ($('ecoBusca')) $('ecoBusca').value = '';
        carregar(false);
      }
    });
    $('ecoSinais').addEventListener('click', ev => {
      const faixa = ev.target.closest('button[data-faixa]');
      if (faixa) {
        estado.faixa = faixa.dataset.faixa;
        estado.escolhido = '';
        desenharSinais();
        return;
      }
      const linha = ev.target.closest('button[data-sinal]');
      if (linha) {
        estado.escolhido = linha.dataset.sinal;
        desenharSinais();
        carregarHistorico();
        return;
      }
      const acao = ev.target.closest('button[data-acao]');
      if (!acao) return;
      const item = itemEscolhido();
      if (!item) return;
      if (acao.dataset.acao === 'trade' && window.app && window.app.abrirTradeUnico) window.app.abrirTradeUnico(estado.liga, item.nome, item.base);
      if (acao.dataset.acao === 'ninja' && window.app && window.app.abrirEconomiaItem) window.app.abrirEconomiaItem(estado.liga, item.tipo, item.detailsId);
      if (acao.dataset.acao === 'tabela') {
        estado.tipo = item.tipo;
        estado.q = '';
        if ($('ecoBusca')) $('ecoBusca').value = '';
        carregar(false);
      }
    });
  }

  function nomeCategoria() {
    for (const grupo of CATS) {
      const hit = grupo[1].find(c => c[0] === estado.tipo);
      if (hit) return hit[1];
    }
    return 'Economia';
  }
  function modoSinais() { return estado.tipo === 'Sinais'; }
  function modoBusca() { return !!plano(String(estado.q || '').trim()); }
  function desenharNav() {
    $('ecoNav').querySelectorAll('button[data-eco]').forEach(b => b.classList.toggle('on', !modoBusca() && b.dataset.eco === estado.tipo));
    if ($('ecoTitulo')) $('ecoTitulo').textContent = modoBusca() ? 'Busca' : nomeCategoria();
    if ($('ecoFonte')) {
      if (modoBusca()) {
        const n = estado.busca && estado.busca.linhas ? estado.busca.linhas.length : 0;
        $('ecoFonte').textContent = estado.carregando ? 'Lendo todas as classes…' : ('poe.ninja · ' + (estado.liga || '') + (n ? ' · ' + n + ' itens em todas as classes' : ''));
      } else if (modoSinais()) {
        const n = estado.sinais && estado.sinais.itens ? estado.sinais.itens.length : 0;
        $('ecoFonte').textContent = estado.carregando ? 'Lendo a economia da liga…' : ('poe.ninja · ' + (estado.liga || '') + (n ? ' · ' + n + ' itens lidos' : ''));
      } else {
        const n = estado.dados && estado.dados.linhas ? estado.dados.linhas.length : 0;
        $('ecoFonte').textContent = estado.carregando ? 'Buscando no poe.ninja…' : ('poe.ninja · ' + (estado.liga || '') + (n ? ' · ' + n + ' itens' : ''));
      }
    }
    if ($('ecoNinja')) $('ecoNinja').hidden = modoBusca() || modoSinais();
    $('ecoBarraSinais').classList.toggle('oculto', modoBusca() || !modoSinais());
    $('ecoLista').classList.toggle('oculto', !modoBusca() && modoSinais());
    $('ecoSinais').classList.toggle('oculto', modoBusca() || !modoSinais());
  }

  function dadosLista() {
    return modoBusca() ? estado.busca : estado.dados;
  }
  function linhasFiltradas() {
    const d = dadosLista();
    if (!d) return [];
    const q = plano(estado.q.trim());
    let rows = d.linhas.slice();
    if (q) rows = rows.filter(l => [l.nome, l.pt, l.base, l.categoria].some(s => plano(s).includes(q)));
    const k = estado.ordem.chave;
    const val = l => k === 'nome' ? plano(l.pt || l.nome) : k === 'mudanca' ? (l.spark && l.spark.change != null ? l.spark.change : -Infinity) : k === 'conta' ? ((d.unico || l.unico) ? l.anuncios : l.volume) : k === 'nivel' ? (l.nivel || 0) : l.valor;
    rows.sort((a, b) => {
      const x = val(a), y = val(b);
      return (typeof x === 'string' ? x.localeCompare(y, 'pt-BR') : x - y) * estado.ordem.dir;
    });
    return rows;
  }

  function desenharLista() {
    const box = $('ecoLista');
    if (!box || (!modoBusca() && modoSinais())) return;
    if (estado.carregando) { box.innerHTML = '<p class="vazio">' + (modoBusca() ? 'Lendo todas as classes…' : 'Buscando no poe.ninja…') + '</p>'; return; }
    if (estado.erro) { box.innerHTML = '<p class="vazio">' + esc(estado.erro) + '</p>'; return; }
    const d = dadosLista();
    if (!d) { box.innerHTML = ''; return; }
    const rows = linhasFiltradas();
    const busca = modoBusca();
    const unico = !busca && d.unico;
    const marca = (chave, rotulo) => {
      const on = estado.ordem.chave === chave;
      return '<th><button type="button" data-ordem="' + chave + '"' + (on ? ' class="on"' : '') + '>' + rotulo + (on ? (estado.ordem.dir < 0 ? ' ▼' : ' ▲') : '') + '</button></th>';
    };
    const head = '<tr>' + marca('nome', 'Nome') + (busca ? '<th>Classe</th>' : '') + (unico ? marca('nivel', 'Nível') : '') + marca('valor', 'Valor') + marca('mudanca', 'Últimos 7 dias') + marca('conta', busca ? 'Liquidez' : (unico ? 'Anúncios' : 'Volume 24 h')) + ((unico || busca) ? '<th></th>' : '') + '</tr>';
    const visiveis = rows.slice(0, 1000);
    const body = visiveis.map(l => {
      const ic = iconeSeguro(l.icone);
      const sub = [l.pt && l.pt !== l.nome ? l.pt : '', (unico || l.unico) ? l.base : '', l.corrompido ? 'corrompido' : ''].filter(Boolean).join(' · ');
      const poucos = (unico || l.unico) && l.anuncios < 20;
      const liquidez = (unico || l.unico) ? numero(l.anuncios || 0, 0) : numero(l.volume || 0, 1) + ' div';
      const idx = d.linhas.indexOf(l);
      const acoes = (unico || busca)
        ? '<td class="eco-acoes">' +
            (l.unico || unico ? '<button type="button" class="mini" data-trade="' + idx + '">Trade</button>' : '') +
            (busca ? '<button type="button" class="mini" data-tabela="' + idx + '">Tabela</button>' : '') +
          '</td>'
        : '';
      return '<tr>' +
        '<td class="eco-nome">' + (ic ? '<img src="' + esc(ic) + '" alt="" referrerpolicy="no-referrer">' : '') + '<span><b>' + esc(l.nome) + '</b>' + (sub ? '<div class="eco-sub">' + esc(sub) + '</div>' : '') + '</span></td>' +
        (busca ? '<td class="eco-cat">' + esc(l.categoria || '') + '</td>' : '') +
        (unico ? '<td>' + (l.nivel || '') + '</td>' : '') +
        '<td class="eco-valor">' + esc(textoValor(l, d.rates)) + '</td>' +
        '<td class="eco-mud">' + spark(l.spark) + mudanca(l.spark) + '</td>' +
        '<td' + (poucos ? ' class="eco-poucos" title="Poucos anúncios: o preço pode estar errado."' : '') + '>' + liquidez + '</td>' +
        acoes +
        '</tr>';
    }).join('');
    const vazio = busca ? 'Nada com esse nome nas classes da economia.' : 'Nada nesta categoria.';
    box.innerHTML = rows.length
      ? '<table>' + head + body + '</table>' + (rows.length > 1000 ? '<p class="eco-nota">Mostrando 1000 de ' + rows.length + '. Use a busca.</p>' : '')
      : '<p class="vazio">' + vazio + '</p>';
    if (busca) pedirIcones(visiveis);
  }

  function listasAtuais() {
    if (!estado.sinais || !window.Sinais) return { queda: [], alta: [], fraco: [] };
    return window.Sinais.separar(estado.sinais.itens, { piso: estado.piso, grupo: estado.grupo, busca: estado.q });
  }
  function itemEscolhido() {
    const listas = listasAtuais();
    const rows = listas[estado.faixa] || [];
    return rows.find(item => chaveItem(item) === estado.escolhido) || null;
  }
  function cambioTexto() {
    const c = estado.sinais && estado.sinais.cambio;
    if (!c || !(c.exalted > 0)) return '';
    let txt = '1 Divine vale ' + numero(c.exalted, 0) + ' Exalted';
    if (c.chaos > 0) txt += ' e ' + numero(c.chaos, 1) + ' Chaos';
    if (c.exaltedSemana != null) {
      const n = Number(c.exaltedSemana) || 0;
      txt += '. O Exalted ' + (n < 0 ? 'caiu ' : 'subiu ') + numero(Math.abs(n), 1) + '% na semana.';
    } else txt += '.';
    return txt;
  }
  function desenharDetalhe(item) {
    if (!item) {
      return '<aside class="sinal-lado"><p class="vazio">Escolha um item da lista para ver o motivo, o gráfico e o caminho até o trade.</p></aside>';
    }
    const rates = (estado.sinais && estado.sinais.rates) || {};
    const ic = iconeSeguro(item.icone);
    const hist = estado.historico && estado.historico.chave === chaveItem(item) ? estado.historico : null;
    const graf = hist && hist.ok && hist.pontos && hist.pontos.length > 1
      ? sparkValores(hist.pontos, item.mudanca >= 0)
      : spark(item.spark, true);
    const faixaHist = hist && hist.ok && hist.pontos.length
      ? Math.min.apply(null, hist.pontos.map(p => p.valor))
      : null;
    const tetoHist = hist && hist.ok && hist.pontos.length
      ? Math.max.apply(null, hist.pontos.map(p => p.valor))
      : null;
    const titulo = item.pt && item.pt !== item.nome ? item.pt : item.nome;
    const sub = [item.pt && item.pt !== item.nome ? item.nome : '', item.base, item.categoria, item.corrompido ? 'corrompido' : ''].filter(Boolean).join(' · ');
    return '<aside class="sinal-lado">' +
      '<div class="sinal-lado-topo">' + (ic ? '<img src="' + esc(ic) + '" alt="">' : '') +
        '<div><h3>' + esc(titulo) + '</h3>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div></div>' +
      '<p class="sinal-preco">' + esc(textoValor(item, rates)) + ' ' + mudanca(item.spark) + '</p>' +
      '<p class="sinal-liq">' + esc(window.Sinais.textoLiquidez(item.liquidez)) + '</p>' +
      '<p class="sinal-motivo">' + esc(item.motivo) + '</p>' +
      (graf || '<p class="eco-nota">Sem gráfico para este item.</p>') +
      '<p class="sinal-graf-nota">' + (hist && hist.carregando ? 'Lendo o histórico…' : hist && hist.ok ? ('Histórico recente, de ' + numero(faixaHist, faixaHist >= 10 ? 1 : 2) + ' a ' + numero(tetoHist, tetoHist >= 10 ? 1 : 2) + ' ' + esc(hist.unidade) + '.') : 'Linha dos últimos 7 dias.') + '</p>' +
      '<div class="sinal-acoes">' +
        (item.unico ? '<button type="button" class="principal" data-acao="trade">Abrir no trade</button>' : '') +
        '<button type="button" class="mini" data-acao="ninja">Abrir no poe.ninja</button>' +
        '<button type="button" class="mini" data-acao="tabela">Ver na tabela</button>' +
      '</div>' +
      '<p class="sinal-fecho">O app só lê. A compra e a venda ficam no jogo.</p>' +
    '</aside>';
  }
  function desenharSinais() {
    const box = $('ecoSinais');
    if (!box || modoBusca() || !modoSinais()) return;
    if (estado.carregando) {
      box.innerHTML = '<div class="sinal-esqueleto" aria-hidden="true">' + '<i></i>'.repeat(8) + '</div><p class="vazio">Lendo a economia da liga…</p>';
      return;
    }
    if (estado.erro) { box.innerHTML = '<p class="vazio">' + esc(estado.erro) + '</p>'; return; }
    if (!estado.sinais) { box.innerHTML = ''; return; }
    const listas = listasAtuais();
    const rows = listas[estado.faixa] || [];
    if (estado.escolhido && !rows.some(item => chaveItem(item) === estado.escolhido)) estado.escolhido = rows[0] ? chaveItem(rows[0]) : '';
    if (!estado.escolhido && rows[0]) estado.escolhido = chaveItem(rows[0]);
    const escolhido = itemEscolhido();
    const rates = estado.sinais.rates || {};
    const abas = FAIXAS.map(([id, nome]) =>
      '<button type="button" data-faixa="' + id + '"' + (estado.faixa === id ? ' class="on"' : '') + '>' + nome + ' <b>' + numero(listas[id].length, 0) + '</b></button>'
    ).join('');
    const limite = window.Sinais.LIMITE_LISTA;
    const visiveis = rows.slice(0, limite);
    const corpo = visiveis.map(item => {
      const ic = iconeSeguro(item.icone);
      const on = chaveItem(item) === estado.escolhido;
      return '<button type="button" class="sinal-linha' + (on ? ' on' : '') + '" data-sinal="' + esc(chaveItem(item)) + '">' +
        '<span class="sinal-nome">' + (ic ? '<img src="' + esc(ic) + '" alt="">' : '') +
          '<span><b>' + esc(item.pt && item.pt !== item.nome ? item.pt : item.nome) + '</b><small>' + esc(item.categoria) + (item.pt && item.pt !== item.nome ? ' · ' + item.nome : '') + '</small></span></span>' +
        '<span class="sinal-valor">' + esc(textoValor(item, rates)) + '</span>' +
        '<span class="sinal-mud">' + spark(item.spark) + mudanca(item.spark) + '</span>' +
        '<span class="sinal-liq-curta">' + esc(window.Sinais.textoLiquidez(item.liquidez)) + '</span>' +
      '</button>';
    }).join('');
    const vazio = estado.faixa === 'queda'
      ? 'Nenhum item com queda e liquidez neste filtro.'
      : estado.faixa === 'alta'
        ? 'Nenhum item com alta e liquidez neste filtro.'
        : 'Nenhum item com preço pouco confiável neste filtro.';
    box.innerHTML =
      '<div class="sinal-cambio">' + esc(cambioTexto() || 'Câmbio da liga indisponível agora.') + '</div>' +
      '<div class="sinal-abas" role="tablist" aria-label="Tipo de sinal">' + abas + '</div>' +
      '<div class="sinal-corpo">' +
        '<div class="sinal-lista">' +
          (visiveis.length ? corpo : '<p class="vazio">' + vazio + '</p>') +
          (rows.length > limite ? '<p class="eco-nota">Mostrando ' + limite + ' de ' + rows.length + '. Suba o valor mínimo ou use a busca.</p>' : '') +
        '</div>' +
        desenharDetalhe(escolhido) +
      '</div>';
    pedirIcones(visiveis.concat(escolhido ? [escolhido] : []));
    if (escolhido && (!estado.historico || estado.historico.chave !== chaveItem(escolhido))) carregarHistorico();
  }

  async function pedirIcones(itens) {
    if (!window.app || !window.app.iconesEconomia) return;
    const urls = [];
    for (const item of itens) {
      const url = item && item.icone;
      if (url && /^https:\/\//.test(url) && !estado.icones[url] && !estado.iconesPedidos[url] && !urls.includes(url)) urls.push(url);
    }
    if (!urls.length) return;
    urls.forEach(url => { estado.iconesPedidos[url] = true; });
    const r = await window.app.iconesEconomia(urls);
    if (!r || !r.mapa) return;
    let mudou = false;
    for (const url of Object.keys(r.mapa)) {
      if (r.mapa[url]) { estado.icones[url] = r.mapa[url]; mudou = true; }
    }
    if (!mudou) return;
    if (modoBusca() || !modoSinais()) desenharLista();
    else desenharSinais();
  }
  async function carregarHistorico() {
    const item = itemEscolhido();
    if (!item || !window.app || !window.app.historicoEconomia) return;
    const chave = chaveItem(item);
    if (estado.historico && estado.historico.chave === chave && (estado.historico.ok || estado.historico.carregando)) return;
    const meu = ++estado.historicoPedido;
    estado.historico = { chave, carregando: true };
    desenharSinais();
    const id = item.unico ? item.linhaId : item.detailsId;
    try {
      const r = await window.app.historicoEconomia(estado.liga, item.tipo, id);
      if (meu !== estado.historicoPedido) return;
      estado.historico = Object.assign({ chave }, r || { ok: false });
    } catch (e) {
      if (meu !== estado.historicoPedido) return;
      estado.historico = { chave, ok: false };
    }
    if (!modoBusca() && modoSinais()) desenharSinais();
  }

  function amostraBusca() {
    return {
      rates: { exalted: 320, chaos: 18 },
      linhas: [
        { id: 'divine', tipo: 'Currency', categoria: 'Moedas', unico: false, nome: 'Divine Orb', pt: 'Orbe Divino', base: '', valor: 1, volume: 420, anuncios: 0, spark: { change: 2.4, data: [0, 1, 2.4] } },
        { id: 'chaos', tipo: 'Currency', categoria: 'Moedas', unico: false, nome: 'Chaos Orb', pt: 'Orbe do Caos', base: '', valor: 0.05, volume: 2100, anuncios: 0, spark: { change: -1.2, data: [0, -0.4, -1.2] } },
        { id: 'svalinn', tipo: 'UniqueArmours', categoria: 'Armaduras únicas', unico: true, nome: 'Svalinn', pt: '', base: 'Knightly Round Shield', valor: 2, volume: 0, anuncios: 2997, nivel: 65, spark: { change: 12, data: [0, 4, 12] } },
        { id: 'rune', tipo: 'Runes', categoria: 'Runas', unico: false, nome: 'Iron Rune', pt: 'Runa de Ferro', base: '', valor: 0.02, volume: 80, anuncios: 0, spark: { change: 3, data: [0, 1, 3] } }
      ]
    };
  }
  function amostraTabela() {
    if (String(estado.tipo).startsWith('Unique')) {
      return {
        unico: true,
        rates: { exalted: 320, chaos: 18 },
        linhas: [
          { id: 'call', nome: "Runeseeker's Call", pt: '', base: 'Runic Fork', valor: 345, anuncios: 60, nivel: 90, spark: { change: 12.4, data: [0, 8, 12.4] } },
          { id: 'few', nome: 'Sample Bow', pt: '', base: 'Crude Bow', valor: 2, anuncios: 8, nivel: 16, spark: { change: -3, data: [0, -1, -3] } }
        ]
      };
    }
    return {
      unico: false,
      rates: { exalted: 320, chaos: 18 },
      linhas: [
        { id: 'divine', nome: 'Divine Orb', pt: 'Orbe Divino', valor: 1, volume: 420, spark: { change: 2.4, data: [0, 1, 2.4] } },
        { id: 'exalted', nome: 'Exalted Orb', pt: 'Orbe Exaltado', valor: 0.003, volume: 1800, spark: { change: -4.1, data: [0, -2, -4.1] } }
      ]
    };
  }
  function amostraSinais() {
    return {
      rates: { exalted: 336, chaos: 18.3 },
      cambio: { exalted: 336, chaos: 18.3, exaltedSemana: 4.2 },
      itens: [
        { id: 'iso', tipo: 'Delirium', categoria: 'Emoções líquidas', unico: false, nome: 'Concentrated Liquid Isolation', pt: '', valor: 3.38, volume: 3529, anuncios: 0, mudanca: -62, spark: { change: -62, data: [0, -12, -28, -41, -55, -60, -62] }, detailsId: 'concentrated-liquid-isolation', icone: '' },
        { id: 'bat', tipo: 'Idols', categoria: 'Ídolos', unico: false, nome: 'Bat Idol', pt: '', valor: 6.58, volume: 2982, anuncios: 0, mudanca: -58, spark: { change: -58, data: [0, -8, -20, -33, -44, -52, -58] }, detailsId: 'bat-idol', icone: '' },
        { id: 'primate', tipo: 'Idols', categoria: 'Ídolos', unico: false, nome: 'Primate Idol', pt: '', valor: 2, volume: 552, anuncios: 0, mudanca: 128, spark: { change: 128, data: [0, 18, 40, 66, 90, 110, 128] }, detailsId: 'primate-idol', icone: '' },
        { id: 'svalinn', tipo: 'UniqueArmours', categoria: 'Armaduras únicas', unico: true, nome: 'Svalinn', pt: '', base: 'Knightly Round Shield', valor: 2, volume: 0, anuncios: 2997, mudanca: 394, spark: { change: 394, data: [0, 40, 90, 160, 240, 320, 394] }, detailsId: 'svalinn-knightly-round-shield', linhaId: '12', icone: '' },
        { id: 'yaomac', tipo: 'Currency', categoria: 'Moedas', unico: false, nome: "Yaomac's Orb of Sacrifice", pt: '', valor: 0.33, volume: 1.6, anuncios: 0, mudanca: 224, spark: { change: 224, data: [0, 20, 48, 90, 140, 180, 224] }, detailsId: 'yaomacs-orb-of-sacrifice', icone: '' }
      ]
    };
  }

  async function carregarLigas() {
    if (!window.app || !window.app.ligasEconomia) {
      estado.ligas = ['Conquerors of Wraeclast'];
      estado.liga = estado.ligas[0];
    } else {
      const r = await window.app.ligasEconomia();
      estado.ligas = (r && r.ligas) || [];
      const salva = window.app.lerConfig ? ((await window.app.lerConfig()) || {}).liga : '';
      estado.liga = estado.liga || salva || estado.ligas[0] || 'Conquerors of Wraeclast';
      if (estado.liga && !estado.ligas.includes(estado.liga)) estado.ligas.unshift(estado.liga);
    }
    const opcoes = estado.ligas.map(l => '<option' + (l === estado.liga ? ' selected' : '') + '>' + esc(l) + '</option>').join('');
    $('ecoLiga').innerHTML = opcoes;
  }

  async function prefetchBusca() {
    if (estado.busca || !window.app || !window.app.buscaEconomia) return;
    const liga = estado.liga;
    try {
      const r = await window.app.buscaEconomia(liga, false);
      if (liga === estado.liga && r && r.ok && !estado.busca) estado.busca = r;
    } catch (e) {}
  }

  async function carregar(forcar) {
    montar();
    desenharNav();
    const meu = ++estado.pedido;
    estado.carregando = true;
    estado.carga = modoBusca() ? 'busca' : modoSinais() ? 'sinais' : 'tabela';
    estado.erro = '';
    if (modoBusca() || !modoSinais()) desenharLista();
    else desenharSinais();
    $('ecoNota').textContent = '';
    try {
      if (modoBusca()) {
        if (!window.app || !window.app.buscaEconomia) {
          estado.busca = amostraBusca();
          $('ecoNota').textContent = 'Prévia da busca. No app, o nome é procurado em todas as classes do poe.ninja.';
        } else if (!estado.busca || forcar) {
          const r = await window.app.buscaEconomia(estado.liga, !!forcar);
          if (meu !== estado.pedido) return;
          if (!r || !r.ok) {
            estado.busca = null;
            estado.erro = (r && r.error) || 'Não consegui ler a economia agora.';
          } else {
            estado.busca = r;
            const falhas = (r.falhas || []).filter(Boolean);
            $('ecoNota').textContent = falhas.length
              ? 'A busca olha todas as classes. Algumas não responderam: ' + falhas.join(', ') + '.'
              : 'Digite o nome em português ou em inglês. A busca olha todas as classes.';
          }
        } else {
          $('ecoNota').textContent = 'Digite o nome em português ou em inglês. A busca olha todas as classes.';
        }
      } else if (modoSinais()) {
        if (!window.app || !window.app.sinaisEconomia) {
          estado.sinais = amostraSinais();
          $('ecoNota').textContent = 'Prévia dos sinais. No app, a leitura usa os preços do poe.ninja.';
        } else {
          const r = await window.app.sinaisEconomia(estado.liga, !!forcar);
          if (meu !== estado.pedido) return;
          if (!r || !r.ok) {
            estado.sinais = null;
            estado.erro = (r && r.error) || 'Não consegui ler a economia agora.';
          } else {
            estado.sinais = r;
            estado.historico = null;
            const falhas = (r.falhas || []).filter(Boolean);
            $('ecoNota').textContent = falhas.length
              ? 'Leitura dos últimos 7 dias. Algumas categorias não responderam: ' + falhas.join(', ') + '.'
              : 'Leitura dos últimos 7 dias, com volume e anúncios. O app só avisa.';
          }
        }
      } else if (!window.app || !window.app.tabelaEconomia) {
        estado.dados = amostraTabela();
        $('ecoNota').textContent = 'Prévia da economia. No app, os preços vêm do poe.ninja.';
      } else {
        const r = await window.app.tabelaEconomia(estado.liga, estado.tipo, !!forcar);
        if (meu !== estado.pedido) return;
        if (!r || !r.ok) {
          estado.dados = null;
          estado.erro = (r && r.error) || 'Não consegui ler a economia agora.';
        } else {
          estado.dados = r;
          $('ecoNota').textContent = 'Preços do poe.ninja. A busca de cima olha todas as classes.';
        }
      }
    } catch (e) {
      if (meu !== estado.pedido) return;
      estado.dados = null;
      estado.busca = null;
      estado.sinais = null;
      estado.erro = 'Não consegui ler a economia agora.';
    }
    if (meu !== estado.pedido) return;
    estado.carregando = false;
    desenharNav();
    if (modoBusca() || !modoSinais()) desenharLista();
    else desenharSinais();
    if (!modoBusca()) prefetchBusca();
  }

  async function abrir() {
    montar();
    if (!$('ecoLiga').options.length) await carregarLigas();
    await carregar(false);
  }

  document.querySelectorAll('button[data-vista="economia"]').forEach(btn => btn.addEventListener('click', () => abrir()));
  window.abrirEconomia = abrir;
})();
