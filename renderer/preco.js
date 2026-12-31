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
    const n = Number(valor);
    const baixo = Math.floor(n * 0.9);
    return baixo > 0 ? baixo : n;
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

  function acharStat(indice, mod) {
    const chave = modelo(mod && mod.texto);
    if (!chave || !indice) return null;
    const preferido = tipoStat(mod && mod.tipo);
    const ordem = [preferido, 'explicit', 'implicit', 'rune', 'enchant', 'fractured', 'desecrated', 'crafted'];
    const vistos = new Set();
    for (const tipo of ordem) {
      if (vistos.has(tipo) || !indice[tipo]) continue;
      vistos.add(tipo);
      const hits = indice[tipo].get(chave);
      if (hits && hits.length) return hits[0];
    }
    return null;
  }

  function modsParaBusca(mods, indice) {
    return (mods || []).map((mod, i) => {
      const stat = acharStat(indice, mod);
      const valor = valorDeBusca(mod && mod.texto);
      const nivel = stat && /level of|nivel de|to level|ao nivel/i.test(stat.texto);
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
    if (en.length !== hit.tamanho) return '';
    const par = en[hit.indice];
    return par ? (par.name || par.type || '') : '';
  }

  const TROCAS = [
    'Currency', 'Fragments', 'Essences', 'Runes', 'SoulCores', 'Ritual',
    'UncutGems', 'LineageSupportGems', 'Abyss', 'Breach', 'Delirium',
    'Expedition', 'Verisium', 'Idols', 'Forgemarks'
  ];

  const api = {
    normalizar, modelo, valorDeBusca, minimoComparavel, pilhaDoTexto, corrompidoDoTexto, ehTroca,
    indiceStats, acharStat, modsParaBusca, montarConsulta, urlDaBusca,
    nomeIngles, acharNoCatalogo, hostDoIdioma, TROCAS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WorkbenchPreco = api;
})(typeof window !== 'undefined' ? window : globalThis);
