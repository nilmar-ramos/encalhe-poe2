// Transforma o texto cru do OCR em lista de opções (uma por opção).
// Filtro de qualidade: linha de lixo de OCR (poucas vogais, palavras curtas
// sem sentido, muito símbolo/maiúscula) é descartada em vez de virar "opção".
(function (root) {
  var JUNK = /po[cç]o das almas|leve este item|insira|clique com|encaixe de joias|limitado a|modificador profanado|qual escolher|escolhe essa|atalhos|ctrl\+shift|selecione a [aá]rea|escane/i;
  var VOWEL = /[aeiouà-ü]/i;

  function isReadable(line) {
    var l = String(line || '').trim();
    if (l.length < 12) return false;
    var letters = l.match(/[a-zà-ÿ]/gi) || [];
    if (letters.length < 10) return false;
    var words = l.split(/\s+/).filter(function (w) { return /[a-zà-ÿ]/i.test(w); });
    if (words.length < 3) return false;
    // Palavras "de verdade": 3+ letras e pelo menos uma vogal.
    var good = words.filter(function (w) {
      var clean = w.replace(/[^a-zà-ÿ]/gi, '');
      return clean.length >= 3 && VOWEL.test(clean);
    });
    if (good.length < 2) return false;
    // Maioria de palavras curtinhas = lixo ("CU SR ee Ma O 2g ...").
    var short = words.filter(function (w) { return w.replace(/[^a-zà-ÿ]/gi, '').length <= 2; });
    if (short.length / words.length > 0.55) return false;
    // Palavras sem vogal demais = lixo ("SBS gL Fy KG").
    var noVowel = words.filter(function (w) { return !VOWEL.test(w); });
    if (noVowel.length / words.length > 0.45) return false;
    // Proporção de vogais fora do normal para português/inglês.
    var vowels = letters.filter(function (c) { return VOWEL.test(c); }).length;
    var vowelRatio = vowels / letters.length;
    if (vowelRatio < 0.22 || vowelRatio > 0.68) return false;
    // (Sem filtro de maiúsculas: o painel do jogo usa fonte caixa-alta.)
    // Linha longa demais não é opção, é cena inteira lida como texto.
    if (l.length > 135) return false;
    // Palavras curtas demais em média = ruído de cena ("ESB RR OM Cyan de fic...").
    var cleanLens = words.map(function (w) { return w.replace(/[^a-zà-ÿ]/gi, '').length; });
    var avgLen = cleanLens.reduce(function (a, b) { return a + b; }, 0) / cleanLens.length;
    if (avgLen < 3.4) return false;
    var tiny = cleanLens.filter(function (n) { return n <= 3; }).length;
    if (tiny / cleanLens.length > 0.62) return false;
    // Opção de verdade quase sempre tem uma palavra longa (5+ letras).
    if (!cleanLens.some(function (n) { return n >= 5; })) return false;
    // Símbolos demais.
    var symbols = (l.match(/[^a-zà-ÿ0-9\s%+.,:\/()'-]/gi) || []).length;
    if (symbols / l.length > 0.15) return false;
    return true;
  }

  function parseOptions(raw) {
    var lines = String(raw || '').split('\n')
      .map(function (l) { return l.replace(/\s+/g, ' ').trim(); })
      .filter(function (l) { return isReadable(l) && !JUNK.test(l); });
    var out = [];
    lines.forEach(function (l) {
      var prev = out[out.length - 1];
      // Linha de continuação: começa minúscula ou a anterior termina em vírgula.
      if (prev && (/^[a-zà-ÿ]/.test(l) || /,$/.test(prev))) out[out.length - 1] = prev + ' ' + l;
      else out.push(l);
    });
    return out.slice(0, 6);
  }
  var api = { parseOptions: parseOptions, isReadable: isReadable };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.POE2Parse = api;
})(typeof window !== 'undefined' ? window : globalThis);
