// Desenha a grade da aba do baú com o item destacado.
function htmlGradeBau(d) {
  const caixas = [d.alvo].concat(d.outros || []);
  const lado = caixas.some(c => c.x + c.w > 12 || c.y + c.h > 12) ? 24 : 12;
  const pos = c => 'left:' + (c.x / lado * 100) + '%;top:' + (c.y / lado * 100) + '%;width:' + (c.w / lado * 100) + '%;height:' + (c.h / lado * 100) + '%';
  const icone = /^https:\/\/web\.poecdn\.com\//.test(d.icone || '') ? '<img src="' + String(d.icone).replace(/"/g, '&quot;') + '" alt="">' : '';
  return '<div class="grade-bau" style="--lado:' + lado + '" role="img" aria-label="Posição do item na aba">' +
    (d.outros || []).map(c => '<span class="outro" style="' + pos(c) + '"></span>').join('') +
    '<span class="alvo" style="' + pos(d.alvo) + '">' + icone + '</span></div>';
}
function textoPosicaoBau(a) { return 'Coluna ' + (a.x + 1) + ', linha ' + (a.y + 1); }
