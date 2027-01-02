const { app, BrowserWindow, ipcMain, shell, net, session, screen, clipboard, globalShortcut, Tray, Menu, nativeImage } = require('electron');
// A página oficial de filtros passa por uma verificação que tenta servidores STUN.
// O Workbench não usa WebRTC, e essa tentativa só enche o terminal de erro de DNS.
app.commandLine.appendSwitch('disable-webrtc');
const path = require('path');
const { pathToFileURL } = require('url');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const ItemCopia = require('./renderer/item-copia.js');
const TiersAoVivo = require('./renderer/tiers-ao-vivo.js');
const PocoPrint = require('./renderer/poco-print.js');
const Preco = require('./renderer/preco.js');
const { criarRitmo, familiaDoPedido } = require('./ritmo-trade.js');
const Filtro = require('./renderer/filtro.js');
const Comandos = require('./renderer/comandos.js');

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
    width: 1420, height: 920, minWidth: 1120, minHeight: 740,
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
  win.on('closed', () => { janelaPrincipal = null; fecharAviso(); fecharGuia(); fecharPeca(); fecharPool(); fecharPreco(); });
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
  vigiarJogoComandos();
  app.on('activate', () => mostrarJanela());
});
app.on('before-quit', () => { saindo = true; });
app.on('will-quit', () => { globalShortcut.unregisterAll(); encerrarAjudanteCopia(); });
app.on('window-all-closed', () => { /* a bandeja mantém o app ativo */ });

const sleep = ms => new Promise(r => setTimeout(r, ms));
function textoJogo(s) {
  if (s && typeof s === 'object') s = s.description || s.name || '';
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

let limiteTradeAte = Number(lerConfig().limiteTradeAte) || 0;
if (limiteTradeAte < Date.now()) limiteTradeAte = 0;
function restoLimiteTrade() {
  return Math.max(0, Math.ceil((limiteTradeAte - Date.now()) / 1000));
}
function marcarLimiteTrade(segundos) {
  const espera = Math.max(Number(segundos) || 0, 60);
  limiteTradeAte = Date.now() + espera * 1000;
  const cfg = lerConfig();
  cfg.limiteTradeAte = limiteTradeAte;
  salvarConfig(cfg);
}
function pedidoComLimiteTrade(url) {
  return /\/api\/trade2\/(?:search|fetch|history)\b/.test(String(url || ''));
}

const ritmoTrade = criarRitmo();
const filaTrade = [];
let tradeOcupado = false;
function pedirVezTrade(prioridade) {
  return new Promise(resolve => {
    const item = { prioridade: prioridade === 'preco' ? 0 : 1, resolve };
    if (item.prioridade === 0) {
      const i = filaTrade.findIndex(x => x.prioridade !== 0);
      if (i < 0) filaTrade.push(item);
      else filaTrade.splice(i, 0, item);
    } else filaTrade.push(item);
    bombearTrade();
  });
}
function bombearTrade() {
  if (tradeOcupado || !filaTrade.length) return;
  tradeOcupado = true;
  filaTrade.shift().resolve();
}
function soltarVezTrade() {
  tradeOcupado = false;
  bombearTrade();
}

function comPrazo(promessa, ms, aoEstourar) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (aoEstourar) aoEstourar();
      reject(new Error('prazo'));
    }, ms);
    promessa.then(valor => { clearTimeout(timer); resolve(valor); }, erro => { clearTimeout(timer); reject(erro); });
  });
}
async function requestJsonDireto(url, options = {}) {
  const ses = /^https:\/\/(?:www\.|br\.)?pathofexile\.com\//.test(url) ? await sessaoTrade() : null;
  if (ses) {
    const origem = /^https:\/\/br\.pathofexile\.com\//.test(url) ? 'https://br.pathofexile.com/' : 'https://www.pathofexile.com/';
    const headers = { Accept: 'application/json', Referer: origem };
    if (options.body) headers['Content-Type'] = 'application/json';
    const ctrl = new AbortController();
    return comPrazo((async () => {
      const res = await ses.fetch(url, {
        method: options.method || 'GET',
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: ctrl.signal
      });
      const data = await res.text();
      let json = null;
      try { json = JSON.parse(data); } catch (e) { /* página HTML = bloqueio */ }
      return { status: res.status, json, headers: cabecalhosObjeto(res.headers) };
    })(), 20000, () => ctrl.abort());
  }
  return new Promise((resolve, reject) => {
    const req = net.request({ method: options.method || 'GET', url });
    req.setHeader('User-Agent', UA);
    req.setHeader('Accept', 'application/json');
    let body = null;
    if (options.body) { body = JSON.stringify(options.body); req.setHeader('Content-Type', 'application/json'); }
    let data = '';
    let terminou = false;
    const timer = setTimeout(() => {
      if (terminou) return;
      terminou = true;
      try { req.abort(); } catch (e) { /* já fechou */ }
      reject(new Error('prazo'));
    }, 20000);
    const falhar = erro => {
      if (terminou) return;
      terminou = true;
      clearTimeout(timer);
      reject(erro);
    };
    req.on('response', res => {
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        if (terminou) return;
        terminou = true;
        clearTimeout(timer);
        let json = null;
        try { json = JSON.parse(data); } catch (e) { /* página HTML = bloqueio */ }
        resolve({ status: res.statusCode, json, headers: res.headers });
      });
      res.on('error', falhar);
    });
    req.on('error', falhar);
    if (body) req.write(body);
    req.end();
  });
}

// Consulta HTTP só leitura. No site do trade, usa a sessão oficial quando ela existe.
// As consultas do trade entram numa fila. O preço passa na frente.
async function requestJson(url, options = {}) {
  const familia = familiaDoPedido(url);
  if (!familia) return requestJsonDireto(url, options);
  const prioridade = options.prioridade === 'preco' ? 'preco' : 'fundo';
  await pedirVezTrade(prioridade);
  try {
    for (let i = 0; i < 8; i++) {
      const passo = ritmoTrade.decidir(familia, prioridade);
      if (passo.acao === 'esperar' && passo.ms > 0) {
        await sleep(Math.min(passo.ms, 20000));
        continue;
      }
      break;
    }
    const resto = restoLimiteTrade();
    if (resto > 0 && pedidoComLimiteTrade(url)) {
      return { status: 429, json: null, headers: { 'retry-after': String(resto) }, limitadoLocal: true };
    }
    ritmoTrade.marcarEnvio(familia);
    const res = normalizarLimite(await requestJsonDireto(url, options));
    ritmoTrade.registrar(familia, res.headers, res.status);
    return res;
  } finally {
    soltarVezTrade();
  }
}

function erroAmigavel(status) {
  if (status === 429) return 'O trade limitou as consultas.';
  if (status === 403) return 'O site do trade bloqueou a consulta automática (proteção anti-robô). Abra a busca no navegador pelo botão abaixo, ou tente de novo mais tarde.';
  return 'O site do trade respondeu com erro ' + status + '. Tente de novo daqui a pouco.';
}

function mensagemLimiteTrade(segundos) {
  const n = Math.max(0, Math.ceil(Number(segundos) || 0));
  const abrir = ' Pode abrir o trade no navegador.';
  if (!n) return 'O trade limitou as consultas do app. Espere um pouco e busque de novo.' + abrir;
  if (n < 60) return 'O trade limitou as consultas do app. Espere ' + n + (n === 1 ? ' segundo' : ' segundos') + ' e busque de novo.' + abrir;
  const min = Math.floor(n / 60);
  const resto = n % 60;
  const tempo = min + (min === 1 ? ' minuto' : ' minutos') + (resto ? ' e ' + resto + (resto === 1 ? ' segundo' : ' segundos') : '');
  return 'O trade limitou as consultas do app. Espere ' + tempo + ' e busque de novo.' + abrir;
}

