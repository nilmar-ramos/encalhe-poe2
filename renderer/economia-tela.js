// Aba Economia: tabelas do poe.ninja, com busca em português ou inglês.
(function () {
  const CATS = [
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
  const estado = {
    tipo: 'Currency', dados: null, erro: '', carregando: false, pedido: 0,
    q: '', mostrar: 'auto', liga: '', ligas: [],
    ordem: { chave: 'valor', dir: -1 }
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
  function spark(s) {
    const dados = (s && s.data) || [];
    const pts = dados.map((v, i) => (v == null ? null : [i, Number(v)])).filter(Boolean);
    if (pts.length < 2) return '';
    const ys = pts.map(p => p[1]);
    const min = Math.min.apply(null, ys);
    const max = Math.max.apply(null, ys);
    const span = max - min || 1;
    const w = 72, h = 22;
    const d = pts.map((p, i) => {
      const x = (p[0] / Math.max(1, dados.length - 1)) * w;
      const y = h - ((p[1] - min) / span) * (h - 2) - 1;
      return (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    }).join(' ');
    const sobe = (s.change || 0) >= 0;
    return '<svg class="eco-spark" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"><path d="' + d + '" fill="none" stroke="' + (sobe ? '#8fd9a8' : '#ff8f86') + '" stroke-width="1.6"/></svg>';
  }
  function mudanca(s) {
    if (!s || s.change == null) return '';
    const n = Number(s.change) || 0;
    const txt = (n > 0 ? '+' : '') + numero(n, 1) + '%';
    return '<span class="' + (n >= 0 ? 'eco-sobe' : 'eco-desce') + '">' + txt + '</span>';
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
            '<h2 id="ecoTitulo">Moedas</h2>' +
            '<p id="ecoFonte"></p>' +
          '</div>' +
          '<div class="eco-barra">' +
            '<input id="ecoBusca" type="search" placeholder="Filtrar pelo nome (EN ou PT)" autocomplete="off" aria-label="Filtrar pelo nome">' +
            '<label>Mostrar<select id="ecoMoeda"><option value="auto">Automático</option><option value="divine">Divine</option><option value="exalted">Exalted</option><option value="chaos">Chaos</option></select></label>' +
            '<label>Liga<select id="ecoLiga"></select></label>' +
            '<button type="button" class="mini" id="ecoNinja">poe.ninja</button>' +
            '<button type="button" class="mini" id="ecoAtualizar" title="Atualizar">Atualizar</button>' +
          '</div>' +
          '<p class="eco-nota" id="ecoNota"></p>' +
          '<div class="eco-lista" id="ecoLista"></div>' +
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
      carregar(false);
    });
    $('ecoBusca').addEventListener('input', () => { estado.q = $('ecoBusca').value; desenharLista(); });
    $('ecoMoeda').addEventListener('change', () => { estado.mostrar = $('ecoMoeda').value; desenharLista(); });
    $('ecoLiga').addEventListener('change', () => { estado.liga = $('ecoLiga').value; carregar(false); });
    $('ecoAtualizar').addEventListener('click', () => carregar(true));
    $('ecoNinja').addEventListener('click', () => {
      if (window.app && window.app.abrirEconomiaSite) window.app.abrirEconomiaSite(estado.liga, estado.tipo);
    });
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
        const linha = estado.dados && estado.dados.linhas[Number(trade.dataset.trade)];
        if (linha) window.app.abrirTradeUnico(estado.liga, linha.nome, linha.base);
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
  function desenharNav() {
    $('ecoNav').querySelectorAll('button[data-eco]').forEach(b => b.classList.toggle('on', b.dataset.eco === estado.tipo));
    if ($('ecoTitulo')) $('ecoTitulo').textContent = nomeCategoria();
    if ($('ecoFonte')) {
      const n = estado.dados && estado.dados.linhas ? estado.dados.linhas.length : 0;
      $('ecoFonte').textContent = estado.carregando ? 'Buscando no poe.ninja…' : ('poe.ninja · ' + (estado.liga || '') + (n ? ' · ' + n + ' itens' : ''));
    }
  }

  function linhasFiltradas() {
    const d = estado.dados;
    if (!d) return [];
    const q = plano(estado.q.trim());
    let rows = d.linhas.slice();
    if (q) rows = rows.filter(l => [l.nome, l.pt, l.base].some(s => plano(s).includes(q)));
    const k = estado.ordem.chave;
    const val = l => k === 'nome' ? plano(l.pt || l.nome) : k === 'mudanca' ? (l.spark && l.spark.change != null ? l.spark.change : -Infinity) : k === 'conta' ? (d.unico ? l.anuncios : l.volume) : k === 'nivel' ? (l.nivel || 0) : l.valor;
    rows.sort((a, b) => {
      const x = val(a), y = val(b);
      return (typeof x === 'string' ? x.localeCompare(y, 'pt-BR') : x - y) * estado.ordem.dir;
    });
    return rows;
  }

  function desenharLista() {
    const box = $('ecoLista');
    if (!box) return;
    if (estado.carregando) { box.innerHTML = '<p class="vazio">Buscando no poe.ninja…</p>'; return; }
    if (estado.erro) { box.innerHTML = '<p class="vazio">' + esc(estado.erro) + '</p>'; return; }
    const d = estado.dados;
    if (!d) { box.innerHTML = ''; return; }
    const rows = linhasFiltradas();
    const marca = (chave, rotulo) => {
      const on = estado.ordem.chave === chave;
      return '<th><button type="button" data-ordem="' + chave + '"' + (on ? ' class="on"' : '') + '>' + rotulo + (on ? (estado.ordem.dir < 0 ? ' ▼' : ' ▲') : '') + '</button></th>';
    };
    const head = '<tr>' + marca('nome', 'Nome') + (d.unico ? marca('nivel', 'Nível') : '') + marca('valor', 'Valor') + marca('mudanca', 'Últimos 7 dias') + marca('conta', d.unico ? 'Anúncios' : 'Volume 24 h') + (d.unico ? '<th></th>' : '') + '</tr>';
    const body = rows.slice(0, 1000).map(l => {
      const ic = iconeSeguro(l.icone);
      const sub = [l.pt && l.pt !== l.nome ? l.pt : '', d.unico ? l.base : '', l.corrompido ? 'corrompido' : ''].filter(Boolean).join(' · ');
      const poucos = d.unico && l.anuncios < 20;
      return '<tr>' +
        '<td class="eco-nome">' + (ic ? '<img src="' + esc(ic) + '" alt="" referrerpolicy="no-referrer">' : '') + '<span><b>' + esc(l.nome) + '</b>' + (sub ? '<div class="eco-sub">' + esc(sub) + '</div>' : '') + '</span></td>' +
        (d.unico ? '<td>' + (l.nivel || '') + '</td>' : '') +
        '<td class="eco-valor">' + esc(textoValor(l, d.rates)) + '</td>' +
        '<td class="eco-mud">' + spark(l.spark) + mudanca(l.spark) + '</td>' +
        '<td' + (poucos ? ' class="eco-poucos" title="Poucos anúncios: o preço pode estar errado."' : '') + '>' + (d.unico ? numero(l.anuncios || 0, 0) : numero(l.volume || 0, 1) + ' div') + '</td>' +
        (d.unico ? '<td><button type="button" class="mini" data-trade="' + d.linhas.indexOf(l) + '">Trade</button></td>' : '') +
        '</tr>';
    }).join('');
    box.innerHTML = rows.length
      ? '<table>' + head + body + '</table>' + (rows.length > 1000 ? '<p class="eco-nota">Mostrando 1000 de ' + rows.length + '. Use a busca.</p>' : '')
      : '<p class="vazio">Nada com esse nome nesta categoria.</p>';
  }

  function amostra() {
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
    $('ecoLiga').innerHTML = estado.ligas.map(l => '<option' + (l === estado.liga ? ' selected' : '') + '>' + esc(l) + '</option>').join('');
  }

  async function carregar(forcar) {
    montar();
    desenharNav();
    const meu = ++estado.pedido;
    estado.carregando = true;
    estado.erro = '';
    desenharLista();
    $('ecoNota').textContent = '';
    try {
      if (!window.app || !window.app.tabelaEconomia) {
        estado.dados = amostra();
        $('ecoNota').textContent = 'Prévia da economia. No app, os preços vêm do poe.ninja.';
      } else {
        const r = await window.app.tabelaEconomia(estado.liga, estado.tipo, !!forcar);
        if (meu !== estado.pedido) return;
        if (!r || !r.ok) {
          estado.dados = null;
          estado.erro = (r && r.error) || 'Não consegui ler a economia agora.';
        } else {
          estado.dados = r;
          $('ecoNota').textContent = 'Preços do poe.ninja. A busca acha o nome em inglês ou em português.';
        }
      }
    } catch (e) {
      if (meu !== estado.pedido) return;
      estado.dados = null;
      estado.erro = 'Não consegui ler a economia agora.';
    }
    if (meu !== estado.pedido) return;
    estado.carregando = false;
    desenharNav();
    desenharLista();
  }

  async function abrir() {
    montar();
    if (!$('ecoLiga').options.length) await carregarLigas();
    await carregar(false);
  }

  document.querySelectorAll('button[data-vista="economia"]').forEach(btn => btn.addEventListener('click', () => abrir()));
  window.abrirEconomia = abrir;
})();
