const { app, BrowserWindow, ipcMain, shell, net, session, screen, clipboard, globalShortcut, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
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
  win.on('closed', () => { janelaPrincipal = null; fecharAviso(); fecharGuia(); fecharPeca(); fecharPool(); });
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
  iniciarAjudanteCopia();
  app.on('activate', () => mostrarJanela());
});
app.on('before-quit', () => { saindo = true; });
app.on('will-quit', () => { globalShortcut.unregisterAll(); encerrarAjudanteCopia(); });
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
          classe: x.item.itemClass || '',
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
  peca: 'F9'
};
const ATALHO_PECA_ANTIGO = 'CommandOrControl+Shift+O';
let estadoAtalhos = { peca: false };
function textoAtalho(acelerador) {
  return String(acelerador || '').replace(/CommandOrControl/g, 'Ctrl');
}
function aceleradorValido(valor) {
  const texto = String(valor || '');
  return /^F(?:[1-9]|1[0-2])$/.test(texto)
    || /^(?:(?:CommandOrControl|Alt|Shift)\+){1,3}(?:[A-Z0-9]|F(?:[1-9]|1[0-2]))$/.test(texto);
}
function atalhosSalvos() {
  const salvos = (lerConfig().atalhos && typeof lerConfig().atalhos === 'object') ? lerConfig().atalhos : {};
  const saida = {};
  Object.keys(ATALHOS_PADRAO).forEach(chave => {
    const salvo = chave === 'peca' && salvos[chave] === ATALHO_PECA_ANTIGO ? '' : salvos[chave];
    saida[chave] = aceleradorValido(salvo) ? salvo : ATALHOS_PADRAO[chave];
  });
  return saida;
}
function dadosAtalhos() {
  const atalhos = atalhosSalvos();
  return {
    atalhos,
    textos: { peca: textoAtalho(atalhos.peca) },
    ok: estadoAtalhos
  };
}
function avisarAtalhos() {
  if (janelaPrincipal && !janelaPrincipal.isDestroyed()) janelaPrincipal.webContents.send('atalhos-atualizados', dadosAtalhos());
}

