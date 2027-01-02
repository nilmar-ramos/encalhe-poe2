// Aba Filtro: escolhe o filtro do jogo, ajusta como o item aparece e grava um arquivo novo.
(function () {
  const CATS = [
    ['all', 'Todos'], ['currency', 'Moedas'], ['essences', 'Essências'], ['omens', 'Presságios'],
    ['fragments', 'Fragmentos'], ['gems', 'Gemas'], ['uniques', 'Únicos'],
    ['gear', 'Equipamentos'], ['waystones', 'Waystones'], ['other', 'Outros'], ['mine', 'Meus ajustes']
  ];
  const RARIDADE = { rare: 'Raro', magic: 'Mágico', normal: 'Normal' };
  const CLASSE_PT = {
    'Body Armours': 'Peitorais', Helmets: 'Elmos', Gloves: 'Luvas', Boots: 'Botas',
    'Tower Shields': 'Escudos torre', Targes: 'Tarjas', 'Crest Shields': 'Escudos-brasão', Bucklers: 'Broquéis',
    Foci: 'Focos', Quivers: 'Aljavas', Amulets: 'Amuletos', Rings: 'Anéis', Belts: 'Cintos', Jewels: 'Joias',
    Charms: 'Patuás', 'Life Flasks': 'Frascos de vida', 'Mana Flasks': 'Frascos de mana',
    'One Hand Maces': 'Maças de uma mão', 'Two Hand Maces': 'Maças de duas mãos', Quarterstaves: 'Bordões',
    Spears: 'Lanças', Sceptres: 'Cetros', Staves: 'Cajados', Wands: 'Varinhas', Bows: 'Arcos', Crossbows: 'Bestas',
    Talismans: 'Talismãs', 'One Hand Swords': 'Espadas de uma mão', 'Two Hand Swords': 'Espadas de duas mãos',
    Daggers: 'Adagas', Traps: 'Armadilhas', Flails: 'Mangotes', 'One Hand Axes': 'Machados de uma mão',
    'Two Hand Axes': 'Machados de duas mãos', Claws: 'Garras'
  };
  const COR = { Red: 'Vermelho', Green: 'Verde', Blue: 'Azul', Brown: 'Marrom', White: 'Branco', Yellow: 'Amarelo', Cyan: 'Ciano', Grey: 'Cinza', Orange: 'Laranja', Pink: 'Rosa', Purple: 'Roxo' };
  const FORMA = { Circle: 'Círculo', Diamond: 'Losango', Hexagon: 'Hexágono', Square: 'Quadrado', Star: 'Estrela', Triangle: 'Triângulo', Cross: 'Cruz', Moon: 'Lua', Raindrop: 'Gota', Kite: 'Pipa', Pentagon: 'Pentágono', UpsideDownHouse: 'Casa invertida' };
  const FORMA_SVG = {
    Circle: '<circle cx="8" cy="8" r="5.2"/>',
    Diamond: '<path d="M8 1.6 14.4 8 8 14.4 1.6 8Z"/>',
    Hexagon: '<path d="M8 1.5 13.6 4.7v6.6L8 14.5 2.4 11.3V4.7Z"/>',
    Square: '<rect x="2.6" y="2.6" width="10.8" height="10.8" rx="1"/>',
    Star: '<path d="m8 1.4 1.7 4.1 4.4.3-3.4 2.8 1.1 4.3L8 10.6 4.2 12.9l1.1-4.3L1.9 5.8l4.4-.3Z"/>',
    Triangle: '<path d="M8 2.2 14.2 13.4H1.8Z"/>',
    Cross: '<path d="M6.3 1.8h3.4v4.5h4.5v3.4H9.7v4.5H6.3V9.7H1.8V6.3h4.5Z"/>',
    Moon: '<path d="M11.2 2.4a5.8 5.8 0 1 0 2.2 9.2 4.6 4.6 0 0 1-2.2-9.2Z"/>',
    Raindrop: '<path d="M8 1.8c.4 0 4.8 5.1 4.8 8.1A4.8 4.8 0 0 1 3.2 9.9C3.2 6.9 7.6 1.8 8 1.8Z"/>',
    Kite: '<path d="M8 1.4 12.8 6.6 8 14.6 3.2 6.6Z"/>',
    Pentagon: '<path d="M8 1.5 14.3 6.2 11.9 13.8H4.1L1.7 6.2Z"/>',
    UpsideDownHouse: '<path d="M2.2 2.8h11.6v6.2L8 14.4 2.2 9Z"/>'
  };
  const DEFESA = { ar: 'Armadura', ev: 'Evasão', es: 'Escudo de energia', 'ar-ev': 'Armadura e evasão', 'ar-es': 'Armadura e escudo', 'ev-es': 'Evasão e escudo', 'ar-ev-es': 'Armadura, evasão e escudo', outra: 'Sem defesa' };
  const OLHO = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.4 12S6 5.6 12 5.6 21.6 12 21.6 12 18 18.4 12 18.4 2.4 12 2.4 12Z"/><circle cx="12" cy="12" r="2.7"/></svg>';
  const OLHO_OFF = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.2 3.2 20.8 20.8"/><path d="M9.9 6.2A10 10 0 0 1 12 6c6 0 9.6 6 9.6 6a16 16 0 0 1-3.1 3.5"/><path d="M6.6 7.8C4 9.5 2.4 12 2.4 12S6 18.4 12 18.4c1.3 0 2.5-.3 3.6-.7"/><path d="M9.8 9.9a2.7 2.7 0 0 0 3.8 3.8"/></svg>';
  const F = {
    lista: [], base: '', dados: null, itens: [], cat: 'currency', q: '', sel: '',
    ov: {}, sujo: false, msg: '', erro: '', carregando: false, lendo: 'Lendo o filtro…',
    buscaBase: '', soDestaque: false, levar: false, apagar: false
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function plano(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }
  function hex(c) {
    return '#' + (c || [0, 0, 0]).slice(0, 3).map(n => Number(n).toString(16).padStart(2, '0')).join('');
  }
  function daHex(h, a) {
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a == null ? 255 : a];
  }
  function rgba(c, queda) {
    if (!c) return queda;
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + ((c[3] == null ? 255 : c[3]) / 255) + ')';
  }
  function nomeClasse(cls) { return CLASSE_PT[cls] || cls; }
  function rotulo(it) {
    if (!it) return '';
    if (it.rotulo) return it.rotulo;
    return it.pt || it.nomeVisivel || it.name;
  }
  function grupoDe(it) {
    if (!it || !it.gear) return '';
    return nomeClasse(it.gear.cls) + ' · ' + (RARIDADE[it.gear.rarity] || it.gear.rarity);
  }
  function efetivo(it) {
    const motor = window.WorkbenchFiltro;
    const ov = F.ov[it.name];
    if (!ov || !motor || !F.dados) return { show: it.show, style: it.style, tier: it.tier };
    const model = { items: new Map(F.itens.map(x => [x.name, x])), tiers: new Map(Object.entries(F.dados.tiers || {})) };
    const r = motor.aplicarAjuste(model, it.name, ov);
    if (!r) return { show: it.show, style: it.style, tier: it.tier };
    return { show: r.show, style: r.style || it.style, tier: ov.tier || it.tier };
  }

  function montar() {
    const vista = $('vistaFiltro');
    if (!vista || vista.dataset.pronto) return;
    vista.dataset.pronto = '1';
    vista.innerHTML =
      '<div class="filtro">' +
        '<div class="filtro-topo">' +
          '<label class="filtro-base-campo">Base<select id="filtroBase"></select></label>' +
          '<button type="button" id="filtroApagar">Apagar este filtro</button>' +
          '<button type="button" id="filtroLevar">Levar ajustes para…</button>' +
          '<button type="button" id="filtroPasta">Abrir pasta</button>' +
          '<button type="button" id="filtroLer">Ler item sob o mouse</button>' +
          '<button type="button" class="principal" id="filtroSalvar">Salvar no jogo</button>' +
        '</div>' +
        '<p class="filtro-msg" id="filtroMsg"></p>' +
        '<div class="filtro-levar oculto" id="filtroPainelLevar"></div>' +
        '<div class="filtro-levar oculto" id="filtroPainelApagar"></div>' +
        '<nav class="filtro-cats" id="filtroCats" aria-label="Categorias do filtro"></nav>' +
        '<div class="filtro-corpo">' +
          '<div class="filtro-lista-lado">' +
            '<input id="filtroBusca" type="search" placeholder="Buscar item em português ou inglês" autocomplete="off">' +
            '<div id="filtroLista"></div>' +
          '</div>' +
          '<div class="filtro-editor" id="filtroEditor"></div>' +
          '<div class="filtro-carga oculto" id="filtroCarga" role="status"></div>' +
        '</div>' +
      '</div>';
    $('filtroCats').innerHTML = CATS.map(([id, nome]) => '<button type="button" data-fcat="' + id + '">' + esc(nome) + '</button>').join('');
    $('filtroCats').addEventListener('click', ev => {
      const b = ev.target.closest('button[data-fcat]');
      if (!b) return;
      F.cat = b.dataset.fcat;
      const visiveis = itensVisiveis();
      if (!visiveis.some(it => it.name === F.sel)) {
        const primeiro = visiveis.find(it => !it.sub) || visiveis[0];
        F.sel = primeiro ? primeiro.name : '';
      }
      desenhar();
    });
    $('filtroBase').addEventListener('change', () => abrirFiltro($('filtroBase').value));
    $('filtroSalvar').addEventListener('click', salvar);
    $('filtroPasta').addEventListener('click', () => { if (window.app && window.app.abrirPastaFiltros) window.app.abrirPastaFiltros(); });
    $('filtroLevar').addEventListener('click', () => { F.levar = !F.levar; F.apagar = false; desenharLevar(); desenharApagar(); });
    $('filtroApagar').addEventListener('click', () => { F.apagar = !F.apagar; F.levar = false; desenharLevar(); desenharApagar(); });
    $('filtroLer').addEventListener('click', lerItem);
    $('filtroPainelApagar').addEventListener('click', onApagar);
    $('filtroBusca').addEventListener('input', () => { F.q = $('filtroBusca').value; desenharLista(); });
    $('filtroLista').addEventListener('click', ev => {
      const olho = ev.target.closest('button[data-olho]');
      if (olho) { alternarVisivel(olho.dataset.olho); return; }
      const b = ev.target.closest('button[data-fn]');
      if (!b) return;
      F.sel = b.dataset.fn;
      desenhar();
    });
    $('filtroEditor').addEventListener('click', onEditor);
    $('filtroEditor').addEventListener('input', onEditorCampo);
    $('filtroEditor').addEventListener('change', onEditorCampo);
    $('filtroPainelLevar').addEventListener('click', onLevar);
  }

  function itensVisiveis() {
    const q = plano(F.q.trim());
    return F.itens.filter(it => {
      if (F.cat === 'mine') { if (!F.ov[it.name]) return false; }
      else if (F.cat !== 'all' && it.cat !== F.cat) return false;
      if (it.sub && F.cat !== 'all' && F.cat !== 'mine' && !q) return false;
      if (!q) return true;
      return [it.name, it.pt, it.rotulo, it.nomeVisivel, grupoDe(it)].some(s => plano(s).includes(q));
    }).sort((a, b) => (a.ord || 0) - (b.ord || 0) || rotulo(a).localeCompare(rotulo(b), 'pt-BR'));
  }

  function desenharCats() {
    const n = Object.keys(F.ov).length;
    $('filtroCats').querySelectorAll('button').forEach(b => {
      b.classList.toggle('on', b.dataset.fcat === F.cat);
      if (b.dataset.fcat === 'mine') b.textContent = 'Meus ajustes' + (n ? ' · ' + n : '');
    });
  }

  function desenharCarga() {
    const box = $('filtroCarga');
    box.classList.toggle('oculto', !F.carregando);
    box.innerHTML = F.carregando
      ? '<div class="filtro-lendo"><span class="spin" aria-hidden="true"></span><p>' + esc(F.lendo || 'Lendo o filtro…') + '</p></div>'
      : '';
  }

  function desenharLista() {
    const box = $('filtroLista');
    if (F.carregando) { box.innerHTML = ''; return; }
    if (F.erro) { box.innerHTML = '<p class="vazio">' + esc(F.erro) + '</p>'; return; }
    const lista = itensVisiveis().slice(0, 250);
    if (!lista.length) { box.innerHTML = '<p class="vazio">Nada nesta lista.</p>'; return; }
    const conta = itensVisiveis().length;
    const scroll = box.scrollTop;
    box.innerHTML = '<p class="filtro-conta">' + conta + (conta === 1 ? ' item' : ' itens') + '</p>' + lista.map(it => {
      const e = efetivo(it);
      const en = it.nomeVisivel && it.nomeVisivel !== rotulo(it) ? it.nomeVisivel : (it.sub ? grupoDe(it) : '');
      const tierBruto = it.sub ? '' : (RARIDADE[it.tier] || it.tier || '');
      const tier = tierBruto && tierBruto.length <= 2 ? tierBruto.toUpperCase() : tierBruto;
      const nome = rotulo(it);
      const acao = e.show ? 'Esconder' : 'Mostrar';
      return '<div class="filtro-item' + (it.name === F.sel ? ' sel' : '') + (e.show ? '' : ' off') + '">' +
        '<button type="button" class="filtro-item-abrir" data-fn="' + esc(it.name) + '">' +
          '<span><b>' + esc(nome) + '</b>' + (en ? '<small>' + esc(en) + '</small>' : '') + '</span>' +
          (tier ? '<em>' + esc(tier) + '</em>' : '<i></i>') +
          (F.ov[it.name] ? '<i class="filtro-marca"></i>' : '<i></i>') +
        '</button>' +
        '<button type="button" class="filtro-olho" data-olho="' + esc(it.name) + '" aria-pressed="' + (e.show ? 'true' : 'false') + '" aria-label="' + esc(acao + ' ' + nome) + '" title="' + esc(acao) + '">' +
          (e.show ? OLHO : OLHO_OFF) +
        '</button>' +
      '</div>';
    }).join('');
    box.scrollTop = scroll;
  }

  function itemSel() { return F.itens.find(x => x.name === F.sel) || null; }

  function desenharEditor() {
    const box = $('filtroEditor');
    const it = itemSel();
    if (F.carregando) { box.innerHTML = ''; return; }
    if (!it) { box.innerHTML = '<p class="vazio">Escolha um item na lista.</p>'; return; }
    const e = efetivo(it);
    const s = e.style || it.style || {};
    const base = it.style || {};
    const ov = F.ov[it.name];
    const tiers = (F.dados && F.dados.tiers && F.dados.tiers[it.type]) || [];
    const cores = (window.WorkbenchFiltro && window.WorkbenchFiltro.CORES) || Object.keys(COR);
    const formas = (window.WorkbenchFiltro && window.WorkbenchFiltro.FORMAS) || [];
    const previa = (mostra, estilo) => '<div class="filtro-previa"><span class="filtro-rotulo" style="color:' + rgba(estilo.text, '#fff') + ';background:' + rgba(estilo.bg, '#111') + ';border-color:' + rgba(estilo.border, '#888') + ';font-size:' + Math.max(14, Math.min(28, (estilo.font || 32) * 0.55)) + 'px">' + esc(mostra ? rotulo(it) : 'Escondido') + '</span></div>';
    const catNome = (CATS.find(c => c[0] === it.cat) || [])[1] || '';
    const tierAtual = ov && ov.tier ? ov.tier : it.tier;
    const tierTexto = tierAtual ? (RARIDADE[tierAtual] || String(tierAtual).toUpperCase()) : '';
    const sub = [it.nomeVisivel && it.nomeVisivel !== rotulo(it) ? it.nomeVisivel : '', catNome, tierTexto ? 'no filtro: ' + tierTexto : '', it.show ? 'o filtro base mostra' : 'o filtro base esconde'].filter(Boolean).join(' · ');
    const formaAtual = (s.icon && s.icon.shape) || 'Circle';
    box.innerHTML =
      '<div class="filtro-cabeca"><p class="filtro-nome"><b>' + esc(rotulo(it)) + '</b><span>' + esc(sub) + '</span></p>' +
      (ov ? '<p class="filtro-ajustado">Ajustado por você</p>' : '') + '</div>' +
      '<div class="filtro-duas"><div><span>No filtro base</span>' + previa(it.show, base) + '</div><div><span>Com seu ajuste</span>' + previa(e.show, s) + '</div></div>' +
      '<div class="filtro-linha"><span>No chão</span><div class="filtro-seg"><button type="button" data-fshow="1" class="' + (e.show ? 'on' : '') + '">Mostrar</button><button type="button" data-fshow="0" class="' + (!e.show ? 'on' : '') + '">Esconder</button></div></div>' +
      (ov && ov.hide && it.gear ? '<div class="filtro-linha"><label for="filtroAbaixo">Só abaixo do nível</label><input id="filtroAbaixo" type="number" min="2" max="100" placeholder="todos" value="' + (ov.below || '') + '"></div>' : '') +
      (tiers.length ? '<div class="filtro-linha"><span>Tier</span><div class="filtro-tiers">' + tiers.map(t => {
        const nome = RARIDADE[t.tier] || t.tier;
        const curto = nome && String(nome).length <= 2 ? String(nome).toUpperCase() : nome;
        return '<button type="button" data-tier="' + esc(t.tier) + '" class="' + (tierAtual === t.tier ? 'on' : '') + '">' + esc(curto) + '</button>';
      }).join('') + '</div></div>' : '') +
      '<div class="filtro-linha"><span>Tamanho da letra</span><div class="filtro-fonte"><input id="filtroFonte" type="range" min="18" max="45" value="' + (s.font || 32) + '"><b id="filtroFonteN">' + (s.font || 32) + '</b></div></div>' +
      '<div class="filtro-linha"><span>Cores</span><div class="filtro-cores">' +
        '<label>Texto<input id="filtroCorTexto" type="color" value="' + hex(s.text) + '"></label>' +
        '<label>Borda<input id="filtroCorBorda" type="color" value="' + hex(s.border || s.text) + '"></label>' +
        '<label>Fundo<input id="filtroCorFundo" type="color" value="' + hex(s.bg || [0, 0, 0]) + '"></label>' +
      '</div></div>' +
      '<div class="filtro-linha"><span>Feixe de luz</span><div class="filtro-feixe">' + cores.map(c => '<button type="button" data-beam="' + c + '" class="' + (s.effect && s.effect.color === c ? 'on' : '') + '" title="' + COR[c] + '" aria-label="' + COR[c] + '" style="background:' + c.toLowerCase() + '"></button>').join('') + '<button type="button" data-beam="" class="' + (!s.effect ? 'on' : '') + '">Desligado</button></div></div>' +
      '<div class="filtro-linha"><span>Minimapa</span><div class="filtro-mapa"><select id="filtroIconeTam" aria-label="Tamanho no minimapa"><option value="-1">Sem ícone</option><option value="0">Grande</option><option value="1">Médio</option><option value="2">Pequeno</option></select>' +
        '<select id="filtroIconeCor" aria-label="Cor no minimapa">' + cores.map(c => '<option value="' + c + '">' + COR[c] + '</option>').join('') + '</select></div></div>' +
      '<div class="filtro-linha"><span>Forma</span><div class="filtro-formas">' + formas.map(f => '<button type="button" data-forma="' + f + '" class="' + (formaAtual === f ? 'on' : '') + '" title="' + (FORMA[f] || f) + '" aria-label="' + (FORMA[f] || f) + '"><svg viewBox="0 0 16 16" aria-hidden="true">' + (FORMA_SVG[f] || FORMA_SVG.Circle) + '</svg></button>').join('') + '</div></div>' +
      '<div class="filtro-linha"><span>Som</span><div class="filtro-som"><select id="filtroSom" aria-label="Som"><option value="0">Sem som</option>' + Array.from({ length: 16 }, (_, i) => '<option value="' + (i + 1) + '">Som ' + (i + 1) + '</option>').join('') + '</select>' +
        '<label>Volume<input id="filtroVol" type="range" min="0" max="300" value="' + (s.sound ? s.sound.vol : 300) + '"></label></div></div>' +
      (it.gear && !it.sub ? basesHtml(it) : '') +
      '<div class="filtro-acoes"><button type="button" id="filtroVoltar"' + (ov ? '' : ' disabled') + '>Voltar ao original</button></div>';
    if ($('filtroIconeTam')) $('filtroIconeTam').value = s.icon ? String(s.icon.size) : '-1';
    if ($('filtroIconeCor') && s.icon) $('filtroIconeCor').value = s.icon.color;
    if ($('filtroSom')) $('filtroSom').value = s.sound ? String(s.sound.id) : '0';
  }

  function basesHtml(grupo) {
    const q = plano(F.buscaBase);
    let bases = F.itens.filter(x => x.group === grupo.name);
    if (F.soDestaque) bases = bases.filter(x => x.hl);
    if (q) bases = bases.filter(x => plano(x.nomeVisivel + ' ' + (x.pt || '')).includes(q));
    bases.sort((a, b) => (b.nivel || 0) - (a.nivel || 0) || rotulo(a).localeCompare(rotulo(b), 'pt-BR'));
    const armadura = grupo.gear && window.WorkbenchFiltro && window.WorkbenchFiltro.ARMADURAS.has(grupo.gear.cls);
    let corpo = '';
    if (armadura) {
      const grupos = {};
      for (const b of bases) (grupos[b.defesa || 'outra'] || (grupos[b.defesa || 'outra'] = [])).push(b);
      corpo = Object.keys(DEFESA).filter(k => grupos[k]).map(k =>
        '<div class="filtro-def"><b>' + DEFESA[k] + '</b>' + grupos[k].map(linhaBase).join('') + '</div>'
      ).join('');
    } else corpo = bases.map(linhaBase).join('');
    return '<div class="filtro-bases"><div class="filtro-bases-topo"><b>Bases</b><input id="filtroBuscaBase" type="search" placeholder="Buscar base" value="' + esc(F.buscaBase) + '"><label><input type="checkbox" id="filtroSoDestaque"' + (F.soDestaque ? ' checked' : '') + '> Só as que o filtro destaca</label></div>' + (corpo || '<p class="vazio">Nenhuma base nesta busca.</p>') + '</div>';
  }
  function linhaBase(b) {
    const e = efetivo(b);
    return '<div class="filtro-base' + (e.show ? '' : ' off') + '"><button type="button" data-fn="' + esc(b.name) + '">' + esc(rotulo(b)) + (b.nivel ? ' · ' + b.nivel : '') + (b.hl ? ' ★' : '') + '</button>' +
      '<button type="button" data-bshow="1" data-bn="' + esc(b.name) + '">Mostrar</button><button type="button" data-bshow="0" data-bn="' + esc(b.name) + '">Esconder</button></div>';
  }

  function alternarVisivel(nome) {
    const it = F.itens.find(x => x.name === nome);
    if (!it) return;
    F.sel = nome;
    if (efetivo(it).show) marcar(nome, { hide: true, show: false });
    else marcar(nome, { show: true, hide: false });
    const olho = document.querySelector('#filtroLista button[data-olho="' + CSS.escape(nome) + '"]');
    if (olho) olho.focus();
  }

  function marcar(nome, mudanca) {
    const atual = Object.assign({}, F.ov[nome] || {}, mudanca);
    if (mudanca.style) atual.style = Object.assign({}, (F.ov[nome] && F.ov[nome].style) || {}, mudanca.style);
    F.ov[nome] = atual;
    F.sujo = true;
    desenhar();
  }

  function onEditor(ev) {
    const it = itemSel();
    if (!it) return;
    if (ev.target.id === 'filtroVoltar') { delete F.ov[it.name]; F.sujo = true; desenhar(); return; }
    const show = ev.target.closest('button[data-fshow]');
    if (show) {
      if (show.dataset.fshow === '1') marcar(it.name, { show: true, hide: false });
      else marcar(it.name, { hide: true, show: false });
      return;
    }
    const tier = ev.target.closest('button[data-tier]');
    if (tier) { marcar(it.name, { tier: tier.dataset.tier, show: true, hide: false }); return; }
    const beam = ev.target.closest('button[data-beam]');
    if (beam) { marcar(it.name, { style: { effect: beam.dataset.beam ? { color: beam.dataset.beam, temp: false } : null } }); return; }
    const forma = ev.target.closest('button[data-forma]');
    if (forma) {
      const tam = Number($('filtroIconeTam') && $('filtroIconeTam').value);
      const cor = ($('filtroIconeCor') && $('filtroIconeCor').value) || 'White';
      marcar(it.name, { style: { icon: { size: tam >= 0 ? tam : 2, color: cor, shape: forma.dataset.forma } } });
      return;
    }
    const base = ev.target.closest('button[data-fn]');
    if (base) { F.sel = base.dataset.fn; desenhar(); return; }
    const bs = ev.target.closest('button[data-bshow]');
    if (bs) {
      const nome = bs.dataset.bn;
      if (bs.dataset.bshow === '1') { F.ov[nome] = Object.assign({}, F.ov[nome] || {}, { show: true, hide: false }); }
      else { F.ov[nome] = Object.assign({}, F.ov[nome] || {}, { hide: true, show: false }); }
      F.sujo = true;
      desenhar();
    }
  }

  function onEditorCampo(ev) {
    const it = itemSel();
    if (!it) return;
    const t = ev.target;
    if (t.id === 'filtroBuscaBase') { F.buscaBase = t.value; desenharEditor(); const campo = $('filtroBuscaBase'); if (campo) { campo.focus(); campo.setSelectionRange(campo.value.length, campo.value.length); } return; }
    if (t.id === 'filtroSoDestaque') { F.soDestaque = t.checked; desenharEditor(); return; }
    if (t.id === 'filtroFonte') { $('filtroFonteN').textContent = t.value; marcar(it.name, { style: { font: Number(t.value) } }); return; }
    if (t.id === 'filtroCorTexto') marcar(it.name, { style: { text: daHex(t.value) } });
    if (t.id === 'filtroCorBorda') marcar(it.name, { style: { border: daHex(t.value) } });
    if (t.id === 'filtroCorFundo') marcar(it.name, { style: { bg: daHex(t.value, 230) } });
    if (t.id === 'filtroAbaixo') {
      const n = Number(t.value);
      marcar(it.name, { hide: true, below: n >= 2 && n <= 100 ? n : undefined });
    }
    if (t.id === 'filtroSom' || t.id === 'filtroVol') {
      const id = Number($('filtroSom').value);
      marcar(it.name, { style: { sound: id ? { id, vol: Number($('filtroVol').value) } : null } });
    }
    if (t.id === 'filtroIconeTam' || t.id === 'filtroIconeCor') {
      const tam = Number($('filtroIconeTam').value);
      const atual = efetivo(it).style && efetivo(it).style.icon;
      marcar(it.name, { style: { icon: tam < 0 ? null : { size: tam, color: $('filtroIconeCor').value, shape: (atual && atual.shape) || 'Circle' } } });
    }
  }

  function desenharLevar() {
    const box = $('filtroPainelLevar');
    box.classList.toggle('oculto', !F.levar);
    if (!F.levar) return;
    const outros = F.lista.filter(f => f.id !== F.base);
    if (!outros.length) {
      box.innerHTML = '<p>Não há outro filtro na sua lista para receber estes ajustes.</p>' +
        '<button type="button" data-levar="fechar">Fechar</button>';
      return;
    }
    box.innerHTML = '<label>Levar os ajustes deste filtro para<select id="filtroDestino">' + outros.map(f => '<option value="' + esc(f.id) + '">' + esc(rotuloFiltro(f)) + '</option>').join('') + '</select></label>' +
      '<button type="button" class="principal" data-levar="ir">Levar e salvar</button>' +
      '<button type="button" data-levar="fechar">Cancelar</button>';
  }

  async function onLevar(ev) {
    const b = ev.target.closest('button[data-levar]');
    if (!b) return;
    if (b.dataset.levar === 'fechar') { F.levar = false; desenharLevar(); return; }
    if (b.dataset.levar !== 'ir' || !window.app) return;
    const destino = $('filtroDestino');
    if (!destino || !destino.value) { F.msg = 'Escolha o filtro que vai receber estes ajustes.'; desenhar(); return; }
    const r = await window.app.levarAjustesFiltro(destino.value, F.ov, 'merge');
    F.msg = r && r.ok ? ('Gravei ' + r.arquivo + '. Os ajustes deste filtro foram por cima dos ajustes do destino. O filtro original continua igual.') : ((r && r.error) || 'Não consegui levar os ajustes.');
    F.levar = false;
    desenhar();
  }

  function rotuloFiltro(f) {
    if (!f) return '';
    if (f.origem === 'filterblade') return f.nome + ' · Filterblade';
    if (!f.online) return f.nome + ' · arquivo local';
    return f.nome + (f.seguido ? ' · seguido' : ' · seu filtro');
  }

  function desenharTopo() {
    const sel = $('filtroBase');
    sel.innerHTML = F.lista.length
      ? F.lista.map(f => '<option value="' + esc(f.id) + '"' + (f.id === F.base ? ' selected' : '') + '>' + esc(rotuloFiltro(f)) + '</option>').join('')
      : '<option>Nenhum filtro na sua lista</option>';
    $('filtroBase').disabled = F.carregando;
    $('filtroSalvar').disabled = !F.dados || F.carregando;
    $('filtroApagar').disabled = !F.base || F.carregando;
    $('filtroLevar').disabled = F.carregando;
    $('filtroMsg').textContent = F.msg || (F.dados ? ('Gera ' + F.dados.saida + '. O filtro escolhido não é alterado.') : '');
  }

  function desenharApagar() {
    const box = $('filtroPainelApagar');
    box.classList.toggle('oculto', !F.apagar);
    if (!F.apagar) { box.innerHTML = ''; return; }
    const atual = F.lista.find(f => f.id === F.base);
    const nome = atual ? atual.nome : 'este filtro';
    const online = atual && atual.online
      ? ' Se ele ainda estiver inscrito no jogo, o jogo pode baixar de novo.'
      : '';
    box.innerHTML = '<p>Apagar <b>' + esc(nome) + '</b> da pasta do jogo? O arquivo sai do computador.' + online + '</p>' +
      '<button type="button" class="principal" data-apagar="ir">Apagar</button>' +
      '<button type="button" data-apagar="fechar">Cancelar</button>';
  }

  async function onApagar(ev) {
    const b = ev.target.closest('button[data-apagar]');
    if (!b) return;
    if (b.dataset.apagar === 'fechar') { F.apagar = false; desenharApagar(); return; }
    if (b.dataset.apagar !== 'ir') return;
    if (!window.app || !window.app.apagarFiltroJogo) { F.msg = 'No app, isto apaga o arquivo da pasta do jogo.'; F.apagar = false; desenhar(); return; }
    const r = await window.app.apagarFiltroJogo(F.base);
    F.apagar = false;
    if (!r || !r.ok) { F.msg = (r && r.error) || 'Não consegui apagar esse filtro.'; desenhar(); return; }
    F.base = '';
    F.dados = null;
    F.msg = 'Apaguei ' + (r.nome || 'o filtro') + '.';
    await abrir();
  }

  function desenhar() {
    desenharTopo();
    desenharCats();
    desenharCarga();
    desenharLista();
    desenharEditor();
    desenharLevar();
    desenharApagar();
  }

  function aplicarDados(r) {
    F.dados = r;
    F.base = r.id;
    F.ov = Object.assign({}, r.ajustes || {});
    F.itens = (r.itens || []).map(it => Object.assign({}, it));
    F.sel = F.itens.some(x => x.name === F.sel) ? F.sel : ((F.itens.find(x => x.cat === F.cat && !x.sub) || F.itens[0] || {}).name || '');
    F.sujo = false;
    F.erro = '';
  }

  function amostra() {
    return {
      id: 'local:exemplo.filter',
      saida: 'Workbench - exemplo.filter',
      ajustes: {},
      tiers: { currency: [{ tier: 's', show: true, style: { font: 40, text: [255, 255, 255, 255], bg: [80, 20, 20, 230], border: [255, 180, 80, 255] } }] },
      itens: [
        { name: 'Divine Orb', rotulo: 'Orbe Divino', pt: 'Orbe Divino', nomeVisivel: 'Divine Orb', cat: 'currency', type: 'currency', tier: 's', show: true, style: { font: 40, text: [255, 255, 255, 255], bg: [80, 20, 20, 230], border: [255, 180, 80, 255] } },
        { name: '@gear:rare:Rings', rotulo: 'Anéis · Raro', cat: 'gear', type: '@gear', tier: 'rare', show: true, gear: { rarity: 'rare', cls: 'Rings' }, style: { font: 32, text: [255, 255, 119, 255] } }
      ]
    };
  }

  async function abrirFiltro(id) {
    F.carregando = true;
    F.lendo = 'Lendo o filtro…';
    F.erro = '';
    desenhar();
    try {
      if (!window.app || !window.app.abrirFiltroJogo) {
        F.lista = [{ id: 'local:exemplo.filter', nome: 'exemplo', online: false }];
        aplicarDados(amostra());
        F.msg = 'Prévia do filtro. No app, a lista vem da pasta do jogo.';
      } else {
        const r = await window.app.abrirFiltroJogo(id);
        if (!r || !r.ok) { F.dados = null; F.itens = []; F.erro = (r && r.error) || 'Não consegui ler esse filtro.'; }
        else aplicarDados(r);
      }
    } catch (e) {
      F.erro = 'Não consegui ler esse filtro.';
    }
    F.carregando = false;
    desenhar();
  }

  async function salvar() {
    if (!F.dados) return;
    if (!window.app || !window.app.salvarFiltroJogo) { F.msg = 'No app, isto grava um filtro novo na pasta do jogo.'; desenharTopo(); return; }
    const r = await window.app.salvarFiltroJogo(F.base, F.ov);
    F.msg = r && r.ok
      ? ('Gravei ' + r.arquivo + '. O filtro original ficou igual.' + (r.novo ? ' No jogo, abra a lista de filtros uma vez para este arquivo aparecer.' : ''))
      : ((r && r.error) || 'Não consegui salvar o filtro.');
    if (r && r.ok) F.sujo = false;
    desenharTopo();
  }

  async function lerItem() {
    if (!window.app || !window.app.lerItemFiltro) { F.msg = 'No jogo, passe o mouse no item e use este botão.'; desenharTopo(); return; }
    const r = await window.app.lerItemFiltro();
    if (r && r.ok) escolherItem(r);
    else F.msg = (r && r.error) || 'Não consegui ler o item sob o mouse.';
    desenhar();
  }

  function escolherItem(info) {
    if (!info) return;
    const base = info.base || info.nome || '';
    const rar = info.raridade === 'raro' ? 'rare' : info.raridade === 'magico' ? 'magic' : info.raridade === 'normal' ? 'normal' : '';
    const achado = F.itens.find(it => it.name === info.nome || it.name === base || it.nomeVisivel === base || (it.gear && it.gear.base === base && (!rar || it.gear.rarity === rar)));
    if (achado) {
      F.cat = achado.sub ? 'all' : achado.cat;
      F.q = rotulo(achado);
      F.sel = achado.name;
      F.msg = '';
    } else {
      F.cat = 'all';
      F.q = base;
      F.msg = 'Esse item não tem um ajuste próprio nesta lista.';
    }
  }

  async function abrir() {
    montar();
    if (!window.app || !window.app.listarFiltrosJogo) {
      await abrirFiltro('local:exemplo.filter');
      return;
    }
    F.carregando = true;
    F.lendo = 'Lendo a lista de filtros…';
    F.erro = '';
    F.msg = '';
    desenhar();
    try {
      const lista = await window.app.listarFiltrosJogo();
      F.lista = (lista && lista.filtros) || [];
      if (!F.lista.length) {
        F.carregando = false;
        F.erro = (lista && lista.error) || 'Não achei filtros na sua conta nem na pasta do jogo.';
        F.dados = null;
        desenhar();
        return;
      }
      const ids = new Set(F.lista.map(f => f.id));
      const salvo = lista && lista.atual;
      const escolhido = (F.base && ids.has(F.base))
        ? F.base
        : (salvo && ids.has(salvo) ? salvo : F.lista[0].id);
      F.base = escolhido;
      await abrirFiltro(escolhido);
      if (lista && lista.aviso) { F.msg = lista.aviso; desenhar(); }
    } catch (e) {
      F.carregando = false;
      F.erro = 'Não consegui ler a lista de filtros.';
      F.dados = null;
      desenhar();
    }
  }

  document.querySelectorAll('button[data-vista="filtro"]').forEach(btn => btn.addEventListener('click', () => abrir()));
  window.abrirFiltroTela = abrir;
})();
