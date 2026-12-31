// Pré-processamento do recorte para o OCR: amplia 2-3x, escala de cinza,
// limiar de Otsu (texto claro em fundo escuro texturizado vira texto preto
// em fundo branco) e margem branca ao redor. Sem recorte central genérico:
// a imagem que chega aqui já é só a área selecionada pelo usuário.
(function (root) {
  function otsuThreshold(hist, total) {
    var sum = 0;
    for (var i = 0; i < 256; i++) sum += i * hist[i];
    var sumB = 0, wB = 0, maxVar = -1, threshold = 128;
    for (var t = 0; t < 256; t++) {
      wB += hist[t];
      if (!wB) continue;
      var wF = total - wB;
      if (!wF) break;
      sumB += t * hist[t];
      var mB = sumB / wB, mF = (sum - sumB) / wF;
      var between = wB * wF * (mB - mF) * (mB - mF);
      if (between > maxVar) { maxVar = between; threshold = t; }
    }
    return threshold;
  }

  function preprocessDataUrl(dataUrl) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        try {
          var scale = img.width < 1800 ? Math.min(3, Math.max(2, 1800 / img.width)) : 1;
          var margin = 28;
          var w = Math.round(img.width * scale), h = Math.round(img.height * scale);
          var canvas = document.createElement('canvas');
          canvas.width = w + margin * 2;
          canvas.height = h + margin * 2;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, margin, margin, w, h);

          var d = ctx.getImageData(0, 0, canvas.width, canvas.height);
          var p = d.data, total = canvas.width * canvas.height;
          var gray = new Uint8Array(total);
          var hist = new Array(256).fill(0);
          var innerTotal = 0;
          for (var i = 0, j = 0; i < p.length; i += 4, j++) {
            var g = Math.round(0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]);
            gray[j] = g;
            // Histograma só do recorte (sem a margem branca) para o Otsu.
            var px = j % canvas.width, py = Math.floor(j / canvas.width);
            if (px >= margin && px < canvas.width - margin && py >= margin && py < canvas.height - margin) {
              hist[g]++; innerTotal++;
            }
          }
          var threshold = otsuThreshold(hist, innerTotal);
          // Fundo é a borda da imagem (margem branca entra na conta, então
          // amostra só a borda do recorte original, logo após a margem).
          var borderSum = 0, borderN = 0, W = canvas.width, H = canvas.height;
          for (var x = margin; x < W - margin; x += 4) {
            borderSum += gray[margin * W + x] + gray[(H - margin - 1) * W + x];
            borderN += 2;
          }
          for (var y = margin; y < H - margin; y += 4) {
            borderSum += gray[y * W + margin] + gray[y * W + (W - margin - 1)];
            borderN += 2;
          }
          var darkBackground = (borderSum / Math.max(1, borderN)) < 128;
          for (var k = 0, m = 0; k < p.length; k += 4, m++) {
            var isText = darkBackground ? gray[m] > threshold : gray[m] <= threshold;
            var v = isText ? 0 : 255;
            p[k] = p[k + 1] = p[k + 2] = v; p[k + 3] = 255;
          }
          ctx.putImageData(d, 0, 0);
          resolve(canvas.toDataURL('image/png'));
        } catch (e) { resolve(dataUrl); }
      };
      img.onerror = function () { resolve(dataUrl); };
      img.src = dataUrl;
    });
  }

  var api = { preprocessDataUrl: preprocessDataUrl, otsuThreshold: otsuThreshold };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.POE2Preprocess = api;
})(typeof window !== 'undefined' ? window : globalThis);