function falhaLimiteTrade(segundos) {
  const resto = Math.max(0, Math.ceil(Number(segundos) || 0));
  return { ok: false, error: mensagemLimiteTrade(resto), esperar: resto };
}
function mensagemLimiteHistorico(segundos) {
  const n = Math.max(0, Math.ceil(Number(segundos) || 0));
  const fim = ' O histórico do site usa a mesma leitura da conta e também espera esse tempo.';
  if (!n) return 'O trade limitou o histórico. Espere um pouco e abra de novo.' + fim;
  if (n < 60) return 'O trade limitou o histórico. Espere ' + n + (n === 1 ? ' segundo' : ' segundos') + '.' + fim;
  const min = Math.floor(n / 60);
  const resto = n % 60;
  const tempo = min + (min === 1 ? ' minuto' : ' minutos') + (resto ? ' e ' + resto + (resto === 1 ? ' segundo' : ' segundos') : '');
  return 'O trade limitou o histórico. Espere ' + tempo + '.' + fim;
}
function textoEsperaLimite(segundos) {
  const n = Math.max(0, Math.ceil(Number(segundos) || 0));
  if (!n) return 'um pouco';
  if (n < 60) return n + (n === 1 ? ' segundo' : ' segundos');
  const min = Math.floor(n / 60);
  const resto = n % 60;
  return min + (min === 1 ? ' minuto' : ' minutos') + (resto ? ' e ' + resto + (resto === 1 ? ' segundo' : ' segundos') : '');
}
function mensagemPrecoLimitado(segundos) {
  return 'O trade limitou as consultas do app. Faltam ' + textoEsperaLimite(segundos) + '. A peça está na tela. A busca do preço espera esse tempo. Pode abrir o trade no navegador.';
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
function segundosNaMensagem(json) {
  const msg = String(json && json.error && json.error.message || '');
  const m = msg.match(/aguardar\s+(\d+)\s+segundos/i) || msg.match(/(\d+)\s+segundos/i);
  return m ? Math.min(Number(m[1]), 86400) : 0;
}
function respostaLimite(res) {
  const err = res && res.json && res.json.error;
  const msg = String(err && err.message || '');
  return !!(res && (res.status === 429 || (err && err.code === 3) || /rate limit exceeded/i.test(msg)));
}
function normalizarLimite(res) {
  if (!respostaLimite(res)) return res;
  const seg = segundosRetry(res.headers) || segundosNaMensagem(res.json);
  const headers = Object.assign({}, res.headers || {});
  if (seg) headers['retry-after'] = String(seg);
  return Object.assign({}, res, { status: 429, headers });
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
  if (res.status === 429) {
    if (!res.limitadoLocal) marcarLimiteTrade(segundosRetry(res.headers) || segundosNaMensagem(res.json));
    return falhaLimiteTrade(restoLimiteTrade());
  }
  return { ok: false, error: erroAmigavel(res.status), esperar: 0 };
}

const cacheLoja = { chave: '', quando: 0, resultado: null };
ipcMain.handle('buscar-anuncios', async (event, conta, liga) => {
  conta = normalizarConta(conta);
  liga = String(liga || 'Conquerors of Wraeclast').trim();
  if (!conta) return { ok: false, error: 'Entre com sua conta ou digite o nome, exemplo: Nome#1234' };
  const cfg = lerConfig(); cfg.conta = conta; cfg.liga = liga; salvarConfig(cfg);
  const chaveLoja = conta + '|' + liga;
  if (cacheLoja.resultado && cacheLoja.chave === chaveLoja) {
    return Object.assign({}, cacheLoja.resultado, { recente: true, quando: cacheLoja.quando });
  }
  const resto = restoLimiteTrade();
  if (resto > 0) return falhaLimiteTrade(resto);
  try {
    const consultaLoja = { query: { status: { option: 'securable' }, filters: { trade_filters: { filters: { account: { input: conta } } } } }, sort: { indexed: 'asc' } };
    const busca = await requestJson(
      'https://www.pathofexile.com/api/trade2/search/' + encodeURIComponent(liga),
      { method: 'POST', body: consultaLoja }
    );
    if (busca.status !== 200 || !busca.json) return await falhaTrade(busca);
    const total = busca.json.total != null ? busca.json.total : (busca.json.result || []).length;
    const ids = [];
    for (const id of busca.json.result || []) {
      if (!id || ids.includes(id) || ids.length >= 100) continue;
      ids.push(id);
    }
    const grupos = ids.length ? [{ query: busca.json.id, ids }] : [];
    const itens = [];
    // Detalhes em lotes de 10. A fila do trade segura o ritmo e deixa o preço passar.
    for (const grupo of grupos) {
      for (let i = 0; i < grupo.ids.length; i += 10) {
        const lote = grupo.ids.slice(i, i + 10).join(',');
        let det = null, ultimoErro = null;
        for (let tentativa = 0; tentativa < 2 && !det; tentativa++) {
          try {
            const r = await requestJson('https://www.pathofexile.com/api/trade2/fetch/' + lote + '?query=' + encodeURIComponent(grupo.query));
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
    }
    itens.sort((a, b) => new Date(a.anunciadoEm) - new Date(b.anunciadoEm));
    const resultado = { ok: true, total, itens, truncado: itens.length < total, quando: Date.now() };
    cacheLoja.chave = chaveLoja;
    cacheLoja.quando = resultado.quando;
    cacheLoja.resultado = resultado;
    return resultado;
  } catch (e) {
    return { ok: false, error: 'Falha de conexão com o site do trade. Confira a internet e tente de novo.' };
  }
});

// Histórico oficial de vendas da aba da comerciante. O site limita essas leituras,
// então a mesma liga só volta a ser pedida depois de 15 minutos.
const cacheVendas = { liga: '', quando: 0, itens: [] };
const INTERVALO_VENDAS = 15 * 60 * 1000;
function itemDaVenda(entrada) {
  const item = entrada && entrada.item;
  const quando = Date.parse(entrada && entrada.time);
  if (!item || Number.isNaN(quando)) return null;
  const preco = entrada.price || {};
  return {
    id: String(entrada.item_id || item.id || ''),
    nome: item.name || item.typeLine || '(sem nome)',
    tipo: item.typeLine || '',
    base: item.baseType || item.typeLine || '',
    raridade: item.rarity || '',
    frameType: item.frameType,
    ilvl: item.ilvl || null,
    corrompido: !!item.corrupted,
    icone: item.icon || '',
    propriedades: linhasPropriedade(item.properties),
    requisitos: linhasPropriedade(item.requirements),
    implicitos: linhasMod(item.implicitMods),
    explicitos: linhasMod(item.explicitMods),
    runas: linhasMod(item.runeMods),
    encantos: linhasMod(item.enchantMods),
    descricao: item.descrText || '',
    sabor: Array.isArray(item.flavourText) ? item.flavourText.join(' ') : (item.flavourText || ''),
    preco: preco.amount != null ? preco.amount : null,
    moeda: preco.currency || '',
    vendidoEm: new Date(quando).toISOString()
  };
}
ipcMain.handle('historico-vendas', async (_event, liga, forcar) => {
  liga = String(liga || '').trim();
  if (!liga || liga.length > 80) return { ok: false, error: 'Escolha a liga para ver o histórico.' };
  if (!(await sessaoTrade())) return { ok: false, error: 'Entre com a conta oficial para ver o histórico de vendas.' };
  const resto = restoLimiteTrade();
  if (resto > 0) {
    if (cacheVendas.liga === liga && cacheVendas.itens.length) {
      return { ok: true, itens: cacheVendas.itens, quando: cacheVendas.quando, recente: true, esperar: resto };
    }
    return { ok: false, esperar: resto, error: mensagemLimiteHistorico(resto) };
  }
  const fresco = cacheVendas.liga === liga && Date.now() - cacheVendas.quando < INTERVALO_VENDAS;
  if (fresco && (!forcar || Date.now() - cacheVendas.quando < INTERVALO_VENDAS)) {
    return { ok: true, itens: cacheVendas.itens, quando: cacheVendas.quando, recente: true };
  }
  try {
    const r = await requestJson('https://www.pathofexile.com/api/trade2/history/' + encodeURIComponent(liga), { prioridade: 'fundo' });
    if (r.status === 401 || r.status === 403) return { ok: false, error: 'O trade pediu o login da conta oficial para mostrar o histórico. Entre de novo e tente outra vez.' };
    if (r.status === 429 || consultaComplexa(r)) {
      const falha = await falhaTrade(r);
      if (cacheVendas.liga === liga && cacheVendas.itens.length) {
        return { ok: true, itens: cacheVendas.itens, quando: cacheVendas.quando, recente: true, esperar: falha.esperar || 0 };
      }
      if (falha.esperar) falha.error = mensagemLimiteHistorico(falha.esperar);
      return falha;
    }
    if (r.status !== 200 || !r.json || !Array.isArray(r.json.result)) {
      return { ok: false, error: r.status === 200 ? 'O histórico de vendas veio vazio ou ilegível. Tente de novo daqui a pouco.' : erroAmigavel(r.status) };
    }
    const corte = Date.now() - 7 * 86400000;
    const itens = r.json.result.map(itemDaVenda).filter(i => i && i.id && Date.parse(i.vendidoEm) >= corte)
      .sort((a, b) => Date.parse(b.vendidoEm) - Date.parse(a.vendidoEm));
    cacheVendas.liga = liga;
    cacheVendas.quando = Date.now();
    cacheVendas.itens = itens;
    return { ok: true, itens, quando: cacheVendas.quando, recente: false };
  } catch (e) {
    if (cacheVendas.liga === liga && cacheVendas.itens.length) return { ok: true, itens: cacheVendas.itens, quando: cacheVendas.quando, recente: true };
    return { ok: false, error: e && e.message === 'prazo' ? 'O histórico demorou demais para responder. Clique em Atualizar.' : 'Falha de conexão com o site do trade. Confira a internet e tente de novo.' };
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
ipcMain.handle('resto-limite-trade', async () => restoLimiteTrade());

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
  if (cfg && cfg.vendasVistas && typeof cfg.vendasVistas === 'object') {
    const limpo = {};
    for (const chave of Object.keys(cfg.vendasVistas).slice(0, 20)) {
      const reg = cfg.vendasVistas[chave];
      if (!reg || !Array.isArray(reg.chaves)) continue;
      limpo[chave] = { quando: Number(reg.quando) || 0, chaves: reg.chaves.filter(x => typeof x === 'string' && x).slice(0, 200) };
    }
    atual.vendasVistas = limpo;
  }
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
const MOEDAS_PRECO = ['chaos', 'exalted', 'divine'];
function moedaPrecoSalva() {
  const moeda = lerConfig().moedaPreco;
  return MOEDAS_PRECO.includes(moeda) ? moeda : 'exalted';
}
function paraMoeda(preco, moeda, destino, emDivine) {
  const id = moeda === 'alchemy' ? 'alch' : moeda;
  if (preco == null || !emDivine || !emDivine[id] || !emDivine[destino]) return null;
  return preco * emDivine[id] / emDivine[destino];
}
function textoNaMoeda(valor, moeda) {
  if (!(valor > 0)) return '';
  const n = valor >= 100 ? Math.round(valor) : valor >= 1 ? Math.round(valor * 10) / 10 : Math.round(valor * 100) / 100;
  return n.toLocaleString('pt-BR') + ' ' + moedaPt(moeda);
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
      { method: 'POST', body: { query, sort: { indexed: 'asc' } }, prioridade: 'fundo' });
    if (busca.status !== 200 || !busca.json) return await falhaTrade(busca);
    const todosIds = busca.json.result || [];
    if (!todosIds.length) return { ok: false, error: 'Nenhum anúncio parecido no mercado agora.' };
    // Uma amostra de 10 cabe num lote só e gasta menos cota.
    const ids = [];
    const alvo = Math.min(10, todosIds.length);
    for (let i = 0; i < alvo; i++) {
      const idx = alvo === 1 ? 0 : Math.round(i * (todosIds.length - 1) / (alvo - 1));
      if (!ids.includes(todosIds[idx])) ids.push(todosIds[idx]);
    }
    const detalhes = [];
    const lote = ids.join(',');
    let det = null;
    for (let t = 0; t < 2 && !det; t++) {
      try {
        const r = await requestJson('https://www.pathofexile.com/api/trade2/fetch/' + lote + '?query=' + encodeURIComponent(busca.json.id), { prioridade: 'fundo' });
        if (r.status === 200 && r.json) det = r.json;
        else if (r.status === 429 || consultaComplexa(r)) return await falhaTrade(r);
      } catch (e) { await sleep(2000); }
    }
    if (!det) return { ok: false, error: 'Falha de conexão ao comparar. Tente de novo.' };
    detalhes.push(...(det.result || []));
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
  const area = areaDoOverlay(false);
  const largura = 420;
  const h = Math.min(Math.max(Math.ceil(Number(altura) || 300), 120), area.height);
  w.setBounds(limitesNoCantoDireito(largura, h, area));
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
  const area = areaDoOverlay(false);
  const caixaGuia = limitesNoCentro(340, 470, area);
  const w = new BrowserWindow({
    x: caixaGuia.x, y: caixaGuia.y, width: 340, height: 470,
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
  const area = areaDoOverlay(false);
  const h = Math.min(Math.max(Math.ceil(Number(altura) || 470), 200), 700);
  w.setBounds(limitesNoCentro(340, h, area));
  w.showInactive();
});
ipcMain.on('guia-fechar', event => {
  if (janelaGuia && !janelaGuia.isDestroyed() && event.sender === janelaGuia.webContents) fecharGuia();
});

// ---- Atalhos: o padrão pode estar ocupado por outro programa ----
const ATALHOS_PADRAO = {
  peca: 'F9',
  preco: 'F8',
  abrir: 'F7'
};
const ATALHO_PECA_ANTIGO = 'CommandOrControl+Shift+O';
let estadoAtalhos = { peca: false, preco: false };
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
    textos: { peca: textoAtalho(atalhos.peca), preco: textoAtalho(atalhos.preco), abrir: textoAtalho(atalhos.abrir) },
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
  w.setBounds(limitesNoCentro(380, h, area));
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
  const area = areaDoOverlay(true);
  return limitesNoCentro(Math.min(1360, area.width - 48), Math.min(1040, area.height - 48), area);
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
  fecharPreco();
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
  w.setIgnoreMouseEvents(true, { forward: true });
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
ipcMain.on('pool-mover', (event, dx, dy) => {
  const w = janelaPool;
  if (!w || w.isDestroyed() || event.sender !== w.webContents) return;
  const caixa = w.getBounds();
  const proximo = {
    x: caixa.x + Math.round(Number(dx) || 0),
    y: caixa.y + Math.round(Number(dy) || 0),
    width: caixa.width,
    height: caixa.height
  };
  let area;
  try { area = screen.getDisplayMatching(proximo).workArea; }
  catch (e) { w.setPosition(proximo.x, proximo.y); return; }
  const x = Math.min(Math.max(area.x, proximo.x), area.x + area.width - caixa.width);
  const y = Math.min(Math.max(area.y, proximo.y), area.y + area.height - caixa.height);
  w.setPosition(x, y);
});
ipcMain.on('pool-mouse', (event, dentro) => {
  const w = janelaPool;
  if (!w || w.isDestroyed() || event.sender !== w.webContents) return;
  if (dentro) w.setIgnoreMouseEvents(false);
  else w.setIgnoreMouseEvents(true, { forward: true });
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
function arquivoScriptOcr() { return path.join(app.getPath('userData'), 'ocr-poco.ps1'); }
function arquivoPrintPoco() { return path.join(app.getPath('userData'), 'poco-print.png'); }
function garantirScriptOcr() {
  fs.writeFileSync(arquivoScriptOcr(), fs.readFileSync(path.join(__dirname, 'ocr-poco.ps1')));
}
function rodarOcrPoco(args) {
  garantirScriptOcr();
  return new Promise((resolve, reject) => {
    const p = spawn(caminhoPowershell(),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', arquivoScriptOcr()].concat(args),
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let saida = '';
    let erro = '';
    const prazo = setTimeout(() => { try { p.kill(); } catch (e) { /* já fechou */ } reject(new Error('ocr lento')); }, 20000);
    p.stdout.on('data', d => { saida += d.toString('utf8'); });
    p.stderr.on('data', d => { erro += d.toString('utf8'); });
    p.once('error', e => { clearTimeout(prazo); reject(e); });
    p.once('exit', codigo => {
      clearTimeout(prazo);
      if (codigo) return reject(new Error(erro.trim() || 'ocr falhou'));
      resolve(saida.trim());
    });
  });
}
function janelasDoPrint() {
  return [janelaPool, janelaPeca, janelaPreco, janelaGuia, janelaAviso].filter(w => w && !w.isDestroyed() && w.isVisible());
}
async function ocrDoArquivo(arquivo, extra) {
  const linhas = PocoPrint.linhasDoOcr(await rodarOcrPoco(['-Caminho', arquivo].concat(extra || [])));
  return {
    largura: Number(linhas.largura) || 0,
    altura: Number(linhas.altura) || 0,
    linhas
  };
}
let janelaRecorte = null;
let esperaRecorte = null;
function fecharRecorte() {
  const w = janelaRecorte;
  janelaRecorte = null;
  if (w && !w.isDestroyed()) w.destroy();
}
function concluirRecorte(caixa) {
  const atual = esperaRecorte;
  esperaRecorte = null;
  fecharRecorte();
  if (atual) atual(caixa || null);
}
function pedirRecorte(arquivo) {
  fecharRecorte();
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const caixa = display.bounds;
  return new Promise(resolve => {
    esperaRecorte = resolve;
    const w = new BrowserWindow({
      x: caixa.x, y: caixa.y, width: caixa.width, height: caixa.height,
      show: false, frame: false, transparent: false, resizable: false, movable: false,
      minimizable: false, maximizable: false, skipTaskbar: true, alwaysOnTop: true,
      hasShadow: false, fullscreen: false, autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'preload-recorte.js'), contextIsolation: true, nodeIntegration: false }
    });
    janelaRecorte = w;
    w.setAlwaysOnTop(true, 'screen-saver');
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', e => e.preventDefault());
    w.on('closed', () => { if (janelaRecorte === w) janelaRecorte = null; concluirRecorte(null); });
    w.webContents.on('did-finish-load', () => {
      w.webContents.executeJavaScript('window.mostrarPrint(' + JSON.stringify(pathToFileURL(arquivo).href) + ')').catch(() => {});
      w.show();
      w.focus();
    });
    w.loadFile(path.join(__dirname, 'renderer', 'poco-recorte.html'));
  });
}
async function lerRecorteDoArquivo(arquivo, recorte) {
  const area = recorte ? [
    '-X', String(Math.round(recorte.x)), '-Y', String(Math.round(recorte.y)),
    '-W', String(Math.round(recorte.w)), '-H', String(Math.round(recorte.h))
  ] : [];
  async function textoDaPassagem(extra) {
    const lido = await ocrDoArquivo(arquivo, area.concat(extra));
    return PocoPrint.textoDasOpcoes(lido.linhas);
  }
  function melhorLeitura(atual, nova) {
    if (!nova) return atual || '';
    if (!atual) return nova;
    const preenchida = PocoPrint.completarValores(atual, nova);
    if (!PocoPrint.leituraIncompleta(preenchida)) return preenchida;
    if (!PocoPrint.leituraIncompleta(nova) && PocoPrint.leituraIncompleta(atual)) return nova;
    return PocoPrint.notaDaLeitura(nova) > PocoPrint.notaDaLeitura(preenchida) ? nova : preenchida;
  }
  let texto = await textoDaPassagem(['-Escala', '2']);
  if (!texto || PocoPrint.leituraIncompleta(texto)) {
    texto = melhorLeitura(texto, await textoDaPassagem(['-Escala', '3']));
  }
  if (!texto || PocoPrint.leituraIncompleta(texto)) {
    texto = melhorLeitura(texto, await textoDaPassagem(['-Escala', '4']));
  }
  if (!texto || PocoPrint.leituraIncompleta(texto)) {
    texto = melhorLeitura(texto, await textoDaPassagem(['-Escala', '2', '-Limiar']));
  }
  if (texto) return texto;
  return textoDaPassagem([]);
}
async function lerPrintDaTela() {
  const arquivo = arquivoPrintPoco();
  const visiveis = janelasDoPrint();
  visiveis.forEach(w => w.hide());
  try {
    await sleep(220);
    await rodarOcrPoco(['-Caminho', arquivo, '-SoCapturar']);
    const recorte = await pedirRecorte(arquivo);
    if (!recorte) return { texto: '', cancelado: true };
    return { texto: await lerRecorteDoArquivo(arquivo, recorte), cancelado: false };
  } finally {
    fecharRecorte();
    visiveis.forEach(w => {
      if (!w.isDestroyed()) {
        if (w === janelaPool) exibirPool(w);
        else { w.showInactive(); w.moveTop(); }
      }
    });
  }
}
async function lerPrintColado() {
  const img = clipboard.readImage();
  if (!img || img.isEmpty()) return '';
  const arquivo = arquivoPrintPoco();
  fs.writeFileSync(arquivo, img.toPNG());
  return lerRecorteDoArquivo(arquivo, null);
}
ipcMain.on('recorte-ok', (event, caixa) => {
  if (!janelaRecorte || janelaRecorte.isDestroyed() || event.sender !== janelaRecorte.webContents) return;
  const w = Math.round(Number(caixa && caixa.w) || 0);
  const h = Math.round(Number(caixa && caixa.h) || 0);
  if (w < 24 || h < 24) return concluirRecorte(null);
  concluirRecorte({
    x: Math.max(0, Math.round(Number(caixa.x) || 0)),
    y: Math.max(0, Math.round(Number(caixa.y) || 0)),
    w, h
  });
});
ipcMain.on('recorte-cancelar', event => {
  if (!janelaRecorte || janelaRecorte.isDestroyed() || event.sender !== janelaRecorte.webContents) return;
  concluirRecorte(null);
});
ipcMain.handle('pool-clipboard', event => {
  if (!janelaPool || janelaPool.isDestroyed() || event.sender !== janelaPool.webContents) return '';
  return clipboard.readText();
});
ipcMain.handle('pool-ler-print', async event => {
  if (!janelaPool || janelaPool.isDestroyed() || event.sender !== janelaPool.webContents) return { ok: false, texto: '' };
  try {
    const lido = await lerPrintDaTela();
    const texto = lido && lido.texto ? lido.texto : '';
    return { ok: !!texto, texto, cancelado: !!(lido && lido.cancelado) };
  } catch (e) {
    return { ok: false, texto: '' };
  }
});
ipcMain.handle('pool-ler-print-colado', async event => {
  if (!janelaPool || janelaPool.isDestroyed() || event.sender !== janelaPool.webContents) return { ok: false, texto: '' };
  try {
    const texto = await lerPrintColado();
    return { ok: !!texto, texto: texto || '' };
  } catch (e) {
    return { ok: false, texto: '' };
  }
});
ipcMain.handle('abrir-pool-site', async event => {
  if (!janelaPool || janelaPool.isDestroyed() || event.sender !== janelaPool.webContents) return { ok: false };
  const url = String((dadosPeca && dadosPeca.url) || '');
  if (!/^https:\/\/poe2db\.tw\/(?:br|us)\/[A-Za-z0-9_]+(?:#ModifiersCalc)?$/.test(url)) return { ok: false };
  await shell.openExternal(url);
  return { ok: true, url };
});
ipcMain.handle('abrir-pool', () => { mostrarPool(); return { ok: !!(dadosPeca && dadosPeca.pool) }; });

// ---- Preço: o atalho copia o item e mostra o valor de troca ou os anúncios ----
let janelaPreco = null;
let dadosPreco = null;
let planoPreco = null;
let lendoItem = false;
let buscandoPreco = false;
const cacheTradeDados = { quando: 0, stats: {}, itens: {} };
const cacheNinja = new Map();

function fecharPreco() {
  const w = janelaPreco;
  janelaPreco = null;
  if (w && !w.isDestroyed()) w.destroy();
}
function ligaAtual() {
  return String(lerConfig().liga || 'Conquerors of Wraeclast').trim() || 'Conquerors of Wraeclast';
}
function areaDoOverlay(peloCursor) {
  if (!peloCursor && janelaPrincipal && !janelaPrincipal.isDestroyed()) {
    return screen.getDisplayMatching(janelaPrincipal.getBounds()).workArea;
  }
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
}
function limitesNoCentro(largura, altura, area) {
  const caixa = area || areaDoOverlay(true);
  const width = Math.min(Math.round(largura), caixa.width - 16);
  const height = Math.min(Math.round(altura), caixa.height - 16);
  return {
    x: caixa.x + Math.round((caixa.width - width) / 2),
    y: caixa.y + Math.round((caixa.height - height) / 2),
    width,
    height
  };
}
function limitesNoCantoDireito(largura, altura, area) {
  const caixa = area || areaDoOverlay(false);
  const width = Math.min(Math.round(largura), caixa.width - 16);
  const height = Math.min(Math.round(altura), caixa.height - 16);
  return {
    x: caixa.x + caixa.width - width,
    y: caixa.y + caixa.height - height,
    width,
    height
  };
}
function limitesPreco() {
  const area = areaDoOverlay(true);
  return limitesNoCentro(Math.min(1180, area.width - 48), Math.min(860, area.height - 48), area);
}
function limitesPrecoTroca(largura, altura) {
  const w = janelaPreco;
  const area = w && !w.isDestroyed()
    ? screen.getDisplayMatching(w.getBounds()).workArea
    : areaDoOverlay(true);
  return limitesNoCentro(Math.min(Math.max(420, Math.round(largura) || 560), area.width - 16), Math.min(Math.max(240, Math.round(altura) || 300), area.height - 16), area);
}
function ajustarJanelaPreco(compacta, largura, altura) {
  const w = janelaPreco;
  if (!w || w.isDestroyed()) return;
  if (compacta) {
    w.setMinimumSize(420, 240);
    w.setBounds(limitesPrecoTroca(largura, altura));
    return;
  }
  w.setMinimumSize(760, 620);
  const area = screen.getDisplayMatching(w.getBounds()).workArea;
  w.setBounds(limitesNoCentro(Math.min(1180, area.width - 48), Math.min(860, area.height - 48), area));
}
function jsonPreco() {
  return JSON.stringify(dadosPreco || {}).replace(/</g, '\\u003c');
}
function empurrarPreco() {
  const w = janelaPreco;
  if (!w || w.isDestroyed()) return;
  w.webContents.executeJavaScript('window.aplicarPreco && window.aplicarPreco(' + jsonPreco() + ')').catch(() => {});
}
function mostrarPreco() {
  if (!dadosPreco) return;
  fecharPool();
  fecharPeca();
  if (janelaPreco && !janelaPreco.isDestroyed()) {
    empurrarPreco();
    janelaPreco.webContents.send('preco-atualizado');
    janelaPreco.showInactive();
    janelaPreco.moveTop();
    return;
  }
  const troca = dadosPreco && dadosPreco.modo === 'troca';
  const caixa = troca ? limitesPrecoTroca(560, 420) : limitesPreco();
  const w = new BrowserWindow({
    x: caixa.x, y: caixa.y, width: caixa.width, height: caixa.height,
    show: false, frame: false, transparent: true, resizable: true, movable: true,
    minimizable: false, maximizable: false, skipTaskbar: true, alwaysOnTop: true,
    hasShadow: false, autoHideMenuBar: true, title: 'Preço da peça — Workbench',
    webPreferences: { preload: path.join(__dirname, 'preload-preco.js'), contextIsolation: true, nodeIntegration: false }
  });
  janelaPreco = w;
  w.setMinimumSize(troca ? 420 : 760, troca ? 240 : 620);
  w.setAlwaysOnTop(true, 'screen-saver');
  w.setIgnoreMouseEvents(true, { forward: true });
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.on('closed', () => { if (janelaPreco === w) janelaPreco = null; });
  w.webContents.on('did-finish-load', () => {
    empurrarPreco();
    w.setAlwaysOnTop(true, 'screen-saver');
    w.showInactive();
    w.moveTop();
  });
  w.loadFile(path.join(__dirname, 'renderer', 'preco.html'));
}
function moedaPt(id) {
  const nomes = { divine: 'Divine', exalted: 'Exalted', chaos: 'Chaos', alchemy: 'Alchemy', alch: 'Alchemy', regal: 'Regal', annul: 'Annulment', vaal: 'Vaal', transmute: 'Transmutation', aug: 'Augmentation' };
  return nomes[id] || id;
}
function textoValorDivine(valor, rates) {
  if (!(valor > 0)) return 'sem preço';
  if (valor >= 1) return (Math.round(valor * 100) / 100).toLocaleString('pt-BR') + ' Divine';
  const exalted = valor * ((rates && rates.exalted) || 0);
  if (exalted >= 1) return (Math.round(exalted * 10) / 10).toLocaleString('pt-BR') + ' Exalted';
  const chaos = valor * ((rates && rates.chaos) || 0);
  if (chaos > 0) return (Math.round(chaos * 10) / 10).toLocaleString('pt-BR') + ' Chaos';
  return (Math.round(valor * 1000) / 1000).toLocaleString('pt-BR') + ' Divine';
}
async function dadosTrade(idioma) {
  const lang = idioma === 'br' ? 'br' : 'us';
  if (cacheTradeDados.stats[lang] && Date.now() - cacheTradeDados.quando < 6 * 60 * 60 * 1000) {
    return { stats: cacheTradeDados.stats[lang], itens: cacheTradeDados.itens[lang] };
  }
  const host = Preco.hostDoIdioma(lang);
  const stats = await requestJson(host + '/api/trade2/data/stats?realm=poe2', { prioridade: 'preco' });
  const itens = await requestJson(host + '/api/trade2/data/items?realm=poe2', { prioridade: 'preco' });
  if (stats.status !== 200 || !stats.json || itens.status !== 200 || !itens.json) throw new Error('trade');
  cacheTradeDados.quando = Date.now();
  cacheTradeDados.stats[lang] = stats.json;
  cacheTradeDados.itens[lang] = itens.json.result || [];
  return { stats: stats.json, itens: cacheTradeDados.itens[lang] };
}
async function overviewNinja(liga, tipo) {
  const chave = liga + '|' + tipo;
  const hit = cacheNinja.get(chave);
  if (hit && Date.now() - hit.quando < 30 * 60 * 1000) return hit.dados;
  const r = await requestJson('https://poe.ninja/poe2/api/economy/exchange/current/overview?league=' + encodeURIComponent(liga) + '&type=' + encodeURIComponent(tipo));
  if (r.status !== 200 || !r.json || !Array.isArray(r.json.lines)) return null;
  cacheNinja.set(chave, { quando: Date.now(), dados: r.json });
  return r.json;
}
async function nomeInglesPoe2db(item) {
  try {
    const url = await acharUrlPoe2db(item);
    const m = String(url || '').match(/^https:\/\/poe2db\.tw\/(?:br|us)\/([A-Za-z0-9_]+)$/);
    if (!m) return '';
    const pagina = await baixarPagina('https://poe2db.tw/us/' + m[1]);
    const titulo = String(pagina.html || '').match(/<title>([^<]+)<\/title>/i);
    let nome = titulo ? titulo[1].replace(/\s+-\s+PoE2DB.*$/i, '').trim() : '';
    const nivel = String(item.nome || '').match(/\((?:Level|Nível)\s*(\d+)\)/i);
    if (nivel && !/\(Level\s*\d+\)/i.test(nome)) nome += ' (Level ' + nivel[1] + ')';
    if (item.base && nome.endsWith(' ' + item.base)) nome = nome.slice(0, -item.base.length).trim();
    return nome;
  } catch (e) {
    return '';
  }
}
async function nomeParaNinja(item) {
  if (!item) return '';
  if (item.idioma !== 'br') return item.nome || item.base || '';
  const br = await dadosTrade('br');
  const en = await dadosTrade('us');
  return Preco.nomeIngles(item.nome, br.itens, en.itens)
    || Preco.nomeIngles(item.base, br.itens, en.itens)
    || await nomeInglesPoe2db(item);
}
async function precoDeTroca(item, texto, liga) {
  const nome = await nomeParaNinja(item);
  if (!nome) return { ok: false, aviso: 'Não achei o nome em inglês deste item para buscar o preço de troca.' };
  const alvo = Preco.normalizar(nome);
  for (const tipo of Preco.TROCAS) {
    const overview = await overviewNinja(liga, tipo);
    if (!overview) continue;
    const nomes = new Map((overview.items || []).map(i => [i.id, i.name]));
    const linha = (overview.lines || []).find(l => Preco.normalizar(nomes.get(l.id) || '') === alvo);
    if (!linha || !(linha.primaryValue > 0)) continue;
    const rates = (overview.core && overview.core.rates) || {};
    const pilha = Preco.pilhaDoTexto(texto);
    const moeda = moedaPrecoSalva();
    const cot = await obterCotacao(liga).catch(() => null);
    const emDivine = (cot && cot.emDivine) || null;
    const unidadeValor = emDivine ? paraMoeda(linha.primaryValue, 'divine', moeda, emDivine) : null;
    const unidade = unidadeValor != null ? textoNaMoeda(unidadeValor, moeda) : textoValorDivine(linha.primaryValue, rates);
    const pilhaValor = pilha > 1 && emDivine ? paraMoeda(linha.primaryValue * pilha, 'divine', moeda, emDivine) : null;
    const valorPilha = pilha > 1 ? (pilhaValor != null ? textoNaMoeda(pilhaValor, moeda) : textoValorDivine(linha.primaryValue * pilha, rates)) : '';
    return {
      ok: true,
      destaque: unidade,
      pilha,
      valorPilha,
      valorDivine: linha.primaryValue,
      moedaPreco: moeda,
      emDivine,
      detalhe: pilha > 1
        ? 'Cada unidade. A pilha de ' + pilha + ' vale cerca de ' + valorPilha + '.'
        : 'Preço de troca no Faustus. Dentro do jogo o valor pode variar um pouco.',
      aviso: linha.volumePrimaryValue > 0 && linha.volumePrimaryValue < 1
        ? 'Pouca troca deste item nas últimas horas. O preço pode estar errado.'
        : 'Preço de troca de ' + nome + '.'
    };
  }
  return { ok: false, aviso: 'Este item não apareceu no preço de troca do poe.ninja.' };
}
function textoAnuncio(x) {
  const preco = x && x.listing && x.listing.price;
  if (!preco) return 'sem preço';
  const n = Number(preco.amount);
  const valor = Number.isFinite(n) ? n.toLocaleString('pt-BR') : String(preco.amount || '');
  return valor + ' ' + moedaPt(preco.currency);
}
function textoExalted(valor) {
  if (!(valor > 0)) return '';
  const n = valor >= 100 ? Math.round(valor) : Math.round(valor * 10) / 10;
  return n.toLocaleString('pt-BR') + ' Exalted';
}
function quandoAnuncio(iso) {
  const t = Date.parse(iso || '');
  if (!t) return '';
  const min = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (min < 60) return min <= 1 ? 'agora' : min + ' min';
  const h = Math.round(min / 60);
  if (h < 48) return h + ' h';
  return Math.round(h / 24) + ' d';
}
const cachePrecoBusca = new Map();
const CACHE_PRECO_MS = 3 * 60 * 1000;
async function consultarAnuncios(liga, consulta, emDivine, moeda) {
  const host = consulta.host;
  const chave = liga + '|' + host + '|' + moeda + '|' + JSON.stringify(consulta.body || {});
  const guardado = cachePrecoBusca.get(chave);
  if (guardado && Date.now() - guardado.quando < CACHE_PRECO_MS) {
    return Object.assign({}, guardado.resultado, { recente: true });
  }
  const resto = restoLimiteTrade();
  if (resto > 0) return falhaLimiteTrade(resto);
  const busca = await requestJson(host + '/api/trade2/search/' + encodeURIComponent(liga), { method: 'POST', body: consulta.body, prioridade: 'preco' });
  if (busca.status !== 200 || !busca.json) return await falhaTrade(busca);
  const ids = (busca.json.result || []).slice(0, 10);
  const total = busca.json.total != null ? busca.json.total : ids.length;
  if (!ids.length) {
    const vazio = { ok: true, total: 0, anuncios: [], id: busca.json.id };
    cachePrecoBusca.set(chave, { quando: Date.now(), resultado: vazio });
    return vazio;
  }
  const det = await requestJson(host + '/api/trade2/fetch/' + ids.join(',') + '?query=' + encodeURIComponent(busca.json.id), { prioridade: 'preco' });
  if (det.status !== 200 || !det.json) return await falhaTrade(det);
  const anuncios = (det.json.result || []).filter(x => x && x.item && x.listing).map(x => {
    const preco = x.listing.price || {};
    const emEx = emDivine ? paraExalted(Number(preco.amount), preco.currency, emDivine) : null;
    const naMoeda = emDivine ? paraMoeda(Number(preco.amount), preco.currency, moeda, emDivine) : null;
    const mods = []
      .concat(
        linhasMod(x.item.implicitMods),
        linhasMod(x.item.enchantMods),
        linhasMod(x.item.runeMods),
        linhasMod(x.item.fracturedMods),
        linhasMod(x.item.explicitMods),
        linhasMod(x.item.craftedMods),
        linhasMod(x.item.desecratedMods)
      )
      .slice(0, 8);
    return {
      nome: x.item.name || x.item.typeLine || 'Anúncio',
      base: x.item.typeLine || '',
      nivel: x.item.ilvl || null,
      preco: naMoeda != null ? textoNaMoeda(naMoeda, moeda) : textoAnuncio(x),
      precoOriginal: textoAnuncio(x),
      exalted: emEx,
      valorMoeda: naMoeda,
      quando: quandoAnuncio(x.listing.indexed),
      mods
    };
  });
  if (anuncios.some(a => a.exalted != null)) anuncios.sort((a, b) => (a.exalted == null ? 1e15 : a.exalted) - (b.exalted == null ? 1e15 : b.exalted));
  const resultado = { ok: true, total, anuncios, id: busca.json.id };
  cachePrecoBusca.set(chave, { quando: Date.now(), resultado });
  return resultado;
}
async function planoDoItem(item, texto) {
  const dados = await dadosTrade(item.idioma);
  const mods = Preco.modsParaBusca(ItemCopia.modsDoTexto(texto), Preco.indiceStats(dados.stats), item.classe);
  if (item.raridade === 'unico') mods.forEach(m => { m.ligado = false; });
  const base = Preco.baseDoNome(item.base, dados.itens) || Preco.baseDoNome(item.nome, dados.itens) || item.base;
  return {
    idioma: item.idioma,
    raridade: item.raridade,
    nome: item.nome,
    base,
    classe: item.classe,
    nivel: item.nivel,
    corrompido: Preco.corrompidoDoTexto(texto),
    mods
  };
}
function escolhaPadrao(plano) {
  const ligados = (plano.mods || []).filter(m => m.ligado);
  return {
    mods: plano.mods,
    quantos: Math.max(1, ligados.length || 1),
    semCorrompido: !plano.corrompido,
    mesmaBase: true,
    nivelMin: Preco.ehProvacao(plano) && plano.nivel ? plano.nivel : null
  };
}
function aplicarEscolha(plano, escolha) {
  const porIndice = new Map(((escolha && escolha.mods) || []).map(m => [m.i, m]));
  const mods = (plano.mods || []).map(m => {
    const e = porIndice.get(m.i);
    if (!e) return m;
    return Object.assign({}, m, {
      ligado: !!e.ligado && !!m.stat,
      minimo: e.minimo != null && e.minimo !== '' ? Number(e.minimo) : m.minimo
    });
  });
  const nivel = Number(escolha && escolha.nivelMin);
  return {
    mods,
    quantos: Number(escolha && escolha.quantos) || mods.filter(m => m.ligado).length || 1,
    semCorrompido: escolha && escolha.semCorrompido != null ? !!escolha.semCorrompido : !plano.corrompido,
    mesmaBase: !escolha || escolha.mesmaBase !== false,
    nivelMin: nivel > 0 ? nivel : null
  };
}
function tituloDaPeca(plano) {
  if ((plano.raridade === 'raro' || plano.raridade === 'magico' || plano.raridade === 'unico') && plano.nome) return plano.nome;
  return plano.base || plano.nome || 'Peça';
}
function textoDaPeca(plano) {
  const partes = [];
  if (plano.base && plano.base !== plano.nome) partes.push(plano.base);
  if (plano.raridade === 'raro') partes.push('Raro');
  else if (plano.raridade === 'magico') partes.push('Mágico');
  else if (plano.raridade === 'unico') partes.push('Único');
  if (plano.nivel) partes.push('nível ' + plano.nivel);
  if (plano.corrompido) partes.push('corrompido');
  return partes.join(' · ');
}
async function buscarAnuncios(plano, escolha, liga, emDivine, moeda) {
  const consulta = Preco.montarConsulta(plano, escolha);
  let busca = await consultarAnuncios(liga, consulta, emDivine, moeda);
  const limite = busca && !busca.ok && (busca.esperar > 0 || /limitou as consultas/.test(String(busca.error || '')));
  if (!busca.ok && !limite && plano.idioma === 'br') {
    const en = await dadosTrade('us');
    const br = await dadosTrade('br');
    const planoEn = Object.assign({}, plano, {
      idioma: 'us',
      nome: Preco.nomeIngles(plano.nome, br.itens, en.itens) || plano.nome,
      base: Preco.nomeIngles(plano.base, br.itens, en.itens) || plano.base
    });
    if (planoEn.base !== plano.base || planoEn.nome !== plano.nome) {
      const consultaEn = Preco.montarConsulta(planoEn, escolha);
      busca = await consultarAnuncios(liga, consultaEn, emDivine, moeda);
      if (busca.ok) {
        consulta.host = consultaEn.host;
        consulta.body = consultaEn.body;
      }
    }
  }
  return { busca, consulta };
}
function telaPrecoSemBusca(plano, escolha, liga, segundos) {
  const escolhaUsada = Preco.escolhaCopiada(escolha);
  const consulta = Preco.montarConsulta(plano, escolhaUsada);
  return {
    titulo: tituloDaPeca(plano),
    texto: textoDaPeca(plano),
    modo: 'trade',
    mods: escolhaUsada.mods,
    quantos: escolhaUsada.quantos,
    semCorrompido: escolhaUsada.semCorrompido,
    mesmaBase: escolhaUsada.mesmaBase !== false,
    nivelMin: escolhaUsada.nivelMin || null,
    nivelPeca: plano.nivel || null,
    basePeca: plano.base || '',
    url: Preco.urlDaBusca(liga, consulta),
    moedaPreco: moedaPrecoSalva(),
    anuncios: [],
    limitado: true,
    esperar: Math.max(0, Math.ceil(Number(segundos) || 0)),
    erro: true,
    aviso: mensagemPrecoLimitado(segundos)
  };
}
async function resultadoTrade(plano, escolha, liga, aoAndamento) {
  const resto = restoLimiteTrade();
  if (resto > 0) return telaPrecoSemBusca(plano, escolha, liga, resto);
  const cot = await obterCotacao(liga).catch(() => null);
  const emDivine = cot && cot.emDivine;
  const moeda = moedaPrecoSalva();
  const escolhaInicial = Preco.escolhaCopiada(escolha);
  const escolhaUsada = escolhaInicial;
  const { busca, consulta } = await buscarAnuncios(plano, escolhaUsada, liga, emDivine, moeda);
  const afrouxou = false;
  const baseDados = {
    titulo: tituloDaPeca(plano),
    texto: textoDaPeca(plano),
    modo: 'trade',
    mods: escolhaUsada.mods,
    quantos: escolhaUsada.quantos,
    semCorrompido: escolhaUsada.semCorrompido,
    mesmaBase: escolhaUsada.mesmaBase !== false,
    nivelMin: escolhaUsada.nivelMin || null,
    nivelPeca: plano.nivel || null,
    basePeca: plano.base || '',
    url: Preco.urlDaBusca(liga, consulta),
    moedaPreco: moeda,
    emDivine: emDivine || null
  };
  if (!busca.ok) {
    return Object.assign(baseDados, {
      erro: true,
      aviso: busca.error || 'Não consegui buscar o preço agora.',
      anuncios: []
    });
  }
  const valores = busca.anuncios.map(a => a.valorMoeda).filter(v => v > 0);
  const menor = busca.anuncios[0];
  const medianaTxt = valores.length ? textoNaMoeda(mediana(valores), moeda) : '';
  const avisoAfrouxado = afrouxou ? Preco.textoDoAfrouxamento(escolhaInicial, escolhaUsada) : '';
  const precoListado = menor ? (menor.precoOriginal || menor.preco) : '';
  const convertido = !!(menor && menor.preco && menor.precoOriginal && menor.preco !== menor.precoOriginal);
  const temAtributo = (escolhaUsada.mods || []).some(m => m && m.ligado && m.stat);
  const avisoCheio = temAtributo
    ? 'A busca pede pelo menos o valor de cada atributo da peça.'
    : (escolhaUsada.nivelMin ? 'Anúncios a partir do nível ' + escolhaUsada.nivelMin + '.' : 'Os anúncios mais baratos estão em cima.');
  return Object.assign(baseDados, {
    destaque: precoListado,
    detalhe: busca.total
      ? busca.total + (busca.total === 1 ? ' anúncio' : ' anúncios') + ' com compra imediata.' + (convertido ? ' Cerca de ' + menor.preco + '.' : '') + (medianaTxt ? ' Mediana dos mais baratos: ' + medianaTxt + '.' : ' O menor preço está em cima.')
      : '',
    aviso: busca.total
      ? (avisoAfrouxado
        ? avisoAfrouxado + (busca.total < 4 ? ' Poucos anúncios. Confira no site do trade.' : '')
        : (busca.total < 4 ? 'Poucos anúncios. Confira no site do trade.' : avisoCheio))
      : 'Nenhum anúncio com esses filtros. Afrouxe a busca e clique em Buscar de novo.',
    anuncios: busca.anuncios
  });
}
async function buscarPrecoSobMouse() {
  if (lendoItem || buscandoPeca) return;
  lendoItem = true;
  const liga = ligaAtual();
  try {
    dadosPreco = { titulo: 'Preço da peça', texto: 'Lendo o item sob o mouse.', aviso: 'Lendo o item.', lendo: true, modo: '' };
    mostrarPreco();
    const copia = await copiarItemSobMouse();
    if (!copia.ok) {
      dadosPreco = { titulo: 'Não achei o item', aviso: 'Passe o mouse no item e aperte ' + textoAtalho(atalhosSalvos().preco) + ' de novo.', erro: true, modo: '' };
      mostrarPreco();
      return;
    }
    const item = ItemCopia.parseItem(copia.texto);
    if (!item) {
      dadosPreco = { titulo: 'Não li o item', aviso: 'O texto copiado não parece um item do jogo.', erro: true, modo: '' };
      mostrarPreco();
      return;
    }
    if (Preco.ehTroca(item) && !Preco.ehProvacao(item)) {
      dadosPreco = {
        titulo: item.nome || item.base,
        texto: item.classe || 'Item de troca',
        aviso: 'Buscando o preço de troca.',
        lendo: true,
        modo: 'troca'
      };
      mostrarPreco();
      const troca = await precoDeTroca(item, copia.texto, liga);
      if (troca.ok) {
        dadosPreco = {
          titulo: item.nome || item.base,
          texto: item.classe || 'Item de troca',
          modo: 'troca',
          destaque: troca.destaque,
          detalhe: troca.detalhe,
          pilha: troca.pilha,
          valorPilha: troca.valorPilha,
          valorDivine: troca.valorDivine,
          moedaPreco: troca.moedaPreco || moedaPrecoSalva(),
          emDivine: troca.emDivine || null,
          aviso: troca.aviso,
          erro: false,
          lendo: false
        };
        mostrarPreco();
        return;
      }
    }
    dadosPreco = {
      titulo: item.nome || item.base || 'Preço da peça',
      texto: 'Lendo os modificadores.',
      aviso: 'Preparando a busca.',
      lendo: true,
      modo: ''
    };
    mostrarPreco();
    planoPreco = await planoDoItem(item, copia.texto);
    const escolha = escolhaPadrao(planoPreco);
    const resto = restoLimiteTrade();
    if (resto > 0) {
      dadosPreco = Object.assign(telaPrecoSemBusca(planoPreco, escolha, liga, resto), { lendo: false });
      mostrarPreco();
      return;
    }
    dadosPreco = {
      titulo: tituloDaPeca(planoPreco),
      texto: textoDaPeca(planoPreco),
      modo: 'trade',
      lendo: true,
      aviso: 'Buscando os anúncios mais baratos.',
      mods: escolha.mods,
      quantos: escolha.quantos,
      semCorrompido: escolha.semCorrompido,
      mesmaBase: true,
      nivelMin: escolha.nivelMin || null,
      nivelPeca: planoPreco.nivel || null,
      basePeca: planoPreco.base || '',
      anuncios: []
    };
    mostrarPreco();
    dadosPreco = Object.assign(await resultadoTrade(planoPreco, escolha, liga, aviso => {
      dadosPreco = Object.assign({}, dadosPreco, { lendo: true, aviso });
      mostrarPreco();
    }), { lendo: false });
    mostrarPreco();
  } catch (e) {
    dadosPreco = { titulo: 'Não consegui ver o preço', aviso: 'Passe o mouse no item e aperte ' + textoAtalho(atalhosSalvos().preco) + ' de novo.', erro: true, modo: '' };
    mostrarPreco();
  } finally {
    lendoItem = false;
  }
}
ipcMain.handle('dados-preco', () => dadosPreco);
ipcMain.on('preco-pronto', event => {
  if (janelaPreco && !janelaPreco.isDestroyed() && event.sender === janelaPreco.webContents) {
    janelaPreco.showInactive();
    janelaPreco.moveTop();
  }
});
ipcMain.on('preco-fechar', event => {
  if (janelaPreco && !janelaPreco.isDestroyed() && event.sender === janelaPreco.webContents) fecharPreco();
});
ipcMain.on('preco-mover', (event, dx, dy) => {
  const w = janelaPreco;
  if (!w || w.isDestroyed() || event.sender !== w.webContents) return;
  const caixa = w.getBounds();
  const proximo = {
    x: caixa.x + Math.round(Number(dx) || 0),
    y: caixa.y + Math.round(Number(dy) || 0),
    width: caixa.width,
    height: caixa.height
  };
  let area;
  try { area = screen.getDisplayMatching(proximo).workArea; }
  catch (e) { w.setPosition(proximo.x, proximo.y); return; }
  const x = Math.min(Math.max(area.x, proximo.x), area.x + area.width - caixa.width);
  const y = Math.min(Math.max(area.y, proximo.y), area.y + area.height - caixa.height);
  w.setPosition(x, y);
});
ipcMain.on('preco-redimensionar', (event, largura, altura) => {
  const w = janelaPreco;
  if (!w || w.isDestroyed() || event.sender !== w.webContents) return;
  const caixa = w.getBounds();
  const area = screen.getDisplayMatching(caixa).workArea;
  const troca = dadosPreco && dadosPreco.modo === 'troca';
  const width = Math.max(troca ? 420 : 760, Math.min(Math.round(Number(largura) || caixa.width), area.width - 16));
  const height = Math.max(troca ? 240 : 620, Math.min(Math.round(Number(altura) || caixa.height), area.height - 16));
  w.setBounds({ x: caixa.x, y: caixa.y, width, height });
});
ipcMain.on('preco-ajustar', (event, pedido) => {
  if (!janelaPreco || janelaPreco.isDestroyed() || event.sender !== janelaPreco.webContents) return;
  const compacta = !!(pedido && pedido.compacta);
  ajustarJanelaPreco(compacta, pedido && pedido.largura, pedido && pedido.altura);
});
ipcMain.on('preco-mouse', (event, dentro) => {
  const w = janelaPreco;
  if (!w || w.isDestroyed() || event.sender !== w.webContents) return;
  if (dentro) w.setIgnoreMouseEvents(false);
  else w.setIgnoreMouseEvents(true, { forward: true });
});
function aplicarMoedaPreco(dados, moeda) {
  if (!dados) return dados;
  const emDivine = dados.emDivine;
  const saida = Object.assign({}, dados, { moedaPreco: moeda });
  if (dados.modo === 'troca' && dados.valorDivine > 0 && emDivine) {
    const unidade = paraMoeda(dados.valorDivine, 'divine', moeda, emDivine);
    const pilha = Number(dados.pilha) || 1;
    const pilhaValor = pilha > 1 ? paraMoeda(dados.valorDivine * pilha, 'divine', moeda, emDivine) : null;
    if (unidade != null) saida.destaque = textoNaMoeda(unidade, moeda);
    if (pilhaValor != null) {
      saida.valorPilha = textoNaMoeda(pilhaValor, moeda);
      saida.detalhe = 'Cada unidade. A pilha de ' + pilha + ' vale cerca de ' + saida.valorPilha + '.';
    }
    return saida;
  }
  if (dados.modo !== 'trade' || !Array.isArray(dados.anuncios)) return saida;
  const anuncios = dados.anuncios.map(a => {
    const valor = emDivine && a.exalted != null ? paraMoeda(a.exalted, 'exalted', moeda, emDivine) : null;
    return Object.assign({}, a, {
      valorMoeda: valor,
      preco: valor != null ? textoNaMoeda(valor, moeda) : (a.precoOriginal || a.preco)
    });
  });
  const menor = anuncios[0];
  const valores = anuncios.map(a => a.valorMoeda).filter(v => v > 0);
  const convertido = !!(menor && menor.preco && menor.precoOriginal && menor.preco !== menor.precoOriginal);
  const medianaTxt = valores.length ? textoNaMoeda(mediana(valores), moeda) : '';
  const totalTxt = String(dados.detalhe || '').match(/^(\d+ anúncios? com compra imediata\.)/);
  saida.anuncios = anuncios;
  if (totalTxt) {
    saida.detalhe = totalTxt[1] + (convertido ? ' Cerca de ' + menor.preco + '.' : '') + (medianaTxt ? ' Mediana dos mais baratos: ' + medianaTxt + '.' : ' O menor preço está em cima.');
  }
  return saida;
}
ipcMain.handle('preco-moeda', (event, moeda) => {
  if (!janelaPreco || janelaPreco.isDestroyed() || event.sender !== janelaPreco.webContents) return dadosPreco;
  const escolhida = MOEDAS_PRECO.includes(moeda) ? moeda : 'exalted';
  const cfg = lerConfig();
  cfg.moedaPreco = escolhida;
  salvarConfig(cfg);
  dadosPreco = aplicarMoedaPreco(dadosPreco, escolhida);
  return dadosPreco;
});
ipcMain.handle('buscar-preco', async (event, escolha) => {
  if (!janelaPreco || janelaPreco.isDestroyed() || event.sender !== janelaPreco.webContents) return dadosPreco;
  if (!planoPreco) return dadosPreco;
  if (buscandoPreco) return dadosPreco;
  const resto = restoLimiteTrade();
  if (resto > 0) {
    dadosPreco = Object.assign(telaPrecoSemBusca(planoPreco, aplicarEscolha(planoPreco, escolha || {}), ligaAtual(), resto), { lendo: false });
    empurrarPreco();
    if (janelaPreco && !janelaPreco.isDestroyed()) janelaPreco.webContents.send('preco-atualizado');
    return dadosPreco;
  }
  buscandoPreco = true;
  const proxima = aplicarEscolha(planoPreco, escolha || {});
  try {
    dadosPreco = Object.assign({}, dadosPreco, {
      lendo: true,
      aviso: 'Buscando de novo.',
      erro: false,
      mods: proxima.mods,
      quantos: proxima.quantos,
      semCorrompido: proxima.semCorrompido,
      mesmaBase: proxima.mesmaBase,
      nivelMin: proxima.nivelMin
    });
    empurrarPreco();
    if (janelaPreco && !janelaPreco.isDestroyed()) janelaPreco.webContents.send('preco-atualizado');
    dadosPreco = Object.assign(await resultadoTrade(planoPreco, proxima, ligaAtual(), aviso => {
      dadosPreco = Object.assign({}, dadosPreco, { lendo: true, aviso });
      empurrarPreco();
      if (janelaPreco && !janelaPreco.isDestroyed()) janelaPreco.webContents.send('preco-atualizado');
    }), { lendo: false });
    return dadosPreco;
  } catch (e) {
    dadosPreco = Object.assign({}, dadosPreco, { lendo: false, erro: true, aviso: 'Não consegui buscar o preço agora.' });
    return dadosPreco;
  } finally {
    buscandoPreco = false;
  }
});
ipcMain.handle('abrir-preco-site', async event => {
  if (!janelaPreco || janelaPreco.isDestroyed() || event.sender !== janelaPreco.webContents) return { ok: false };
  const url = String((dadosPreco && dadosPreco.url) || '');
  if (!/^https:\/\/(?:www\.|br\.)?pathofexile\.com\/trade2\/search\/poe2\//.test(url)) return { ok: false };
  await shell.openExternal(url);
  return { ok: true, url };
});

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
  '  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);',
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
  'function Soltar-Dica() {',
  '  $hwndJogo = [IntPtr]::Zero',
  '  $proc = Get-Process | Where-Object { $_.ProcessName -match "^PathOfExile" -and $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1',
  '  if ($proc) { $hwndJogo = $proc.MainWindowHandle }',
  '  if ($hwndJogo -eq [IntPtr]::Zero) { return "JOGO_AUSENTE" }',
  '  [EncalheTeclas]::Focar($hwndJogo)',
  '  $pt = New-Object "EncalheTeclas+POINT"',
  '  if ([EncalheTeclas]::GetCursorPos([ref]$pt)) {',
  '    [void][EncalheTeclas]::SetCursorPos($pt.X + 1, $pt.Y)',
  '    Start-Sleep -Milliseconds 30',
  '    [void][EncalheTeclas]::SetCursorPos($pt.X, $pt.Y)',
  '  }',
  '  return "OK"',
  '}',
  'function Tecla([int]$vk, [bool]$solta) {',
  '  $flag = 0',
  '  if ($solta) { $flag = 2 }',
  '  [EncalheTeclas]::keybd_event([byte]$vk, 0, $flag, [UIntPtr]::Zero)',
  '}',
  'function Tocar {',
  '  param([int[]]$vks)',
  '  foreach ($vk in $vks) { Tecla $vk $false }',
  '  for ($i = $vks.Length - 1; $i -ge 0; $i--) { Tecla $vks[$i] $true }',
  '  Start-Sleep -Milliseconds 60',
  '}',
  'function Enviar-Chat([string]$modo) {',
  '  $hwndJogo = [IntPtr]::Zero',
  '  $proc = Get-Process | Where-Object { $_.ProcessName -match "^PathOfExile" -and $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1',
  '  if ($proc) { $hwndJogo = $proc.MainWindowHandle }',
  '  if ($hwndJogo -eq [IntPtr]::Zero) { return "JOGO_AUSENTE" }',
  '  $frente = [EncalheTeclas]::GetForegroundWindow()',
  '  $nomeFrente = if ($frente -ne [IntPtr]::Zero) { [EncalheTeclas]::NomeProcesso($frente) } else { "" }',
  '  if ($nomeFrente -notmatch "^PathOfExile") { return "JOGO_AUSENTE" }',
  '  [EncalheTeclas]::Focar($hwndJogo)',
  '  Start-Sleep -Milliseconds 80',
  '  if ($modo -eq "SIMPLES") {',
  '    Tocar 0x0D',
  '    Start-Sleep -Milliseconds 80',
  '    Tocar @(0x11, 0x41)',
  '    Tocar @(0x11, 0x56)',
  '    Tocar 0x0D',
  '  } else {',
  '    Tocar @(0x11, 0x0D)',
  '    Start-Sleep -Milliseconds 80',
  '    if ($modo -eq "FIM") {',
  '      Tocar 0x24',
  '      Tocar 0x24',
  '      Tocar 0x2E',
  '    }',
  '    Tocar @(0x11, 0x56)',
  '    Tocar 0x0D',
  '  }',
  '  Start-Sleep -Milliseconds 80',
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
  '  } elseif ($linha -eq "FRENTE") {',
  '    $frente = [EncalheTeclas]::GetForegroundWindow()',
  '    $nome = if ($frente -ne [IntPtr]::Zero) { [EncalheTeclas]::NomeProcesso($frente) } else { "" }',
  '    [Console]::WriteLine($(if ($nome -match "^PathOfExile") { "SIM" } else { "NAO" }))',
  '    [Console]::Out.Flush()',
  '  } elseif ($linha -match "^CHAT (SIMPLES|INICIO|FIM)$") {',
  '    try { [Console]::WriteLine((Enviar-Chat $Matches[1])) }',
  '    catch { [Console]::WriteLine("FALHOU") }',
  '    [Console]::Out.Flush()',
  '  } elseif ($linha -eq "SOLTAR") {',
  '    try { [Console]::WriteLine((Soltar-Dica)) }',
  '    catch { [Console]::WriteLine("FALHOU") }',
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
let filaAjudante = Promise.resolve();
function comAjudante(trabalho) {
  const feito = filaAjudante.then(trabalho, trabalho);
  filaAjudante = feito.then(() => {}, () => {});
  return feito;
}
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
  return comAjudante(() => iniciarAjudanteCopia().then(() => new Promise((resolve, reject) => {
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
  })));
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
        if (texto) {
          try { await pedirAjudante('SOLTAR', 2000); } catch (e) { /* a dica do jogo pode ficar; a busca segue */ }
          return { ok: true, texto };
        }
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
  if (buscandoPeca || lendoItem) return;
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
  teclasComando = [];
  const atalhos = atalhosSalvos();
  estadoAtalhos = {
    peca: globalShortcut.register(atalhos.peca, () => { buscarPecaSobMouse(); }),
    preco: globalShortcut.register(atalhos.preco, () => { buscarPrecoSobMouse(); }),
    abrir: globalShortcut.register(atalhos.abrir, () => { mostrarJanela(); })
  };
  if (jogoNaFrente) ligarTeclasComando();
  const ocupados = Object.keys(estadoAtalhos).filter(chave => !estadoAtalhos[chave]).map(chave => textoAtalho(atalhos[chave]));
  avisarAtalhos();
  if (ocupados.length) mostrarPeca({
    titulo: 'Atalho ocupado',
    texto: ocupados.join(', ') + ' já está em uso. Em Craft ou em Preço, escolha outra combinação.',
    url: ''
  });
  return dadosAtalhos();
}
ipcMain.handle('ler-atalhos', () => dadosAtalhos());
ipcMain.handle('pausar-atalhos', () => { atalhosPausados = true; globalShortcut.unregisterAll(); teclasComando = []; return { ok: true }; });
ipcMain.handle('retomar-atalhos', () => { atalhosPausados = false; return registrarAtalhos(); });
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
  cacheLoja.chave = '';
  cacheLoja.quando = 0;
  cacheLoja.resultado = null;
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
ipcMain.handle('versao-app', () => app.getVersion());
ipcMain.handle('verificar-versao', async () => {
  const atual = app.getVersion();
  try {
    const r = await requestJson('https://api.github.com/repos/' + REPO + '/releases/latest');
    const m = r.status === 200 && r.json && String(r.json.tag_name || '').match(/^v?(\d+\.\d+\.\d+)$/);
    if (m && versaoMaior(m[1], atual)) {
      releaseNova = (r.json.assets || []).find(a => a && a.name === 'Workbench.exe') || null;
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

// ---- Economia: tabelas do poe.ninja ----
const TIPOS_ECONOMIA = {
  Currency: { pagina: 'currency', unico: false },
  Fragments: { pagina: 'fragments', unico: false },
  Abyss: { pagina: 'abyssal-bones', unico: false },
  UncutGems: { pagina: 'uncut-gems', unico: false },
  LineageSupportGems: { pagina: 'lineage-support-gems', unico: false },
  Essences: { pagina: 'essences', unico: false },
  SoulCores: { pagina: 'soul-cores', unico: false },
  Idols: { pagina: 'idols', unico: false },
  Runes: { pagina: 'runes', unico: false },
  Ritual: { pagina: 'omens', unico: false },
  Expedition: { pagina: 'expedition', unico: false },
  Delirium: { pagina: 'distilled-emotions', unico: false },
  Breach: { pagina: 'breach-catalyst', unico: false },
  Verisium: { pagina: 'verisium', unico: false },
  UniqueWeapons: { pagina: 'unique-weapons', unico: true },
  UniqueArmours: { pagina: 'unique-armours', unico: true },
  UniqueAccessories: { pagina: 'unique-accessories', unico: true },
  UniqueFlasks: { pagina: 'unique-flasks', unico: true },
  UniqueCharms: { pagina: 'unique-charms', unico: true },
  UniqueJewels: { pagina: 'unique-jewels', unico: true },
  UniqueTablets: { pagina: 'unique-tablets', unico: true },
  UniqueSanctumRelics: { pagina: 'unique-relics', unico: true }
};
let cacheNomesPt = { quando: 0, mapa: null };

function ligaEconomiaOk(liga) {
  const nome = String(liga || '').trim();
  return nome && nome.length <= 80 && !/[\\/:*?"<>|\r\n]/.test(nome) ? nome : ligaAtual();
}
function iconeEconomia(url) {
  const s = String(url || '');
  return /^https:\/\/(?:assets\.poe\.ninja|web\.poecdn\.com)\//.test(s) ? s : '';
}
const cacheIconeEconomia = new Map();
async function iconeEmbutido(url) {
  const seguro = iconeEconomia(url);
  if (!seguro) return '';
  if (cacheIconeEconomia.has(seguro)) return cacheIconeEconomia.get(seguro);
  try {
    const res = await net.fetch(seguro, { headers: { 'User-Agent': UA, Referer: 'https://poe.ninja/', Accept: 'image/webp,image/png,image/*' } });
    if (!res.ok) return '';
    const tipo = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!/^image\/(?:webp|png|jpeg|gif)$/.test(tipo)) return '';
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 400000) return '';
    const data = 'data:' + tipo + ';base64,' + buf.toString('base64');
    cacheIconeEconomia.set(seguro, data);
    return data;
  } catch (e) {
    return '';
  }
}
async function nomesEmPortugues() {
  if (cacheNomesPt.mapa && Date.now() - cacheNomesPt.quando < 6 * 60 * 60 * 1000) return cacheNomesPt.mapa;
  const mapa = new Map();
  try {
    const br = await dadosTrade('br');
    const en = await dadosTrade('us');
    for (let g = 0; g < en.itens.length; g++) {
      const ingles = en.itens[g].entries || [];
      const portugues = (br.itens[g] && br.itens[g].entries) || [];
      if (!ingles.length || ingles.length !== portugues.length) continue;
      for (let i = 0; i < ingles.length; i++) {
        const a = ingles[i] && (ingles[i].name || ingles[i].type);
        const b = portugues[i] && (portugues[i].name || portugues[i].type);
        if (a && b && a !== b) mapa.set(a, b);
      }
    }
  } catch (e) { /* a busca em inglês continua valendo */ }
  cacheNomesPt = { quando: Date.now(), mapa };
  return mapa;
}
async function overviewUnicos(liga, tipo) {
  const chave = 'stash|' + liga + '|' + tipo;
  const hit = cacheNinja.get(chave);
  if (hit && Date.now() - hit.quando < 30 * 60 * 1000) return hit.dados;
  const r = await requestJson('https://poe.ninja/poe2/api/economy/stash/current/item/overview?league=' + encodeURIComponent(liga) + '&type=' + encodeURIComponent(tipo));
  if (r.status !== 200 || !r.json || !Array.isArray(r.json.lines)) return null;
  cacheNinja.set(chave, { quando: Date.now(), dados: r.json });
  return r.json;
}
async function tabelaEconomia(liga, tipo, forcar) {
  const info = TIPOS_ECONOMIA[tipo];
  if (!info) return { ok: false, error: 'Essa categoria da economia não existe.' };
  if (forcar) {
    cacheNinja.delete(liga + '|' + tipo);
    cacheNinja.delete('stash|' + liga + '|' + tipo);
  }
  let dados = info.unico ? await overviewUnicos(liga, tipo) : await overviewNinja(liga, tipo);
  if (info.unico && (!dados || !dados.lines.length) && tipo === 'UniqueTablets') dados = await overviewUnicos(liga, 'PrecursorTablets');
  if (!dados) return { ok: false, error: 'Não consegui ler essa tabela no poe.ninja.' };
  const pt = await nomesEmPortugues();
  const porId = new Map((dados.items || []).map(i => [i.id, i]));
  const rates = (dados.core && dados.core.rates) || {};
  const linhas = (dados.lines || []).map(l => {
    if (info.unico) {
      return {
        id: l.detailsId || l.name,
        nome: l.name || '',
        pt: pt.get(l.name) || '',
        base: l.baseType || '',
        icone: iconeEconomia(l.icon),
        valor: Number(l.primaryValue) || 0,
        anuncios: Number(l.listingCount) || 0,
        nivel: Number(l.levelRequired) || 0,
        corrompido: !!l.corrupted,
        spark: l.sparkLine ? { change: l.sparkLine.totalChange, data: l.sparkLine.data || [] } : null
      };
    }
    const item = porId.get(l.id) || {};
    return {
      id: l.id,
      nome: item.name || l.id,
      pt: pt.get(item.name) || '',
      base: '',
      icone: iconeEconomia(item.image),
      valor: Number(l.primaryValue) || 0,
      volume: Number(l.volumePrimaryValue) || 0,
      spark: l.sparkline ? { change: l.sparkline.totalChange, data: l.sparkline.data || [] } : null
    };
  }).filter(l => l.nome);
  await Promise.all(linhas.map(async linha => { linha.icone = await iconeEmbutido(linha.icone); }));
  return { ok: true, unico: info.unico, rates, linhas, pagina: info.pagina };
}
async function buscaEconomia(liga, forcar) {
  const tipos = Object.keys(TIPOS_ECONOMIA);
  if (forcar) {
    for (const tipo of tipos) {
      cacheNinja.delete(liga + '|' + tipo);
      cacheNinja.delete('stash|' + liga + '|' + tipo);
    }
  }
  const pt = await nomesEmPortugues();
  const falhas = [];
  let rates = {};
  const blocos = await emFila(tipos, 3, async tipo => {
    const info = TIPOS_ECONOMIA[tipo];
    try {
      let dados = info.unico ? await overviewUnicos(liga, tipo) : await overviewNinja(liga, tipo);
      if (info.unico && (!dados || !dados.lines.length) && tipo === 'UniqueTablets') dados = await overviewUnicos(liga, 'PrecursorTablets');
      if (!dados) { falhas.push(NOMES_ECONOMIA[tipo] || tipo); return []; }
      if (!rates.exalted && dados.core && dados.core.rates) rates = dados.core.rates;
      const porId = new Map((dados.items || []).map(i => [i.id, i]));
      return (dados.lines || []).map(l => {
        if (info.unico) {
          return {
            id: l.detailsId || l.name,
            tipo,
            categoria: NOMES_ECONOMIA[tipo] || tipo,
            unico: true,
            nome: l.name || '',
            pt: pt.get(l.name) || '',
            base: l.baseType || '',
            icone: iconeEconomia(l.icon),
            valor: Number(l.primaryValue) || 0,
            anuncios: Number(l.listingCount) || 0,
            volume: 0,
            nivel: Number(l.levelRequired) || 0,
            corrompido: !!l.corrupted,
            spark: l.sparkLine ? { change: l.sparkLine.totalChange, data: l.sparkLine.data || [] } : null
          };
        }
        const item = porId.get(l.id) || {};
        return {
          id: l.id,
          tipo,
          categoria: NOMES_ECONOMIA[tipo] || tipo,
          unico: false,
          nome: item.name || l.id,
          pt: pt.get(item.name) || '',
          base: '',
          icone: iconeEconomia(item.image),
          valor: Number(l.primaryValue) || 0,
          volume: Number(l.volumePrimaryValue) || 0,
          anuncios: 0,
          spark: l.sparkline ? { change: l.sparkline.totalChange, data: l.sparkline.data || [] } : null
        };
      }).filter(l => l.nome);
    } catch (e) {
      falhas.push(NOMES_ECONOMIA[tipo] || tipo);
      return [];
    }
  });
  const linhas = blocos.flat();
  if (!linhas.length) return { ok: false, error: 'Não consegui ler a economia agora.' };
  if (!rates.exalted) {
    const moedas = await overviewNinja(liga, 'Currency');
    rates = (moedas && moedas.core && moedas.core.rates) || rates;
  }
  return { ok: true, rates, linhas, falhas };
}
ipcMain.handle('ligas-economia', async () => {
  try {
    const r = await requestJson('https://poe.ninja/poe2/api/economy/leagues');
    const ligas = (Array.isArray(r.json) ? r.json : []).map(l => l && (l.name || l.id)).filter(Boolean);
    if (!ligas.length) return { ok: false, ligas: [ligaAtual()] };
    return { ok: true, ligas };
  } catch (e) {
    return { ok: false, ligas: [ligaAtual()] };
  }
});
ipcMain.handle('tabela-economia', async (_event, liga, tipo, forcar) => {
  try { return await tabelaEconomia(ligaEconomiaOk(liga), String(tipo || ''), !!forcar); }
  catch (e) { return { ok: false, error: 'Não consegui ler a economia agora.' }; }
});
ipcMain.handle('busca-economia', async (_event, liga, forcar) => {
  try { return await buscaEconomia(ligaEconomiaOk(liga), !!forcar); }
  catch (e) { return { ok: false, error: 'Não consegui ler a economia agora.' }; }
});
ipcMain.handle('abrir-economia-site', async (_event, liga, tipo) => {
  const info = TIPOS_ECONOMIA[tipo];
  if (!info) return { ok: false };
  const slug = ligaEconomiaOk(liga).toLowerCase().replace(/[^a-z0-9]+/g, '');
  await shell.openExternal('https://poe.ninja/poe2/economy/' + slug + '/' + info.pagina);
  return { ok: true };
});
ipcMain.handle('abrir-trade-unico', async (_event, liga, nome, base) => {
  const item = String(nome || '').trim().slice(0, 80);
  if (!item) return { ok: false };
  const query = { status: { option: 'securable' }, name: item };
  const tipo = String(base || '').trim().slice(0, 80);
  if (tipo) query.type = tipo;
  const url = 'https://www.pathofexile.com/trade2/search/poe2/' + encodeURIComponent(ligaEconomiaOk(liga)) + '?q=' + encodeURIComponent(JSON.stringify({ query, sort: { price: 'asc' } }));
  await shell.openExternal(url);
  return { ok: true };
});

const NOMES_ECONOMIA = {
  Currency: 'Moedas', Fragments: 'Fragmentos', Abyss: 'Ossos abissais', UncutGems: 'Gemas brutas',
  LineageSupportGems: 'Gemas de linhagem', Essences: 'Essências', SoulCores: 'Núcleos de alma',
  Idols: 'Ídolos', Runes: 'Runas', Ritual: 'Presságios', Expedition: 'Expedição',
  Delirium: 'Emoções líquidas', Breach: 'Catalisadores', Verisium: 'Verisium',
  UniqueWeapons: 'Armas únicas', UniqueArmours: 'Armaduras únicas', UniqueAccessories: 'Acessórios únicos',
  UniqueFlasks: 'Frascos únicos', UniqueCharms: 'Patuás únicos', UniqueJewels: 'Joias únicas',
  UniqueTablets: 'Tábuas únicas', UniqueSanctumRelics: 'Relíquias únicas'
};
async function emFila(lista, limite, tarefa) {
  const saida = new Array(lista.length);
  let i = 0;
  async function trabalhador() {
    while (i < lista.length) {
      const idx = i++;
      saida[idx] = await tarefa(lista[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limite, lista.length) }, trabalhador));
  return saida;
}
function linhaSinal(tipo, info, linha, item, pt) {
  const sparkBruto = info.unico ? linha.sparkLine : linha.sparkline;
  const mudanca = sparkBruto && sparkBruto.totalChange != null ? Number(sparkBruto.totalChange) : null;
  const nome = info.unico ? (linha.name || '') : ((item && item.name) || linha.id || '');
  if (!nome || !(Number(info.unico ? linha.primaryValue : linha.primaryValue) > 0) || mudanca == null) return null;
  return {
    id: String(info.unico ? (linha.detailsId || linha.name) : linha.id),
    linhaId: info.unico ? String(linha.id) : '',
    detailsId: String((info.unico ? linha.detailsId : (item && item.detailsId)) || ''),
    tipo,
    categoria: NOMES_ECONOMIA[tipo] || tipo,
    unico: !!info.unico,
    nome,
    pt: pt.get(nome) || '',
    base: info.unico ? (linha.baseType || '') : '',
    icone: iconeEconomia(info.unico ? linha.icon : (item && item.image)),
    valor: Number(linha.primaryValue) || 0,
    volume: info.unico ? 0 : (Number(linha.volumePrimaryValue) || 0),
    anuncios: info.unico ? (Number(linha.listingCount) || 0) : 0,
    mudanca,
    spark: { change: mudanca, data: (sparkBruto && sparkBruto.data) || [] },
    nivel: info.unico ? (Number(linha.levelRequired) || 0) : 0,
    corrompido: !!(info.unico && linha.corrupted)
  };
}
async function sinaisEconomia(liga, forcar) {
  const tipos = Object.keys(TIPOS_ECONOMIA);
  if (forcar) {
    for (const tipo of tipos) {
      cacheNinja.delete(liga + '|' + tipo);
      cacheNinja.delete('stash|' + liga + '|' + tipo);
    }
  }
  const pt = await nomesEmPortugues();
  const falhas = [];
  const blocos = await emFila(tipos, 3, async tipo => {
    const info = TIPOS_ECONOMIA[tipo];
    try {
      let dados = info.unico ? await overviewUnicos(liga, tipo) : await overviewNinja(liga, tipo);
      if (info.unico && (!dados || !dados.lines.length) && tipo === 'UniqueTablets') dados = await overviewUnicos(liga, 'PrecursorTablets');
      if (!dados) { falhas.push(NOMES_ECONOMIA[tipo] || tipo); return []; }
      const porId = new Map((dados.items || []).map(i => [i.id, i]));
      return (dados.lines || []).map(l => linhaSinal(tipo, info, l, porId.get(l.id), pt)).filter(Boolean);
    } catch (e) {
      falhas.push(NOMES_ECONOMIA[tipo] || tipo);
      return [];
    }
  });
  const itens = blocos.flat();
  if (!itens.length) return { ok: false, error: 'Não consegui ler a economia agora.' };
  const moedas = await overviewNinja(liga, 'Currency');
  const rates = (moedas && moedas.core && moedas.core.rates) || {};
  const exalted = ((moedas && moedas.lines) || []).find(l => l && l.id === 'exalted');
  const sparkEx = exalted && exalted.sparkline ? Number(exalted.sparkline.totalChange) : null;
  return {
    ok: true,
    liga,
    quando: Date.now(),
    rates,
    cambio: {
      exalted: Number(rates.exalted) || 0,
      chaos: Number(rates.chaos) || 0,
      exaltedSemana: Number.isFinite(sparkEx) ? sparkEx : null
    },
    itens,
    falhas
  };
}
ipcMain.handle('sinais-economia', async (_event, liga, forcar) => {
  try { return await sinaisEconomia(ligaEconomiaOk(liga), !!forcar); }
  catch (e) { return { ok: false, error: 'Não consegui ler a economia agora.' }; }
});
ipcMain.handle('icones-economia', async (_event, urls) => {
  const lista = Array.isArray(urls) ? urls.slice(0, 48) : [];
  const mapa = {};
  await Promise.all(lista.map(async url => {
    const seguro = iconeEconomia(url);
    if (!seguro) return;
    mapa[seguro] = await iconeEmbutido(seguro);
  }));
  return { ok: true, mapa };
});
ipcMain.handle('historico-economia', async (_event, liga, tipo, id) => {
  try {
    const info = TIPOS_ECONOMIA[tipo];
    const chaveId = String(id || '').trim();
    if (!info || !chaveId || chaveId.length > 80) return { ok: false, error: 'Não achei o histórico deste item.' };
    const ligaOk = ligaEconomiaOk(liga);
    if (info.unico) {
      if (!/^\d{1,12}$/.test(chaveId)) return { ok: false, error: 'Não achei o histórico deste item.' };
      const r = await requestJson('https://poe.ninja/poe2/api/economy/stash/current/item/history?league=' + encodeURIComponent(ligaOk) + '&type=' + encodeURIComponent(tipo) + '&id=' + encodeURIComponent(chaveId));
      if (r.status !== 200 || !Array.isArray(r.json)) return { ok: false, error: 'Histórico indisponível agora.' };
      const pontos = r.json.slice().reverse().map(p => ({
        quando: Number(p.daysAgo) || 0,
        valor: Number(p.value) || 0,
        volume: Number(p.count) || 0
      })).filter(p => p.valor > 0);
      return { ok: true, unidade: 'Divine', pontos };
    }
    if (!/^[a-z0-9-]{1,80}$/.test(chaveId)) return { ok: false, error: 'Não achei o histórico deste item.' };
    const r = await requestJson('https://poe.ninja/poe2/api/economy/exchange/current/details?league=' + encodeURIComponent(ligaOk) + '&type=' + encodeURIComponent(tipo) + '&id=' + encodeURIComponent(chaveId));
    if (r.status !== 200 || !r.json || !Array.isArray(r.json.pairs)) return { ok: false, error: 'Histórico indisponível agora.' };
    const par = r.json.pairs.find(p => p && p.id === 'divine') || r.json.pairs[0];
    const pontos = ((par && par.history) || []).slice().reverse().map(p => ({
      quando: String(p.timestamp || ''),
      valor: Number(p.rate) || 0,
      volume: Number(p.volumePrimaryValue) || 0
    })).filter(p => p.valor > 0);
    return { ok: true, unidade: par && par.id === 'divine' ? 'Divine' : (par && par.id) || 'Divine', pontos };
  } catch (e) {
    return { ok: false, error: 'Histórico indisponível agora.' };
  }
});
ipcMain.handle('abrir-economia-item', async (_event, liga, tipo, detailsId) => {
  const info = TIPOS_ECONOMIA[tipo];
  const id = String(detailsId || '').trim();
  if (!info || !/^[a-z0-9-]{1,80}$/.test(id)) return { ok: false };
  const slug = ligaEconomiaOk(liga).toLowerCase().replace(/[^a-z0-9]+/g, '');
  await shell.openExternal('https://poe.ninja/poe2/economy/' + slug + '/' + info.pagina + '/' + id);
  return { ok: true };
});

// ---- Filtro: lê a pasta do jogo e grava um arquivo novo ----
const ID_FILTRO = /^(online|local):[^\\/:*?"<>|\r\n]{1,120}$/;
let cacheBasesFiltro = { quando: 0, mapa: null };
let filtroAberto = null;
let ultimoTextoCopiado = '';

function pastasDoJogo() {
  const documentos = app.getPath('documents');
  const casa = app.getPath('home');
  return [
    path.join(documentos, 'My Games', 'Path of Exile 2'),
    path.join(casa, 'Documents', 'My Games', 'Path of Exile 2'),
    path.join(casa, 'Documentos', 'My Games', 'Path of Exile 2'),
    path.join(casa, 'OneDrive', 'Documents', 'My Games', 'Path of Exile 2'),
    path.join(casa, 'OneDrive', 'Documentos', 'My Games', 'Path of Exile 2')
  ];
}
function pastaDoJogo() {
  for (const pasta of pastasDoJogo()) {
    try { if (fs.statSync(pasta).isDirectory()) return pasta; } catch (e) { /* tenta a próxima */ }
  }
  return '';
}
function arquivoEstadoFiltro() { return path.join(app.getPath('userData'), 'filtros-ajustes.json'); }
function lerEstadoFiltro() {
  try {
    const s = JSON.parse(fs.readFileSync(arquivoEstadoFiltro(), 'utf8')) || {};
    const byBase = {};
    if (s.byBase && typeof s.byBase === 'object') {
      for (const [id, ov] of Object.entries(s.byBase).slice(0, 80)) if (ID_FILTRO.test(id)) byBase[id] = Filtro.limparAjustes(ov);
    }
    return { base: ID_FILTRO.test(s.base) ? s.base : '', byBase };
  } catch (e) {
    return { base: '', byBase: {} };
  }
}
function gravarEstadoFiltro(estado) {
  const tmp = arquivoEstadoFiltro() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ base: estado.base, byBase: estado.byBase }));
  fs.renameSync(tmp, arquivoEstadoFiltro());
}
function decodificarHtml(texto) {
  return String(texto || '')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&');
}
function filtrosDaPaginaConta(html) {
  const saida = [];
  const partes = String(html || '').split(/<div\b[^>]*\bclass\s*=\s*["'](?:[^"']*\s)?item-filter(?:\s[^"']*)?["'][^>]*>/i).slice(1);
  for (const parte of partes) {
    const link = /<h3[^>]*>\s*<a href="\/item-filter\/([\w-]{1,40})">([\s\S]*?)<\/a>/i.exec(parte);
    if (!link) continue;
    const bloco = parte.slice(0, 2500);
    if (!/PoE 2/.test(bloco)) continue;
    const nome = decodificarHtml(link[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!nome) continue;
    const seguido = !/>\s*(?:Edit|Editar)\s*</i.test(bloco);
    saida.push({ id: 'online:' + link[1], nome, online: true, seguido });
  }
  return saida;
}
function textoFiltroDaPagina(html) {
  const bruto = String(html || '');
  const area = /<textarea\b[^>]*\bid="filter-text"[^>]*>([\s\S]*?)<\/textarea>/i.exec(bruto)
    || /<textarea\b[^>]*\bname="filter"[^>]*>([\s\S]*?)<\/textarea>/i.exec(bruto);
  if (area) return decodificarHtml(area[1]);
  const pre = /<pre\b[^>]*\bid="editor"[^>]*>([\s\S]*?)<\/pre>/i.exec(bruto);
  return pre ? decodificarHtml(pre[1]) : '';
}
function filtrosDoDisco() {
  const dir = pastaDoJogo();
  const online = [];
  const locais = [];
  if (!dir) return { pasta: '', online, locais };
  try {
    for (const nome of fs.readdirSync(path.join(dir, 'OnlineFilters'))) {
      if (!/^[\w.-]{1,80}$/.test(nome)) continue;
      try {
        const cabeca = fs.readFileSync(path.join(dir, 'OnlineFilters', nome), 'utf8').slice(0, 2000);
        if (!/#realm:poe2/i.test(cabeca)) continue;
        const m = /^#name:(.*)$/m.exec(cabeca);
        online.push({ id: 'online:' + nome, nome: ((m && m[1].trim()) || nome).slice(0, 80), online: true });
      } catch (e) { /* arquivo ilegível */ }
    }
  } catch (e) { /* sem filtros online */ }
  try {
    for (const nome of fs.readdirSync(dir)) {
      if (!/\.filter$/i.test(nome) || /^Workbench - /i.test(nome)) continue;
      let origem = '';
      try {
        const cabeca = fs.readFileSync(path.join(dir, nome), 'utf8').slice(0, 1500);
        if (/FilterBlade|NeverSink/i.test(cabeca)) origem = 'filterblade';
      } catch (e) { /* o nome do arquivo continua na lista */ }
      locais.push({ id: 'local:' + nome, nome: nome.replace(/\.filter$/i, '').slice(0, 80), online: false, origem });
    }
  } catch (e) { /* pasta ilegível */ }
  return { pasta: dir, online, locais };
}
function distinguirNomes(filtros) {
  const vistos = new Map();
  for (const filtro of filtros) {
    const chave = filtro.nome.toLowerCase();
    const n = (vistos.get(chave) || 0) + 1;
    vistos.set(chave, n);
    if (n > 1) filtro.nome = (filtro.nome + ' (' + n + ')').slice(0, 80);
  }
  return filtros;
}
function paginaDeFiltro(html) {
  const texto = String(html || '');
  if (/verificação de segurança|Verificação bem-sucedida|cf-browser-verification|challenge-platform/i.test(texto)) return false;
  return /class="item-filter"|id="filter-text"|<pre\b[^>]*\bid="editor"/i.test(texto);
}
async function lerHtmlFetch(url) {
  const ses = await sessaoTrade();
  if (!ses) return { ok: false, error: 'Entre na sua conta no Workbench para ver a lista de filtros do jogo.' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await ses.fetch(url, {
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        Referer: 'https://www.pathofexile.com/',
        'User-Agent': UA
      },
      signal: ctrl.signal
    });
    const html = await res.text();
    if (!res.ok || /\/login\b/.test(res.url || '') || !paginaDeFiltro(html)) {
      return { ok: false, error: 'Não consegui ler os filtros da sua conta.' };
    }
    return { ok: true, html };
  } catch (e) {
    return { ok: false, error: 'Não consegui ler os filtros da sua conta.' };
  } finally {
    clearTimeout(timer);
  }
}
let filaPaginaFiltro = Promise.resolve();
const SCRIPT_PAGINA_FILTRO = `(() => {
  if (document.querySelectorAll('.item-filter').length) return true;
  const ta = document.querySelector('#filter-text, textarea[name="filter"]');
  if (ta && /(^|\\n)\\s*(Show|Hide)\\b/.test(ta.value || '')) return true;
  const pre = document.querySelector('pre#editor');
  if (pre && /(^|\\n)\\s*(Show|Hide)\\b/.test(pre.textContent || '')) return true;
  return false;
})()`;
function lerHtmlJanela(url) {
  const vez = filaPaginaFiltro.then(() => new Promise(resolve => {
    const oculta = new BrowserWindow({
      show: false, width: 1100, height: 800,
      webPreferences: { partition: PARTICAO_LOGIN, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
    });
    let terminou = false;
    let lendo = false;
    const acabar = resultado => {
      if (terminou) return;
      terminou = true;
      clearTimeout(prazo);
      clearInterval(relogio);
      if (!oculta.isDestroyed()) oculta.destroy();
      resolve(resultado);
    };
    const conferir = async () => {
      if (terminou || lendo || oculta.isDestroyed()) return;
      lendo = true;
      try {
        const atual = oculta.webContents.getURL();
        if (/\/login\b/.test(atual)) {
          acabar({ ok: false, error: 'Entre de novo na sua conta no Workbench para ver a lista de filtros do jogo.' });
          return;
        }
        if (!/pathofexile\.com/i.test(atual)) return;
        const pronta = await oculta.webContents.executeJavaScript(SCRIPT_PAGINA_FILTRO, true);
        if (!pronta) return;
        const html = await oculta.webContents.executeJavaScript('document.documentElement.outerHTML', true);
        if (paginaDeFiltro(html)) acabar({ ok: true, html });
      } catch (e) { /* a verificação de segurança ainda pode estar trocando a página */ }
      finally { lendo = false; }
    };
    const prazo = setTimeout(() => acabar({ ok: false, error: 'Não consegui ler os filtros da sua conta.' }), 45000);
    const relogio = setInterval(conferir, 500);
    oculta.webContents.setBackgroundThrottling(false);
    oculta.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
    oculta.webContents.on('did-fail-load', (_evento, codigo, _descricao, _url, principal) => {
      if (principal === false || codigo === -3) return;
      acabar({ ok: false, error: 'Não consegui ler os filtros da sua conta.' });
    });
    oculta.webContents.on('did-finish-load', conferir);
    oculta.webContents.on('did-navigate', conferir);
    oculta.loadURL(url).catch(() => acabar({ ok: false, error: 'Não consegui ler os filtros da sua conta.' }));
  }));
  filaPaginaFiltro = vez.then(() => {}, () => {});
  return vez;
}
async function lerHtmlOficial(url) {
  const direto = await lerHtmlFetch(url);
  if (direto.ok) return direto;
  if (!await sessaoTrade()) return direto;
  let janela = await lerHtmlJanela(url);
  if (!janela.ok) janela = await lerHtmlJanela(url);
  if (!janela.ok) return janela;
  const deNovo = await lerHtmlFetch(url);
  return deNovo.ok ? deNovo : janela;
}
async function slugDaContaLogada() {
  let conta = normalizarConta(lerConfig().conta);
  if (!conta) {
    const ses = await sessaoTrade();
    if (ses) {
      try {
        const res = await ses.fetch('https://www.pathofexile.com/api/profile', {
          headers: { Accept: 'application/json', Referer: 'https://www.pathofexile.com/' }
        });
        if (res.ok) {
          const perfil = await res.json();
          conta = normalizarConta(perfil && perfil.name);
        }
      } catch (e) { /* a lista da conta fica para a próxima leitura */ }
    }
  }
  return conta ? conta.replace('#', '-') : '';
}
let cacheFiltrosConta = { quando: 0, filtros: null, erro: '' };
async function filtrosDaConta() {
  if (cacheFiltrosConta.filtros && Date.now() - cacheFiltrosConta.quando < 60 * 1000) {
    return { ok: true, filtros: cacheFiltrosConta.filtros };
  }
  const slug = await slugDaContaLogada();
  if (!slug) return { ok: false, error: 'Entre na sua conta no Workbench para ver a lista de filtros do jogo.' };
  const pagina = await lerHtmlOficial('https://www.pathofexile.com/account/view-profile/' + encodeURIComponent(slug) + '/item-filters');
  if (!pagina.ok) return pagina;
  const filtros = filtrosDaPaginaConta(pagina.html);
  if (!filtros.length) {
    return { ok: false, error: 'Não consegui ler a lista de filtros da sua conta.' };
  }
  cacheFiltrosConta = { quando: Date.now(), filtros, erro: '' };
  return { ok: true, filtros };
}
function origemFiltroOnline(id) {
  const nome = String(id || '').replace(/^online:/, '');
  if (!/^[\w.-]{1,80}$/.test(nome)) return '';
  const pasta = pastaDoJogo();
  const textos = [
    pasta ? lerArquivoFiltro(path.join(pasta, 'OnlineFilters', nome)).slice(0, 2000) : '',
    lerArquivoFiltro(path.join(app.getPath('userData'), 'filtros-online', nome)).slice(0, 2000)
  ];
  return textos.some(texto => /FilterBlade|NeverSink/i.test(texto)) ? 'filterblade' : '';
}
async function listarFiltrosJogo() {
  const disco = filtrosDoDisco();
  const conta = await filtrosDaConta();
  const online = (conta.ok ? conta.filtros : disco.online).map(filtro => Object.assign({}, filtro, { origem: origemFiltroOnline(filtro.id) }));
  const filtros = distinguirNomes(online.concat(disco.locais));
  const estado = lerEstadoFiltro();
  if (!filtros.length) {
    return {
      ok: false,
      error: conta.error || (!disco.pasta ? 'Não achei a pasta do Path of Exile 2 em Documentos.' : 'Não achei filtros do Path of Exile 2 na sua conta nem na pasta do jogo.'),
      filtros: []
    };
  }
  return { ok: true, filtros, atual: estado.base, pasta: disco.pasta, aviso: conta.ok ? '' : (conta.error || '') };
}
function caminhoDoFiltro(id) {
  const pasta = pastaDoJogo();
  const m = /^(online|local):(.+)$/.exec(String(id || ''));
  if (!pasta || !m || !ID_FILTRO.test(String(id || ''))) throw new Error('Filtro não encontrado na pasta do jogo.');
  if (m[1] === 'local') {
    if (!/\.filter$/i.test(m[2]) || /[\\/]/.test(m[2]) || /^Workbench - /i.test(m[2])) throw new Error('Filtro não encontrado na pasta do jogo.');
    return path.join(pasta, m[2]);
  }
  if (!/^[\w.-]{1,80}$/.test(m[2])) throw new Error('Filtro não encontrado.');
  return path.join(pasta, 'OnlineFilters', m[2]);
}
function arquivoCacheFiltro(idOnline) {
  return path.join(app.getPath('userData'), 'filtros-online', idOnline);
}
function lerArquivoFiltro(arquivo) {
  try { return fs.readFileSync(arquivo, 'utf8'); } catch (e) { return ''; }
}
async function textoDoFiltro(id) {
  const m = /^(online|local):(.+)$/.exec(String(id || ''));
  if (!m || !ID_FILTRO.test(String(id || ''))) throw new Error('Escolha um filtro da lista.');
  if (m[1] === 'local') {
    const texto = lerArquivoFiltro(caminhoDoFiltro(id));
    if (!texto) throw new Error('Não consegui ler esse filtro.');
    return texto;
  }
  if (!/^[\w.-]{1,80}$/.test(m[2])) throw new Error('Escolha um filtro da lista.');
  const pasta = pastaDoJogo();
  const noDisco = pasta ? lerArquivoFiltro(path.join(pasta, 'OnlineFilters', m[2])) : '';
  if (noDisco) return noDisco;
  const emCache = lerArquivoFiltro(arquivoCacheFiltro(m[2]));
  if (emCache) return emCache;
  const pagina = await lerHtmlOficial('https://www.pathofexile.com/item-filter/' + encodeURIComponent(m[2]));
  if (!pagina.ok) throw new Error(pagina.error || 'Não consegui ler esse filtro na sua conta.');
  if (/PoE 1\b/.test(pagina.html) && !/PoE 2/.test(pagina.html)) throw new Error('Esse filtro não é do Path of Exile 2.');
  const texto = textoFiltroDaPagina(pagina.html);
  if (!texto || !/(^|\n)\s*(Show|Hide)\b/.test(texto)) throw new Error('Não consegui ler o texto desse filtro.');
  try {
    fs.mkdirSync(path.dirname(arquivoCacheFiltro(m[2])), { recursive: true });
    fs.writeFileSync(arquivoCacheFiltro(m[2]), texto, 'utf8');
  } catch (e) { /* a leitura segue sem guardar a cópia */ }
  return texto;
}
async function basesDoFiltro() {
  if (cacheBasesFiltro.mapa && Date.now() - cacheBasesFiltro.quando < 30 * 60 * 1000) return cacheBasesFiltro.mapa;
  const mapa = new Map();
  const classes = Filtro.EQUIPAMENTOS.concat(['Pinnacle Keys']);
  for (let i = 0; i < classes.length; i += 4) {
    const lote = classes.slice(i, i + 4);
    await Promise.all(lote.map(async cls => {
      const slug = cls.replace(/ /g, '_');
      try {
        const us = await paginaDaClasseAoVivo('us', slug);
        let ptPorSlug = new Map();
        try {
          const br = await paginaDaClasseAoVivo('br', slug);
          ptPorSlug = new Map(Filtro.basesDaPagina(br).map(b => [b.slug, b.nome]));
        } catch (e) { /* o nome em inglês continua na lista */ }
        mapa.set(cls, Filtro.basesDaPagina(us).map(b => Object.assign({}, b, { pt: ptPorSlug.get(b.slug) || '' })));
      } catch (e) {
        mapa.set(cls, []);
      }
    }));
  }
  cacheBasesFiltro = { quando: Date.now(), mapa };
  return mapa;
}
function itensParaTela(model, pt) {
  const classePt = {
    'Body Armours': 'Peitorais', Helmets: 'Elmos', Gloves: 'Luvas', Boots: 'Botas',
    'Tower Shields': 'Escudos torre', Targes: 'Tarjas', 'Crest Shields': 'Escudos-brasão', Bucklers: 'Broquéis',
    Foci: 'Focos', Quivers: 'Aljavas', Amulets: 'Amuletos', Rings: 'Anéis', Belts: 'Cintos', Jewels: 'Joias',
    Charms: 'Patuás', 'Life Flasks': 'Frascos de vida', 'Mana Flasks': 'Frascos de mana',
    'One Hand Maces': 'Maças de uma mão', 'Two Hand Maces': 'Maças de duas mãos', Quarterstaves: 'Bordões',
    Spears: 'Lanças', Sceptres: 'Cetros', Staves: 'Cajados', Wands: 'Varinhas', Bows: 'Arcos', Crossbows: 'Bestas',
    Talismans: 'Talismãs', 'One Hand Swords': 'Espadas de uma mão', 'Two Hand Swords': 'Espadas de duas mãos',
    Daggers: 'Adagas', Traps: 'Armadilhas', Flails: 'Mangotes', 'One Hand Axes': 'Machados de uma mão',
    'Two Hand Axes': 'Machados de duas mãos', Claws: 'Garras'
  };
  const raridade = { rare: 'Raro', magic: 'Mágico', normal: 'Normal' };
  return [...model.items.values()].map(it => {
    const saida = {
      name: it.name, cat: it.cat, type: it.type, tier: it.tier, show: it.show, style: it.style,
      rarity: it.rarity || '', ord: it.ord || 0, sub: !!it.gear && !!it.gear.base
    };
    if (it.gear && it.gear.base) {
      saida.gear = it.gear;
      saida.group = it.group;
      saida.hl = !!it.hl;
      saida.nivel = it.nivel || 0;
      saida.defesa = it.defesa || '';
      saida.nomeVisivel = it.gear.base;
      saida.pt = it.pt || pt.get(it.gear.base) || '';
      saida.rotulo = saida.pt || it.gear.base;
    } else if (it.gear) {
      saida.gear = it.gear;
      saida.rotulo = (classePt[it.gear.cls] || it.gear.cls) + ' · ' + (raridade[it.gear.rarity] || it.gear.rarity);
      saida.nomeVisivel = saida.rotulo;
    } else if (it.way) {
      saida.rotulo = 'Waystone ' + it.way;
      saida.nomeVisivel = saida.rotulo;
    } else {
      saida.nomeVisivel = it.name;
      saida.pt = pt.get(it.name) || '';
      saida.rotulo = saida.pt || it.name;
    }
    return saida;
  });
}
async function abrirFiltroJogo(id) {
  const lista = await listarFiltrosJogo();
  const info = (lista.filtros || []).find(f => f.id === id);
  if (!info) return { ok: false, error: lista.error || 'Escolha um filtro da lista.' };
  const texto = Filtro.textoOriginal(await textoDoFiltro(id));
  const bases = await basesDoFiltro();
  const model = Filtro.montarModelo(Filtro.parseFiltro(texto), bases);
  if (!model.items.size) return { ok: false, error: 'Esse filtro não tem itens que o Workbench saiba ajustar.' };
  const pt = await nomesEmPortugues();
  filtroAberto = { id, nome: info.nome, texto, model };
  const estado = lerEstadoFiltro();
  estado.base = id;
  try { gravarEstadoFiltro(estado); } catch (e) { /* segue sem salvar a escolha */ }
  return {
    ok: true,
    id,
    nome: info.nome,
    saida: Filtro.nomeDoArquivo(info.nome),
    ajustes: estado.byBase[id] || {},
    tiers: Object.fromEntries(model.tiers),
    itens: itensParaTela(model, pt)
  };
}
function gravarFiltroNovo(info, textoBase, model, ajustes) {
  const pasta = pastaDoJogo();
  if (!pasta) throw new Error('Não achei a pasta do Path of Exile 2.');
  const limpos = Filtro.limparAjustes(ajustes, model);
  const gerado = Filtro.gerarFiltro(textoBase, model, limpos);
  const arquivo = path.join(pasta, Filtro.nomeDoArquivo(info.nome));
  const novo = !fs.existsSync(arquivo);
  const tmp = arquivo + '.tmp';
  fs.writeFileSync(tmp, gerado.text, 'utf8');
  fs.renameSync(tmp, arquivo);
  return { arquivo: path.basename(arquivo), count: gerado.count, novo, ajustes: limpos };
}
ipcMain.handle('listar-filtros-jogo', async () => {
  try { return await listarFiltrosJogo(); }
  catch (e) { return { ok: false, error: 'Não consegui ler a lista de filtros.', filtros: [] }; }
});
ipcMain.handle('abrir-filtro-jogo', async (_event, id) => {
  try { return await abrirFiltroJogo(String(id || '')); }
  catch (e) { return { ok: false, error: e.message || 'Não consegui ler esse filtro.' }; }
});
ipcMain.handle('salvar-filtro-jogo', async (_event, id, ajustes) => {
  try {
    const aberto = await abrirFiltroJogo(String(id || ''));
    if (!aberto.ok) return aberto;
    const gravado = gravarFiltroNovo({ nome: filtroAberto.nome }, filtroAberto.texto, filtroAberto.model, ajustes);
    const estado = lerEstadoFiltro();
    estado.byBase[filtroAberto.id] = Filtro.limparAjustes(ajustes);
    estado.base = filtroAberto.id;
    gravarEstadoFiltro(estado);
    return { ok: true, arquivo: gravado.arquivo, novo: gravado.novo, count: gravado.count };
  } catch (e) {
    return { ok: false, error: e.message || 'Não consegui salvar o filtro.' };
  }
});
ipcMain.handle('levar-ajustes-filtro', async (_event, id, ajustes, modo) => {
  try {
    if (!filtroAberto) return { ok: false, error: 'Escolha um filtro primeiro.' };
    if (id === filtroAberto.id) return { ok: false, error: 'Escolha outro filtro.' };
    const origem = filtroAberto.id;
    const destino = await abrirFiltroJogo(String(id || ''));
    if (!destino.ok) return destino;
    const estado = lerEstadoFiltro();
    const meus = Filtro.limparAjustes(ajustes);
    const juntos = modo === 'replace' ? meus : Object.assign({}, estado.byBase[id] || {}, meus);
    const gravado = gravarFiltroNovo({ nome: filtroAberto.nome }, filtroAberto.texto, filtroAberto.model, juntos);
    estado.byBase[id] = Filtro.limparAjustes(juntos, filtroAberto.model);
    estado.base = origem;
    gravarEstadoFiltro(estado);
    await abrirFiltroJogo(origem);
    return { ok: true, arquivo: gravado.arquivo, novo: gravado.novo };
  } catch (e) {
    return { ok: false, error: e.message || 'Não consegui levar os ajustes.' };
  }
});
ipcMain.handle('abrir-pasta-filtros', async () => {
  const pasta = pastaDoJogo();
  if (!pasta) return { ok: false };
  await shell.openPath(pasta);
  return { ok: true };
});
ipcMain.handle('apagar-filtro-jogo', async (_event, id) => {
  try {
    const lista = await listarFiltrosJogo();
    const info = (lista.filtros || []).find(f => f.id === String(id || ''));
    if (!lista.pasta || !info) return { ok: false, error: 'Esse filtro já não está na pasta do jogo.' };
    const arquivo = caminhoDoFiltro(info.id);
    if (!fs.existsSync(arquivo)) return { ok: false, error: 'Esse filtro está na sua conta. O Workbench só apaga a cópia que já está na pasta do jogo.' };
    const raiz = path.resolve(lista.pasta);
    const alvo = path.resolve(arquivo);
    if (alvo !== raiz && !alvo.startsWith(raiz + path.sep)) return { ok: false, error: 'Não consegui apagar esse filtro.' };
    fs.unlinkSync(alvo);
    try { fs.unlinkSync(arquivoCacheFiltro(String(id || '').replace(/^online:/, ''))); } catch (e) { /* sem cópia guardada */ }
    const gerado = path.join(lista.pasta, Filtro.nomeDoArquivo(info.nome));
    if (path.resolve(gerado).startsWith(raiz + path.sep) && fs.existsSync(gerado)) fs.unlinkSync(gerado);
    const estado = lerEstadoFiltro();
    delete estado.byBase[info.id];
    if (estado.base === info.id) estado.base = '';
    try { gravarEstadoFiltro(estado); } catch (e) { /* o arquivo já saiu */ }
    if (filtroAberto && filtroAberto.id === info.id) filtroAberto = null;
    return { ok: true, nome: info.nome, online: !!info.online };
  } catch (e) {
    return { ok: false, error: 'Não consegui apagar esse filtro. Feche o jogo se ele estiver usando o arquivo.' };
  }
});
ipcMain.handle('ler-item-filtro', async () => {
  if (lendoItem) return { ok: false, error: 'Espere a leitura que já está em andamento.' };
  lendoItem = true;
  try {
    const copia = await copiarItemSobMouse();
    if (!copia.ok) return { ok: false, error: copia.motivo === 'jogo' ? 'Abra o Path of Exile 2 e passe o mouse no item.' : 'Não consegui copiar o item. Passe o mouse nele e tente de novo.' };
    const item = ItemCopia.parseItem(copia.texto);
    if (!item) return { ok: false, error: 'O texto copiado não é um item do jogo.' };
    return { ok: true, nome: item.nome, base: item.base, raridade: item.raridade, classe: item.classe };
  } finally {
    lendoItem = false;
  }
});
// ---- Comandos do jogo: a tecla só vale com o PoE2 na frente ----
let teclasComando = [];
let jogoNaFrente = false;
let digitandoComando = false;
let atalhosPausados = false;

function listaComandos() {
  return Comandos.normalizar(lerConfig().comandos);
}
function gravarComandos(lista) {
  const cfg = lerConfig();
  cfg.comandos = Comandos.paraSalvar(lista);
  salvarConfig(cfg);
}
function dadosComandos() {
  return { ok: true, lista: listaComandos() };
}
function soltarTeclasComando() {
  for (const tecla of teclasComando) {
    try { globalShortcut.unregister(tecla); } catch (e) { /* já solta */ }
  }
  teclasComando = [];
}
function ligarTeclasComando() {
  soltarTeclasComando();
  if (atalhosPausados) return;
  const reservadas = new Set(Object.values(atalhosSalvos()));
  for (const comando of listaComandos()) {
    if (!comando.tecla || reservadas.has(comando.tecla)) continue;
    try {
      if (globalShortcut.register(comando.tecla, () => { executarComando(comando.id); })) teclasComando.push(comando.tecla);
    } catch (e) { /* tecla ocupada */ }
  }
}
function pedirAjudante(linha, prazoMs) {
  return comAjudante(() => iniciarAjudanteCopia().then(() => new Promise((resolve, reject) => {
    if (!ajudanteCopia || ajudanteCopia.exitCode != null) return reject(new Error('ajudante ausente'));
    const prazo = setTimeout(() => {
      falharEsperaCopia(new Error('ajudante lento'));
      encerrarAjudanteCopia();
    }, prazoMs || 6000);
    esperaCopia = {
      resolve: valor => { clearTimeout(prazo); resolve(valor); },
      reject: erro => { clearTimeout(prazo); reject(erro); }
    };
    ajudanteCopia.stdin.write(linha + '\n');
  })));
}
async function jogoEstaNaFrente() {
  if (esperaCopia || lendoItem || digitandoComando) return jogoNaFrente;
  try {
    return (await pedirAjudante('FRENTE', 2000)) === 'SIM';
  } catch (e) {
    return false;
  }
}
async function executarComando(id) {
  if (digitandoComando || lendoItem) return;
  const comando = listaComandos().find(c => c.id === id);
  const plano = comando && Comandos.plano(comando.texto);
  if (!plano) return;
  digitandoComando = true;
  const anterior = clipboard.readText();
  try {
    clipboard.writeText(plano.texto);
    const modo = plano.como === 'inicio' ? 'INICIO' : plano.como === 'fim' ? 'FIM' : 'SIMPLES';
    await pedirAjudante('CHAT ' + modo, 6000);
  } catch (e) { /* o jogo não recebeu o comando */ }
  finally {
    clipboard.writeText(anterior);
    ultimoTextoCopiado = anterior;
    digitandoComando = false;
  }
}
function vigiarJogoComandos() {
  setInterval(async () => {
    const temTecla = listaComandos().some(c => c.tecla);
    const frente = temTecla ? await jogoEstaNaFrente() : false;
    if (frente === jogoNaFrente) return;
    jogoNaFrente = frente;
    if (frente) ligarTeclasComando();
    else if (!digitandoComando) soltarTeclasComando();
    else jogoNaFrente = true;
  }, 300);
}
ipcMain.handle('listar-comandos', () => dadosComandos());
ipcMain.handle('adicionar-comando', (_event, texto) => {
  const lista = listaComandos();
  if (lista.filter(c => !c.pronto).length >= Comandos.MAX) return { ok: false, error: 'A lista já tem 40 comandos. Remova algum antes.', lista };
  const limpo = Comandos.limparTexto(texto);
  if (!limpo) return { ok: false, error: 'Escreva o comando.', lista };
  if (!Comandos.plano(limpo)) return { ok: false, error: 'Use @last só no começo ou no fim do comando.', lista };
  lista.push({ id: 'c' + Date.now().toString(36), texto: limpo, nome: '', pronto: false, tecla: '' });
  gravarComandos(lista);
  return dadosComandos();
});
ipcMain.handle('tirar-comando', (_event, id) => {
  const lista = listaComandos();
  const i = lista.findIndex(c => c.id === String(id || ''));
  if (i < 0) return { ok: false, error: 'Comando não encontrado.', lista };
  if (lista[i].pronto) lista[i].tecla = '';
  else lista.splice(i, 1);
  gravarComandos(lista);
  if (jogoNaFrente) ligarTeclasComando();
  return dadosComandos();
});
ipcMain.handle('definir-tecla-comando', (_event, id, tecla) => {
  const lista = listaComandos();
  const i = lista.findIndex(c => c.id === String(id || ''));
  const nova = String(tecla || '');
  if (i < 0) return { ok: false, error: 'Comando não encontrado.', lista };
  if (!Comandos.teclaOk(nova)) return { ok: false, error: 'Use F1 a F24, ou Ctrl, Alt ou Shift junto com outra tecla.', lista };
  const atalhos = atalhosSalvos();
  if (atalhos.peca === nova || atalhos.preco === nova) return { ok: false, error: 'Essa tecla já é o atalho de Craft ou de Preço.', lista };
  const outro = lista.find((c, n) => n !== i && c.tecla === nova);
  if (outro) return { ok: false, error: 'Essa tecla já é de outro comando.', lista };
  let livre = teclasComando.includes(nova);
  if (!livre) {
    try { livre = globalShortcut.register(nova, () => {}); } catch (e) { livre = false; }
    if (livre) globalShortcut.unregister(nova);
  }
  if (!livre) return { ok: false, error: 'Essa tecla já está em uso por outro programa.', lista };
  lista[i].tecla = nova;
  gravarComandos(lista);
  if (jogoNaFrente) ligarTeclasComando();
  return dadosComandos();
});
