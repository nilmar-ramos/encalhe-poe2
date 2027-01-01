// Sobe a versão, envia o código, gera o .exe e publica o release.
// Uso: npm run lancar
//      npm run lancar -- "Publica o Workbench com a busca geral da economia."
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const repo = 'nilmar-ramos/encalhe-poe2';

function falhar(msg) {
  throw new Error(msg);
}

function capturar(cmd, args) {
  return execFileSync(cmd, args, { cwd: raiz, encoding: 'utf8' }).trim();
}

function rodar(cmd, args) {
  const peloShell = cmd === 'npm' && process.platform === 'win32';
  execFileSync(peloShell ? 'npm.cmd' : cmd, args, { cwd: raiz, stdio: 'inherit', shell: peloShell });
}

function partes(versao) {
  const n = String(versao || '').replace(/^v/, '').split('.').map(Number);
  if (n.length < 3 || n.some(x => !Number.isInteger(x) || x < 0)) falhar('A versão ' + versao + ' não está no formato 1.16.0.');
  return n;
}

function comparar(a, b) {
  const x = partes(a);
  const y = partes(b);
  for (let i = 0; i < 3; i++) {
    if (x[i] !== y[i]) return x[i] - y[i];
  }
  return 0;
}

function proxima(versao) {
  const [maior, menor] = partes(versao);
  return maior + '.' + (menor + 1) + '.0';
}

function gravarVersao(nova) {
  const pkgPath = path.join(raiz, 'package.json');
  const lockPath = path.join(raiz, 'package-lock.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  pkg.version = nova;
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');

  const linhas = fs.readFileSync(lockPath, 'utf8').split(/\r?\n/);
  let trocas = 0;
  for (let i = 0; i < Math.min(linhas.length, 15); i++) {
    if (/^\s*"version": "/.test(linhas[i])) {
      linhas[i] = linhas[i].replace(/"version": "[^"]+"/, '"version": "' + nova + '"');
      trocas++;
      if (trocas === 2) break;
    }
  }
  if (trocas !== 2) falhar('Não consegui atualizar a versão no package-lock.json.');
  fs.writeFileSync(lockPath, linhas.join('\n'));
}

function sujo() {
  return capturar('git', ['status', '--porcelain']);
}

function mensagemCommit(nova) {
  const extra = process.argv.slice(2).join(' ').trim();
  if (extra) return extra;
  return 'Publica o Workbench ' + nova + '.';
}

try {
  capturar('git', ['rev-parse', '--is-inside-work-tree']);
} catch (e) {
  falhar('Esta pasta não é um repositório git.');
}

try {
  capturar('gh', ['auth', 'status']);
} catch (e) {
  falhar('O GitHub CLI não está autenticado. Rode gh auth login.');
}

const ramo = capturar('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
if (ramo !== 'main') falhar('O lançamento sai só da branch main. Agora está em ' + ramo + '.');

rodar('git', ['fetch', 'origin', 'main']);
const atras = capturar('git', ['rev-list', '--count', 'HEAD..origin/main']);
if (atras !== '0') falhar('A main local está atrás da origin. Atualize antes de lançar.');

let publicado = '';
try {
  publicado = capturar('gh', ['release', 'view', '--repo', repo, '--json', 'tagName', '-q', '.tagName']);
} catch (e) {
  falhar('Não consegui ler o último release no GitHub.');
}

const atual = require('../package.json').version;
const pendente = sujo();
const adiante = capturar('git', ['rev-list', '--count', 'origin/main..HEAD']);
let versao = atual;

if (comparar(atual, publicado) < 0) falhar('A versão do código (' + atual + ') está atrás do release ' + publicado + '.');

if (comparar(atual, publicado) === 0) {
  if (!pendente && adiante === '0') falhar('Não há mudança nova para publicar depois de ' + publicado + '.');
  versao = proxima(publicado);
  console.log('Sobe a versão de ' + atual + ' para ' + versao + '.');
  gravarVersao(versao);
} else {
  console.log('A versão ' + atual + ' ainda não tem release. Segue com ela.');
}

try {
  capturar('gh', ['release', 'view', 'v' + versao, '--repo', repo]);
  falhar('O release v' + versao + ' já existe no GitHub.');
} catch (e) {
  if (e && e.message && e.message.includes('já existe')) throw e;
}

if (sujo()) {
  rodar('git', ['add', '-A']);
  rodar('git', ['commit', '-m', mensagemCommit(versao)]);
}

const aindaAdiante = capturar('git', ['rev-list', '--count', 'origin/main..HEAD']);
if (aindaAdiante !== '0') rodar('git', ['push', 'origin', 'HEAD']);

rodar('npm', ['run', 'publicar']);
console.log('Workbench ' + versao + ' publicado.');
