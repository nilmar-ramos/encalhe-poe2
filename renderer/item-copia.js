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
    let classe = '', raridade = '', nivel = null;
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
      busca: chave === 'unico' ? nome : base
    };
  }

  function paginaDaClasse(classe) {
    return CLASSES[normalizar(classe)] || '';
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

  const api = { parseItem, ehItemCopiado, idiomaDoTexto, paginaDaClasse, acharNaPagina, urlDaPeca, normalizar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.EncalheItem = api;
})(typeof window !== 'undefined' ? window : globalThis);