// ---- Peça sob o mouse: o atalho copia o item no jogo e mostra prefixos e sufixos ----
let janelaPeca = null;
let janelaPool = null;
let dadosPeca = null;
let buscandoPeca = false;
let ultimoItem = null;
const paginasClasse = new Map();
const paginasTiers = new Map();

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
  mostrarPool();
});
function fecharPool() {
  const w = janelaPool;
  janelaPool = null;
  if (w && !w.isDestroyed()) w.destroy();
}
function limitesPool() {
  const ponto = screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(ponto).workArea;
  const width = Math.min(1360, area.width - 48);
  const height = Math.min(1040, area.height - 48);
  let x = ponto.x + 20;
  let y = ponto.y + 20;
  if (x + width > area.x + area.width) x = ponto.x - width - 20;
  if (y + height > area.y + area.height) y = area.y + area.height - height - 8;
  if (x < area.x) x = area.x + 8;
  if (y < area.y) y = area.y + 8;
  return { x, y, width, height };
}
function exibirPool(w) {
  if (!w || w.isDestroyed()) return;
  w.setAlwaysOnTop(true, 'screen-saver');
  w.showInactive();
  w.moveTop();
}
function jsonPool() {
  return JSON.stringify(dadosPeca || {}).replace(/</g, '\\u003c');
}
function empurrarPool() {
  const w = janelaPool;
  if (!w || w.isDestroyed()) return;
  w.webContents.executeJavaScript('window.aplicarPool && window.aplicarPool(' + jsonPool() + ')').catch(() => {});
}
function mostrarPool() {
  if (!dadosPeca) return;
  fecharPool();
  const caixa = limitesPool();
  const w = new BrowserWindow({
    x: caixa.x, y: caixa.y, width: caixa.width, height: caixa.height,
    show: false, frame: false, transparent: true, resizable: true, movable: true,
    minimizable: false, maximizable: false, skipTaskbar: true, alwaysOnTop: true,
    hasShadow: false, autoHideMenuBar: true, title: 'Modificadores da peça — Workbench',
    webPreferences: { preload: path.join(__dirname, 'preload-pool.js'), contextIsolation: true, nodeIntegration: false }
  });
  janelaPool = w;
  w.setMinimumSize(780, 680);
  w.setAlwaysOnTop(true, 'screen-saver');
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.on('closed', () => { if (janelaPool === w) janelaPool = null; });
  w.once('ready-to-show', () => exibirPool(w));
  w.webContents.on('did-finish-load', () => {
    empurrarPool();
    exibirPool(w);
  });
  w.loadFile(path.join(__dirname, 'renderer', 'craft-pool.html'));
}
function teclasDaCopiaAvancada() {
  const padrao = { extra: 18, mod: 0 };
  const documentos = app.getPath('documents');
  const casa = app.getPath('home');
  const arquivos = [
    path.join(documentos, 'My Games', 'Path of Exile 2', 'poe2_production_Config.ini'),
    path.join(casa, 'Documents', 'My Games', 'Path of Exile 2', 'poe2_production_Config.ini'),
    path.join(casa, 'Documentos', 'My Games', 'Path of Exile 2', 'poe2_production_Config.ini'),
    path.join(casa, 'OneDrive', 'Documents', 'My Games', 'Path of Exile 2', 'poe2_production_Config.ini'),
    path.join(casa, 'OneDrive', 'Documentos', 'My Games', 'Path of Exile 2', 'poe2_production_Config.ini')
  ];
  for (const arquivo of arquivos) {
    try {
      const texto = fs.readFileSync(arquivo, 'utf8');
      const m = texto.match(/^\s*show_advanced_item_descriptions\s*=\s*(\d+)(?:\s+(\d+))?\s*$/mi);
      if (!m) continue;
      const extra = Number(m[1]) || 18;
      const codigo = Number(m[2] || 0);
      const mod = codigo === 1 ? 16 : codigo === 2 ? 17 : codigo === 3 ? 18 : 0;
      return { extra, mod };
    } catch (e) { /* tenta o próximo caminho */ }
  }
  return padrao;
}
function atualizarPool() {
  const w = janelaPool;
  if (!w || w.isDestroyed()) {
    mostrarPool();
    return;
  }
  w.webContents.send('pool-atualizado');
  empurrarPool();
  exibirPool(w);
}
ipcMain.handle('dados-pool', () => dadosPeca);
ipcMain.on('pool-pronto', event => {
  const w = janelaPool;
  if (!w || w.isDestroyed() || event.sender !== w.webContents) return;
  exibirPool(w);
});
ipcMain.on('pool-fechar', event => {
  if (janelaPool && !janelaPool.isDestroyed() && event.sender === janelaPool.webContents) fecharPool();
});
ipcMain.on('pool-redimensionar', (event, largura, altura) => {
  const w = janelaPool;
  if (!w || w.isDestroyed() || event.sender !== w.webContents) return;
  const caixa = w.getBounds();
  const area = screen.getDisplayMatching(caixa).workArea;
  const width = Math.max(780, Math.min(Math.round(Number(largura) || caixa.width), area.width - 16));
  const height = Math.max(680, Math.min(Math.round(Number(altura) || caixa.height), area.height - 16));
  w.setBounds({ x: caixa.x, y: caixa.y, width, height });
});
ipcMain.handle('abrir-pool-site', async event => {
  if (!janelaPool || janelaPool.isDestroyed() || event.sender !== janelaPool.webContents) return { ok: false };
  const url = String((dadosPeca && dadosPeca.url) || '');
  if (!/^https:\/\/poe2db\.tw\/(?:br|us)\/[A-Za-z0-9_]+(?:#ModifiersCalc)?$/.test(url)) return { ok: false };
  await shell.openExternal(url);
  return { ok: true, url };
});
ipcMain.handle('abrir-pool', () => { mostrarPool(); return { ok: !!(dadosPeca && dadosPeca.pool) }; });

const SCRIPT_COPIA = [
  '[Console]::InputEncoding = [System.Text.Encoding]::UTF8',
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  'Add-Type @"',
  'using System;',
  'using System.Diagnostics;',
  'using System.Runtime.InteropServices;',
  'public class EncalheTeclas {',
  '  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }',
  '  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);',
  '  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);',
  '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
  '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);',
  '  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);',
  '  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT point);',
  '  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hWnd, uint flags);',
  '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);',
  '  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);',
  '  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);',
  '  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();',
  '  public static string NomeProcesso(IntPtr hwnd) {',
  '    uint pid;',
  '    GetWindowThreadProcessId(hwnd, out pid);',
  '    try { return Process.GetProcessById((int)pid).ProcessName; } catch { return ""; }',
  '  }',
  '  public static void Focar(IntPtr hwnd) {',
  '    if (hwnd == IntPtr.Zero) return;',
  '    IntPtr frente = GetForegroundWindow();',
  '    uint pid;',
  '    uint tidFrente = frente == IntPtr.Zero ? 0 : GetWindowThreadProcessId(frente, out pid);',
  '    uint tidAlvo = GetWindowThreadProcessId(hwnd, out pid);',
  '    uint tidAtual = GetCurrentThreadId();',
  '    if (tidFrente != 0) AttachThreadInput(tidAtual, tidFrente, true);',
  '    if (tidAlvo != 0) AttachThreadInput(tidAtual, tidAlvo, true);',
  '    BringWindowToTop(hwnd);',
  '    SetForegroundWindow(hwnd);',
  '    if (tidAlvo != 0) AttachThreadInput(tidAtual, tidAlvo, false);',
  '    if (tidFrente != 0) AttachThreadInput(tidAtual, tidFrente, false);',
  '  }',
  '}',
  '"@',
  'function Solta([int]$vk) { return ([EncalheTeclas]::GetAsyncKeyState($vk) -band 0x8000) -eq 0 }',
  'function Copiar-Peca([int]$vkExtra, [int]$vkMod) {',
  '  $limite = [Diagnostics.Stopwatch]::StartNew()',
  '  while ($limite.ElapsedMilliseconds -lt 2500 -and -not ((Solta 0x10) -and (Solta 0x11) -and (Solta 0x12) -and ($vkExtra -le 0 -or (Solta $vkExtra)) -and ($vkMod -le 0 -or (Solta $vkMod)))) { Start-Sleep -Milliseconds 20 }',
  '  Start-Sleep -Milliseconds 40',
  '  $hwndJogo = [IntPtr]::Zero',
  '  $pt = New-Object "EncalheTeclas+POINT"',
  '  if ([EncalheTeclas]::GetCursorPos([ref]$pt)) {',
  '    $sob = [EncalheTeclas]::WindowFromPoint($pt)',
  '    if ($sob -ne [IntPtr]::Zero) {',
  '      $raiz = [EncalheTeclas]::GetAncestor($sob, 2)',
  '      if ($raiz -eq [IntPtr]::Zero) { $raiz = $sob }',
  '      if ([EncalheTeclas]::NomeProcesso($raiz) -match "^PathOfExile") { $hwndJogo = $raiz }',
  '    }',
  '  }',
  '  if ($hwndJogo -eq [IntPtr]::Zero) {',
  '    $proc = Get-Process | Where-Object { $_.ProcessName -match "^PathOfExile" -and $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1',
  '    if ($proc) { $hwndJogo = $proc.MainWindowHandle }',
  '  }',
  '  if ($hwndJogo -eq [IntPtr]::Zero) { return "JOGO_AUSENTE" }',
  '  [EncalheTeclas]::Focar($hwndJogo)',
  '  Start-Sleep -Milliseconds 80',
  '  if ($vkMod -gt 0 -and $vkMod -ne 0x11) { [EncalheTeclas]::keybd_event([byte]$vkMod, 0, 0, [UIntPtr]::Zero) }',
  '  [EncalheTeclas]::keybd_event(0x11, 0, 0, [UIntPtr]::Zero)',
  '  if ($vkExtra -gt 0 -and $vkExtra -ne 0x11) { [EncalheTeclas]::keybd_event([byte]$vkExtra, 0, 0, [UIntPtr]::Zero) }',
  '  [EncalheTeclas]::keybd_event(0x43, 0, 0, [UIntPtr]::Zero)',
  '  [EncalheTeclas]::keybd_event(0x43, 0, 2, [UIntPtr]::Zero)',
  '  if ($vkExtra -gt 0 -and $vkExtra -ne 0x11) { [EncalheTeclas]::keybd_event([byte]$vkExtra, 0, 2, [UIntPtr]::Zero) }',
  '  [EncalheTeclas]::keybd_event(0x11, 0, 2, [UIntPtr]::Zero)',
  '  if ($vkMod -gt 0 -and $vkMod -ne 0x11) { [EncalheTeclas]::keybd_event([byte]$vkMod, 0, 2, [UIntPtr]::Zero) }',
  '  return "OK"',
  '}',
  '[Console]::WriteLine("PRONTO")',
  '[Console]::Out.Flush()',
  'while ($true) {',
  '  $linha = [Console]::In.ReadLine()',
  '  if ($null -eq $linha -or $linha -eq "SAIR") { break }',
  '  if ($linha -match "^COPIAR(?:\\s+(\\d+))?(?:\\s+(\\d+))?$") {',
  '    $vkExtra = 0',
  '    $vkMod = 0',
  '    if ($Matches[1]) { $vkExtra = [int]$Matches[1] }',
  '    if ($Matches[2]) { $vkMod = [int]$Matches[2] }',
  '    [Console]::WriteLine((Copiar-Peca $vkExtra $vkMod))',
  '    [Console]::Out.Flush()',
  '  }',
  '}'
].join('\r\n');
function arquivoScriptCopia() { return path.join(app.getPath('userData'), 'copiar-peca.ps1'); }
function caminhoPowershell() {
  return path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}
let ajudanteCopia = null;
let prontoCopia = null;
let esperaCopia = null;
let bufferCopia = '';
function falharEsperaCopia(erro) {
  if (!esperaCopia) return;
  const atual = esperaCopia;
  esperaCopia = null;
  atual.reject(erro);
}
function encerrarAjudanteCopia() {
  const p = ajudanteCopia;
  ajudanteCopia = null;
  prontoCopia = null;
  bufferCopia = '';
  falharEsperaCopia(new Error('copia encerrada'));
  if (!p) return;
  try { p.stdin.write('SAIR\n'); } catch (e) { /* já fechou */ }
  try { p.kill(); } catch (e) { /* já fechou */ }
}
function iniciarAjudanteCopia() {
  if (ajudanteCopia && ajudanteCopia.exitCode == null) return prontoCopia;
  encerrarAjudanteCopia();
  fs.writeFileSync(arquivoScriptCopia(), SCRIPT_COPIA);
  const p = spawn(caminhoPowershell(),
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', arquivoScriptCopia()],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  ajudanteCopia = p;
  bufferCopia = '';
  prontoCopia = new Promise((resolve, reject) => {
    const prazo = setTimeout(() => reject(new Error('copia lenta')), 8000);
    const concluir = (fn, valor) => { clearTimeout(prazo); fn(valor); };
    p.stdout.on('data', d => {
      bufferCopia += d.toString('utf8');
      let i;
      while ((i = bufferCopia.indexOf('\n')) >= 0) {
        const linha = bufferCopia.slice(0, i).replace(/\r$/, '').trim();
        bufferCopia = bufferCopia.slice(i + 1);
        if (!linha) continue;
        if (linha === 'PRONTO') { concluir(resolve); continue; }
        if (esperaCopia) {
          const atual = esperaCopia;
          esperaCopia = null;
          atual.resolve(linha);
        }
      }
    });
    p.once('error', e => { concluir(reject, e); falharEsperaCopia(e); });
    p.once('exit', () => {
      if (ajudanteCopia === p) ajudanteCopia = null;
      concluir(reject, new Error('copia encerrou'));
      falharEsperaCopia(new Error('copia encerrou'));
    });
  });
  prontoCopia.catch(() => { /* a próxima cópia tenta de novo */ });
  return prontoCopia;
}
function pedirCopia(avancada) {
  const teclas = avancada ? teclasDaCopiaAvancada() : { extra: 0, mod: 0 };
  return iniciarAjudanteCopia().then(() => new Promise((resolve, reject) => {
    if (!ajudanteCopia || ajudanteCopia.exitCode != null) return reject(new Error('copia ausente'));
    const prazo = setTimeout(() => {
      falharEsperaCopia(new Error('copia lenta'));
      encerrarAjudanteCopia();
    }, 6000);
    esperaCopia = {
      resolve: valor => { clearTimeout(prazo); resolve(valor); },
      reject: erro => { clearTimeout(prazo); reject(erro); }
    };
    ajudanteCopia.stdin.write('COPIAR ' + teclas.extra + ' ' + teclas.mod + '\n');
  }));
}

async function esperarItemCopiado(ms) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    const texto = clipboard.readText();
    if (ItemCopia.ehItemCopiado(texto)) return texto;
    await sleep(30);
  }
  return '';
}

async function copiarItemSobMouse() {
  const anterior = clipboard.readText();
  try {
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      const avancada = tentativa < 2;
      clipboard.writeText('encalhe-peca-' + Date.now() + '-' + tentativa);
      let estado = '';
      try { estado = await pedirCopia(avancada); }
      catch (e) {
        encerrarAjudanteCopia();
        estado = await pedirCopia(avancada);
      }
      if (estado === 'JOGO_AUSENTE') return { ok: false, motivo: 'jogo' };
      if (estado === 'OK') {
        const texto = await esperarItemCopiado(700);
        if (texto) return { ok: true, texto };
      }
      await sleep(80);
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
function slugDeNome(nome) {
  return String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
}
async function paginaPoe2dbExiste(url) {
  try {
    const res = await net.fetch(url, { headers: { 'User-Agent': UA } });
    return res.ok;
  } catch (e) {
    return false;
  }
}
function urlPoe2dbDaPeca(url, classe) {
  const m = String(url || '').match(/^https:\/\/poe2db\.tw\/(?:br|us)\/([A-Za-z0-9_]+)$/);
  if (!m || m[1] === 'search') return '';
  const pagina = ItemCopia.paginaDaClasse(classe);
  if (pagina && m[1] === pagina) return '';
  const attrs = ['_str', '_dex', '_int', '_str_dex', '_str_int', '_dex_int', '_str_dex_int'];
  if (pagina && attrs.some(sufixo => m[1] === pagina + sufixo)) return '';
  return m[0];
}
async function acharUrlPoe2db(item) {
  if (!item) return '';
  const idiomas = item.idioma === 'us' ? ['us', 'br'] : ['br', 'us'];
  const slug = slugDeNome(item.busca);
  for (const idioma of idiomas) {
    if (slug) {
      const direta = ItemCopia.urlDaPeca(idioma, slug);
      if (direta && urlPoe2dbDaPeca(direta, item.classe) && await paginaPoe2dbExiste(direta)) return direta;
    }
    try {
      const busca = await baixarPagina('https://poe2db.tw/' + idioma + '/search?q=' + encodeURIComponent(item.busca));
      const achada = urlPoe2dbDaPeca(busca.url, item.classe);
      if (achada) return achada;
    } catch (e) { /* tenta a página da classe */ }
    const pagina = ItemCopia.paginaDaClasse(item.classe);
    if (!pagina) continue;
    try {
      const html = await paginaDaClasseAoVivo(idioma, pagina);
      const hit = ItemCopia.acharNaPagina(html, item);
      if (hit) return ItemCopia.urlDaPeca(idioma, hit.slug);
    } catch (e) { /* tenta o outro idioma */ }
  }
  return '';
}
async function paginaTiers(peca, idioma) {
  const id = TiersAoVivo.pecaPorId(String(peca || '')).id;
  const lang = idioma === 'us' ? 'us' : 'br';
  const url = TiersAoVivo.urlDaPeca(id, lang);
  const hit = paginasTiers.get(url);
  if (hit && Date.now() - hit.em < 30 * 60 * 1000) return { ok: true, url, html: hit.html, peca: id };
  try {
    const pagina = await baixarPagina(url);
    paginasTiers.set(url, { em: Date.now(), html: pagina.html });
    return { ok: true, url, html: pagina.html, peca: id };
  } catch (e) {
    return { ok: false, url, html: '', peca: id };
  }
}
async function paginaPoolDoItem(item) {
  const idiomas = item && item.idioma === 'us' ? ['us', 'br'] : ['br', 'us'];
  const slugs = ItemCopia.slugsDoPool(item);
  for (const idioma of idiomas) {
    for (const slug of slugs) {
      try {
        const html = await paginaDaClasseAoVivo(idioma, slug);
        const pool = TiersAoVivo.poolDaPagina(html, item && item.nivel);
        if (TiersAoVivo.poolTemConteudo(pool)) {
          const base = 'https://poe2db.tw/' + idioma + '/' + slug;
          const url = /id="ModifiersCalc"/.test(html) ? base + '#ModifiersCalc' : base;
          return { ok: true, html, pool, slug, idioma, url };
        }
      } catch (e) { /* tenta a próxima página */ }
    }
  }
  return { ok: false, html: '', pool: { prefixos: [], sufixos: [], grupos: [] }, slug: '', idioma: idiomas[0], url: '' };
}
async function analisarMods(item, linhas) {
  const peca = TiersAoVivo.pecaDoItem(item);
  const pagina = await paginaPoolDoItem(item);
  let faixas = TiersAoVivo.faixasDoPool(pagina.pool);
  if (!faixas.length && peca) {
    const tiers = await paginaTiers(peca, item && item.idioma);
    if (tiers.ok) faixas = TiersAoVivo.parsePagina(tiers.html);
  }
  const mods = (linhas || []).map(linha => {
    const texto = typeof linha === 'string' ? linha : String((linha && linha.texto) || '');
    const tipo = typeof linha === 'string' ? '' : String((linha && linha.tipo) || '');
    const implicito = tipo === 'implicit' || tipo === 'implicito';
    const dica = typeof linha === 'string' ? null : linha;
    let tier = implicito ? null : (TiersAoVivo.poolTemConteudo(pagina.pool)
      ? TiersAoVivo.consultarNoPool(texto, pagina.pool, dica)
      : (!faixas.length ? null : TiersAoVivo.consultar(texto, faixas, dica)));
    if (!implicito && dica && dica.qualidadeJogo) {
      tier = Object.assign({}, tier || {}, {
        tier: dica.qualidadeJogo,
        doJogo: true,
        total: tier && tier.total ? tier.total : dica.qualidadeJogo,
        valor: tier && tier.valor != null ? tier.valor : TiersAoVivo.valorDoTexto(texto),
        min: dica.faixaMin != null ? dica.faixaMin : (tier && tier.min),
        max: dica.faixaMax != null ? dica.faixaMax : (tier && tier.max)
      });
    }
    return {
      texto,
      tipo,
      implicito,
      lado: dica && dica.lado ? dica.lado : '',
      afixo: dica && dica.afixo ? dica.afixo : '',
      tier
    };
  }).filter(m => m.texto);
  return {
    peca: peca || '',
    mods,
    pool: TiersAoVivo.marcarPool(pagina.pool, mods),
    url: pagina.url || ''
  };
}
function itemDoAnuncio(item) {
  const unico = item.frameType === 3 || item.raridade === 'Unique';
  const magico = item.frameType === 1 || item.raridade === 'Magic';
  const raro = item.frameType === 2 || item.raridade === 'Rare';
  return {
    idioma: 'br',
    classe: item.classe || '',
    raridade: unico ? 'unico' : magico ? 'magico' : raro ? 'raro' : 'normal',
    nome: item.nome || '',
    base: item.base || item.tipo || '',
    busca: unico ? (item.nome || item.base) : (item.base || item.tipo || item.nome)
  };
}

async function buscarPecaSobMouse() {
  if (buscandoPeca) return;
  buscandoPeca = true;
  try {
    const copia = await copiarItemSobMouse();
    if (!copia.ok) {
      mostrarPeca({
        titulo: 'Não achei a peça',
        texto: 'Passe o mouse na peça e aperte ' + textoAtalho(atalhosSalvos().peca) + ' de novo.',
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
    const nome = item.raridade === 'unico' ? item.nome : item.base;
    dadosPeca = {
      titulo: nome,
      texto: 'Lendo os modificadores desta peça.',
      item,
      mods: [],
      pool: { prefixos: [], sufixos: [], grupos: [] },
      url: ''
    };
    mostrarPool();
    const analise = await analisarMods(item, ItemCopia.modsDoTexto(copia.texto));
    const pecaId = TiersAoVivo.pecaDoItem(item);
    const classePt = pecaId ? TiersAoVivo.pecaPorId(pecaId).label : (item.classe || 'Peça');
    const texto = classePt + (item.nivel ? ' · nível ' + item.nivel : '') +
      (item.encaixes ? ' · encaixes ' + item.encaixes : '');
    dadosPeca = { titulo: nome, texto, item, mods: analise.mods, pool: analise.pool, url: analise.url || '' };
    if (TiersAoVivo.poolTemConteudo(analise.pool)) atualizarPool();
    else {
      fecharPool();
      mostrarPeca(dadosPeca);
    }
  } catch (e) {
    mostrarPeca({ titulo: 'Não consegui buscar a peça', texto: 'Passe o mouse na peça e aperte ' + textoAtalho(atalhosSalvos().peca) + ' de novo.', url: '' });
  } finally {
    buscandoPeca = false;
  }
}
function registrarAtalhos() {
  globalShortcut.unregisterAll();
  const atalhos = atalhosSalvos();
  estadoAtalhos = {
    peca: globalShortcut.register(atalhos.peca, () => { buscarPecaSobMouse(); })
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
  mostrarPool();
  return { ok: !!(dadosPeca && dadosPeca.pool) };
});



ipcMain.handle('ler-craft-sessao', () => ({ peca: dadosPeca }));
ipcMain.handle('abrir-poe2db-anuncio', async (_event, item) => {
  if (!item || typeof item !== 'object') return { ok: false };
  try {
    const url = await acharUrlPoe2db(itemDoAnuncio(item));
    if (!url) return { ok: false };
    await shell.openExternal(url);
    return { ok: true, url };
  } catch (e) {
    return { ok: false };
  }
});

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
