// Monta a consulta de preço a partir do texto copiado do jogo.
// Os IDs dos modificadores vêm do site oficial do trade, na hora.
(function (root) {
  function normalizar(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function textoLimpo(s) {
    return String(s || '').replace(/\[(?:[^\]|]*\|)?([^\]]+)\]/g, '$1').replace(/\s+/g, ' ').trim();
  }

  function modelo(texto) {
    return normalizar(textoLimpo(texto))
      .replace(/[\u200b-\u200f\u202a-\u202e\u2060\u3164\ufeff]/g, '')
      .replace(/\(\s*-?\d+(?:[.,]\d+)?\s*[—–-]\s*-?\d+(?:[.,]\d+)?\s*\)/g, '')
      .replace(/-?\d+(?:[.,]\d+)?/g, '#')
      .replace(/^[+\-#\s]+/, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function numerosDoMod(texto) {
    // A faixa entre parênteses é o intervalo do tier, não o valor da peça.
    // "1(-2) a 45(41-47)" precisa virar 1 e 45; o -2 não entra na média.
    const limpo = textoLimpo(texto).replace(/\([^)]*\)/g, '');
    return (limpo.match(/-?\d+(?:[.,]\d+)?/g) || []).map(n => parseFloat(n.replace(',', '.')));
  }

  function valorDeBusca(texto) {
    const nums = numerosDoMod(texto);
    if (!nums.length) return null;
    if (nums.length === 1) return nums[0];
    return Math.round(((nums[0] + nums[1]) / 2) * 10) / 10;
  }

  function minimoComparavel(valor) {
    if (valor == null || !Number.isFinite(Number(valor))) return null;
    return Number(valor);
  }

  function ehModDeNivel(texto) {
    return /level of|nivel de|to level|ao nivel/.test(normalizar(texto));
  }

  function pilhaDoTexto(texto) {
    const m = String(texto || '').match(/(?:Stack Size|Tamanho da Pilha):\s*([\d.\s]+)/i);
    if (!m) return 1;
    const n = Number(String(m[1]).replace(/[.\s]/g, ''));
    return n > 0 ? n : 1;
  }

  function corrompidoDoTexto(texto) {
    return /(?:^|\n)\s*(?:Corrupted|Corrompido|Twice Corrupted)\s*(?:\n|$)/i.test(String(texto || ''));
  }

  function ehTroca(item) {
    if (!item) return false;
    const classe = normalizar(item.classe);
    return item.raridade === 'outro' && (
      /currency|moeda|fragment|essenc|rune|runa|soul core|nucleo|omen|pressagio|uncut|bruta|catalyst|catalis|liquid|emotion|emocao|idol|idolo|verisium|expedition|expedicao|breach|fenda|abyss|abiss/.test(classe)
      || /currency|moeda/.test(normalizar(item.nome))
    );
  }

  function ehProvacao(item) {
    if (!item) return false;
    return /trial coins|moedas da provacao/.test(normalizar(item.classe));
  }

  function tipoStat(tipo) {
    const t = normalizar(tipo);
    if (t === 'implicit' || t === 'implicito') return 'implicit';
    if (t === 'rune' || t === 'runico' || t === 'runa') return 'rune';
    if (t === 'enchant' || t === 'encantamento' || t === 'encant') return 'enchant';
    if (t === 'fractured' || t === 'rompido' || t === 'trincado') return 'fractured';
    if (t === 'desecrated' || t === 'profanado') return 'desecrated';
    if (t === 'crafted' || t === 'criou' || t === 'refinado') return 'crafted';
    if (t === 'corrupted' || t === 'corrupcao') return 'enchant';
    return 'explicit';
  }

  function indiceStats(dados) {
    const porTipo = {};
    for (const grupo of (dados && dados.result) || []) {
      for (const e of grupo.entries || []) {
        if (!e || !e.id || !e.text) continue;
        const tipo = String(e.type || e.id.split('.')[0] || 'explicit');
        const chave = modelo(e.text);
        if (!chave) continue;
        if (!porTipo[tipo]) porTipo[tipo] = new Map();
        if (!porTipo[tipo].has(chave)) porTipo[tipo].set(chave, []);
        porTipo[tipo].get(chave).push({ id: e.id, texto: textoLimpo(e.text), tipo });
      }
    }
    return porTipo;
  }

  function chavesDeBusca(texto) {
    const chave = modelo(texto);
    const chaves = chave ? [chave] : [];
    // "+28% à Inteligência" no item vira "% a inteligencia"; no catálogo o stat é "# à Inteligência".
    if (/^\s*\+\d/.test(String(texto || '')) && chave.startsWith('% ')) chaves.push(chave.slice(2).trim());
    return chaves;
  }

  function ehReliquia(classe) {
    return /relic|reliquia/.test(normalizar(classe));
  }

  function acharStat(indice, mod, classe) {
    const chaves = chavesDeBusca(mod && mod.texto);
    if (!chaves.length || !indice) return null;
    const preferido = tipoStat(mod && mod.tipo);
    // Relíquia usa o grupo Sanctum. O mesmo texto de vida também existe em Explicit,
    // e esse filtro não acha anúncio de relíquia.
    const ordem = ehReliquia(classe)
      ? ['sanctum', preferido, 'explicit', 'implicit', 'rune', 'enchant', 'fractured', 'desecrated', 'crafted']
      : [preferido, 'explicit', 'implicit', 'rune', 'enchant', 'fractured', 'desecrated', 'crafted'];
    const vistos = new Set();
    for (const chave of chaves) {
      for (const tipo of ordem) {
        if (!indice[tipo] || vistos.has(tipo + '|' + chave)) continue;
        vistos.add(tipo + '|' + chave);
        const hits = indice[tipo].get(chave);
        if (hits && hits.length) return hits[0];
      }
    }
    return null;
  }

  function modsParaBusca(mods, indice, classe) {
    return (mods || []).map((mod, i) => {
      const stat = acharStat(indice, mod, classe);
      const valor = valorDeBusca(mod && mod.texto);
      const nivel = ehModDeNivel(stat && stat.texto) || ehModDeNivel(mod && mod.texto);
      const faixaMin = mod && mod.faixaMin != null ? mod.faixaMin : null;
      return {
        i,
        texto: mod.texto,
        tipo: mod.tipo || '',
        lado: mod.lado || '',
        tier: mod && mod.qualidadeJogo ? mod.qualidadeJogo : null,
        faixaMin,
        faixaMax: mod && mod.faixaMax != null ? mod.faixaMax : null,
        stat: stat ? stat.id : '',
        statTexto: stat ? stat.texto : '',
        valor,
        minimo: nivel ? valor : minimoComparavel(valor),
        exato: !!nivel,
        ligado: !!stat
      };
    });
  }

  function hostDoIdioma(idioma) {
    return idioma === 'br' ? 'https://br.pathofexile.com' : 'https://www.pathofexile.com';
  }

  function montarConsulta(plano, escolha) {
    const idioma = plano.idioma === 'br' ? 'br' : 'us';
    const query = { status: { option: 'securable' } };
    if (plano.raridade === 'unico' && plano.nome && plano.nome !== plano.base) query.name = plano.nome;
    if (plano.base && (!escolha || escolha.mesmaBase !== false)) query.type = plano.base;
    const filtros = {};
    if (plano.raridade === 'normal' || plano.raridade === 'magico' || plano.raridade === 'raro') {
      filtros.type_filters = { filters: { rarity: { option: plano.raridade === 'magico' ? 'magic' : plano.raridade === 'raro' ? 'rare' : 'normal' } } };
    }
    if (escolha && escolha.nivelMin) {
      if (!filtros.type_filters) filtros.type_filters = { filters: {} };
      filtros.type_filters.filters.ilvl = { min: Number(escolha.nivelMin) };
    }
    if (escolha && escolha.semCorrompido) {
      filtros.misc_filters = { filters: { corrupted: { option: 'false' } } };
    }
    if (Object.keys(filtros).length) query.filters = filtros;
    const ligados = ((escolha && escolha.mods) || plano.mods || []).filter(m => m && m.ligado && m.stat);
    if (ligados.length) {
      const quantos = Math.max(1, Math.min(ligados.length, Number(escolha && escolha.quantos) || ligados.length));
      query.stats = [{
        type: quantos < ligados.length ? 'count' : 'and',
        value: quantos < ligados.length ? { min: quantos } : undefined,
        filters: ligados.map(m => {
          const filtro = { id: m.stat };
          const min = m.minimo != null ? Number(m.minimo) : null;
          if (min != null && !Number.isNaN(min)) filtro.value = m.exato ? { min, max: min } : { min };
          return filtro;
        })
      }];
      if (!query.stats[0].value) delete query.stats[0].value;
    }
    return {
      host: hostDoIdioma(idioma),
      body: { query, sort: { price: 'asc' } }
    };
  }

  function urlDaBusca(liga, consulta) {
    const host = (consulta && consulta.host) || 'https://www.pathofexile.com';
    return host + '/trade2/search/poe2/' + encodeURIComponent(liga || 'Conquerors of Wraeclast') +
      '?q=' + encodeURIComponent(JSON.stringify((consulta && consulta.body) || {}));
  }

  function escolhaCopiada(escolha) {
    const base = escolha || {};
    return {
      mods: (base.mods || []).map(m => Object.assign({}, m)),
      quantos: Number(base.quantos) || 1,
      semCorrompido: !!base.semCorrompido,
      mesmaBase: base.mesmaBase !== false,
      nivelMin: base.nivelMin || null
    };
  }

  function modificadoresLigados(escolha) {
    return ((escolha && escolha.mods) || []).filter(m => m && m.ligado && m.stat);
  }

  function fraquezaDoMod(m) {
    if (m && m.exato) return -1;
    const tier = Number(m && m.tier);
    return Number.isFinite(tier) && tier > 0 ? tier : 40;
  }

  function escolhaMudou(antes, depois) {
    if (!antes || !depois) return true;
    if (!!antes.mesmaBase !== !!depois.mesmaBase) return true;
    if ((antes.nivelMin || null) !== (depois.nivelMin || null)) return true;
    if (Number(antes.quantos) !== Number(depois.quantos)) return true;
    const modsA = antes.mods || [];
    const modsB = depois.mods || [];
    if (modsA.length !== modsB.length) return true;
    return modsA.some((m, i) => {
      const n = modsB[i] || {};
      return !!m.ligado !== !!n.ligado || Number(m.minimo) !== Number(n.minimo);
    });
  }

  function tirarModsFracos(escolha) {
    const atual = escolhaCopiada(escolha);
    const ligados = modificadoresLigados(atual);
    if (ligados.length < 3) return atual;
    const ordenados = ligados.slice().sort((a, b) => fraquezaDoMod(b) - fraquezaDoMod(a) || a.i - b.i);
    const tirar = Math.max(1, Math.floor(ligados.length / 2));
    const ids = new Set(ordenados.slice(0, Math.min(tirar, ligados.length - 1)).map(m => m.i));
    atual.mods = atual.mods.map(m => ids.has(m.i) ? Object.assign({}, m, { ligado: false }) : m);
    const restam = modificadoresLigados(atual).length;
    atual.quantos = Math.max(1, Math.min(atual.quantos, restam));
    return atual;
  }

  function buscaAlargada(escolha, nivel) {
    let atual = escolhaCopiada(escolha);
    if (nivel === 1) {
      const ligados = modificadoresLigados(atual);
      if (ligados.length >= 2) atual.quantos = Math.max(1, Math.ceil(ligados.length / 2));
      if (atual.nivelMin) atual.nivelMin = null;
      return atual;
    }
    atual = tirarModsFracos(atual);
    atual.mesmaBase = false;
    const restam = modificadoresLigados(atual).length;
    atual.quantos = Math.max(1, Math.min(Number(atual.quantos) || 1, restam || 1));
    return atual;
  }

  function buscasAfrouxadas(escolha) {
    const saida = [];
    let atual = escolhaCopiada(escolha);
    for (const nivel of [1, 2]) {
      const prox = buscaAlargada(atual, nivel);
      if (!escolhaMudou(atual, prox)) continue;
      saida.push(prox);
      atual = prox;
    }
    return saida;
  }

  function textoDoAfrouxamento(original, atual) {
    const antes = escolhaCopiada(original);
    const depois = escolhaCopiada(atual);
    const ligados0 = modificadoresLigados(antes);
    const ligados1 = modificadoresLigados(depois);
    const partes = [];
    const saiu = ligados0.length - ligados1.length;
    if (saiu === 1) partes.push('1 modificador mais fraco saiu da busca');
    else if (saiu > 1) partes.push(saiu + ' modificadores mais fracos saíram da busca');
    if (ligados1.length && depois.quantos < ligados1.length) {
      partes.push('o anúncio precisa ter ' + depois.quantos + ' dos ' + ligados1.length + ' modificadores marcados');
    }
    const minsBaixaram = (antes.mods || []).some(m => {
      const novo = (depois.mods || []).find(x => x.i === m.i);
      return novo && m.minimo != null && novo.minimo != null && Number(novo.minimo) < Number(m.minimo);
    });
    if (minsBaixaram) partes.push('os mínimos ficaram mais baixos');
    if (antes.mesmaBase && !depois.mesmaBase) partes.push('a busca aceita outras bases');
    if (antes.nivelMin && !depois.nivelMin) partes.push('o filtro de nível do item saiu');
    if (!partes.length) return 'A busca apertada não achou anúncio. Afrouxei os filtros.';
    return 'A busca apertada não achou anúncio. Afrouxei: ' + partes.join('; ') + '.';
  }

  function tipoNoCatalogo(catalogo, nome) {
    const alvo = normalizar(nome);
    if (!alvo || !catalogo) return '';
    for (const grupo of catalogo) {
      for (const entrada of grupo.entries || []) {
        if (entrada && entrada.type && normalizar(entrada.type) === alvo) return entrada.type;
      }
    }
    return '';
  }

  // Item mágico vem com prefixo e sufixo no nome. A base é o tipo mais longo do catálogo que cabe nesse nome.
  function baseDoNome(nome, catalogo) {
    const exato = tipoNoCatalogo(catalogo, nome);
    if (exato) return exato;
    const alvo = normalizar(nome);
    if (!alvo || !catalogo) return '';
    let melhor = '';
    let tamanho = 0;
    for (const grupo of catalogo) {
      for (const entrada of grupo.entries || []) {
        const tipo = entrada && entrada.type;
        const n = normalizar(tipo);
        if (!n || n.length <= tamanho || !alvo.includes(n)) continue;
        melhor = tipo;
        tamanho = n.length;
      }
    }
    return melhor;
  }

  function acharNoCatalogo(catalogo, nome) {
    const alvo = normalizar(nome);
    if (!alvo || !catalogo) return null;
    for (let g = 0; g < catalogo.length; g++) {
      const entradas = catalogo[g].entries || [];
      for (let i = 0; i < entradas.length; i++) {
        const e = entradas[i];
        if (!e) continue;
        if (normalizar(e.type) === alvo || normalizar(e.name) === alvo || normalizar(e.text) === alvo) {
          return { grupo: g, indice: i, entrada: e, tamanho: entradas.length };
        }
      }
    }
    return null;
  }

  function nomeIngles(nome, catalogoBr, catalogoEn) {
    const hit = acharNoCatalogo(catalogoBr, nome);
    if (!hit || !catalogoEn || !catalogoEn[hit.grupo]) return '';
    const en = catalogoEn[hit.grupo].entries || [];
    // O catálogo em inglês pode ter alguns itens a mais no fim do grupo.
    // O índice continua valendo para o nome em português.
    const par = en[hit.indice];
    return par ? (par.name || par.type || '') : '';
  }

  const TROCAS = [
    'Currency', 'Fragments', 'Essences', 'Runes', 'SoulCores', 'Ritual',
    'UncutGems', 'LineageSupportGems', 'Abyss', 'Breach', 'Delirium',
    'Expedition', 'Verisium', 'Idols', 'Forgemarks'
  ];

  const api = {
    normalizar, modelo, valorDeBusca, minimoComparavel, pilhaDoTexto, corrompidoDoTexto, ehTroca, ehProvacao,
    indiceStats, acharStat, modsParaBusca, montarConsulta, urlDaBusca,
    escolhaCopiada, buscasAfrouxadas, textoDoAfrouxamento,
    nomeIngles, acharNoCatalogo, baseDoNome, hostDoIdioma, TROCAS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WorkbenchPreco = api;
})(typeof window !== 'undefined' ? window : globalThis);
