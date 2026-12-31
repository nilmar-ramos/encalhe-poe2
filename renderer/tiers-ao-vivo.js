// Casa o texto lido no print com as faixas da página do poe2db.
// A página é consultada na hora. Não há tabela local de modificadores.
(function (root) {
  function normalizar(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  const PECAS = [
    { id: 'joia', label: 'Joia Coração da Fonte', slug: 'Heart_of_the_Well' },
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
    if (/coracao da fonte|heart of the well/.test(nome)) return 'joia';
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

  function casar(texto, mods) {
    const alvo = tokens(texto);
    if (!alvo.length || !mods || !mods.length) return null;
    let melhor = null;
    familias(mods).forEach(lista => {
      const palavras = new Set(tokens(lista[0].desc));
      const juntos = alvo.filter(w => palavras.has(w));
      if (juntos.length < 2 && !(juntos.length === 1 && alvo.length <= 2)) return;
      const nota = juntos.length / alvo.length;
      if (nota < 0.45) return;
      if (!melhor || nota > melhor.nota || (nota === melhor.nota && juntos.length > melhor.juntos)) {
        melhor = { nota, juntos: juntos.length, lista };
      }
    });
    return melhor;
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

  function consultar(texto, mods) {
    const hit = casar(texto, mods);
    if (!hit) return null;
    const valor = valorDoTexto(texto);
    const faixas = faixasUnicas(hit.lista);
    if (valor == null) {
      return { nome: faixas[0].desc, semFaixa: true, total: faixas.length };
    }
    for (let i = 0; i < faixas.length; i++) {
      const f = faixas[i];
      const baixo = Math.min(f.min, f.max), alto = Math.max(f.min, f.max);
      if (valor >= baixo && valor <= alto) {
        const pos = alto > baixo ? (valor - baixo) / (alto - baixo) : 1;
        return {
          tier: i + 1,
          total: faixas.length,
          min: baixo,
          max: alto,
          valor,
          posicao: Math.round(pos * 100),
          nome: f.desc
        };
      }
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

  const api = { PECAS, pecaPorId, pecaDoItem, urlDaPeca, parsePagina, consultar, ranquear, valorDoTexto, normalizar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.EncalheTiers = api;
})(typeof window !== 'undefined' ? window : globalThis);
