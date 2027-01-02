// Lê o texto que o Path of Exile 2 copia com Ctrl+C e acha a página da peça no poe2db.
(function (root) {
  function normalizar(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  const CLASSES = {
    'life flasks': 'Life_Flasks', 'frascos de vida': 'Life_Flasks', 'life flask': 'Life_Flasks',
    'mana flasks': 'Mana_Flasks', 'frascos de mana': 'Mana_Flasks', 'mana flask': 'Mana_Flasks',
    charms: 'Charms', patuas: 'Charms', patua: 'Charms',
    flasks: 'Flasks', frascos: 'Flasks',
    amulets: 'Amulets', amuletos: 'Amulets', amulet: 'Amulets', amuleto: 'Amulets',
    rings: 'Rings', aneis: 'Rings', ring: 'Rings', anel: 'Rings',
    claws: 'Claws', garras: 'Claws', claw: 'Claws', garra: 'Claws',
    daggers: 'Daggers', adagas: 'Daggers', dagger: 'Daggers', adaga: 'Daggers',
    wands: 'Wands', varinhas: 'Wands', wand: 'Wands', varinha: 'Wands',
    'one hand swords': 'One_Hand_Swords', 'espadas de uma mao': 'One_Hand_Swords',
    'one hand axes': 'One_Hand_Axes', 'machados de uma mao': 'One_Hand_Axes',
    'one hand maces': 'One_Hand_Maces', 'macas de uma mao': 'One_Hand_Maces',
    bows: 'Bows', arcos: 'Bows', bow: 'Bows', arco: 'Bows',
    staves: 'Staves', cajados: 'Staves', staff: 'Staves', cajado: 'Staves',
    'two hand swords': 'Two_Hand_Swords', 'espadas de duas maos': 'Two_Hand_Swords',
    'two hand axes': 'Two_Hand_Axes', 'machados de duas maos': 'Two_Hand_Axes',
    'two hand maces': 'Two_Hand_Maces', 'macas de duas maos': 'Two_Hand_Maces',
    'skill gems': 'Skill_Gems', 'gemas de habilidade': 'Skill_Gems', 'active skill gem': 'Skill_Gems',
    'support gems': 'Support_Gems', 'gemas de reforco': 'Support_Gems', 'support skill gem': 'Support_Gems',
    quivers: 'Quivers', aljavas: 'Quivers', quiver: 'Quivers', aljava: 'Quivers',
    belts: 'Belts', cintos: 'Belts', belt: 'Belts', cinto: 'Belts',
    gloves: 'Gloves', luvas: 'Gloves',
    boots: 'Boots', botas: 'Boots',
    'body armours': 'Body_Armours', peitorais: 'Body_Armours', 'body armour': 'Body_Armours', peitoral: 'Body_Armours',
    helmets: 'Helmets', elmos: 'Helmets', helmet: 'Helmets', elmo: 'Helmets',
    shields: 'Shields', escudos: 'Shields',
    'tower shields': 'Tower_Shields', 'escudos torres': 'Tower_Shields', 'escudo torreo': 'Tower_Shields',
    bucklers: 'Bucklers', broqueis: 'Bucklers', buckler: 'Bucklers', broquel: 'Bucklers',
    targes: 'Targes', tarjas: 'Targes', targe: 'Targes', tarja: 'Targes',
    'crest shields': 'Crest_Shields', 'escudos-brasao': 'Crest_Shields',
    sceptres: 'Sceptres', cetros: 'Sceptres', sceptre: 'Sceptres', cetro: 'Sceptres',
    spears: 'Spears', lancas: 'Spears', spear: 'Spears', lanca: 'Spears',
    crossbows: 'Crossbows', bestas: 'Crossbows', crossbow: 'Crossbows', besta: 'Crossbows',
    quarterstaves: 'Quarterstaves', bastoes: 'Quarterstaves', quarterstaff: 'Quarterstaves', bastao: 'Quarterstaves',
    flails: 'Flails', manguais: 'Flails', flail: 'Flails', mangual: 'Flails',
    jewels: 'Jewels', joias: 'Jewels', jewel: 'Jewels', joia: 'Jewels',
    talismans: 'Talismans', talismas: 'Talismans', talisman: 'Talismans', talisma: 'Talismans',
    waystones: 'Waystones', 'pedras-guia': 'Waystones', waystone: 'Waystones', 'pedra-guia': 'Waystones',
    foci: 'Foci', focos: 'Foci', focus: 'Foci', foco: 'Foci',
    traps: 'Traps', armadilhas: 'Traps',
    'stackable currency': 'Stackable_Currency', 'moedas empilhaveis': 'Stackable_Currency', currency: 'Stackable_Currency', moeda: 'Stackable_Currency'
  };

  function valorDaLinha(linha, prefixos) {
    for (const p of prefixos) if (linha.startsWith(p)) return linha.slice(p.length).trim();
    return '';
  }

  function idiomaDoTexto(texto) {
    const t = String(texto || '');
    if (t.startsWith('Classe do Item: ') || t.startsWith('Raridade: ')) return 'br';
    if (t.startsWith('Item Class: ') || t.startsWith('Rarity: ')) return 'us';
    return '';
  }

  function ehItemCopiado(texto) {
    return !!idiomaDoTexto(texto);
  }

  function raridadeChave(valor) {
    const n = normalizar(valor);
    if (n === 'unique' || n === 'unico') return 'unico';
    if (n === 'rare' || n === 'raro') return 'raro';
    if (n === 'magic' || n === 'magico') return 'magico';
    if (n === 'normal') return 'normal';
    return 'outro';
  }

  function limparNomeBase(nome) {
    return String(nome || '')
      .replace(/^(Superior|Exceptional)\s+/i, '')
      .replace(/\s+de Qualidade Superior$/i, '')
      .replace(/\s+Excepcional$/i, '')
      .trim();
  }

  function parseItem(texto) {
    if (!ehItemCopiado(texto)) return null;
    const linhas = String(texto).replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    let classe = '', raridade = '', nivel = null, encaixes = '';
    let forca = false, destreza = false, inteligencia = false;
    let armadura = false, evasao = false, escudo = false;
    const nomes = [];
    let lendoNomes = false;
    let nomesFechados = false;
    for (const linha of linhas) {
      const c = valorDaLinha(linha, ['Item Class: ', 'Classe do Item: ']);
      if (c) { classe = c; continue; }
      const r = valorDaLinha(linha, ['Rarity: ', 'Raridade: ']);
      if (r) { raridade = r; lendoNomes = true; continue; }
      const nv = linha.match(/^(?:Item Level|Nível do Item):\s*(\d+)/i);
      if (nv) nivel = Number(nv[1]);
      const sx = linha.match(/^(?:Sockets|Encaixes):\s*(.+)$/i);
      if (sx) encaixes = sx[1].trim();
      if (/^(?:Str|For|Strength):\s*\d+/i.test(linha)) forca = true;
      if (/^(?:Dex|Des|Dexterity):\s*\d+/i.test(linha)) destreza = true;
      if (/^(?:Int|Intelligence):\s*\d+/i.test(linha)) inteligencia = true;
      if (/^(?:Armour|Armadura):\s*\d+/i.test(linha)) armadura = true;
      if (/^(?:Evasion(?: Rating)?|Evasão):\s*\d+/i.test(linha)) evasao = true;
      if (/^(?:Energy Shield|Escudo de Energia):\s*\d+/i.test(linha)) escudo = true;
      if (!lendoNomes || nomesFechados) continue;
      if (linha.startsWith('--------')) { nomesFechados = true; continue; }
      nomes.push(linha);
    }
    if (!nomes.length) return null;
    const chave = raridadeChave(raridade);
    const nome = nomes[0];
    const base = limparNomeBase(nomes.length > 1 ? nomes[1] : nomes[0]);
    return {
      idioma: idiomaDoTexto(texto),
      classe,
      raridade: chave,
      nome,
      base,
      nivel,
      encaixes,
      forca, destreza, inteligencia,
      armadura, evasao, escudo,
      busca: chave === 'unico' ? nome : base
    };
  }

  function faixaDoTextoMod(texto) {
    const m = String(texto || '').match(/\((\d+(?:[.,]\d+)?)\s*[—–-]\s*(\d+(?:[.,]\d+)?)\)/);
    if (!m) return { min: null, max: null };
    return { min: parseFloat(m[1].replace(',', '.')), max: parseFloat(m[2].replace(',', '.')) };
  }

  function cabecaDoMod(linha) {
    if (!linha.startsWith('{') || !linha.endsWith('}')) return null;
    const corpo = linha.slice(1, -1).trim();
    const esquerda = corpo.split(/\s+[—–-]\s+/)[0] || corpo;
    const qualidade = esquerda.match(/\((?:Tier|Nível):\s*(\d+)\)/i);
    const nome = esquerda.match(/"([^"]*)"/);
    const n = normalizar(esquerda);
    let lado = '';
    if (/\bprefix/.test(n) || n.includes('prefixo')) lado = 'prefixo';
    else if (/\bsuffix/.test(n) || n.includes('sufixo')) lado = 'sufixo';
    let tipo = '';
    if (n.includes('implicit') || n.includes('implicito')) tipo = 'implicit';
    else if (n.includes('rune') || n.includes('runa') || n.includes('soul core') || n.includes('nucleo')) tipo = 'rune';
    else if (n.includes('desecrated') || n.includes('profanado')) tipo = 'desecrated';
    else if (n.includes('fractured') || n.includes('rompido')) tipo = 'fractured';
    else if (n.includes('crafted') || n.includes('criou')) tipo = 'crafted';
    else if (n.includes('corrupt') || n.includes('corrupcao')) tipo = 'corrupted';
    else if (n.includes('enchant') || n.includes('melhoria') || n.includes('encant')) tipo = 'enchant';
    else if (n.includes('unique') || n.includes('unico')) tipo = 'unique';
    return {
      lado,
      tipo,
      afixo: nome ? nome[1] : '',
      qualidadeJogo: qualidade ? Number(qualidade[1]) : null
    };
  }

  function modsDoTexto(texto) {
    if (!ehItemCopiado(texto)) return [];
    const linhas = String(texto).replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim());
    const provacao = /(?:Item Class|Classe do Item):\s*(?:Trial Coins|Moedas da Provação)/i.test(String(texto || ''));
    let depoisNomes = false;
    let nomesFechados = false;
    let cabeca = null;
    const mods = [];
    for (const linha of linhas) {
      if (!linha) continue;
      if (!nomesFechados) {
        if (/^(?:Rarity|Raridade):/.test(linha)) depoisNomes = true;
        else if (depoisNomes && linha.startsWith('--------')) nomesFechados = true;
        continue;
      }
      if (linha.startsWith('--------')) { cabeca = null; continue; }
      if (linha.startsWith('{')) { cabeca = cabecaDoMod(linha); continue; }
      if (/^(?:Requirements|Requisitos|Item Level|Nível do Item|Quality|Qualidade|Armour|Armadura|Evasion(?: Rating)?|Evasão|Energy Shield|Escudo de Energia|Runic Ward|Ward|Physical Damage|Dano Físico|Elemental Damage|Dano Elemental|Critical(?: Hit Chance)?|Chance de Crítico|Attacks per Second|Ataques por Segundo|Reload Time|Spirit|Espírito|Sockets|Encaixes|Stack Size|Tamanho da Pilha|Level|Nível|Requires|Requer):/i.test(linha)) continue;
      if (/^(?:Str|Dex|Int|For|Des|Strength|Dexterity|Intelligence):/i.test(linha)) continue;
      if (/^(?:Corrupted|Corrompido|Mirrored|Espelhado|Unidentified|Não Identificado|Twice Corrupted)$/i.test(linha)) continue;
      if (/^(?:Place this item on the Relic Altar|Coloque este item no Altar de Relíquias|Take this item to the Relic Altar|Leve este item ao Altar|This item is destroyed when applied|Este item é destruído quando aplicado)/i.test(linha)) continue;
      if (/^(?:Right click this item|Clique com o botão direito)/i.test(linha)) continue;
      if (provacao && /^["“«].+["”»]$/.test(linha)) continue;
      const marca = linha.match(/\s*\((implicit|enchant|rune|crafted|fractured|desecrated|implícito|encantamento|rúnico)\)\s*$/i);
      const textoMod = linha.replace(/\s*\((?:implicit|enchant|rune|crafted|fractured|desecrated|implícito|encantamento|rúnico)\)\s*$/i, '').trim();
      if (!textoMod) continue;
      const faixa = faixaDoTextoMod(textoMod);
      mods.push({
        texto: textoMod,
        tipo: marca ? normalizar(marca[1]) : ((cabeca && cabeca.tipo) || ''),
        lado: (cabeca && cabeca.lado) || '',
        afixo: (cabeca && cabeca.afixo) || '',
        qualidadeJogo: cabeca && cabeca.qualidadeJogo ? cabeca.qualidadeJogo : null,
        faixaMin: faixa.min,
        faixaMax: faixa.max
      });
    }
    return mods;
  }

  function paginaDaClasse(classe) {
    return CLASSES[normalizar(classe)] || '';
  }

  const CLASSES_COM_ATRIBUTO = {
    Gloves: 1, Boots: 1, Helmets: 1, Body_Armours: 1
  };

  function slugsDoPool(item) {
    const classe = paginaDaClasse(item && item.classe);
    if (!classe) return [];
    const saida = [];
    const nomeJoia = normalizar((item && item.nome) || '') + ' ' + normalizar((item && item.base) || '');
    if (classe === 'Jewels' && /coracao da fonte|heart of the well/.test(nomeJoia)) saida.push('Heart_of_the_Well');
    if (CLASSES_COM_ATRIBUTO[classe]) {
      const attrs = [];
      const temReq = !!(item.forca || item.destreza || item.inteligencia);
      if (temReq) {
        if (item.forca) attrs.push('str');
        if (item.destreza) attrs.push('dex');
        if (item.inteligencia) attrs.push('int');
      } else {
        if (item.armadura) attrs.push('str');
        if (item.evasao) attrs.push('dex');
        if (item.escudo) attrs.push('int');
      }
      if (attrs.length === 3 && classe !== 'Body_Armours') attrs.length = 2;
      if (attrs.length) saida.push(classe + '_' + attrs.join('_'));
    }
    saida.push(classe);
    return saida;
  }

  function entradasDaPagina(html) {
    const texto = String(html || '');
    const unicos = [];
    const bases = [];
    const reUnico = /href="\/(?:br|us)\/([^"]+)"[^>]*>\s*<span class="uniqueName">([^<]+)<\/span>/g;
    const reBase = /class="whiteitem[^"]*"[^>]*href="([A-Za-z0-9_]+)"[^>]*>([^<]+)<\/a>/g;
    let m;
    while ((m = reUnico.exec(texto))) unicos.push({ slug: decodeURIComponent(m[1]), nome: m[2].trim() });
    while ((m = reBase.exec(texto))) bases.push({ slug: m[1], nome: m[2].trim() });
    return { unicos, bases };
  }

  function acharNaPagina(html, item) {
    if (!item) return null;
    const { unicos, bases } = entradasDaPagina(html);
    const alvo = normalizar(item.busca);
    if (item.raridade === 'unico') {
      const hit = unicos.find(u => normalizar(u.nome) === alvo);
      if (hit) return hit;
    }
    const exato = bases.find(b => normalizar(b.nome) === alvo || normalizar(b.nome) === normalizar(item.base));
    if (exato) return exato;
    if (item.raridade === 'magico') {
      const nome = normalizar(item.nome);
      return bases
        .filter(b => nome.includes(normalizar(b.nome)))
        .sort((a, b) => b.nome.length - a.nome.length)[0] || null;
    }
    return null;
  }

  function urlDaPeca(idioma, slug) {
    const lang = idioma === 'br' ? 'br' : 'us';
    if (!/^[A-Za-z0-9_]+$/.test(String(slug || ''))) return '';
    return 'https://poe2db.tw/' + lang + '/' + slug;
  }

  const api = { parseItem, modsDoTexto, ehItemCopiado, idiomaDoTexto, paginaDaClasse, slugsDoPool, acharNaPagina, urlDaPeca, normalizar, cabecaDoMod };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.EncalheItem = api;
})(typeof window !== 'undefined' ? window : globalThis);
