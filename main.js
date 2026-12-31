const { app, BrowserWindow, ipcMain, shell, net, session, screen, clipboard, globalShortcut, Tray, Menu, nativeImage, desktopCapturer } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const ItemCopia = require('./renderer/item-copia.js');
const TiersAoVivo = require('./renderer/tiers-ao-vivo.js');

// O nome visível mudou para Workbench. A pasta dos dados continua a mesma,
// para o login e as marcações já salvos seguirem no lugar.
app.setPath('userData', path.join(app.getPath('appData'), 'anuncios-parados-poe2'));

// Conta usada nesta sessão (só o nome, formato Nome#1234 — nunca senha).
function arquivoConfig() { return path.join(app.getPath('userData'), 'config.json'); }
function lerConfig() {
  try { return JSON.parse(fs.readFileSync(arquivoConfig(), 'utf8')) || {}; } catch (e) { return {}; }
}
function salvarConfig(cfg) {
  try { fs.mkdirSync(path.dirname(arquivoConfig()), { recursive: true }); fs.writeFileSync(arquivoConfig(), JSON.stringify(cfg)); } catch (e) { /* sem permissão: segue sem salvar */ }
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// Nome da conta no jogo: Nome#1234. O site mostra "Logged in as Nome#1234";
// isso não faz parte do nome e o trade não acha anúncio com esse prefixo.
function normalizarConta(valor) {
  const s = String(valor || '').trim().replace(/^logged in as\s+/i, '');
  const m = s.match(/([^\s#]+#\d{4})\b/);
  return m ? m[1] : '';
}

let janelaPrincipal = null;
let bandeja = null;
let saindo = false;
function mostrarJanela() {
  if (!janelaPrincipal || janelaPrincipal.isDestroyed()) createWindow();
  if (janelaPrincipal.isMinimized()) janelaPrincipal.restore();
  janelaPrincipal.show();
  janelaPrincipal.focus();
}
function createWindow() {
  const win = new BrowserWindow({
    width: 1180, height: 860, minWidth: 960, minHeight: 700,
    title: 'Workbench',
    icon: path.join(__dirname, 'assets', 'icone.ico'),
    autoHideMenuBar: true, backgroundColor: '#0c0910',
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#120d17', symbolColor: '#f6f0f3', height: 45 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  janelaPrincipal = win;
  win.on('close', event => {
    if (saindo) return;
    event.preventDefault();
    win.hide();
  });
  win.on('closed', () => { janelaPrincipal = null; fecharAviso(); fecharGuia(); fecharPeca(); fecharPrint(); });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}
function criarBandeja() {
  if (bandeja) return;
  const icone = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icone.ico'));
  bandeja = new Tray(icone.isEmpty() ? path.join(__dirname, 'assets', 'icone.png') : icone);
  bandeja.setToolTip('Workbench');
  bandeja.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir o Workbench', click: () => mostrarJanela() },
    { label: 'Sair', click: () => { saindo = true; app.quit(); } }
  ]));
  bandeja.on('click', () => mostrarJanela());
}
// Uma janela só: abrir de novo traz para frente a que já está aberta.
const primeira = app.requestSingleInstanceLock();
if (!primeira) app.quit();
app.on('second-instance', () => mostrarJanela());
app.whenReady().then(() => {
  if (!primeira) return;
  createWindow();
  criarBandeja();
  registrarAtalhos();
  app.on('activate', () => mostrarJanela());
});
app.on('before-quit', () => { saindo = true; });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => { /* a bandeja mantém o app ativo */ });

const sleep = ms => new Promise(r => setTimeout(r, ms));
function textoJogo(s) {
  return String(s || '').replace(/\[(?:[^\]|]*\|)?([^\]]+)\]/g, '$1').replace(/\s+/g, ' ').trim();
}
function linhasPropriedade(lista) {
  return (lista || []).map(p => {
    const nome = textoJogo(p && p.name);
    const vals = ((p && p.values) || []).map(v => textoJogo(v && v[0])).filter(Boolean);
    if (vals.length) return nome ? nome + ': ' + vals.join(', ') : vals.join(', ');
    return nome;
  }).filter(Boolean);
}
function linhasMod(lista) {
  return (lista || []).map(m => textoJogo(typeof m === 'string' ? m : (m && (m.description || m.name)))).filter(Boolean);
}

// O trade passou a recusar busca pelo nome da conta sem login
// ("Query is too complex... Logging in will increase this limit").
// Com a sessão oficial guardada no app, a mesma consulta responde.
const PARTICAO_LOGIN = 'persist:poe-login';
async function sessaoTrade() {
  try {
    const ses = session.fromPartition(PARTICAO_LOGIN);
    const cookies = await ses.cookies.get({ domain: 'pathofexile.com' });
    return cookies.some(c => c.name === 'POESESSID') ? ses : null;
  } catch (e) { return null; }
}
function cabecalhosObjeto(headers) {
  const o = {};
  if (headers && typeof headers.forEach === 'function') headers.forEach((v, k) => { o[k] = v; });
  else if (headers) Object.keys(headers).forEach(k => { o[k] = headers[k]; });
  return o;
}

