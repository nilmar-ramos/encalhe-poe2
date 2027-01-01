// Casa os mods da peça com as faixas da página do poe2db.
// A página é consultada na hora. Não há tabela local de modificadores.
(function (root) {
  function normalizar(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  const PECAS = [
    { id: 'joia', label: 'Joia', slug: 'Jewels' },
    { id: 'fonte', label: 'Joia Coração da Fonte', slug: 'Heart_of_the_Well' },
    { id: 'anel', label: 'Anel', slug: 'Rings' },
    { id: 'amuleto', label: 'Amuleto', slug: 'Amulets' },
    { id: 'cinto', label: 'Cinto', slug: 'Belts' },
    { id: 'luvas', label: 'Luvas', slug: 'Gloves' },
    { id: 'botas', label: 'Botas', slug: 'Boots' },
    { id: 'capacete', label: 'Capacete', slug: 'Helmets' },
    { id: 'peitoral', label: 'Peitoral', slug: 'Body_Armours' },
    { id: 'escudo', label: 'Escudo', slug: 'Shields' },
    { id: 'foco', label: 'Foco', slug: 'Foci' },
    { id: 'varinha', label: 'Varinha', slug: 'Wands' },
    { id: 'cajado', label: 'Cajado', slug: 'Staves' },
    { id: 'arco', label: 'Arco', slug: 'Bows' },
    { id: 'besta', label: 'Besta', slug: 'Crossbows' },
    { id: 'lanca', label: 'Lança', slug: 'Spears' },
    { id: 'aljava', label: 'Aljava', slug: 'Quivers' }
  ];

  const CLASSE_PARA_PECA = {
    rings: 'anel', aneis: 'anel', ring: 'anel', anel: 'anel',
    amulets: 'amuleto', amuletos: 'amuleto', amulet: 'amuleto', amuleto: 'amuleto',
    belts: 'cinto', cintos: 'cinto', belt: 'cinto', cinto: 'cinto',
    gloves: 'luvas', luvas: 'luvas',
    boots: 'botas', botas: 'botas',
    helmets: 'capacete', elmos: 'capacete', helmet: 'capacete', elmo: 'capacete',
    'body armours': 'peitoral', peitorais: 'peitoral', 'body armour': 'peitoral', peitoral: 'peitoral',
    shields: 'escudo', escudos: 'escudo',
    foci: 'foco', focos: 'foco', focus: 'foco', foco: 'foco',
    wands: 'varinha', varinhas: 'varinha', wand: 'varinha', varinha: 'varinha',
    staves: 'cajado', cajados: 'cajado', staff: 'cajado', cajado: 'cajado',
    bows: 'arco', arcos: 'arco', bow: 'arco', arco: 'arco',
    crossbows: 'besta', bestas: 'besta', crossbow: 'besta', besta: 'besta',
    spears: 'lanca', lancas: 'lanca', spear: 'lanca', lanca: 'lanca',
    quivers: 'aljava', aljavas: 'aljava', quiver: 'aljava', aljava: 'aljava',
    jewels: 'joia', joias: 'joia', jewel: 'joia', joia: 'joia'
  };

  const PARADAS = {
    para: 1, com: 1, que: 1, uma: 1, dos: 1, das: 1, por: 1, mais: 1, seu: 1, sua: 1,
    the: 1, and: 1, you: 1, your: 1, this: 1, from: 1, while: 1, when: 1
  };

  function pecaPorId(id) {
    return PECAS.find(p => p.id === id) || PECAS[0];
  }

  function pecaDoItem(item) {
    if (!item) return '';
    const nome = normalizar(item.nome || '') + ' ' + normalizar(item.base || '');
    if (/coracao da fonte|heart of the well/.test(nome)) return 'fonte';
    return CLASSE_PARA_PECA[normalizar(item.classe)] || '';
  }

  function urlDaPeca(id, idioma) {
    const peca = pecaPorId(id);
    const lang = idioma === 'us' ? 'us' : 'br';
    return 'https://poe2db.tw/' + lang + '/' + peca.slug;
  }

  function valorDoTexto(texto) {
    const nums = String(texto || '').match(/\d+(?:[.,]\d+)?/g);
    if (!nums) return null;
    return parseFloat(nums[0].replace(',', '.'));
  }

  function tokens(texto) {
    return normalizar(texto)
      .replace(/\d+(?:[.,]\d+)?/g, ' ')
      .replace(/[^a-z% ]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 3 && !PARADAS[w]);
  }

  function modelo(desc) {
    return normalizar(desc).replace(/\(?\d+(?:[.,]\d+)?(?:\s*[—–-]\s*\d+(?:[.,]\d+)?)?\)?/g, '#').replace(/\s+/g, ' ').trim();
  }

  function parsePagina(html) {
    const texto = String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<span class="ndash">[\s\S]*?<\/span>/gi, '—')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(tr|p|div|li|h[1-6]|td|th)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&#8212;|&mdash;/g, '—')
      .replace(/&ccedil;/g, 'ç')
      .replace(/&atilde;/g, 'ã');
    const mods = [];
    texto.split('\n').forEach(linha => {
      const l = linha.replace(/\s+/g, ' ').trim();
      const m = l.match(/\((\d+(?:[.,]\d+)?)\s*[—–-]\s*(\d+(?:[.,]\d+)?)\)/);
      if (!m || l.length < 12 || l.length > 220) return;
      if (!/[a-zà-ÿ]{4}/i.test(l)) return;
      mods.push({
        desc: l,
        min: parseFloat(m[1].replace(',', '.')),
        max: parseFloat(m[2].replace(',', '.'))
      });
    });
    return mods;
  }

  function familias(mods) {
    const mapa = new Map();
    (mods || []).forEach(m => {
      const chave = modelo(m.desc);
      if (!mapa.has(chave)) mapa.set(chave, []);
      mapa.get(chave).push(m);
    });
    return mapa;
  }

  function numerosDoTexto(texto) {
    return (String(texto || '').match(/\d+(?:[.,]\d+)?/g) || []).map(n => parseFloat(n.replace(',', '.')));
  }

  function intervalos(desc) {
    const texto = String(desc || '');
    const saida = [];
    const re = /\((\d+(?:[.,]\d+)?)\s*[—–-]\s*(\d+(?:[.,]\d+)?)\)|(\d+(?:[.,]\d+)?)/g;
    let m;
    while ((m = re.exec(texto))) {
      if (m[3] != null) {
        const n = parseFloat(m[3].replace(',', '.'));
        saida.push({ min: n, max: n });
      } else {
        saida.push({ min: parseFloat(m[1].replace(',', '.')), max: parseFloat(m[2].replace(',', '.')) });
      }
    }
    return saida;
  }

  function clausulas(texto) {
    return String(texto || '').split(/\s*\/\s*/).map(s => s.trim()).filter(Boolean).length || 1;
  }

  function numeroCabe(n, faixa) {
    const baixo = Math.min(faixa.min, faixa.max);
    const alto = Math.max(faixa.min, faixa.max);
    return n >= baixo && n <= alto;
  }

  function numerosCabem(consulta, desc) {
    const nums = numerosDoTexto(consulta);
    if (!nums.length) return true;
    const faixas = intervalos(desc);
    if (!faixas.length) return true;
    if (nums.length === faixas.length) return nums.every((n, i) => numeroCabe(n, faixas[i]));
    return nums.every(n => faixas.some(f => numeroCabe(n, f)));
  }

  function casar(texto, mods) {
    const alvo = tokens(texto);
    if (!alvo.length || !mods || !mods.length) return null;
    let melhor = null;
    familias(mods).forEach(lista => {
      const desc = lista[0] && lista[0].desc;
      const palavras = new Set(tokens(desc));
      const juntos = alvo.filter(w => palavras.has(w));
      if (juntos.length < 2 && !(juntos.length === 1 && alvo.length <= 2)) return;
      const cobre = juntos.length / alvo.length;
      if (cobre < 0.45) return;
      const mesmas = clausulas(texto) === clausulas(desc) ? 1 : 0;
      const cabe = lista.some(f => numerosCabem(texto, f.desc)) ? 1 : 0;
      const nota = mesmas * 4 + cabe * 2 + cobre;
      if (!melhor || nota > melhor.nota || (nota === melhor.nota && juntos.length > melhor.juntos)) {
        melhor = { nota, juntos: juntos.length, lista };
      }
    });
    return melhor;
  }

  function faixaDaConsulta(fam, consulta) {
    const nums = numerosDoTexto(consulta);
    if (!fam || !nums.length) return null;
    const palavras = tokens(consulta);
    return (fam.faixas || []).find(f => {
      const desc = f && f.desc;
      if (palavras.length) {
        const set = new Set(tokens(desc));
        if (!palavras.every(w => set.has(w))) return false;
        if (clausulas(consulta) !== clausulas(desc)) return false;
      }
      return numerosCabem(consulta, desc);
    }) || null;
  }

  function familiaBate(fam, consulta) {
    const q = normalizar(consulta);
    if (!q) return true;
    if (!fam) return false;
    const textos = [fam.nome, fam.afixo].concat((fam.faixas || []).map(f => f && f.desc));
    if (textos.some(t => normalizar(t).indexOf(q) >= 0)) return true;
    const palavras = tokens(consulta);
    const nums = numerosDoTexto(consulta);
    if (!palavras.length && !nums.length) return false;
    return (fam.faixas || []).some(f => {
      const desc = f && f.desc;
      if (palavras.length) {
        const set = new Set(tokens(desc));
        if (!palavras.every(w => set.has(w))) return false;
        if (clausulas(consulta) !== clausulas(desc)) return false;
      } else if (!nums.length) {
        return false;
      }
      return numerosCabem(consulta, desc);
    });
  }

  function faixasUnicas(lista) {
    const vistas = new Set();
    const saida = [];
    lista.slice().sort((a, b) => b.max - a.max || b.min - a.min).forEach(f => {
      const k = f.min + '-' + f.max;
      if (vistas.has(k)) return;
      vistas.add(k);
      saida.push(f);
    });
    return saida;
  }

  function faixaQueCabe(texto, lista) {
    const palavras = tokens(texto);
    return (lista || []).find(f => {
      const desc = f && f.desc;
      if (!desc) return false;
      if (palavras.length) {
        const set = new Set(tokens(desc));
        if (!palavras.every(w => set.has(w))) return false;
        if (clausulas(texto) !== clausulas(desc)) return false;
      }
      return numerosCabem(texto, desc);
    }) || null;
  }

  function consultar(texto, mods, dica) {
    const hit = casar(texto, mods);
    if (!hit) return null;
    const valor = valorDoTexto(texto);
    const faixas = faixasUnicas(hit.lista);
    function resultado(i, f) {
      const baixo = Math.min(f.min, f.max), alto = Math.max(f.min, f.max);
      const nums = numerosDoTexto(texto);
      const naFaixa = nums.find(n => n >= baixo && n <= alto);
      const usado = naFaixa != null ? naFaixa : valor;
      const pos = usado != null && alto > baixo ? (usado - baixo) / (alto - baixo) : 1;
      return {
        tier: i + 1,
        total: faixas.length,
        min: baixo,
        max: alto,
        valor: usado,
        posicao: Math.round(Math.max(0, Math.min(1, pos)) * 100),
        nome: f.desc
      };
    }
    if (dica && dica.faixaMin != null && dica.faixaMax != null) {
      const alvoBaixo = Math.min(dica.faixaMin, dica.faixaMax);
      const alvoAlto = Math.max(dica.faixaMin, dica.faixaMax);
      for (let i = 0; i < faixas.length; i++) {
        const f = faixas[i];
        const baixo = Math.min(f.min, f.max), alto = Math.max(f.min, f.max);
        if (baixo === alvoBaixo && alto === alvoAlto) return resultado(i, f);
      }
    }
    if (valor == null) {
      return { nome: faixas[0].desc, semFaixa: true, total: faixas.length };
    }
    const cabe = faixaQueCabe(texto, hit.lista);
    if (cabe) {
      const i = faixas.findIndex(f => f.desc === cabe.desc || (f.min === cabe.min && f.max === cabe.max));
      if (i >= 0) return resultado(i, faixas[i]);
    }
    for (let i = 0; i < faixas.length; i++) {
      const f = faixas[i];
      const baixo = Math.min(f.min, f.max), alto = Math.max(f.min, f.max);
      if (valor >= baixo && valor <= alto) return resultado(i, f);
    }
    return { nome: faixas[0].desc, fora: true, total: faixas.length, valor };
  }

  function notaDaOpcao(info) {
    if (!info || info.semFaixa || info.fora || !info.tier) return 0;
    if (info.total <= 1) return 50 + (info.posicao / 100) * 5;
    return ((info.total - info.tier + 1) / info.total) * 70 + (info.posicao / 100) * 30;
  }

  function ranquear(opcoes, mods) {
    const lista = (opcoes || []).map(texto => {
      const tier = consultar(texto, mods);
      return { texto, tier, nota: Math.round(notaDaOpcao(tier) * 10) / 10 };
    });
    lista.sort((a, b) => b.nota - a.nota);
    const temTier = lista.some(o => o.tier && o.tier.tier);
    return lista.map((o, i) => Object.assign(o, { melhor: temTier && i === 0 && o.nota > 0 }));
  }

  function textoDaHtml(html) {
    return String(html || '')
      .replace(/<span class="ndash">[\s\S]*?<\/span>/gi, '—')
      .replace(/<br\s*\/?>/gi, ' / ')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&#8212;|&mdash;/g, '—')
      .replace(/&ccedil;/g, 'ç')
      .replace(/&atilde;/g, 'ã')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function faixaDaDesc(desc) {
    const m = String(desc || '').match(/\((\d+(?:[.,]\d+)?)\s*[—–-]\s*(\d+(?:[.,]\d+)?)\)/);
    if (m) return { min: parseFloat(m[1].replace(',', '.')), max: parseFloat(m[2].replace(',', '.')) };
    const n = valorDoTexto(desc);
    return n == null ? { min: 0, max: 0 } : { min: n, max: n };
  }

  function extrairModsView(html) {
    const texto = String(html || '');
    const start = texto.indexOf('new ModsView(');
    if (start < 0) return null;
    const i = start + 'new ModsView('.length;
    let depth = 0;
    for (let k = i; k < texto.length; k++) {
      const c = texto[k];
      if (c === '"') {
        k++;
        while (k < texto.length && texto[k] !== '"') {
          if (texto[k] === '\\') k++;
          k++;
        }
        continue;
      }
      if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) {
          try { return JSON.parse(texto.slice(i, k + 1)); } catch (e) { return null; }
        }
      }
    }
    return null;
  }

  function agruparFamilias(entradas) {
    const mapa = new Map();
    (entradas || []).forEach(e => {
      if (!mapa.has(e.familia)) mapa.set(e.familia, { nome: e.texto, afixo: e.afixo || '', faixas: [], nivel: 0 });
      const fam = mapa.get(e.familia);
      fam.faixas.push({
        desc: e.texto,
        min: e.min,
        max: e.max,
        nivel: e.nivel || 0,
        nome: e.afixo || '',
        disponivel: e.disponivel !== false
      });
    });
    return [...mapa.values()].map(f => {
      f.faixas.sort((a, b) => b.nivel - a.nivel || b.max - a.max);
      const melhor = f.faixas[0];
      f.nome = melhor ? melhor.desc : f.nome;
      f.afixo = (melhor && melhor.nome) || f.afixo;
      f.nivel = melhor ? melhor.nivel : 0;
      f.total = f.faixas.length;
      return f;
    }).filter(f => f.total > 0).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
  }

  const TITULOS_LISTA = {
    breach_otherworldly: 'Sobrenaturais',
    breach_minion: 'Gênese · lacaios',
    breach_caster: 'Gênese · conjurador',
    Otherworldly: 'Sobrenaturais',
    'Genesis Tree Minion': 'Gênese · lacaios',
    'Genesis Tree Caster': 'Gênese · conjurador',
    Essence: 'Essências',
    'Perfect Essence / Alloy': 'Essências perfeitas'
  };

  function tituloDaLista(obj, chave, reserva) {
    if (TITULOS_LISTA[chave]) return TITULOS_LISTA[chave];
    const bruto = obj && obj.config && obj.config[chave] && obj.config[chave].title;
    const texto = textoDaHtml(bruto);
    if (TITULOS_LISTA[texto]) return TITULOS_LISTA[texto];
    return texto || reserva;
  }

  function entradasDaLista(arr, nivelItem, origem, juntarNome) {
    const saida = [];
    (arr || []).forEach(m => {
      const nivel = Number(m && m.Level) || 1;
      if (nivelItem && nivel > nivelItem) return;
      const texto = textoDaHtml(m && m.str);
      if (!texto) return;
      const faixa = faixaDaDesc(texto);
      const tipo = String(m && m.ModGenerationTypeID || '');
      const afixo = textoDaHtml(m && m.Name);
      const familia = [
        origem || '',
        (m && m.ModFamilyList || []).join('|') || modelo(texto),
        tipo,
        juntarNome ? afixo : ''
      ].join('|');
      saida.push({
        familia,
        texto,
        afixo,
        nivel,
        min: faixa.min,
        max: faixa.max,
        tipo,
        disponivel: true
      });
    });
    return saida;
  }

  function grupoDaLista(id, titulo, ajuda, entradas) {
    const prefixos = agruparFamilias(entradas.filter(e => e.tipo === '1'));
    const sufixos = agruparFamilias(entradas.filter(e => e.tipo === '2'));
    if (prefixos.length || sufixos.length) {
      return { id, titulo, ajuda, modo: 'colunas', prefixos, sufixos, familias: [] };
    }
    const familias = agruparFamilias(entradas);
    if (!familias.length) return null;
    return { id, titulo, ajuda, modo: 'lista', prefixos: [], sufixos: [], familias };
  }

  function poolDoModsView(obj, nivelItem) {
    const grupos = [];
    const normal = grupoDaLista(
      'normal',
      'Prefixos e sufixos',
      'Prefixo entra na frente do nome. Sufixo entra no fim. Clique numa linha para ver todas as faixas deste nível.',
      entradasDaLista(obj && obj.normal, nivelItem, 'normal', false)
    );
    if (normal) grupos.push(normal);

    const extras = [
      ['desecrated', 'Profanados', 'Estes só entram pela profanação. No Poço das Almas, as 3 opções também podem ser prefixos ou sufixos normais do mesmo lado.'],
      ['bloodmark', 'Marcas de sangue', 'Estes entram com a marca de sangue.'],
      ['essence', 'Essências', 'Cada linha é o que aquela essência coloca na peça.'],
      ['perfect_essence', 'Essências perfeitas', 'Cada linha é o que aquela essência perfeita ou liga coloca na peça.'],
      ['corrupted', 'Corrompidos', 'Estes podem vir quando a peça é corrompida.'],
      ['corruption_upgrade', 'Corrupção aprimorada', 'Estes vêm do aprimoramento da corrupção.']
    ];
    extras.forEach(item => {
      const grupo = grupoDaLista(
        item[0],
        item[1],
        item[2],
        entradasDaLista(obj && obj[item[0]], nivelItem, item[0], item[0] === 'essence' || item[0] === 'perfect_essence')
      );
      if (grupo) grupos.push(grupo);
    });

    const outras = [
      'marksman', 'decay', 'breach_otherworldly', 'breach_minion', 'breach_caster',
      'rotmother', 'chronomancy', 'soul', 'destruction', 'berserking', 'liquid'
    ];
    outras.forEach(chave => {
      const grupo = grupoDaLista(
        chave,
        tituloDaLista(obj, chave, chave),
        'Clique numa linha para ver todas as faixas desta lista.',
        entradasDaLista(obj && obj[chave], nivelItem, chave, false)
      );
      if (grupo) grupos.push(grupo);
    });

    const encaixes = [];
    [
      ['Rune', 'Rune'],
      ['UniqueRune', 'UniqueRune'],
      ['SoulCore', 'SoulCore'],
      ['Idol', 'Idol'],
      ['AbyssalEye', 'AbyssalEye']
    ].forEach(par => {
      entradasDaLista(obj && obj[par[0]], nivelItem, par[1], true).forEach(e => encaixes.push(e));
    });
    entradasDaLista(obj && obj.bonded, nivelItem, 'bonded', true).forEach(e => {
      encaixes.push(Object.assign({}, e, {
        afixo: e.afixo ? 'Vínculo · ' + e.afixo : 'Vínculo',
        familia: 'vinculo|' + e.familia
      }));
    });
    const grupoEncaixe = grupoDaLista(
      'encaixes',
      'Runas e encaixes',
      'Estas linhas entram no encaixe da peça. O vínculo mostra o bônus extra da runa.',
      encaixes
    );
    if (grupoEncaixe) grupos.push(grupoEncaixe);

    const conhecidas = {
      baseitem: 1, config: 1, gen: 1, opt: 1, normal: 1, desecrated: 1, bloodmark: 1,
      essence: 1, perfect_essence: 1, corrupted: 1, corruption_upgrade: 1, bonded: 1,
      Rune: 1, UniqueRune: 1, SoulCore: 1, Idol: 1, AbyssalEye: 1
    };
    outras.forEach(chave => { conhecidas[chave] = 1; });
    Object.keys(obj || {}).forEach(chave => {
      if (conhecidas[chave] || !Array.isArray(obj[chave]) || !obj[chave].length) return;
      const grupo = grupoDaLista(
        chave,
        tituloDaLista(obj, chave, chave),
        'Clique numa linha para ver todas as faixas desta lista.',
        entradasDaLista(obj[chave], nivelItem, chave, true)
      );
      if (grupo) grupos.push(grupo);
    });

    const base = grupos.find(g => g.id === 'normal') || { prefixos: [], sufixos: [] };
    return { prefixos: base.prefixos || [], sufixos: base.sufixos || [], grupos };
  }

  function poolDaTabela(html) {
    const bloco = String(html || '');
    const prefixos = [];
    const sufixos = [];
    const re = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
    let m;
    while ((m = re.exec(bloco))) {
      const cell = m[1];
      const tipo = /badge[^>]*>\s*(?:Prefixo|Prefix)\s*</i.test(cell) ? '1'
        : /badge[^>]*>\s*(?:Sufixo|Suffix)\s*</i.test(cell) ? '2' : '';
      if (!tipo) continue;
      const texto = textoDaHtml(cell.replace(/<span class="badge[\s\S]*?<\/span>/gi, ' ').replace(/<div[\s\S]*?<\/div>/gi, ' '));
      if (!texto) continue;
      const faixa = faixaDaDesc(texto);
      (tipo === '1' ? prefixos : sufixos).push({
        familia: modelo(texto) + '|' + tipo,
        texto,
        afixo: '',
        nivel: 0,
        min: faixa.min,
        max: faixa.max,
        tipo,
        disponivel: true
      });
    }
    const grupo = {
      id: 'normal',
      titulo: 'Prefixos e sufixos',
      ajuda: 'Prefixo entra na frente do nome. Sufixo entra no fim. Clique numa linha para ver todas as faixas deste nível.',
      modo: 'colunas',
      prefixos: agruparFamilias(prefixos),
      sufixos: agruparFamilias(sufixos),
      familias: []
    };
    return { prefixos: grupo.prefixos, sufixos: grupo.sufixos, grupos: grupo.prefixos.length || grupo.sufixos.length ? [grupo] : [] };
  }

  function nomeDoAfixoJoia(html) {
    const bruto = textoDaHtml(html);
    const forma = bruto.match(/\{([^{}]+)\}/);
    return forma ? forma[1] : bruto;
  }

  function ladoDaJoia(texto) {
    const n = normalizar(texto);
    if (n === 'prefix' || n === 'prefixo' || n.indexOf('prefix') >= 0) return '1';
    if (n === 'suffix' || n === 'sufixo' || n.indexOf('suffix') >= 0 || n.indexOf('sufixo') >= 0) return '2';
    return '';
  }

  function poolDasTabelasDeJoia(html, nivelItem) {
    const bloco = String(html || '');
    const grupos = [];
    const reCard = /<h5 class="card-header">([\s\S]*?)<\/h5>([\s\S]*?)(?=<h5 class="card-header">|$)/gi;
    let card;
    while ((card = reCard.exec(bloco))) {
      const titulo = textoDaHtml(card[1]);
      const corpo = card[2] || '';
      if (!/<table\b/i.test(corpo)) continue;
      const cabeca = textoDaHtml((corpo.match(/<thead\b[\s\S]*?<\/thead>/i) || [''])[0]);
      const tabelaJoia = /pre\s*\/\s*suf/i.test(cabeca) || (/nome/i.test(cabeca) && /desc/i.test(cabeca));
      if (!tabelaJoia) continue;
      const desecrated = /desecrated|profan/i.test(titulo);
      const corrupted = /corrupt|corromp/i.test(titulo);
      const heart = /cora[cç][aã]o da fonte|heart of the well/i.test(titulo);
      if (!desecrated && !corrupted && !heart && !/jewel mods|joias mods|modificadores/i.test(titulo)) continue;
      const entradas = [];
      const reRow = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
      let row;
      let primeira = true;
      while ((row = reRow.exec(corpo))) {
        if (primeira) { primeira = false; continue; }
        const cells = [];
        const reCell = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
        let cell;
        while ((cell = reCell.exec(row[1]))) cells.push(cell[1]);
        if (cells.length < 2) continue;
        const ladoTexto = cells.length >= 4 ? textoDaHtml(cells[2]) : textoDaHtml(cells[cells.length >= 3 ? 1 : 0]);
        const descHtml = cells[cells.length - 1].replace(/<span\b[^>]*class="[^"]*\bbadge\b[^"]*"[\s\S]*?<\/span>/gi, ' ');
        const desc = textoDaHtml(descHtml);
        const nivel = cells.length >= 4 ? Number(textoDaHtml(cells[1])) || 1 : 1;
        if (!desc || desc.length < 4) continue;
        if (nivelItem && nivel > nivelItem) continue;
        const tipo = corrupted ? '' : ladoDaJoia(ladoTexto || textoDaHtml(cells[0]));
        if (!corrupted && !tipo) continue;
        entradas.push({
          familia: modelo(desc) + '|' + (tipo || 'corrompido'),
          texto: desc,
          afixo: cells.length >= 4 ? nomeDoAfixoJoia(cells[0]) : '',
          nivel,
          min: faixaDaDesc(desc).min,
          max: faixaDaDesc(desc).max,
          tipo: tipo || 'corrompido',
          disponivel: true
        });
      }
      if (!entradas.length) continue;
      if (corrupted) {
        const grupo = grupoDaLista('corrupted', 'Corrompidos', 'Estes podem vir quando a peça é corrompida.', entradas);
        if (grupo) grupos.push(grupo);
      } else if (desecrated) {
        const grupo = grupoDaLista('desecrated', 'Profanados', 'Estes só entram pela profanação. No Poço das Almas, as 3 opções também podem ser prefixos ou sufixos normais do mesmo lado.', entradas);
        if (grupo) grupos.push(grupo);
      } else {
        const grupo = grupoDaLista('normal', 'Prefixos e sufixos', 'Prefixo entra na frente do nome. Sufixo entra no fim. Clique numa linha para ver todas as faixas deste nível.', entradas);
        if (grupo) grupos.push(grupo);
      }
    }
    if (!grupos.length) return null;
    const ordem = { normal: 0, desecrated: 1, corrupted: 2 };
    grupos.sort((a, b) => (ordem[a.id] == null ? 9 : ordem[a.id]) - (ordem[b.id] == null ? 9 : ordem[b.id]));
    const base = grupos.find(g => g.id === 'normal') || grupos[0];
    return { prefixos: base.prefixos || [], sufixos: base.sufixos || [], grupos };
  }

  function poolDaPagina(html, nivelItem) {
    const view = extrairModsView(html);
    if (view && ((Array.isArray(view.normal) && view.normal.length) || Object.keys(view).some(k => Array.isArray(view[k]) && view[k].length))) {
      return poolDoModsView(view, nivelItem);
    }
    const joia = poolDasTabelasDeJoia(html, nivelItem);
    if (joia && poolTemConteudo(joia)) return joia;
    return poolDaTabela(html);
  }

  function familiasDoGrupo(grupo) {
    if (!grupo) return [];
    if (grupo.modo === 'lista') return grupo.familias || [];
    return [].concat(grupo.prefixos || [], grupo.sufixos || []);
  }

  function faixasDoPool(pool) {
    const saida = [];
    const grupos = (pool && pool.grupos && pool.grupos.length)
      ? pool.grupos
      : [{ prefixos: pool && pool.prefixos, sufixos: pool && pool.sufixos, modo: 'colunas' }];
    grupos.forEach(grupo => {
      familiasDoGrupo(grupo).forEach(fam => {
        (fam.faixas || []).forEach(f => saida.push(f));
      });
    });
    return saida;
  }

  function consultarNoPool(texto, pool, dica) {
    const grupos = (pool && pool.grupos && pool.grupos.length)
      ? pool.grupos
      : [{ prefixos: pool && pool.prefixos, sufixos: pool && pool.sufixos, modo: 'colunas', familias: [] }];
    let melhor = null;
    grupos.forEach(grupo => {
      familiasDoGrupo(grupo).forEach(fam => {
        const hit = casar(texto, fam.faixas);
        if (!hit) return;
        if (!melhor || hit.nota > melhor.nota || (hit.nota === melhor.nota && hit.juntos > melhor.juntos)) {
          melhor = { nota: hit.nota, juntos: hit.juntos, faixas: fam.faixas };
        }
      });
    });
    if (!melhor) return consultar(texto, faixasDoPool(pool), dica);
    return consultar(texto, melhor.faixas, dica);
  }

  function chaveDoMod(texto) {
    return tokens(texto).slice().sort().join('\0');
  }

  function familiaCasa(fam, m) {
    const texto = String((m && m.texto) || m || '');
    const chave = chaveDoMod(texto);
    if (!chave || !fam) return false;
    const mesmas = chaveDoMod(fam.nome) === chave || (fam.faixas || []).some(f => chaveDoMod(f.desc) === chave);
    if (!mesmas) return false;
    const faixas = fam.faixas || [];
    if (!faixas.length) return true;
    return faixas.some(f => numerosCabem(texto, f && f.desc));
  }

  function ehRuna(m) {
    const tipo = String((m && m.tipo) || '');
    return tipo === 'rune' || tipo === 'runico' || tipo === 'runa';
  }

  function modsDoGrupo(grupo, mods) {
    const encaixe = grupo && grupo.id === 'encaixes';
    return (mods || []).filter(m => {
      if (!m || m.implicito) return false;
      return encaixe ? ehRuna(m) : !ehRuna(m);
    });
  }

  function marcarFamilias(lista, mods) {
    return (lista || []).map(fam => {
      const naPeca = (mods || []).some(m => familiaCasa(fam, m));
      return Object.assign({}, fam, { naPeca });
    });
  }

  function marcarPool(pool, mods) {
    const grupos = ((pool && pool.grupos) || []).map(grupo => {
      const doGrupo = modsDoGrupo(grupo, mods);
      return Object.assign({}, grupo, {
        prefixos: marcarFamilias(grupo.prefixos, doGrupo),
        sufixos: marcarFamilias(grupo.sufixos, doGrupo),
        familias: marcarFamilias(grupo.familias, doGrupo)
      });
    });
    const base = grupos.find(g => g.id === 'normal') || {
      prefixos: marcarFamilias(pool && pool.prefixos, modsDoGrupo({ id: 'normal' }, mods)),
      sufixos: marcarFamilias(pool && pool.sufixos, modsDoGrupo({ id: 'normal' }, mods))
    };
    return { prefixos: base.prefixos || [], sufixos: base.sufixos || [], grupos };
  }

  function poolTemConteudo(pool) {
    if (!pool) return false;
    if ((pool.prefixos && pool.prefixos.length) || (pool.sufixos && pool.sufixos.length)) return true;
    return ((pool.grupos || []).some(g => familiasDoGrupo(g).length));
  }

  function opcoesDoPoco(texto, pool) {
    const linhas = String(texto || '').split(/\r?\n/).map(l => {
      const limpa = l.replace(/\s+/g, ' ').trim()
        .replace(/(aumentad[oa]s?\s+em\s+)(\d{1,3})96\b/ig, '$1$2%')
        .replace(/\b(\d{1,3})\s*0\s*[\/⁄]\s*0\b/g, '$1%');
      const critico = /[A-ZÁÉÍÓÚ]{3,}/.test(limpa) ? 'CRÍTICO' : 'crítico';
      return limpa.replace(/cr[iíì]t[iíìl]c[oó]/gi, critico);
    }).filter(Boolean)
      .filter(l => !/^(?:o\s+)?(?:confirmar|confirm|po[cç]o das almas|well of souls|manter sem revelar|keep unrevealed)$/i.test(l));
    const juntas = [];
    linhas.forEach(linha => {
      if (/^[+\-]?\d+(?:[.,]\d+)?\s*%?$/.test(linha)) {
        for (let i = juntas.length - 1; i >= 0; i--) {
          if (!/\d/.test(juntas[i]) && /[A-Za-zÀ-ÿ]{3,}/.test(juntas[i])) {
            juntas[i] = juntas[i] + ' ' + linha;
            return;
          }
        }
      }
      const anterior = juntas[juntas.length - 1];
      const valorQuebrado = /^[+\-]?\d+(?:[.,]\d+)?\s*%?$/.test(linha) || /^(?:aumentad[oa]s?|reduzid[oa]s?)\s+em\s+[+\-]?\d+(?:[.,]\d+)?\s*%?$/i.test(linha);
      if (anterior && !/\d/.test(anterior) && /[A-Za-zÀ-ÿ]{3,}/.test(anterior) && valorQuebrado) {
        juntas[juntas.length - 1] = anterior + ' ' + linha;
        return;
      }
      juntas.push(linha);
    });
    const saida = [];
    juntas.forEach(linha => {
      const anterior = saida[saida.length - 1];
      if (anterior && anterior.indexOf(' / ') < 0 && /\d/.test(linha) && /[A-Za-zÀ-ÿ]{3,}/.test(anterior)) {
        const junto = anterior + ' / ' + linha;
        const juntoHit = pool ? avaliarOpcaoDoPoco(junto, pool) : null;
        const juntoHibrido = !!(juntoHit && juntoHit.achou && clausulas(juntoHit.faixa || junto) === 2);
        if (juntoHibrido) {
          const primeiro = avaliarOpcaoDoPoco(anterior, pool);
          const segundo = avaliarOpcaoDoPoco(linha, pool);
          const primeiroFraco = !primeiro.achou || !!(primeiro.tier && primeiro.tier.semFaixa);
          const segundoFraco = !segundo.achou || !!(segundo.tier && segundo.tier.semFaixa);
          if (primeiroFraco || segundoFraco) {
            saida[saida.length - 1] = junto;
            return;
          }
        } else if (!pool && /^\+/.test(linha) && /aumentad/i.test(anterior)) {
          saida[saida.length - 1] = junto;
          return;
        }
      }
      saida.push(linha);
    });
    return saida;
  }

  function clausulasDaFamilia(fam) {
    const desc = (fam && fam.faixas && fam.faixas[0] && fam.faixas[0].desc) || (fam && fam.nome) || '';
    return clausulas(desc);
  }

  function familiaCabeNoPoco(fam, texto) {
    return familiaBate(fam, texto) && clausulas(texto) === clausulasDaFamilia(fam);
  }

  function melhorNoGrupo(texto, grupo) {
    if (!grupo) return null;
    let melhor = null;
    [['prefixo', grupo.prefixos], ['sufixo', grupo.sufixos]].forEach(par => {
      (par[1] || []).forEach(fam => {
        if (!familiaCabeNoPoco(fam, texto)) return;
        const faixa = faixaDaConsulta(fam, texto);
        const nota = faixa ? 2 : 1;
        if (!melhor || nota > melhor.nota) melhor = { nota, lado: par[0], fam, faixa };
      });
    });
    if (!melhor && grupo.modo === 'lista') {
      (grupo.familias || []).forEach(fam => {
        if (!familiaCabeNoPoco(fam, texto)) return;
        const faixa = faixaDaConsulta(fam, texto);
        const nota = faixa ? 2 : 1;
        if (!melhor || nota > melhor.nota) melhor = { nota, lado: '', fam, faixa };
      });
    }
    return melhor;
  }

  function distanciaTexto(a, b) {
    const esq = String(a || '');
    const dir = String(b || '');
    if (esq === dir) return 0;
    const linha = [];
    for (let j = 0; j <= dir.length; j++) linha[j] = j;
    for (let i = 1; i <= esq.length; i++) {
      let anterior = linha[0];
      linha[0] = i;
      for (let j = 1; j <= dir.length; j++) {
        const guardado = linha[j];
        const custo = esq[i - 1] === dir[j - 1] ? 0 : 1;
        linha[j] = Math.min(linha[j] + 1, linha[j - 1] + 1, anterior + custo);
        anterior = guardado;
      }
    }
    return linha[dir.length];
  }
  function gruposDoPoco(pool) {
    const grupos = (pool && pool.grupos) || [];
    const normal = grupos.find(g => g.id === 'normal') || {
      id: 'normal',
      prefixos: pool && pool.prefixos,
      sufixos: pool && pool.sufixos
    };
    return [
      { lista: 'Profanados', grupo: grupos.find(g => g.id === 'desecrated') },
      { lista: 'Prefixos e sufixos', grupo: normal }
    ];
  }
  function familiasDoPoco(pool) {
    const saida = [];
    gruposDoPoco(pool).forEach(item => {
      const grupo = item.grupo;
      if (!grupo) return;
      [['prefixo', grupo.prefixos], ['sufixo', grupo.sufixos]].forEach(par => {
        (par[1] || []).forEach(fam => saida.push({ lista: item.lista, lado: par[0], fam }));
      });
      if (grupo.modo === 'lista') {
        (grupo.familias || []).forEach(fam => saida.push({ lista: item.lista, lado: '', fam }));
      }
    });
    return saida;
  }
  function palavrasMod(texto) {
    return normalizar(texto).replace(/0/g, 'o').replace(/[^a-z]+/g, ' ').split(/\s+/)
      .filter(w => w.length >= 4 && !PARADAS[w]);
  }
  function vocabularioDaFamilia(fam) {
    const vocab = [];
    [fam && fam.nome].concat(((fam && fam.faixas) || []).map(f => f && f.desc)).forEach(desc => {
      palavrasMod(desc).forEach(w => { if (vocab.indexOf(w) < 0) vocab.push(w); });
    });
    return vocab;
  }
  function palavraCorrigida(palavra, vocab) {
    if (vocab.indexOf(palavra) >= 0) return palavra;
    const perto = vocab.filter(w => distanciaTexto(palavra, w) === 1);
    return perto.length === 1 ? perto[0] : '';
  }
  function melhorAproximado(texto, pool) {
    const palavras = palavrasMod(texto);
    if (!palavras.length) return null;
    const limpo = String(texto || '').replace(/([A-Za-zÀ-ÿ])0/g, '$1o').replace(/0([A-Za-zÀ-ÿ])/g, 'o$1');
    const nums = numerosDoTexto(limpo);
    const candidatos = familiasDoPoco(pool).map(item => {
      const vocab = vocabularioDaFamilia(item.fam);
      const corrigidas = palavras.map(p => palavraCorrigida(p, vocab));
      if (corrigidas.some(p => !p)) return null;
      if (clausulas(limpo) !== clausulasDaFamilia(item.fam)) return null;
      const faixa = (item.fam.faixas || []).find(f => numerosCabem(limpo, f && f.desc)) || null;
      if (nums.length && !faixa) return null;
      const dist = corrigidas.reduce((soma, p, i) => soma + (p === palavras[i] ? 0 : 1), 0);
      return { lista: item.lista, lado: item.lado, fam: item.fam, faixa, dist };
    }).filter(Boolean).sort((a, b) => a.dist - b.dist);
    if (!candidatos.length) return null;
    if (candidatos[1] && candidatos[1].fam !== candidatos[0].fam && candidatos[1].dist === candidatos[0].dist) return null;
    return candidatos[0];
  }
  function formaDaFamilia(fam, chave) {
    const textos = [fam && fam.nome].concat(((fam && fam.faixas) || []).map(f => f && f.desc));
    for (let i = 0; i < textos.length; i++) {
      const partes = String(textos[i] || '').split(/[^A-Za-zÀ-ÿ]+/);
      for (let j = 0; j < partes.length; j++) {
        if (normalizar(partes[j]) === chave) return partes[j];
      }
    }
    return chave;
  }
  function corrigirPelaFamilia(texto, fam) {
    const vocab = vocabularioDaFamilia(fam);
    const maiuscula = /[A-ZÁÉÍÓÚ]{3,}/.test(String(texto || ''));
    return String(texto || '').replace(/[A-Za-zÀ-ÿ0-9]+/g, palavra => {
      if (!/[A-Za-zÀ-ÿ]/.test(palavra)) return palavra;
      const bruto = normalizar(palavra);
      const chave = bruto.replace(/0/g, 'o');
      if (chave.length < 4) return palavra;
      const certa = palavraCorrigida(chave, vocab);
      if (!certa || certa === bruto) return palavra;
      const forma = formaDaFamilia(fam, certa);
      return maiuscula ? forma.toUpperCase() : forma;
    });
  }
  function avaliarOpcaoDoPoco(texto, pool) {
    const grupos = (pool && pool.grupos) || [];
    const prof = melhorNoGrupo(texto, grupos.find(g => g.id === 'desecrated'));
    const normal = melhorNoGrupo(texto, grupos.find(g => g.id === 'normal') || {
      prefixos: pool && pool.prefixos,
      sufixos: pool && pool.sufixos
    });
    const exato = prof || normal;
    const perto = exato ? null : melhorAproximado(texto, pool);
    const hit = exato || perto;
    if (!hit) return { texto, achou: false };
    const lido = corrigirPelaFamilia(texto, hit.fam);
    const faixa = hit.faixa || faixaDaConsulta(hit.fam, lido);
    const tier = consultar(lido, hit.fam.faixas || [], null);
    return {
      texto: lido,
      achou: true,
      lista: perto ? perto.lista : (prof ? 'Profanados' : 'Prefixos e sufixos'),
      lado: hit.lado,
      afixo: hit.fam.afixo || '',
      faixa: (faixa && faixa.desc) || (tier && tier.nome) || hit.fam.nome,
      tier
    };
  }

  const api = { PECAS, pecaPorId, pecaDoItem, urlDaPeca, parsePagina, consultar, consultarNoPool, ranquear, valorDoTexto, normalizar, poolDaPagina, faixasDoPool, marcarPool, poolTemConteudo, familiaBate, faixaDaConsulta, opcoesDoPoco, avaliarOpcaoDoPoco };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.EncalheTiers = api;
})(typeof window !== 'undefined' ? window : globalThis);
