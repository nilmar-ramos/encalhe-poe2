// Leitura de queda, alta e liquidez a partir das tabelas da economia.
(function (root) {
  const PISO_PADRAO = 0.1;
  const LIMITE_LISTA = 40;

  function pontos(spark) {
    return ((spark && spark.data) || []).map(v => (v == null ? null : Number(v))).filter(v => v != null && Number.isFinite(v));
  }
  function liquidezDe(item) {
    if (item.unico) {
      const n = Number(item.anuncios) || 0;
      if (n >= 80) return 'alta';
      if (n >= 20) return 'media';
      return 'fraca';
    }
    const v = Number(item.volume) || 0;
    if (v >= 20) return 'alta';
    if (v >= 4) return 'media';
    return 'fraca';
  }
  function giro(spark) {
    const p = pontos(spark);
    if (p.length < 2) return 0;
    return p[p.length - 1] - p[p.length - 2];
  }
  function nota(item) {
    const liq = item.unico ? Math.log10(2 + (Number(item.anuncios) || 0)) : Math.log10(2 + (Number(item.volume) || 0));
    const val = Math.log10(2 + (Number(item.valor) || 0) * 10);
    return Math.abs(Number(item.mudanca) || 0) * liq * val;
  }
  function pct(n) {
    const v = Math.abs(Number(n) || 0);
    return v.toLocaleString('pt-BR', { maximumFractionDigits: v >= 10 ? 0 : 1 }) + '%';
  }
  function div(n) {
    const v = Number(n) || 0;
    return v.toLocaleString('pt-BR', { maximumFractionDigits: v >= 10 ? 0 : 1 }) + ' Divine';
  }
  function motivo(item, faixa) {
    const mud = Number(item.mudanca) || 0;
    const lado = mud < 0 ? 'Caiu ' : 'Subiu ';
    const base = lado + pct(mud) + ' na semana.';
    let liquidez;
    if (item.unico) {
      const n = Number(item.anuncios) || 0;
      liquidez = n === 1 ? '1 anúncio no trade.' : n.toLocaleString('pt-BR') + ' anúncios no trade.';
    } else {
      liquidez = div(item.volume) + ' de troca nas últimas 24 h.';
    }
    let texto = base + ' ' + liquidez;
    if (faixa === 'fraco') texto += ' Com pouca liquidez, o preço pode estar errado.';
    const g = giro(item.spark);
    if (faixa === 'queda' && g >= 4) texto += ' No último dia a queda diminuiu.';
    if (faixa === 'alta' && g <= -4) texto += ' No último dia a alta diminuiu.';
    return texto;
  }
  function faixaDe(item) {
    const mud = Number(item.mudanca);
    if (!Number.isFinite(mud) || !(Number(item.valor) > 0) || pontos(item.spark).length < 4) return '';
    const liq = liquidezDe(item);
    if (liq === 'fraca') return Math.abs(mud) >= 15 ? 'fraco' : '';
    if (item.unico) {
      if (mud <= -18) return 'queda';
      if (mud >= 20) return 'alta';
      return '';
    }
    if (mud <= -12) return 'queda';
    if (mud >= 12) return 'alta';
    return '';
  }
  function passaGrupo(item, grupo) {
    if (grupo === 'troca') return !item.unico;
    if (grupo === 'unicos') return !!item.unico;
    return true;
  }
  function plano(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }
  function separar(itens, opcoes) {
    const piso = Number(opcoes && opcoes.piso);
    const grupo = (opcoes && opcoes.grupo) || 'tudo';
    const busca = plano((opcoes && opcoes.busca) || '');
    const listas = { queda: [], alta: [], fraco: [] };
    for (const item of itens || []) {
      if (!(Number(item.valor) >= (Number.isFinite(piso) ? piso : PISO_PADRAO))) continue;
      if (!passaGrupo(item, grupo)) continue;
      if (busca && ![item.nome, item.pt, item.base, item.categoria].some(s => plano(s).includes(busca))) continue;
      const faixa = faixaDe(item);
      if (!faixa) continue;
      listas[faixa].push(Object.assign({}, item, {
        faixa,
        liquidez: liquidezDe(item),
        nota: nota(item),
        motivo: motivo(item, faixa)
      }));
    }
    for (const chave of Object.keys(listas)) {
      listas[chave].sort((a, b) => b.nota - a.nota || Math.abs(b.mudanca) - Math.abs(a.mudanca));
    }
    return listas;
  }
  function textoLiquidez(nivel) {
    if (nivel === 'alta') return 'Liquidez alta';
    if (nivel === 'media') return 'Liquidez média';
    return 'Liquidez pouca';
  }

  const api = { PISO_PADRAO, LIMITE_LISTA, separar, faixaDe, liquidezDe, textoLiquidez, motivo, pontos };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Sinais = api;
})(typeof window !== 'undefined' ? window : global);
