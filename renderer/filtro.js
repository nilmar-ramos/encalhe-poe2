// Lê um filtro de itens do PoE2, monta a lista que a aba Filtro edita
// e grava um filtro novo com os ajustes no topo. O arquivo original fica igual.
(function (root) {
  const FONTE_MAX = 45;
  const FONTE_MIN = 1;
  const CORES = ['Red', 'Green', 'Blue', 'Brown', 'White', 'Yellow', 'Cyan', 'Grey', 'Orange', 'Pink', 'Purple'];
  const FORMAS = ['Circle', 'Diamond', 'Hexagon', 'Square', 'Star', 'Triangle', 'Cross', 'Moon', 'Raindrop', 'Kite', 'Pentagon', 'UpsideDownHouse'];
  const EQUIPAMENTOS = [
    'Body Armours', 'Helmets', 'Gloves', 'Boots', 'Tower Shields', 'Targes', 'Crest Shields', 'Bucklers', 'Foci', 'Quivers',
    'Amulets', 'Rings', 'Belts', 'Jewels', 'Charms', 'Life Flasks', 'Mana Flasks',
    'One Hand Maces', 'Two Hand Maces', 'Quarterstaves', 'Spears', 'Sceptres', 'Staves', 'Wands', 'Bows', 'Crossbows', 'Talismans',
    'One Hand Swords', 'Two Hand Swords', 'Daggers', 'Traps', 'Flails', 'One Hand Axes', 'Two Hand Axes', 'Claws'
  ];
  const SO_SE_CITADO = new Set(['Flails', 'One Hand Axes', 'Two Hand Axes', 'Claws']);
  const RARIDADES = [['rare', 'Rare'], ['magic', 'Magic'], ['normal', 'Normal']];
  const WAYSTONES = 16;
  const ORDEM_RARIDADE = { normal: 0, magic: 1, rare: 2, unique: 3 };
  const COR_RARIDADE = { normal: [200, 200, 200, 255], magic: [136, 136, 255, 255], rare: [255, 255, 119, 255], unique: [175, 96, 37, 255] };
  const BOOL = /^(Corrupted|Mirrored|Identified|Fractured|HasImplicitMod|TwiceCorrupted|Sanctified)$/;
  const PULAR_TIPO = /^(leveling|decorators|hidelayer|gold|undefined)\b/;
  const POR_CLASSE = ['Expedition Logbook', 'Pinnacle Keys'];
  const ARMADURAS = new Set(['Body Armours', 'Helmets', 'Gloves', 'Boots', 'Tower Shields', 'Targes', 'Crest Shields', 'Bucklers']);
  const MARCA = '# Filtro gerado pelo Workbench';

  function limitar(v, lo, hi) {
    return Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));
  }
  function citados(s) {
    return [...String(s || '').matchAll(/"([^"]*)"/g)].map(m => m[1]);
  }
  function corRgba(partes) {
    const n = (partes || []).slice(0, 4).map(x => limitar(x, 0, 255));
    return n.length >= 3 ? [n[0], n[1], n[2], n.length > 3 ? n[3] : 255] : null;
  }
  function categoriaDoTipo(tipo) {
    const t = String(tipo || '');
    if (t === 'currency->essence' || /essence/.test(t)) return 'essences';
    if (t === 'currency->omen' || /omen|pressagio/.test(t)) return 'omens';
    if (/^currency\b/.test(t) || /currency|moeda/.test(t)) return 'currency';
    if (/^gems\b/.test(t) || /\bgem/.test(t)) return 'gems';
    if (/^uniques\b/.test(t) || /unique|unico/.test(t)) return 'uniques';
    if (/^(fragments|miscmapitemsextra|maplike|relics|verisium)\b/.test(t) || /fragment|tablet|relic|waystone|map/.test(t)) return 'fragments';
    if (/waystone/.test(t)) return 'waystones';
    return 'other';
  }
  function tipoDoComentario(comentario) {
    const texto = String(comentario || '').toLowerCase();
    const marcado = /\$type->(\S+)/.exec(comentario || '');
    if (marcado) return marcado[1];
    const tag = /\(([^)]+)\)\s*$/.exec(comentario || '');
    if (tag) return tag[1];
    if (/essence|essencia/.test(texto)) return 'essences';
    if (/omen|pressagio/.test(texto)) return 'omens';
    if (/unique|unico/.test(texto)) return 'uniques';
    if (/gem|gema/.test(texto)) return 'gems';
    if (/currency|gold|moeda/.test(texto)) return 'currency';
    if (/fragment|tablet|relic|breach|expedition|ritual|delirium|verisium/.test(texto)) return 'fragments';
    if (/waystone/.test(texto)) return 'waystones';
    return 'other';
  }
  function tierDoComentario(comentario) {
    const marcado = /\$tier->(\S+)/.exec(comentario || '');
    if (marcado) return marcado[1];
    const tag = /\(([^)]+)\)\s*$/.exec(comentario || '');
    if (tag) return tag[1].slice(0, 40);
    return String(comentario || '').replace(/^#\s*/, '').trim().slice(0, 40) || 'geral';
  }

  function parseFiltro(texto) {
    const linhas = String(texto || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    const meta = {};
    for (const l of linhas.slice(0, 24)) {
      const m = /^#(\w+):(.*)$/.exec(l.trim());
      if (m) meta[m[1]] = m[2].trim();
    }
    const blocks = [];
    let atual = null;
    for (const raw of linhas) {
      const l = raw.trim();
      const cabeca = /^(Show|Hide|Minimal)\b(.*)$/.exec(l);
      if (cabeca) {
        const comentario = cabeca[2] || '';
        atual = {
          show: cabeca[1] !== 'Hide',
          type: tipoDoComentario(comentario),
          tier: tierDoComentario(comentario),
          comentario,
          cond: [],
          act: [],
          bases: [],
          cont: false
        };
        blocks.push(atual);
        continue;
      }
      if (!atual || !l || l.startsWith('#')) continue;
      const corpo = l.replace(/\s+#.*$/, '');
      const chave = corpo.split(/\s/)[0];
      if (/^(Set|Play|Minimap|Custom|Disable|Enable)/.test(chave)) atual.act.push(corpo);
      else if (chave === 'Continue') atual.cont = true;
      else {
        atual.cond.push(corpo);
        if (chave === 'BaseType' && /^BaseType\s*(==)?\s*"/.test(corpo)) atual.bases.push(...citados(corpo));
      }
    }
    return { name: meta.name || '', meta, blocks };
  }

  function estiloDoBloco(acoes, inicio) {
    const s = inicio
      ? Object.assign({}, inicio)
      : { font: 32, text: null, border: null, bg: null, sound: null, effect: null, icon: null, dropSound: true };
    for (const a of acoes || []) {
      const p = a.split(/\s+/);
      const k = p[0];
      if (k === 'SetFontSize') s.font = limitar(p[1], FONTE_MIN, FONTE_MAX);
      else if (k === 'SetTextColor') s.text = corRgba(p.slice(1));
      else if (k === 'SetBorderColor') s.border = corRgba(p.slice(1));
      else if (k === 'SetBackgroundColor') s.bg = corRgba(p.slice(1));
      else if (k === 'PlayAlertSound' || k === 'PlayAlertSoundPositional') s.sound = { id: limitar(p[1], 1, 16), vol: limitar(p[2] === undefined ? 300 : p[2], 0, 300) };
      else if (k === 'PlayEffect') s.effect = p[1] === 'None' ? null : { color: CORES.includes(p[1]) ? p[1] : 'White', temp: p[2] === 'Temp' };
      else if (k === 'MinimapIcon') s.icon = limitar(p[1], -1, 2) < 0 ? null : { size: limitar(p[1], 0, 2), color: CORES.includes(p[2]) ? p[2] : 'White', shape: FORMAS.includes(p[3]) ? p[3] : 'Circle' };
      else if (k === 'DisableDropSound') s.dropSound = false;
    }
    return s;
  }

  function linhasDeEstilo(s) {
    const out = [];
    const estilo = s || {};
    out.push('SetFontSize ' + limitar(estilo.font, FONTE_MIN, FONTE_MAX));
    for (const [k, v] of [['SetTextColor', estilo.text], ['SetBorderColor', estilo.border], ['SetBackgroundColor', estilo.bg]]) {
      const c = corRgba(Array.isArray(v) ? v : []);
      if (c) out.push(k + ' ' + c.join(' '));
    }
    if (estilo.sound) out.push('PlayAlertSound ' + limitar(estilo.sound.id, 1, 16) + ' ' + limitar(estilo.sound.vol, 0, 300));
    if (estilo.effect && CORES.includes(estilo.effect.color)) out.push('PlayEffect ' + estilo.effect.color + (estilo.effect.temp ? ' Temp' : ''));
    if (estilo.icon && CORES.includes(estilo.icon.color) && FORMAS.includes(estilo.icon.shape)) {
      out.push('MinimapIcon ' + limitar(estilo.icon.size, 0, 2) + ' ' + estilo.icon.color + ' ' + estilo.icon.shape);
    }
    if (estilo.dropSound === false) out.push('DisableDropSound');
    return out;
  }

  function util(b) {
    return b && b.type && !PULAR_TIPO.test(b.type) && b.tier && b.tier !== 'restex';
  }
  function estreita(b) {
    return (b.cond || []).some(c => !/^(Class|BaseType|Rarity|AreaLevel\s*>)/.test(c));
  }
  function valoresDaCondicao(resto) {
    return resto.includes('"') ? citados(resto) : resto.split(/\s+/).filter(Boolean);
  }
  function condicaoVale(c, item) {
    const m = /^(\w+)\s*(==|!=|<=|>=|=|<|>)?\s*(.*)$/.exec(c);
    if (!m) return false;
    const chave = m[1];
    const op = m[2] || '';
    const vals = valoresDaCondicao(m[3] || '');
    if (!vals.length) return false;
    const cmp = (a, b) => (op === '<' ? a < b : op === '<=' ? a <= b : op === '>' ? a > b : op === '>=' ? a >= b : op === '!=' ? a !== b : a === b);
    if (chave === 'Class') {
      const bate = vals.some(v => (op === '==' || op === '!=' || !op ? item.cls === v : String(item.cls || '').includes(v)));
      return op === '!=' ? !bate : bate;
    }
    if (chave === 'Rarity') {
      const rs = vals.map(v => ORDEM_RARIDADE[String(v).toLowerCase()]).filter(x => x !== undefined);
      const r = ORDEM_RARIDADE[item.rarity];
      if (!rs.length || r === undefined) return false;
      if (!op || op === '=' || op === '==') return rs.includes(r);
      if (op === '!=') return !rs.includes(r);
      return cmp(r, rs[0]);
    }
    if (chave === 'BaseType') {
      if (!item.base) return false;
      const bate = vals.some(v => (op === '==' || op === '!=' || !op ? item.base === v : item.base.includes(v)));
      return op === '!=' ? !bate : bate;
    }
    if (item.num && chave in item.num) {
      const v = Number(vals[0]);
      return Number.isFinite(v) && item.num[chave] !== undefined && cmp(item.num[chave], v);
    }
    if (BOOL.test(chave) && /^(True|False)$/i.test(vals[0])) return /^False$/i.test(vals[0]);
    return false;
  }

  function visualDoItem(blocks, item) {
    let style = Object.assign({}, estiloDoBloco([]), { text: COR_RARIDADE[item.rarity] || COR_RARIDADE.normal });
    let show = true;
    for (const b of blocks || []) {
      if (!(b.cond || []).every(c => condicaoVale(c, item))) continue;
      style = estiloDoBloco(b.act, style);
      show = b.show;
      if (!b.cont) break;
    }
    return { show, style };
  }

  function mesmoVisual(a, b) {
    return a.show === b.show && JSON.stringify(a.style) === JSON.stringify(b.style);
  }

  function defesaDaBase(info) {
    const ar = Number(info && info.ar) || 0;
    const ev = Number(info && info.ev) || 0;
    const es = Number(info && info.es) || 0;
    const partes = [];
    if (ar) partes.push('ar');
    if (ev) partes.push('ev');
    if (es) partes.push('es');
    return partes.join('-') || 'outra';
  }

  function basesDaPagina(html) {
    const texto = String(html || '');
    const saida = [];
    const vistos = new Set();
    const re = /<a class="whiteitem [^"]*"[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g;
    let m;
    while ((m = re.exec(texto))) {
      const nome = m[2].trim();
      if (!nome || vistos.has(nome)) continue;
      vistos.add(nome);
      const trecho = texto.slice(m.index, m.index + 1800).replace(/<[^>]+>/g, ' ');
      const nivel = /(?:Level|Nível)\s+(\d+)/i.exec(trecho);
      const ar = /(?:Armour|Armadura)\s*:\s*(\d+)/i.exec(trecho);
      const ev = /(?:Evasion(?: Rating)?|Evasão)\s*:\s*(\d+)/i.exec(trecho);
      const es = /(?:Energy Shield|Escudo de Energia)\s*:\s*(\d+)/i.exec(trecho);
      saida.push({
        nome,
        slug: decodeURIComponent(m[1]).replace(/^.*\//, ''),
        nivel: nivel ? Number(nivel[1]) : 0,
        ar: ar ? Number(ar[1]) : 0,
        ev: ev ? Number(ev[1]) : 0,
        es: es ? Number(es[1]) : 0
      });
    }
    return saida;
  }

  function juntarGrupos(parsed, items, bases) {
    const porBase = new Map();
    const soltas = [];
    for (const b of parsed.blocks) {
      const bt = b.cond.filter(c => /^BaseType\b/.test(c));
      if (!bt.length) continue;
      if (bt.every(c => /^BaseType\s*==/.test(c))) {
        for (const n of b.bases) {
          if (!porBase.has(n)) porBase.set(n, []);
          porBase.get(n).push(b);
        }
      } else soltas.push(b);
    }
    const citadas = new Set(parsed.blocks.flatMap(b => b.cond.filter(c => /^Class\b/.test(c)).flatMap(citados)));
    RARIDADES.forEach(([rk, rn], ri) => {
      EQUIPAMENTOS.forEach((cls, ci) => {
        if (SO_SE_CITADO.has(cls) && !citadas.has(cls)) return;
        const num = { ItemLevel: 82, AreaLevel: 80, Quality: 0, Sockets: 0 };
        const look = visualDoItem(parsed.blocks, { cls, rarity: rk, num });
        const name = '@gear:' + rk + ':' + cls;
        const cond = ['Rarity ' + rn, 'Class == "' + cls + '"'];
        items.set(name, {
          name, type: '@gear', cat: 'gear', tier: rk, show: look.show, style: look.style,
          gear: { rarity: rk, cls }, cond, ord: ri * 100 + ci, narrow: false, rarity: '', block: -1
        });
        const lista = (bases && bases.get(cls)) || [];
        for (const baseInfo of lista) {
          const base = typeof baseInfo === 'string' ? baseInfo : baseInfo.nome;
          if (!base || base.length > 50 || /["\r\n]/.test(base)) continue;
          const it = { cls, rarity: rk, base, num };
          const named = (porBase.get(base) || []).concat(soltas);
          const bl = named.some(b => b.cond.every(c => condicaoVale(c, it))) ? visualDoItem(parsed.blocks, it) : look;
          const bn = '@base:' + rk + ':' + cls + ':' + base;
          const extra = typeof baseInfo === 'object' ? baseInfo : {};
          items.set(bn, {
            name: bn, type: '@base', cat: 'gear', tier: rk, show: bl.show, style: bl.style,
            gear: { rarity: rk, cls, base }, group: name, hl: !mesmoVisual(bl, look),
            cond: cond.concat(['BaseType == "' + base + '"']),
            ord: 1000 + ri * 100 + ci, narrow: false, rarity: '', block: -1,
            nivel: extra.nivel || 0, defesa: ARMADURAS.has(cls) ? defesaDaBase(extra) : '',
            pt: extra.pt || ''
          });
        }
      });
    });
    for (let n = WAYSTONES; n >= 1; n--) {
      const look = visualDoItem(parsed.blocks, { cls: 'Waystones', rarity: 'normal', num: { WaystoneTier: n, ItemLevel: 64 + n, AreaLevel: 80, Quality: 0 } });
      const name = '@way:' + n;
      items.set(name, {
        name, type: '@way', cat: 'waystones', tier: 'T' + n, show: look.show, style: look.style,
        way: n, cond: ['Class == "Waystones"', 'WaystoneTier == ' + n],
        ord: WAYSTONES - n, narrow: false, rarity: '', block: -1
      });
    }
  }

  function juntarPorClasse(parsed, items, bases) {
    const num = { ItemLevel: 82, AreaLevel: 80, Quality: 0 };
    for (const cls of POR_CLASSE) {
      const nomes = cls === 'Expedition Logbook' ? ['Expedition Logbook'] : ((bases && bases.get(cls)) || []).map(x => typeof x === 'string' ? x : x.nome);
      for (const name of nomes) {
        if (items.has(name) || !name || name.length > 90) continue;
        const it = { cls, rarity: 'normal', base: name, num };
        const i = parsed.blocks.findIndex(b => util(b) && !b.cont && b.cond.some(c => /^Class\b/.test(c)) && b.cond.every(c => condicaoVale(c, it)));
        if (i < 0) continue;
        const b = parsed.blocks[i];
        items.set(name, { name, type: b.type, cat: 'fragments', tier: b.tier, show: b.show, style: estiloDoBloco(b.act), narrow: false, rarity: '', block: i });
      }
    }
  }

  function montarModelo(parsed, bases) {
    const items = new Map();
    const tiers = new Map();
    parsed.blocks.forEach((b, i) => {
      if (!util(b)) return;
      if (!tiers.has(b.type)) tiers.set(b.type, []);
      const lista = tiers.get(b.type);
      if (!lista.some(t => t.tier === b.tier) && (b.bases.length || !estreita(b))) {
        lista.push({ tier: b.tier, show: b.show, style: estiloDoBloco(b.act) });
      }
      for (const name of b.bases) {
        const tinha = items.get(name);
        if (tinha && (!tinha.narrow || estreita(b))) continue;
        const rarity = b.cond.find(c => /^Rarity\b/.test(c)) || '';
        items.set(name, {
          name, type: b.type, cat: categoriaDoTipo(b.type), tier: b.tier,
          show: b.show, style: estiloDoBloco(b.act), narrow: estreita(b), rarity, block: i
        });
      }
    });
    juntarPorClasse(parsed, items, bases);
    if (items.has('Expedition Logbook')) items.get('Expedition Logbook').cat = 'fragments';
    juntarGrupos(parsed, items, bases);
    return { items, tiers };
  }

  function estiloVisivel(st) {
    const s = Object.assign({}, st, { font: Math.max((st && st.font) || 32, 32), dropSound: true });
    const alpha = c => (Array.isArray(c) ? (c[3] === undefined ? 255 : c[3]) : 0);
    if (alpha(s.bg) < 200) s.bg = [0, 0, 0, 230];
    if (alpha(s.border) < 200) s.border = s.text ? s.text.slice(0, 3).concat([255]) : [200, 200, 200, 255];
    return s;
  }

  function aplicarAjuste(model, name, ov) {
    const it = model.items.get(name);
    if (!it || !ov) return null;
    if (ov.hide) return { show: false, style: null, rarity: it.rarity, below: ov.below };
    let base = it;
    if (ov.tier && ov.tier !== it.tier) {
      const t = (model.tiers.get(it.type) || []).find(x => x.tier === ov.tier);
      if (t) base = t;
    }
    const forcado = ov.show === true && !base.show;
    const style = Object.assign({}, forcado ? estiloVisivel(base.style) : base.style, ov.style || {});
    return { show: base.show || forcado, style, rarity: it.rarity };
  }

  function ordemDoNome(nome) {
    if (String(nome).startsWith('@base:')) return 1;
    if (String(nome).startsWith('@gear:')) return 2;
    if (String(nome).startsWith('@way:')) return 3;
    return 0;
  }

  function gerarFiltro(texto, model, overrides) {
    const out = [
      MARCA + ': os ajustes ficam aqui em cima e o filtro base vem inteiro logo abaixo.',
      '# Para mudar, use a aba Filtro do Workbench.',
      ''
    ];
    let n = 0;
    const lista = Object.entries(overrides || {}).sort((a, b) => ordemDoNome(a[0]) - ordemDoNome(b[0]));
    for (const [name, ov] of lista) {
      if (!name || name.length > 90 || /["\r\n]/.test(name)) continue;
      const r = aplicarAjuste(model, name, ov);
      if (!r) continue;
      const it = model.items.get(name);
      out.push((r.show ? 'Show' : 'Hide') + ' # ajuste do Workbench');
      if (it.cond) {
        for (const c of it.cond) out.push('\t' + c);
        if (!r.show && r.below) out.push('\tItemLevel < ' + limitar(r.below, 2, 100));
      } else {
        out.push('\tBaseType == "' + name + '"');
        if (/^Rarity(\s*(==|=|<=|>=|<|>|!=))?(\s+"?\w+"?)+$/.test(r.rarity)) out.push('\t' + r.rarity);
      }
      if (r.show) for (const l of linhasDeEstilo(r.style)) out.push('\t' + l);
      else out.push('\tSetFontSize 18', '\tDisableDropSound');
      out.push('');
      n++;
    }
    out.push('#'.repeat(60), '');
    return { text: out.join('\n') + textoOriginal(texto), count: n };
  }

  function textoOriginal(texto) {
    const bruto = String(texto || '').replace(/^\uFEFF/, '');
    if (!bruto.startsWith(MARCA)) return bruto;
    const corte = bruto.indexOf('\n' + '#'.repeat(60) + '\n');
    if (corte < 0) return bruto;
    return bruto.slice(corte + 63).replace(/^\n/, '');
  }

  function limparAjustes(raw, model) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [name, ov] of Object.entries(raw).slice(0, 4000)) {
      if (!name || name.length > 90 || /[\r\n]/.test(name) || !ov || typeof ov !== 'object') continue;
      if (model && !model.items.has(name)) continue;
      const o = {};
      if (ov.hide === true) o.hide = true;
      else if (ov.show === true) o.show = true;
      if (o.hide && Number.isInteger(ov.below) && ov.below >= 2 && ov.below <= 100 && /^@(gear|base):/.test(name)) o.below = ov.below;
      if (typeof ov.tier === 'string' && /^[\w .:+-]{1,40}$/.test(ov.tier)) o.tier = ov.tier;
      if (ov.style && typeof ov.style === 'object') {
        const s = {};
        const st = ov.style;
        if (st.font !== undefined) s.font = limitar(st.font, FONTE_MIN, FONTE_MAX);
        for (const k of ['text', 'border', 'bg']) if (Array.isArray(st[k])) s[k] = corRgba(st[k]);
        for (const k of ['sound', 'effect', 'icon']) if (st[k] === null) s[k] = null;
        if (st.sound && typeof st.sound === 'object') s.sound = { id: limitar(st.sound.id, 1, 16), vol: limitar(st.sound.vol, 0, 300) };
        if (st.effect && CORES.includes(st.effect.color)) s.effect = { color: st.effect.color, temp: !!st.effect.temp };
        if (st.icon && CORES.includes(st.icon.color) && FORMAS.includes(st.icon.shape)) s.icon = { size: limitar(st.icon.size, 0, 2), color: st.icon.color, shape: st.icon.shape };
        if (Object.keys(s).length) o.style = s;
      }
      if (Object.keys(o).length) out[name] = o;
    }
    return out;
  }

  function nomeDoArquivo(nome) {
    const limpo = String(nome || '').replace(/[^\w ()+-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Filtro';
    return 'Workbench - ' + limpo + '.filter';
  }

  const api = {
    CORES, FORMAS, EQUIPAMENTOS, ARMADURAS, POR_CLASSE, WAYSTONES, MARCA,
    parseFiltro, estiloDoBloco, linhasDeEstilo, visualDoItem, condicaoVale,
    basesDaPagina, montarModelo, aplicarAjuste, gerarFiltro, limparAjustes,
    estiloVisivel, categoriaDoTipo, textoOriginal, nomeDoArquivo, defesaDaBase
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WorkbenchFiltro = api;
})(typeof window !== 'undefined' ? window : globalThis);