// Consulta HTTP só leitura. No site do trade, usa a sessão oficial quando ela existe.
// Retorna {status, json} ou lança erro.
async function requestJson(url, options = {}) {
  const ses = /^https:\/\/www\.pathofexile\.com\//.test(url) ? await sessaoTrade() : null;
  if (ses) {
    const headers = { Accept: 'application/json', Referer: 'https://www.pathofexile.com/' };
    if (options.body) headers['Content-Type'] = 'application/json';
    const res = await ses.fetch(url, {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const data = await res.text();
    let json = null;
    try { json = JSON.parse(data); } catch (e) { /* página HTML = bloqueio */ }
    return { status: res.status, json, headers: cabecalhosObjeto(res.headers) };
  }
  return new Promise((resolve, reject) => {
    const req = net.request({ method: options.method || 'GET', url });
    req.setHeader('User-Agent', UA);
    req.setHeader('Accept', 'application/json');
    let body = null;
    if (options.body) { body = JSON.stringify(options.body); req.setHeader('Content-Type', 'application/json'); }
    let data = '';
    req.on('response', res => {
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch (e) { /* página HTML = bloqueio */ }
        resolve({ status: res.statusCode, json, headers: res.headers });
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function erroAmigavel(status) {
  if (status === 429) return 'O trade limitou as consultas.';
  if (status === 403) return 'O site do trade bloqueou a consulta automática (proteção anti-robô). Abra a busca no navegador pelo botão abaixo, ou tente de novo mais tarde.';
  return 'O site do trade respondeu com erro ' + status + '. Tente de novo daqui a pouco.';
}

function valorCabecalho(headers, nome) {
  if (!headers) return '';
  const chave = Object.keys(headers).find(k => k.toLowerCase() === nome);
  const v = chave ? headers[chave] : '';
  return String(Array.isArray(v) ? v[0] : v || '').trim();
}

// O trade responde 429 com Retry-After em segundos, ou às vezes com uma data.
function segundosRetry(headers) {
  const bruto = valorCabecalho(headers, 'retry-after');
  if (/^\d+$/.test(bruto)) return Math.min(Number(bruto), 86400);
  const quando = Date.parse(bruto);
  if (!Number.isNaN(quando)) return Math.min(Math.max(0, Math.ceil((quando - Date.now()) / 1000)), 86400);
  return 0;
}

function consultaComplexa(res) {
  const msg = res && res.json && res.json.error && res.json.error.message;
  return res && res.status === 400 && /too complex|Logging in will increase/i.test(String(msg || ''));
}
async function falhaTrade(res) {
  if (consultaComplexa(res)) {
    const logado = !!(await sessaoTrade());
    return {
      ok: false,
      esperar: 0,
      error: logado
        ? 'O trade recusou a consulta. Saia da conta, entre de novo e tente outra vez.'
        : 'O trade agora pede o login da conta oficial para ver seus anúncios. Clique em “Entrar com minha conta”.'
    };
  }
  return { ok: false, error: erroAmigavel(res.status), esperar: res.status === 429 ? segundosRetry(res.headers) : 0 };
}

ipcMain.handle('buscar-anuncios', async (event, conta, liga) => {
  conta = normalizarConta(conta);
  liga = String(liga || 'Conquerors of Wraeclast').trim();
  if (!conta) return { ok: false, error: 'Entre com sua conta ou digite o nome, exemplo: Nome#1234' };
  const cfg = lerConfig(); cfg.conta = conta; cfg.liga = liga; salvarConfig(cfg);
  try {
    const busca = await requestJson(
      'https://www.pathofexile.com/api/trade2/search/' + encodeURIComponent(liga),
      { method: 'POST', body: { query: { status: { option: 'securable' }, filters: { trade_filters: { filters: { account: { input: conta } } } } }, sort: { indexed: 'asc' } } }
    );
    if (busca.status !== 200 || !busca.json) return await falhaTrade(busca);
    const ids = busca.json.result || [];
    const total = busca.json.total != null ? busca.json.total : ids.length;
    const itens = [];
    // Detalhes em lotes de 10, com pausa, respeitando o limite do site.
    for (let i = 0; i < Math.min(ids.length, 100); i += 10) {
      if (i > 0) await sleep(1500);
      const lote = ids.slice(i, i + 10).join(',');
      let det = null, ultimoErro = null;
      for (let tentativa = 0; tentativa < 2 && !det; tentativa++) {
        try {
          const r = await requestJson('https://www.pathofexile.com/api/trade2/fetch/' + lote + '?query=' + encodeURIComponent(busca.json.id));
          if (r.status === 200 && r.json) det = r.json;
          else if (r.status === 429 || consultaComplexa(r)) return await falhaTrade(r);
          else ultimoErro = erroAmigavel(r.status);
        } catch (e) { ultimoErro = 'Falha de conexão com o site do trade. Confira a internet e tente de novo.'; await sleep(1500); }
      }
      if (!det) return { ok: false, error: ultimoErro || 'Não consegui ler os detalhes dos anúncios. Tente de novo.' };
      for (const x of det.result || []) {
        if (!x || !x.item || !x.listing) continue;
        itens.push({
          id: x.id,
          nome: x.item.name || x.item.typeLine || '(sem nome)',
          tipo: x.item.typeLine || '',
          base: x.item.baseType || x.item.typeLine || '',
          raridade: x.item.rarity || '',
          frameType: x.item.frameType,
          ilvl: x.item.ilvl || null,
          corrompido: !!x.item.corrupted,
          icone: x.item.icon || '',
          propriedades: linhasPropriedade(x.item.properties),
          requisitos: linhasPropriedade(x.item.requirements),
          implicitos: linhasMod(x.item.implicitMods),
          explicitos: linhasMod(x.item.explicitMods),
          runas: linhasMod(x.item.runeMods),
          encantos: linhasMod(x.item.enchantMods),
          descricao: x.item.descrText || '',
          sabor: Array.isArray(x.item.flavourText) ? x.item.flavourText.join(' ') : (x.item.flavourText || ''),
          preco: x.listing.price ? x.listing.price.amount : null,
          moeda: x.listing.price ? x.listing.price.currency : '',
          anunciadoEm: x.listing.indexed || null,
          aba: x.listing.stash ? x.listing.stash.name : '',
          abaX: x.listing.stash ? x.listing.stash.x : null,
          abaY: x.listing.stash ? x.listing.stash.y : null,
          largura: x.item.w || 1,
          altura: x.item.h || 1
        });
      }
    }
    itens.sort((a, b) => new Date(a.anunciadoEm) - new Date(b.anunciadoEm));
    return { ok: true, total, itens, truncado: ids.length > 100 };
  } catch (e) {
    return { ok: false, error: 'Falha de conexão com o site do trade. Confira a internet e tente de novo.' };
  }
});

// ---- Login na página OFICIAL do Path of Exile ----
// A senha é digitada só na página oficial (que oferece login via Steam).
// O app nunca vê, pede, guarda ou envia senha. Depois do login, o app só
// lê o nome da conta exibido na página oficial já logada (Nome#1234).
let janelaLogin = null;

// Script rodado na página oficial logada: procura o nome da conta no texto
// da página e nos links de perfil (/account/view-profile/Nome-1234).
const SCRIPT_DETECTAR_CONTA = `(async () => {
  try {
    const perfil = await fetch('/api/profile', { credentials: 'include', headers: { Accept: 'application/json' } }).then(r => r.ok ? r.json() : null).catch(() => null);
    if (perfil && perfil.name) return perfil.name;
    const links = Array.from(document.querySelectorAll('a[href*="view-profile/"]'));
    for (const a of links) {
      const textoLink = (a.textContent || '').trim();
      if (/^[^\\s#]+#\\d{4}$/.test(textoLink)) return textoLink;
      const mm = (a.getAttribute('href') || '').match(/view-profile\\/([^/?#]+)/);
      if (mm) {
        const nome = decodeURIComponent(mm[1]).replace(/-(\\d{4})$/, '#$1');
        if (/^[^\\s#]+#\\d{4}$/.test(nome)) return nome;
      }
    }
    const texto = document.body ? document.body.innerText : '';
    const login = texto.match(/Logged in as\\s+([^\\s#]+#\\d{4})\\b/i);
    if (login) return login[1];
  } catch (e) {}
  return null;
})()`;

function abrirLogin() {
  if (janelaLogin && !janelaLogin.isDestroyed()) { janelaLogin.focus(); return; }
  janelaLogin = new BrowserWindow({
    width: 900, height: 760, minWidth: 640, minHeight: 520,
    title: 'Entrar — página oficial do Path of Exile',
    autoHideMenuBar: true,
    parent: janelaPrincipal || undefined,
    webPreferences: { partition: PARTICAO_LOGIN, contextIsolation: true, nodeIntegration: false }
  });
  // Login via Steam pode abrir janela extra: mantém dentro do app, mesma sessão.
  janelaLogin.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/((www\.)?pathofexile\.com|pathofexile2\.com|(www\.)?steamcommunity\.com|(www\.)?steampowered\.com)\//.test(url)) {
      return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { partition: PARTICAO_LOGIN, contextIsolation: true, nodeIntegration: false } } };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  let detectado = false;
  const tentarDetectar = async () => {
    if (detectado || !janelaLogin || janelaLogin.isDestroyed()) return;
    const url = janelaLogin.webContents.getURL();
    // Só procura depois de sair da página de login (login feito ou sessão já ativa).
    if (!/pathofexile\.com/.test(url) || /\/login/.test(url)) return;
    try {
      const conta = normalizarConta(await janelaLogin.webContents.executeJavaScript(SCRIPT_DETECTAR_CONTA, true));
      if (conta && !detectado) {
        detectado = true;
        const cfg = lerConfig(); cfg.conta = conta; salvarConfig(cfg);
        if (janelaPrincipal && !janelaPrincipal.isDestroyed()) janelaPrincipal.webContents.send('conta-detectada', conta);
        janelaLogin.close();
      }
    } catch (e) { /* página ainda carregando: tenta na próxima */ }
  };
  janelaLogin.webContents.on('did-finish-load', tentarDetectar);
  janelaLogin.webContents.on('did-navigate', tentarDetectar);
  const relogio = setInterval(tentarDetectar, 2000);
  janelaLogin.on('closed', () => { clearInterval(relogio); janelaLogin = null; });

  // Se já houver sessão salva, cai direto logado; senão mostra o login oficial.
  janelaLogin.loadURL('https://www.pathofexile.com/login');
}

ipcMain.handle('entrar-com-conta', async () => { abrirLogin(); return { ok: true }; });

ipcMain.handle('conta-da-sessao', async () => {
  const ses = session.fromPartition(PARTICAO_LOGIN);
  const cookies = await ses.cookies.get({ domain: 'pathofexile.com' }).catch(() => []);
  if (!cookies.some(c => c.name === 'POESESSID')) return { ok: false };
  try {
    const res = await ses.fetch('https://www.pathofexile.com/api/profile', {
      headers: { Accept: 'application/json', Referer: 'https://www.pathofexile.com/' }
    });
    if (res.ok) {
      const perfil = await res.json();
      const conta = normalizarConta(perfil && perfil.name);
      if (conta) return { ok: true, conta };
    }
  } catch (e) { /* tenta pela página oficial abaixo */ }
  const oculta = new BrowserWindow({
    show: false, width: 900, height: 700,
    webPreferences: { partition: PARTICAO_LOGIN, contextIsolation: true, nodeIntegration: false }
  });
  try {
    await oculta.loadURL('https://www.pathofexile.com/my-account');
    for (let i = 0; i < 8; i++) {
      const url = oculta.webContents.getURL();
      if (!/\/login/.test(url)) {
        const conta = normalizarConta(await oculta.webContents.executeJavaScript(SCRIPT_DETECTAR_CONTA, true).catch(() => null));
        if (conta) return { ok: true, conta };
      }
      await sleep(1000);
    }
    return { ok: false };
  } catch (e) {
    return { ok: false };
  } finally {
    if (!oculta.isDestroyed()) oculta.destroy();
  }
});

ipcMain.handle('listar-ligas', async () => {
  try {
    const r = await requestJson('https://www.pathofexile.com/api/trade2/data/leagues');
    const ligas = ((r.json && r.json.result) || []).filter(l => l && l.realm === 'poe2' && l.id).map(l => ({ id: l.id, text: l.text || l.id }));
    if (!ligas.length) return { ok: false, error: 'Não consegui ler as ligas do trade.' };
    return { ok: true, ligas };
  } catch (e) {
    return { ok: false, error: 'Não consegui ler as ligas do trade.' };
  }
});

ipcMain.handle('ler-config', async () => lerConfig());

ipcMain.handle('salvar-config', async (event, cfg) => {
  const atual = lerConfig();
  if (cfg && typeof cfg.conta === 'string') atual.conta = normalizarConta(cfg.conta) || cfg.conta.trim();
  if (cfg && typeof cfg.liga === 'string') atual.liga = cfg.liga;
  if (cfg && Array.isArray(cfg.ignorados)) {
    atual.ignorados = cfg.ignorados.slice(0, 500).map(x => {
      if (typeof x === 'string') return x;
      if (x && typeof x.id === 'string') return { id: x.id, preco: x.preco == null ? null : x.preco, moeda: x.moeda || null, ate: Number(x.ate) || 0 };
      return null;
    }).filter(Boolean);
  }
  if (cfg && cfg.baixados && typeof cfg.baixados === 'object') atual.baixados = cfg.baixados;
  if (cfg && cfg.historico && typeof cfg.historico === 'object') atual.historico = cfg.historico;
  if (cfg && Array.isArray(cfg.retirados)) {
    const limite = Date.now() - 7 * 86400000;
    atual.retirados = cfg.retirados.slice(0, 500).map(x => {
      if (!x || typeof x.id !== 'string' || !x.id) return null;
      const quando = Number(x.quando) || 0;
      if (quando < limite) return null;
      return { id: x.id, quando, preco: x.preco == null ? null : x.preco, moeda: x.moeda || null };
    }).filter(Boolean);
  }
  delete atual.fundo;
  delete atual.compras;
  salvarConfig(atual);
  return { ok: true };
});

// ---- Cotação ao vivo (poe.ninja), com cache de 30 minutos ----
let cacheCotacao = null;
async function obterCotacao(liga) {
  if (cacheCotacao && cacheCotacao.liga === liga && Date.now() - cacheCotacao.quando < 30 * 60000) return cacheCotacao;
  const r = await requestJson('https://poe.ninja/poe2/api/economy/exchange/current/overview?league=' + encodeURIComponent(liga) + '&type=Currency');
  if (r.status !== 200 || !r.json || !Array.isArray(r.json.lines)) throw new Error('cotação indisponível');
  // primaryValue = valor em Divine. divine=1 por definição.
  const emDivine = { divine: 1 };
  for (const l of r.json.lines) if (l && l.id && l.primaryValue > 0) emDivine[l.id] = l.primaryValue;
  if (!emDivine.exalted || !emDivine.chaos) throw new Error('cotação incompleta');
  cacheCotacao = { liga, quando: Date.now(), emDivine };
  return cacheCotacao;
}
ipcMain.handle('cotacao', async (event, liga) => {
  try {
    const c = await obterCotacao(String(liga || 'Conquerors of Wraeclast'));
    return { ok: true, quando: c.quando, emDivine: c.emDivine };
  } catch (e) { return { ok: false, error: 'Cotação do poe.ninja indisponível agora.' }; }
});

// Converte um preço do trade para Exalted usando a cotação. null se não souber a moeda.
function paraExalted(preco, moeda, emDivine) {
  const id = moeda === 'alchemy' ? 'alch' : moeda;
  if (preco == null || !emDivine[id] || !emDivine.exalted) return null;
  return preco * emDivine[id] / emDivine.exalted;
}
const mediana = arr => { const s = [...arr].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// ---- Comparação com o mercado, sob demanda por item, com cache de 15 min ----
const cacheMercado = new Map();
ipcMain.handle('comparar-mercado', async (event, item, liga, conta) => {
  try {
    const unico = item.frameType === 3 || item.raridade === 'Unique';
    const chave = liga + '|' + (unico ? item.nome + '|' : '') + item.base;
    const emCache = cacheMercado.get(chave);
    if (emCache && Date.now() - emCache.quando < 15 * 60000) return emCache.resultado;
    const query = { status: { option: 'securable' }, type: item.base };
    if (unico && item.nome && item.nome !== item.base) query.name = item.nome;
    const busca = await requestJson('https://www.pathofexile.com/api/trade2/search/' + encodeURIComponent(liga),
      { method: 'POST', body: { query, sort: { indexed: 'asc' } } });
    if (busca.status !== 200 || !busca.json) return await falhaTrade(busca);
    const todosIds = busca.json.result || [];
    if (!todosIds.length) return { ok: false, error: 'Nenhum anúncio parecido no mercado agora.' };
    // Amostra espalhada pela lista, para a mediana não sair só dos mais baratos.
    const ids = [];
    const alvo = Math.min(20, todosIds.length);
    for (let i = 0; i < alvo; i++) {
      const idx = alvo === 1 ? 0 : Math.round(i * (todosIds.length - 1) / (alvo - 1));
      if (!ids.includes(todosIds[idx])) ids.push(todosIds[idx]);
    }
    const detalhes = [];
    for (let i = 0; i < ids.length; i += 10) {
      if (i > 0) await sleep(1500);
      else await sleep(1200);
      const lote = ids.slice(i, i + 10).join(',');
      let det = null;
      for (let t = 0; t < 3 && !det; t++) {
        try {
          const r = await requestJson('https://www.pathofexile.com/api/trade2/fetch/' + lote + '?query=' + encodeURIComponent(busca.json.id));
          if (r.status === 200 && r.json) det = r.json;
          else if (r.status === 429 || consultaComplexa(r)) return await falhaTrade(r);
        } catch (e) { await sleep(2000); }
      }
      if (!det) return { ok: false, error: 'Falha de conexão ao comparar. Tente de novo.' };
      detalhes.push(...(det.result || []));
    }
    const cot = await obterCotacao(liga).catch(() => null);
    if (!cot) return { ok: false, error: 'Sem cotação para converter os preços agora.' };
    const precosEx = [];
    for (const x of detalhes) {
      if (!x || !x.listing || !x.listing.price) continue;
      if (conta && x.listing.account && x.listing.account.name === conta) continue; // fora o próprio anúncio
      const v = paraExalted(x.listing.price.amount, x.listing.price.currency, cot.emDivine);
      if (v != null && v > 0) precosEx.push(v);
    }
    if (precosEx.length < 3) return { ok: false, error: 'Poucos anúncios parecidos para comparar (' + precosEx.length + ').' };
    const resultado = {
      ok: true, unico, amostras: precosEx.length, totalMercado: busca.json.total,
      menorEx: Math.min(...precosEx), medianaEx: mediana(precosEx)
    };
    cacheMercado.set(chave, { quando: Date.now(), resultado });
    return resultado;
  } catch (e) { return { ok: false, error: 'Falha ao comparar com o mercado. Tente de novo.' }; }
});

ipcMain.handle('abrir-item-navegador', async (event, item, liga) => {
  const unico = item.frameType === 3 || item.raridade === 'Unique';
  const query = { status: { option: 'securable' }, type: item.base };
  if (unico && item.nome && item.nome !== item.base) query.name = item.nome;
  const url = 'https://www.pathofexile.com/trade2/search/poe2/' + encodeURIComponent(liga || 'Conquerors of Wraeclast') +
    '?q=' + encodeURIComponent(JSON.stringify({ query, sort: { price: 'asc' } }));
  await shell.openExternal(url);
  return { ok: true };
});

// ---- Aviso de anúncios parados, num cartão no canto da tela ----
let janelaAviso = null;
let dadosAviso = null;
function fecharAviso() {
  const w = janelaAviso;
  janelaAviso = null;
  if (w && !w.isDestroyed()) w.destroy();
}
ipcMain.handle('avisar-parados', (event, dados) => {
  const baixar = Math.max(0, Number(dados && dados.baixar) || 0);
  const tirar = Math.max(0, Number(dados && dados.tirar) || 0);
  if ((!baixar && !tirar) || !janelaPrincipal || janelaPrincipal.isDestroyed()) return { ok: true };
  const texto = (v, n) => String(v == null ? '' : v).slice(0, n);
  dadosAviso = {
    baixar, tirar,
    itens: (Array.isArray(dados.itens) ? dados.itens : []).slice(0, 3).map(i => ({
      nome: texto(i.nome, 80),
      preco: texto(i.preco, 40),
      idade: texto(i.idade, 20),
      classe: i.classe === 'tirar' ? 'tirar' : 'baixar',
      raridade: ['raro', 'unico', 'magico'].includes(i.raridade) ? i.raridade : 'normal',
      icone: /^https:\/\/web\.poecdn\.com\//.test(String(i.icone || '')) ? String(i.icone) : ''
    }))
  };
  fecharAviso();
  const largura = 420;
  const w = new BrowserWindow({
    width: largura, height: 400, show: false, frame: false, transparent: true, resizable: false,
    movable: false, minimizable: false, maximizable: false, skipTaskbar: true, alwaysOnTop: true,
    hasShadow: false, title: 'Aviso — Workbench',
    webPreferences: { preload: path.join(__dirname, 'preload-aviso.js'), contextIsolation: true, nodeIntegration: false }
  });
  janelaAviso = w;
  w.setAlwaysOnTop(true, 'screen-saver');
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.on('closed', () => { if (janelaAviso === w) janelaAviso = null; });
  w.loadFile(path.join(__dirname, 'renderer', 'aviso.html'));
  return { ok: true };
});
ipcMain.handle('dados-aviso', () => dadosAviso);
ipcMain.on('aviso-pronto', (event, altura) => {
  const w = janelaAviso;
  if (!w || w.isDestroyed() || event.sender !== w.webContents || !janelaPrincipal || janelaPrincipal.isDestroyed()) return;
  const area = screen.getDisplayMatching(janelaPrincipal.getBounds()).workArea;
  const largura = 420;
  const h = Math.min(Math.max(Math.ceil(Number(altura) || 300), 120), area.height);
  w.setBounds({ x: area.x + area.width - largura - 4, y: area.y + area.height - h - 4, width: largura, height: h });
  w.showInactive();
});
ipcMain.on('aviso-fechar', event => {
  if (janelaAviso && !janelaAviso.isDestroyed() && event.sender === janelaAviso.webContents) fecharAviso();
});
ipcMain.on('aviso-abrir', event => {
  if (!janelaAviso || janelaAviso.isDestroyed() || event.sender !== janelaAviso.webContents) return;
  fecharAviso();
  if (!janelaPrincipal || janelaPrincipal.isDestroyed()) return;
  if (janelaPrincipal.isMinimized()) janelaPrincipal.restore();
  janelaPrincipal.show();
  janelaPrincipal.focus();
  janelaPrincipal.webContents.send('ver-parados');
});

// ---- Guia do baú por cima do jogo ----
let janelaGuia = null;
let dadosGuia = null;
function fecharGuia() {
  const w = janelaGuia;
  janelaGuia = null;
  if (w && !w.isDestroyed()) w.destroy();
}
ipcMain.handle('guia-bau', (event, dados) => {
  if (!dados || !janelaPrincipal || janelaPrincipal.isDestroyed()) return { ok: false };
  const num = (v, max) => Math.min(max, Math.max(0, Math.floor(Number(v) || 0)));
  const caixa = i => ({ x: num(i.x, 23), y: num(i.y, 23), w: Math.max(1, num(i.w, 4)), h: Math.max(1, num(i.h, 4)) });
  dadosGuia = {
    aba: String(dados.aba || '').slice(0, 60),
    nome: String(dados.nome || '').slice(0, 80),
    icone: /^https:\/\/web\.poecdn\.com\//.test(String(dados.icone || '')) ? String(dados.icone) : '',
    alvo: caixa(dados.alvo || {}),
    outros: (Array.isArray(dados.outros) ? dados.outros : []).slice(0, 100).map(caixa)
  };
  fecharGuia();
  const area = screen.getDisplayMatching(janelaPrincipal.getBounds()).workArea;
  const w = new BrowserWindow({
    x: area.x + Math.round(area.width * 0.42), y: area.y + 80, width: 340, height: 470,
    show: false, frame: false, transparent: true, resizable: false, minimizable: false, maximizable: false,
    skipTaskbar: true, alwaysOnTop: true, hasShadow: false, title: 'Guia do baú',
    webPreferences: { preload: path.join(__dirname, 'preload-guia.js'), contextIsolation: true, nodeIntegration: false }
  });
  janelaGuia = w;
  w.setAlwaysOnTop(true, 'screen-saver');
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.on('closed', () => { if (janelaGuia === w) janelaGuia = null; });
  w.loadFile(path.join(__dirname, 'renderer', 'guia.html'));
  return { ok: true };
});
ipcMain.handle('dados-guia', () => dadosGuia);
ipcMain.on('guia-pronto', (event, altura) => {
  const w = janelaGuia;
  if (!w || w.isDestroyed() || event.sender !== w.webContents) return;
  w.setSize(340, Math.min(Math.max(Math.ceil(Number(altura) || 470), 200), 700));
  w.showInactive();
});
ipcMain.on('guia-fechar', event => {
  if (janelaGuia && !janelaGuia.isDestroyed() && event.sender === janelaGuia.webContents) fecharGuia();
});

// ---- Atalhos: o padrão pode estar ocupado por outro programa ----
const ATALHOS_PADRAO = {
  peca: 'CommandOrControl+Shift+O',
  print: 'CommandOrControl+Shift+E',
  repetir: 'CommandOrControl+Shift+A'
};
let estadoAtalhos = { peca: false, print: false, repetir: false };
function textoAtalho(acelerador) {
  return String(acelerador || '').replace(/CommandOrControl/g, 'Ctrl');
}
function aceleradorValido(valor) {
  return /^(?:(?:CommandOrControl|Alt|Shift)\+){1,3}(?:[A-Z0-9]|F(?:[1-9]|1[0-2]))$/.test(String(valor || ''));
}
function atalhosSalvos() {
  const salvos = (lerConfig().atalhos && typeof lerConfig().atalhos === 'object') ? lerConfig().atalhos : {};
  const saida = {};
  Object.keys(ATALHOS_PADRAO).forEach(chave => {
    saida[chave] = aceleradorValido(salvos[chave]) ? salvos[chave] : ATALHOS_PADRAO[chave];
  });
  return saida;
}
function dadosAtalhos() {
  const atalhos = atalhosSalvos();
  return {
    atalhos,
    textos: { peca: textoAtalho(atalhos.peca), print: textoAtalho(atalhos.print), repetir: textoAtalho(atalhos.repetir) },
    ok: estadoAtalhos
  };
}
function avisarAtalhos() {
  if (janelaPrincipal && !janelaPrincipal.isDestroyed()) janelaPrincipal.webContents.send('atalhos-atualizados', dadosAtalhos());
}

// ---- Peça sob o mouse: o atalho copia o item no jogo e abre o poe2db ----
let janelaPeca = null;
let dadosPeca = null;
let buscandoPeca = false;
let ultimoItem = null;
const paginasClasse = new Map();

function fecharPeca() {
  const w = janelaPeca;
  janelaPeca = null;
  if (w && !w.isDestroyed()) w.destroy();
}
function mostrarPeca(dados) {
  dadosPeca = dados;
  fecharPeca();
  const area = (janelaPrincipal && !janelaPrincipal.isDestroyed()
    ? screen.getDisplayMatching(janelaPrincipal.getBounds())
    : screen.getDisplayNearestPoint(screen.getCursorScreenPoint())).workArea;
  const w = new BrowserWindow({
    width: 380, height: 160, show: false, frame: false, transparent: true, resizable: false,
    movable: false, minimizable: false, maximizable: false, skipTaskbar: true, alwaysOnTop: true,
    hasShadow: false, title: 'Peça — Workbench',
    webPreferences: { preload: path.join(__dirname, 'preload-peca.js'), contextIsolation: true, nodeIntegration: false }
  });
  janelaPeca = w;
  w.setAlwaysOnTop(true, 'screen-saver');
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.on('closed', () => { if (janelaPeca === w) janelaPeca = null; });
  w.loadFile(path.join(__dirname, 'renderer', 'peca.html'));
  if (janelaPrincipal && !janelaPrincipal.isDestroyed()) janelaPrincipal.webContents.send('peca-lida', dados);
  return area;
}
ipcMain.handle('dados-peca', () => dadosPeca);
ipcMain.on('peca-pronta', (event, altura) => {
  const w = janelaPeca;
  if (!w || w.isDestroyed() || event.sender !== w.webContents) return;
  const area = (janelaPrincipal && !janelaPrincipal.isDestroyed()
    ? screen.getDisplayMatching(janelaPrincipal.getBounds())
    : screen.getDisplayNearestPoint(screen.getCursorScreenPoint())).workArea;
  const h = Math.min(Math.max(Math.ceil(Number(altura) || 140), 110), 240);
  w.setBounds({ x: area.x + area.width - 396, y: area.y + area.height - h - 12, width: 380, height: h });
  w.showInactive();
});
ipcMain.on('peca-fechar', event => {
  if (janelaPeca && !janelaPeca.isDestroyed() && event.sender === janelaPeca.webContents) fecharPeca();
});
ipcMain.on('peca-abrir', event => {
  if (!janelaPeca || janelaPeca.isDestroyed() || event.sender !== janelaPeca.webContents) return;
  if (dadosPeca && /^https:\/\/poe2db\.tw\/(br|us)\/[A-Za-z0-9_]+$/.test(dadosPeca.url || '')) shell.openExternal(dadosPeca.url);
});

const SCRIPT_COPIA = [
  'Add-Type @"',
  'using System;',
  'using System.Runtime.InteropServices;',
  'public class EncalheTeclas {',
  '  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);',
  '  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);',
  '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
  '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);',
  '}',
  '"@',
  'function Solta([int]$vk) { return ([EncalheTeclas]::GetAsyncKeyState($vk) -band 0x8000) -eq 0 }',
  '$limite = [Diagnostics.Stopwatch]::StartNew()',
  'while ($limite.ElapsedMilliseconds -lt 1500 -and -not ((Solta 0x10) -and (Solta 0x11) -and (Solta 0x12))) { Start-Sleep -Milliseconds 30 }',
  '$hwnd = [EncalheTeclas]::GetForegroundWindow()',
  '$pidJogo = 0',
  '[void][EncalheTeclas]::GetWindowThreadProcessId($hwnd, [ref]$pidJogo)',
  '$nome = ""',
  'try { $nome = (Get-Process -Id $pidJogo -ErrorAction Stop).ProcessName } catch {}',
  'if ($nome -notmatch "^PathOfExile") { Write-Output "JOGO_AUSENTE"; exit 0 }',
  '[EncalheTeclas]::keybd_event(0x11, 0, 0, [UIntPtr]::Zero)',
  '[EncalheTeclas]::keybd_event(0x43, 0, 0, [UIntPtr]::Zero)',
  '[EncalheTeclas]::keybd_event(0x43, 0, 2, [UIntPtr]::Zero)',
  '[EncalheTeclas]::keybd_event(0x11, 0, 2, [UIntPtr]::Zero)',
  'Write-Output "OK"'
].join('\r\n');
function arquivoScriptCopia() { return path.join(app.getPath('userData'), 'copiar-peca.ps1'); }
function powershellArquivo(arquivo) {
  return new Promise((resolve, reject) => {
    const p = spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', arquivo],
      { windowsHide: true });
    let saida = '', erro = '';
    p.stdout.on('data', d => { saida += d; });
    p.stderr.on('data', d => { erro += d; });
    p.once('error', reject);
    p.once('exit', codigo => codigo === 0 ? resolve(saida.trim()) : reject(new Error(erro || saida || 'comando falhou')));
  });
}

async function copiarItemSobMouse() {
  const anterior = clipboard.readText();
  const marca = 'encalhe-peca-' + Date.now();
  clipboard.writeText(marca);
  try {
    fs.writeFileSync(arquivoScriptCopia(), SCRIPT_COPIA);
    const estado = await powershellArquivo(arquivoScriptCopia());
    if (estado !== 'OK') return { ok: false, motivo: estado === 'JOGO_AUSENTE' ? 'jogo' : 'copia' };
    const fim = Date.now() + 900;
    while (Date.now() < fim) {
      const texto = clipboard.readText();
      if (ItemCopia.ehItemCopiado(texto)) return { ok: true, texto };
      await sleep(40);
    }
    return { ok: false, motivo: 'copia' };
  } finally {
    clipboard.writeText(anterior);
  }
}

async function baixarPagina(url) {
  const res = await net.fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return { url: res.url, html: await res.text() };
}
async function paginaDaClasseAoVivo(idioma, slug) {
  const url = 'https://poe2db.tw/' + idioma + '/' + slug;
  const hit = paginasClasse.get(url);
  if (hit && Date.now() - hit.em < 30 * 60 * 1000) return hit.html;
  const pagina = await baixarPagina(url);
  paginasClasse.set(url, { em: Date.now(), html: pagina.html });
  return pagina.html;
}
async function acharUrlPoe2db(item) {
  const idioma = item.idioma === 'br' ? 'br' : 'us';
  if (idioma === 'us') {
    const busca = await baixarPagina('https://poe2db.tw/us/search?q=' + encodeURIComponent(item.busca));
    const m = String(busca.url || '').match(/^https:\/\/poe2db\.tw\/us\/([A-Za-z0-9_]+)$/);
    if (m && m[1] !== 'search') return ItemCopia.urlDaPeca('us', m[1]);
  }
  const pagina = ItemCopia.paginaDaClasse(item.classe);
  if (!pagina) return '';
  const html = await paginaDaClasseAoVivo(idioma, pagina);
  const hit = ItemCopia.acharNaPagina(html, item);
  return hit ? ItemCopia.urlDaPeca(idioma, hit.slug) : '';
}

async function buscarPecaSobMouse() {
  if (buscandoPeca) return;
  buscandoPeca = true;
  try {
    const copia = await copiarItemSobMouse();
    if (!copia.ok) {
      mostrarPeca({
        titulo: copia.motivo === 'jogo' ? 'Deixe o jogo na frente' : 'Não achei a peça',
        texto: copia.motivo === 'jogo'
          ? 'Passe o mouse na peça, com o Path of Exile 2 na frente, e aperte ' + textoAtalho(atalhosSalvos().peca) + '.'
          : 'Passe o mouse em cima da peça e aperte ' + textoAtalho(atalhosSalvos().peca) + ' de novo.',
        url: ''
      });
      return;
    }
    const item = ItemCopia.parseItem(copia.texto);
    if (item) ultimoItem = item;
    if (!item) {
      mostrarPeca({ titulo: 'Não li a peça', texto: 'O texto copiado não parece um item do jogo. Passe o mouse na peça e tente de novo.', url: '' });
      return;
    }
    let url = '';
    try { url = await acharUrlPoe2db(item); } catch (e) { url = ''; }
    const nome = item.raridade === 'unico' ? item.nome : item.base;
    if (!url) {
      mostrarPeca({
        titulo: nome,
        texto: 'Li a peça' + (item.nivel ? ', nível ' + item.nivel : '') + '. A página dela no poe2db não abriu agora.',
        url: '',
        item
      });
      return;
    }
    await shell.openExternal(url);
    mostrarPeca({
      titulo: nome,
      texto: (item.classe || 'Peça') + (item.nivel ? ' · nível ' + item.nivel : '') + '. Abri a página no poe2db.',
      url,
      item
    });
  } catch (e) {
    mostrarPeca({ titulo: 'Não consegui buscar a peça', texto: 'Passe o mouse na peça, com o jogo na frente, e aperte ' + textoAtalho(atalhosSalvos().peca) + ' de novo.', url: '' });
  } finally {
    buscandoPeca = false;
  }
}
function registrarAtalhos() {
  globalShortcut.unregisterAll();
  const atalhos = atalhosSalvos();
  estadoAtalhos = {
    peca: globalShortcut.register(atalhos.peca, () => { buscarPecaSobMouse(); }),
    print: globalShortcut.register(atalhos.print, () => { iniciarPrint(); }),
    repetir: globalShortcut.register(atalhos.repetir, () => { repetirPrint(); })
  };
  const ocupados = Object.keys(estadoAtalhos).filter(chave => !estadoAtalhos[chave]).map(chave => textoAtalho(atalhos[chave]));
  avisarAtalhos();
  if (ocupados.length) mostrarPeca({
    titulo: 'Atalho ocupado',
    texto: ocupados.join(', ') + ' já está em uso. Em Craft, escolha outra combinação.',
    url: ''
  });
  return dadosAtalhos();
}
ipcMain.handle('ler-atalhos', () => dadosAtalhos());
ipcMain.handle('pausar-atalhos', () => { globalShortcut.unregisterAll(); return { ok: true }; });
ipcMain.handle('retomar-atalhos', () => registrarAtalhos());
ipcMain.handle('definir-atalho', (_event, qual, acelerador) => {
  const chave = String(qual || '');
  const novo = String(acelerador || '');
  if (!ATALHOS_PADRAO[chave]) return { ok: false, motivo: 'invalido', ...dadosAtalhos() };
  if (!aceleradorValido(novo)) return { ok: false, motivo: 'invalido', ...dadosAtalhos() };
  const atuais = atalhosSalvos();
  if (Object.keys(atuais).some(outra => outra !== chave && atuais[outra] === novo)) {
    registrarAtalhos();
    return { ok: false, motivo: 'repetido', ...dadosAtalhos() };
  }
  const cfg = lerConfig();
  const anterior = atuais[chave];
  cfg.atalhos = Object.assign({}, atuais, { [chave]: novo });
  salvarConfig(cfg);
  const dados = registrarAtalhos();
  if (!dados.ok[chave]) {
    cfg.atalhos = Object.assign({}, atuais, { [chave]: anterior });
    salvarConfig(cfg);
    registrarAtalhos();
    return { ok: false, motivo: 'ocupado', texto: textoAtalho(novo), ...dadosAtalhos() };
  }
  return { ok: true, ...dadosAtalhos() };
});
ipcMain.handle('buscar-peca', async () => { await buscarPecaSobMouse(); return dadosPeca; });
ipcMain.handle('abrir-peca', async () => {
  if (dadosPeca && /^https:\/\/poe2db\.tw\/(br|us)\/[A-Za-z0-9_]+$/.test(dadosPeca.url || '')) {
    await shell.openExternal(dadosPeca.url);
    return { ok: true };
  }
  return { ok: false };
});

// ---- Print das opções: o atalho seleciona a área, lê e mostra o ranking ----
let janelaSelecao = null;
let janelaPrint = null;
let dadosPrint = null;
let regiaoPrint = null;
let pecaPrint = 'joia';
let capturandoPrint = false;
const paginasTiers = new Map();

function fecharSelecao() {
  const w = janelaSelecao;
  janelaSelecao = null;
  if (w && !w.isDestroyed()) w.destroy();
}
function fecharPrint() {
  const w = janelaPrint;
  janelaPrint = null;
  if (w && !w.isDestroyed()) w.destroy();
}
function ocrPaths() {
  const candidatos = [];
  if (app.isPackaged) candidatos.push(path.join(process.resourcesPath, 'app.asar.unpacked', 'renderer', 'ocr'));
  candidatos.push(path.join(__dirname, 'renderer', 'ocr'));
  const dir = candidatos.find(d => fs.existsSync(path.join(d, 'worker.min.js'))) || candidatos[candidatos.length - 1];
  return {
    workerPath: pathToFileURL(path.join(dir, 'worker.min.js')).href,
    corePath: pathToFileURL(dir).href + '/',
    langPath: pathToFileURL(path.join(dir, 'lang')).href
  };
}
function mostrarPrint(imagem) {
  const peca = TiersAoVivo.pecaDoItem(ultimoItem) || pecaPrint || 'joia';
  pecaPrint = peca;
  dadosPrint = { imagem: imagem || '', peca, atalho: textoAtalho(atalhosSalvos().print) };
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  if (janelaPrint && !janelaPrint.isDestroyed()) {
    janelaPrint.webContents.send('craft-print-imagem', dadosPrint);
    janelaPrint.showInactive();
    return;
  }
  const w = new BrowserWindow({
    x: area.x + area.width - 456, y: area.y + 48, width: 440, height: 560,
    show: false, frame: false, transparent: true, resizable: true,
    minimizable: false, maximizable: false, skipTaskbar: true, alwaysOnTop: true,
    hasShadow: false, title: 'Opções do craft — Workbench',
    webPreferences: { preload: path.join(__dirname, 'preload-craft.js'), contextIsolation: true, nodeIntegration: false }
  });
  janelaPrint = w;
  w.setAlwaysOnTop(true, 'screen-saver');
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.on('closed', () => { if (janelaPrint === w) janelaPrint = null; });
  w.loadFile(path.join(__dirname, 'renderer', 'craft-print.html'));
}
function iniciarPrint() {
  if (janelaSelecao && !janelaSelecao.isDestroyed()) { fecharSelecao(); return; }
  fecharPrint();
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const w = new BrowserWindow({
    x: display.bounds.x, y: display.bounds.y, width: display.bounds.width, height: display.bounds.height,
    frame: false, transparent: true, alwaysOnTop: true, resizable: false, movable: false,
    skipTaskbar: true, hasShadow: false, fullscreenable: false,
    webPreferences: { preload: path.join(__dirname, 'preload-selecao.js'), contextIsolation: true, nodeIntegration: false }
  });
  janelaSelecao = w;
  w.setAlwaysOnTop(true, 'screen-saver');
  w.loadFile(path.join(__dirname, 'renderer', 'selecao.html'));
  w.on('closed', () => { if (janelaSelecao === w) janelaSelecao = null; });
  w.focus();
}
function repetirPrint() {
  if (!regiaoPrint) { iniciarPrint(); return; }
  capturarRegiao(regiaoPrint);
}
async function capturarRegiao(regiao) {
  if (capturandoPrint) return;
  capturandoPrint = true;
  const principalVisivel = !!(janelaPrincipal && !janelaPrincipal.isDestroyed() && janelaPrincipal.isVisible());
  if (principalVisivel) janelaPrincipal.hide();
  await sleep(220);
  let imagem = '';
  try {
    const display = screen.getDisplayMatching(regiao);
    const escala = display.scaleFactor || 1;
    const fontes = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: {
        width: Math.round(display.size.width * escala),
        height: Math.round(display.size.height * escala)
      }
    });
    const fonte = fontes.find(s => String(s.display_id) === String(display.id)) || fontes[0];
    if (fonte && !fonte.thumbnail.isEmpty()) {
      const thumb = fonte.thumbnail;
      const size = thumb.getSize();
      const corte = {
        x: Math.max(0, Math.min(size.width - 1, Math.round((regiao.x - display.bounds.x) * escala))),
        y: Math.max(0, Math.min(size.height - 1, Math.round((regiao.y - display.bounds.y) * escala))),
        width: Math.max(1, Math.round(regiao.width * escala)),
        height: Math.max(1, Math.round(regiao.height * escala))
      };
      corte.width = Math.min(corte.width, size.width - corte.x);
      corte.height = Math.min(corte.height, size.height - corte.y);
      imagem = thumb.crop(corte).toDataURL();
    }
  } catch (e) { imagem = ''; }
  if (principalVisivel && janelaPrincipal && !janelaPrincipal.isDestroyed()) janelaPrincipal.show();
  mostrarPrint(imagem);
  capturandoPrint = false;
}
ipcMain.on('selecao-pronta', (event, rect) => {
  if (!janelaSelecao || janelaSelecao.isDestroyed() || event.sender !== janelaSelecao.webContents) return;
  const bounds = janelaSelecao.getBounds();
  const r = rect || {};
  const regiao = {
    x: Math.round(bounds.x + (Number(r.x) || 0)),
    y: Math.round(bounds.y + (Number(r.y) || 0)),
    width: Math.round(Number(r.width) || 0),
    height: Math.round(Number(r.height) || 0)
  };
  if (regiao.width < 60 || regiao.height < 40) return;
  regiaoPrint = regiao;
  fecharSelecao();
  setTimeout(() => capturarRegiao(regiao), 280);
});
ipcMain.on('selecao-cancelar', event => {
  if (!janelaSelecao || janelaSelecao.isDestroyed() || event.sender !== janelaSelecao.webContents) return;
  fecharSelecao();
});
ipcMain.handle('dados-craft-print', () => dadosPrint);
ipcMain.handle('ocr-paths', () => ocrPaths());
ipcMain.handle('pagina-tiers', async (_event, peca) => {
  const id = TiersAoVivo.pecaPorId(String(peca || '')).id;
  pecaPrint = id;
  const idioma = ultimoItem && ultimoItem.idioma === 'us' ? 'us' : 'br';
  const url = TiersAoVivo.urlDaPeca(id, idioma);
  const hit = paginasTiers.get(url);
  if (hit && Date.now() - hit.em < 30 * 60 * 1000) return { ok: true, url, html: hit.html };
  try {
    const pagina = await baixarPagina(url);
    paginasTiers.set(url, { em: Date.now(), html: pagina.html });
    return { ok: true, url, html: pagina.html };
  } catch (e) {
    return { ok: false, url, html: '' };
  }
});
ipcMain.on('craft-print-pronto', (event, altura) => {
  const w = janelaPrint;
  if (!w || w.isDestroyed() || event.sender !== w.webContents) return;
  const area = screen.getDisplayMatching(w.getBounds()).workArea;
  const h = Math.min(Math.max(Math.ceil(Number(altura) || 280), 220), Math.min(720, area.height - 24));
  w.setBounds({ x: area.x + area.width - 456, y: area.y + 48, width: 440, height: h });
  w.showInactive();
});
ipcMain.on('craft-print-fechar', event => {
  if (janelaPrint && !janelaPrint.isDestroyed() && event.sender === janelaPrint.webContents) fecharPrint();
});
ipcMain.on('craft-print-abrir', (event, url) => {
  if (!janelaPrint || janelaPrint.isDestroyed() || event.sender !== janelaPrint.webContents) return;
  if (/^https:\/\/poe2db\.tw\/(br|us)\/[A-Za-z0-9_]+$/.test(String(url || ''))) shell.openExternal(url);
});
ipcMain.on('craft-print-peca', (event, peca) => {
  if (!janelaPrint || janelaPrint.isDestroyed() || event.sender !== janelaPrint.webContents) return;
  pecaPrint = TiersAoVivo.pecaPorId(String(peca || '')).id;
});
ipcMain.handle('iniciar-print', () => { iniciarPrint(); return { ok: true }; });
ipcMain.handle('repetir-print', () => { repetirPrint(); return { ok: true }; });

ipcMain.handle('sair-da-conta', async () => {
  // Apaga o nome salvo e a sessão de login guardada no app.
  salvarConfig({});
  fecharAviso();
  fecharGuia();
  try { await session.fromPartition(PARTICAO_LOGIN).clearStorageData(); } catch (e) { /* segue mesmo assim */ }
  return { ok: true };
});

ipcMain.handle('abrir-busca-navegador', async (event, conta, liga) => {
  const q = { query: { status: { option: 'securable' }, filters: { trade_filters: { filters: { account: { input: normalizarConta(conta) } } } } }, sort: { indexed: 'asc' } };
  const url = 'https://www.pathofexile.com/trade2/search/poe2/' + encodeURIComponent(liga || 'Conquerors of Wraeclast') + '?q=' + encodeURIComponent(JSON.stringify(q));
  await shell.openExternal(url);
  return { ok: true };
});

// ---- Versão nova: compara com o último release publicado no GitHub ----
const REPO = 'nilmar-ramos/encalhe-poe2';
let releaseNova = null;
function versaoMaior(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}
ipcMain.handle('verificar-versao', async () => {
  const atual = app.getVersion();
  try {
    const r = await requestJson('https://api.github.com/repos/' + REPO + '/releases/latest');
    const m = r.status === 200 && r.json && String(r.json.tag_name || '').match(/^v?(\d+\.\d+\.\d+)$/);
    if (m && versaoMaior(m[1], atual)) {
      releaseNova = (r.json.assets || []).find(a => a && (a.name === 'Workbench.exe' || a.name === 'Encalhe.exe' || a.name === 'Anuncios-Parados-POE2.exe')) || null;
      return { atual, nova: m[1] };
    }
  } catch (e) { /* sem internet: segue sem avisar */ }
  return { atual, nova: '' };
});
// Baixa o .exe do release ao lado do atual e confere o SHA-256 informado pelo GitHub.
function baixarExe(asset, destino, progresso) {
  return new Promise((resolve, reject) => {
    const arquivo = fs.createWriteStream(destino);
    const hash = crypto.createHash('sha256');
    let lido = 0, parado = 0;
    const falhar = e => { clearTimeout(parado); arquivo.destroy(); req.abort(); reject(e); };
    const vigiar = () => { clearTimeout(parado); parado = setTimeout(() => falhar(new Error('download parado')), 60000); };
    const req = net.request(asset.browser_download_url);
    req.setHeader('User-Agent', UA);
    arquivo.on('error', falhar);
    req.on('error', falhar);
    req.on('response', res => {
      if (res.statusCode !== 200) return falhar(new Error('HTTP ' + res.statusCode));
      res.on('error', falhar);
      res.on('data', parte => { vigiar(); hash.update(parte); arquivo.write(parte); lido += parte.length; progresso(Math.min(100, Math.floor(lido * 100 / asset.size))); });
      res.on('end', () => {
        clearTimeout(parado);
        arquivo.end(() => {
          if (lido === asset.size && 'sha256:' + hash.digest('hex') === asset.digest) resolve();
          else reject(new Error('arquivo não confere'));
        });
      });
    });
    vigiar();
    req.end();
  });
}
// O Windows não deixa trocar um .exe aberto. Este comando espera o app fechar, troca e reabre.
const TROCAR_EXE = [
  'for ($i = 0; $i -lt 90; $i++) { Start-Sleep -Milliseconds 700; try { [IO.File]::Replace($env:POE_NOVO, $env:POE_EXE, [NullString]::Value); break } catch { } }',
  'if (Test-Path -LiteralPath $env:POE_NOVO) { Remove-Item -LiteralPath $env:POE_NOVO -Force }',
  'Start-Process -FilePath $env:POE_EXE'
].join('; ');
// O Electron encerra os próprios filhos ao fechar, então um PowerShell curto inicia outro, que continua.
function iniciarTroca(novo, exe) {
  return new Promise((resolve, reject) => {
    const p = spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process powershell.exe -WindowStyle Hidden -ArgumentList $env:POE_ARGS -ErrorAction Stop'],
      { cwd: path.dirname(exe), stdio: 'ignore', windowsHide: true,
        env: { ...process.env, POE_NOVO: novo, POE_EXE: exe, POE_ARGS: '-NoProfile -NonInteractive -Command "' + TROCAR_EXE + '"' } });
    p.once('error', reject);
    p.once('exit', codigo => codigo === 0 ? resolve() : reject(new Error('troca não iniciou')));
  });
}
let atualizando = false;
ipcMain.handle('atualizar-app', async event => {
  const exe = process.env.PORTABLE_EXECUTABLE_FILE;
  const a = releaseNova;
  if (atualizando) return { ok: false };
  if (!exe || !a || !(a.size > 0) || !/^sha256:[0-9a-f]{64}$/.test(a.digest || '') ||
    !/^https:\/\/github\.com\/nilmar-ramos\/(encalhe-poe2|anuncios-parados-poe2)\/releases\/download\//.test(String(a.browser_download_url))) return { ok: false };
  atualizando = true;
  const novo = exe + '.novo';
  let ultimo = -1;
  try {
    await baixarExe(a, novo, p => { if (p !== ultimo && !event.sender.isDestroyed()) { ultimo = p; event.sender.send('progresso-atualizacao', p); } });
    await iniciarTroca(novo, exe);
    saindo = true;
    setTimeout(() => app.quit(), 300);
    return { ok: true };
  } catch (e) {
    atualizando = false;
    try { fs.unlinkSync(novo); } catch (e2) { /* não chegou a criar */ }
    return { ok: false };
  }
});
ipcMain.handle('abrir-release', async () => {
  await shell.openExternal('https://github.com/' + REPO + '/releases/latest');
  return { ok: true };
});
