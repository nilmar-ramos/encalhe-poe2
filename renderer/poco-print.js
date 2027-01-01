// Lê o print do Poço das Almas e separa as opções da revelação.
(function (root) {
  function normalizar(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function linhasDoOcr(bruto) {
    let dados = bruto;
    if (typeof bruto === 'string') {
      const texto = bruto.replace(/^\uFEFF/, '').trim();
      if (/^META\t/m.test(texto) || /^LINHA\t/m.test(texto)) {
        dados = { largura: 0, altura: 0, linhas: [] };
        texto.split(/\r?\n/).forEach(linha => {
          const partes = linha.split('\t');
          if (partes[0] === 'META') {
            dados.largura = Number(partes[1]) || 0;
            dados.altura = Number(partes[2]) || 0;
          } else if (partes[0] === 'LINHA') {
            dados.linhas.push({
              x: Number(partes[1]) || 0,
              y: Number(partes[2]) || 0,
              w: Number(partes[3]) || 0,
              h: Number(partes[4]) || 0,
              texto: partes.slice(5).join(' ')
            });
          }
        });
      } else {
        try { dados = JSON.parse(texto); } catch (e) { return []; }
      }
    }
    const brutoLinhas = Array.isArray(dados) ? dados : (dados && dados.linhas);
    const lista = Array.isArray(brutoLinhas) ? brutoLinhas : (brutoLinhas ? [brutoLinhas] : []);
    const saida = lista.map(l => ({
      texto: String((l && l.texto) || '').replace(/\s+/g, ' ').trim(),
      x: Number(l && l.x) || 0,
      y: Number(l && l.y) || 0,
      w: Number(l && l.w) || 0,
      h: Number(l && l.h) || 0
    })).filter(l => l.texto);
    saida.largura = Number(dados && dados.largura) || 0;
    saida.altura = Number(dados && dados.altura) || 0;
    return saida;
  }

  function ehTituloPoco(texto) {
    const t = normalizar(texto).replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
    return t.length < 40 && (/(?:^|\s)po.?o das almas$/.test(t) || t === 'well of souls' || /poco das almas$/.test(t));
  }

  function ehConfirmar(texto) {
    return /^(?:confirmar|confirm)$/.test(normalizar(texto));
  }

  function corrigirLinhaOcr(linha) {
    const texto = String(linha || '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/(aumentad[oa]s?\s+em\s+)(\d{1,3})96\b/ig, '$1$2%')
      .replace(/\b(\d{1,3})\s*0\s*[\/⁄]\s*0\b/g, '$1%');
    const critico = /[A-ZÁÉÍÓÚ]{3,}/.test(texto) ? 'CRÍTICO' : 'crítico';
    return texto.replace(/cr[iíì]t[iíìl]c[oó]/gi, critico);
  }

  function ehValorSolto(texto) {
    const t = String(texto || '').trim();
    return /^[+\-]?\d+(?:[.,]\d+)?\s*%?$/.test(t) || /^(?:aumentad[oa]s?|reduzid[oa]s?)\s+em\s+[+\-]?\d+(?:[.,]\d+)?\s*%?$/i.test(t);
  }

  function linhaSemValor(texto) {
    const t = String(texto || '').trim();
    return /[A-Za-zÀ-ÿ]{3,}/.test(t) && !/\d/.test(t);
  }

  function juntarValorQuebrado(linhas) {
    const saida = [];
    (linhas || []).forEach(linha => {
      const texto = String((linha && linha.texto) || linha || '').replace(/\s+/g, ' ').trim();
      if (/^[+\-]?\d+(?:[.,]\d+)?\s*%?$/.test(texto)) {
        for (let i = saida.length - 1; i >= 0; i--) {
          if (linhaSemValor(saida[i].texto)) {
            saida[i].texto = saida[i].texto + ' ' + texto;
            return;
          }
        }
      }
      const anterior = saida[saida.length - 1];
      if (anterior && linhaSemValor(anterior.texto) && ehValorSolto(texto)) {
        anterior.texto = anterior.texto + ' ' + texto;
        return;
      }
      if (linha && typeof linha === 'object') saida.push(Object.assign({}, linha, { texto }));
      else saida.push({ texto });
    });
    return saida;
  }

  function leituraIncompleta(texto) {
    const linhas = String(texto || '').split(/\n/).map(l => l.trim()).filter(Boolean);
    if (linhas.length < 3) return true;
    return linhas.some(l => !/\d/.test(l));
  }

  function letrasDaLinha(texto) {
    return normalizar(texto).replace(/[^a-z]+/g, '');
  }

  function valorNoFim(texto) {
    const m = String(texto || '').trim().match(/([+\-]?\d+(?:[.,]\d+)?\s*%?)\s*$/);
    return m ? m[1].replace(/\s+/g, '') : '';
  }

  function linhasParecidas(a, b) {
    if (!a || !b) return false;
    if (a === b || a.indexOf(b) >= 0 || b.indexOf(a) >= 0) return Math.min(a.length, b.length) >= 12;
    if (Math.abs(a.length - b.length) > 3) return false;
    const linha = [];
    for (let j = 0; j <= b.length; j++) linha[j] = j;
    for (let i = 1; i <= a.length; i++) {
      let anterior = linha[0];
      linha[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const guardado = linha[j];
        const custo = a[i - 1] === b[j - 1] ? 0 : 1;
        linha[j] = Math.min(linha[j] + 1, linha[j - 1] + 1, anterior + custo);
        anterior = guardado;
      }
    }
    return linha[b.length] <= 3;
  }

  function completarValores(base, extra) {
    const linhasBase = String(base || '').split(/\n/).map(l => l.trim()).filter(Boolean);
    const linhasExtra = String(extra || '').split(/\n/).map(l => l.trim()).filter(Boolean);
    if (!linhasBase.length) return linhasExtra.join('\n');
    return linhasBase.map(linha => {
      if (/\d/.test(linha)) return linha;
      const alvo = letrasDaLinha(linha);
      if (alvo.length < 12) return linha;
      const hit = linhasExtra.find(outra => /\d/.test(outra) && linhasParecidas(alvo, letrasDaLinha(outra)));
      const valor = hit ? valorNoFim(hit) : '';
      return valor ? linha + ' ' + valor : linha;
    }).join('\n');
  }

  function notaDaLeitura(texto) {
    return String(texto || '').split(/\n/).filter(l => /\d/.test(l) && /[A-Za-zÀ-ÿ]/.test(l)).length;
  }

  function pertoDoTitulo(linha, titulo) {
    const centro = linha.x + linha.w / 2;
    return centro >= titulo.x - 260 && centro <= titulo.x + titulo.w + 260;
  }

  function blocoDoPoco(linhas) {
    const lista = linhasDoOcr(linhas);
    const titulos = lista.filter(l => ehTituloPoco(l.texto)).sort((a, b) => a.y - b.y);
    for (let i = 0; i < titulos.length; i++) {
      const titulo = titulos[i];
      const confirmar = lista.find(l => ehConfirmar(l.texto) && l.y > titulo.y && (l.y - titulo.y) < 980 && pertoDoTitulo(l, titulo));
      if (!confirmar) continue;
      const miolo = lista.filter(l => l.y > titulo.y + titulo.h - 2 && l.y < confirmar.y && pertoDoTitulo(l, titulo))
        .sort((a, b) => a.y - b.y || a.x - b.x);
      return { titulo, confirmar, linhas: [titulo].concat(miolo, [confirmar]) };
    }
    return null;
  }

  function recorteDoBloco(bloco, largura, altura) {
    if (!bloco || !bloco.linhas || !bloco.linhas.length) return null;
    let x1 = Infinity, y1 = Infinity, x2 = 0, y2 = 0;
    bloco.linhas.forEach(l => {
      x1 = Math.min(x1, l.x);
      y1 = Math.min(y1, l.y);
      x2 = Math.max(x2, l.x + l.w);
      y2 = Math.max(y2, l.y + l.h);
    });
    const folgaX = 36, folgaY = 28;
    const x = Math.max(0, Math.floor(x1 - folgaX));
    const y = Math.max(0, Math.floor(y1 - folgaY));
    const w = Math.min(Math.max(0, (largura || x2) - x), Math.ceil(x2 - x1 + folgaX * 2));
    const h = Math.min(Math.max(0, (altura || y2) - y), Math.ceil(y2 - y1 + folgaY * 2));
    if (w < 40 || h < 40) return null;
    return { x, y, w, h };
  }

  function textoDasOpcoes(linhas) {
    const lista = linhasDoOcr(linhas);
    const bloco = blocoDoPoco(lista);
    const brutas = bloco
      ? bloco.linhas.filter(l => !ehTituloPoco(l.texto) && !ehConfirmar(l.texto))
      : lista.filter(l => !ehTituloPoco(l.texto) && !ehConfirmar(l.texto) && (/[A-Za-zÀ-ÿ]{3,}/.test(l.texto) || /\d/.test(l.texto)));
    const fonte = juntarValorQuebrado(brutas.map(l => Object.assign({}, l, { texto: corrigirLinhaOcr(l.texto) })));
    return fonte.map(l => corrigirLinhaOcr(l.texto)).filter(Boolean).join('\n');
  }

  const api = { linhasDoOcr, blocoDoPoco, recorteDoBloco, textoDasOpcoes, corrigirLinhaOcr, leituraIncompleta, notaDaLeitura, completarValores };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.EncalhePocoPrint = api;
})(typeof window !== 'undefined' ? window : globalThis);
