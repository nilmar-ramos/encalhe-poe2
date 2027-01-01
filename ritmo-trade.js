// Ritmo das consultas do trade. A cota vem nos cabeçalhos da resposta.
// O preço passa na frente da fila. Anúncios, histórico e comparação esperam a vez.

const PADRAO = {
  search: [{ max: 4, janela: 10 }, { max: 10, janela: 60 }],
  fetch: [{ max: 8, janela: 10 }, { max: 30, janela: 60 }],
  history: [{ max: 2, janela: 10 }, { max: 6, janela: 60 }],
  dados: [{ max: 6, janela: 10 }]
};

function cabecalho(headers, nome) {
  if (!headers) return '';
  const chave = Object.keys(headers).find(k => k.toLowerCase() === nome);
  const v = chave ? headers[chave] : '';
  return String(Array.isArray(v) ? v[0] : v || '').trim();
}

function familiaDoPedido(url) {
  const u = String(url || '');
  if (/\/api\/trade2\/search\b/.test(u)) return 'search';
  if (/\/api\/trade2\/fetch\b/.test(u)) return 'fetch';
  if (/\/api\/trade2\/history\b/.test(u)) return 'history';
  if (/\/api\/trade2\//.test(u)) return 'dados';
  return '';
}

function lerTrios(texto) {
  return String(texto || '').split(',').map(parte => {
    const n = parte.trim().split(':').map(Number);
    if (n.length < 2 || n.some(v => !Number.isFinite(v))) return null;
    return { max: n[0], janela: n[1], pena: n[2] || 0 };
  }).filter(Boolean);
}

function criarRitmo(agoraFn) {
  const agora = agoraFn || (() => Date.now());
  const politicas = new Map();
  const familiaPolitica = new Map();

  function politicaDe(familia) {
    const nome = familiaPolitica.get(familia) || familia;
    if (!politicas.has(nome)) {
      politicas.set(nome, {
        regras: (PADRAO[familia] || PADRAO.dados).map(r => ({ max: r.max, janela: r.janela })),
        marcas: [],
        estado: new Map(),
        estadoQuando: 0,
        bloqueadoAte: 0
      });
    }
    return politicas.get(nome);
  }

  function limpar(pol, t) {
    const maior = pol.regras.reduce((m, r) => Math.max(m, r.janela), 0) * 1000;
    pol.marcas = pol.marcas.filter(marca => t - marca < maior);
  }

  function hitsNaJanela(pol, janela, t) {
    const ms = janela * 1000;
    let hits = pol.marcas.filter(marca => t - marca < ms).length;
    if (pol.estadoQuando && t - pol.estadoQuando < ms && pol.estado.has(janela)) {
      hits = Math.max(hits, pol.estado.get(janela));
    }
    return hits;
  }

  function registrar(familia, headers, status) {
    if (!familia) return;
    const politica = cabecalho(headers, 'x-rate-limit-policy') || familiaPolitica.get(familia) || familia;
    familiaPolitica.set(familia, politica);
    const pol = politicaDe(familia);
    const regras = [];
    const regrasTxt = cabecalho(headers, 'x-rate-limit-rules');
    const nomes = regrasTxt ? regrasTxt.split(',').map(s => s.trim()).filter(Boolean) : ['Ip', 'Account'];
    nomes.forEach(nome => {
      lerTrios(cabecalho(headers, 'x-rate-limit-' + nome.toLowerCase())).forEach(r => {
        if (r.max > 0 && r.janela > 0) regras.push({ max: r.max, janela: r.janela });
      });
    });
    if (regras.length) pol.regras = regras;

    const t = agora();
    const estado = new Map();
    let pena = 0;
    nomes.forEach(nome => {
      lerTrios(cabecalho(headers, 'x-rate-limit-' + nome.toLowerCase() + '-state')).forEach(s => {
        estado.set(s.janela, Math.max(estado.get(s.janela) || 0, s.max));
        pena = Math.max(pena, s.pena);
      });
    });
    if (estado.size) {
      pol.estado = estado;
      pol.estadoQuando = t;
    }
    limpar(pol, t);
    if (status === 429 || pena > 0) {
      const retry = Number(cabecalho(headers, 'retry-after'));
      const espera = Math.max(pena, Number.isFinite(retry) ? retry : 0, 1);
      pol.bloqueadoAte = Math.max(pol.bloqueadoAte, t + espera * 1000);
    }
  }

  function decidir(familia, prioridade) {
    if (!familia) return { acao: 'seguir', ms: 0 };
    const pol = politicaDe(familia);
    const t = agora();
    if (pol.bloqueadoAte > t) return { acao: 'esperar', ms: pol.bloqueadoAte - t };
    limpar(pol, t);
    let espera = 0;
    for (const regra of pol.regras) {
      const hits = hitsNaJanela(pol, regra.janela, t);
      if (hits < regra.max) continue;
      const marcas = pol.marcas.filter(marca => t - marca < regra.janela * 1000).sort((a, b) => a - b);
      const libera = (marcas[0] || t) + regra.janela * 1000 - t + 40;
      espera = Math.max(espera, libera);
    }
    if (espera <= 0) return { acao: 'seguir', ms: 0 };
    return { acao: 'esperar', ms: espera };
  }

  function marcarEnvio(familia) {
    if (!familia) return;
    const pol = politicaDe(familia);
    pol.marcas.push(agora());
  }

  return { registrar, decidir, marcarEnvio, familiaDoPedido };
}

module.exports = { criarRitmo, familiaDoPedido, lerTrios };
