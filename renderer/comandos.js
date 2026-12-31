// Comandos do chat do jogo. @last é quem mandou a última mensagem; o próprio jogo coloca o nome.
(function (root) {
  const MAX = 40;
  const TEXTO_MAX = 200;
  const PRONTOS = [
    { id: 'hideout', texto: '/hideout', nome: 'Ir para o meu hideout' },
    { id: 'invite', texto: '/invite @last', nome: 'Convidar quem me chamou por último' },
    { id: 'leave', texto: '/leave', nome: 'Sair do grupo' },
    { id: 'trade', texto: '/tradewith @last', nome: 'Pedir troca a quem me chamou' },
    { id: 'thanks', texto: '@last ty, gl!', nome: 'Agradecer a quem me chamou' },
    { id: 'guild', texto: '/guild', nome: 'Ir ao hideout da guilda' },
    { id: 'remaining', texto: '/remaining', nome: 'Quantos monstros faltam na área' }
  ];
  const ULTIMO = /@(?:last|último|ultimo)(?![\p{L}\d_])/giu;

  function limparTexto(valor) {
    return String(valor || '')
      .replace(/[\r\n\t\u0000-\u001f]+/g, ' ')
      .replace(ULTIMO, '@last')
      .replace(/ {2,}/g, ' ')
      .trim()
      .slice(0, TEXTO_MAX);
  }

  function plano(valor) {
    const texto = limparTexto(valor);
    if (!texto) return null;
    const vezes = (texto.match(/@last(?![\p{L}\d_])/gu) || []).length;
    if (!vezes) return { como: 'simples', texto };
    if (vezes > 1) return null;
    if (texto.startsWith('@last ')) return { como: 'inicio', texto: texto.slice(6) };
    if (texto.endsWith(' @last')) return { como: 'fim', texto: texto.slice(0, -5) };
    return null;
  }

  function teclaOk(tecla) {
    const texto = String(tecla || '');
    return /^F(?:[1-9]|1[0-9]|2[0-4])$/.test(texto)
      || /^(?:(?:CommandOrControl|Alt|Shift)\+){1,3}(?:[A-Z0-9]|F(?:[1-9]|1[0-9]|2[0-4])|Space)$/.test(texto);
  }

  function normalizar(bruto) {
    const lista = Array.isArray(bruto) ? bruto.filter(c => c && typeof c === 'object') : [];
    const usadas = new Set();
    const tecla = c => {
      const k = c && typeof c.tecla === 'string' && teclaOk(c.tecla) && !usadas.has(c.tecla) ? c.tecla : '';
      if (k) usadas.add(k);
      return k;
    };
    const saida = PRONTOS.map(p => {
      const salvo = lista.find(c => c.id === p.id) || {};
      return { id: p.id, texto: p.texto, nome: p.nome, pronto: true, tecla: tecla(salvo) };
    });
    for (const c of lista) {
      if (saida.length >= PRONTOS.length + MAX) break;
      if (typeof c.id !== 'string' || !/^[a-z0-9]{1,24}$/i.test(c.id) || saida.some(o => o.id === c.id)) continue;
      if (!plano(c.texto)) continue;
      saida.push({
        id: c.id,
        texto: limparTexto(c.texto),
        nome: String(c.nome || '').replace(/\s+/g, ' ').trim().slice(0, 60),
        pronto: false,
        tecla: tecla(c)
      });
    }
    return saida;
  }

  function paraSalvar(lista) {
    return (lista || []).filter(c => !c.pronto || c.tecla).map(c => (
      c.pronto ? { id: c.id, tecla: c.tecla } : { id: c.id, texto: c.texto, nome: c.nome || '', tecla: c.tecla || '' }
    ));
  }

  const api = { MAX, PRONTOS, limparTexto, plano, teclaOk, normalizar, paraSalvar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WorkbenchComandos = api;
})(typeof window !== 'undefined' ? window : globalThis);
