// Confere commit e envio, gera o .exe e publica o release.
// Uso: npm run lancar
//      npm run lancar -- "Publica o Workbench com a busca geral da economia."
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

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

function versaoAtual() {
  return JSON.parse(fs.readFileSync(path.join(raiz, 'package.json'), 'utf8')).version;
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

function adiante() {
  return capturar('git', ['rev-list', '--count', 'origin/main..HEAD']);
}

function novosDesde(tag) {
  try {
    return capturar('git', ['rev-list', '--count', tag + '..HEAD']);
  } catch (e) {
    return '0';
  }
}

function perguntar(texto) {
  if (!process.stdin.isTTY) falhar('Passe a mensagem no comando ou rode o lançamento no terminal.');
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(texto, resposta => {
      rl.close();
      resolve(String(resposta || '').trim());
    });
  });
}

async function mensagemDoCommit() {
  const noComando = process.argv.slice(2).join(' ').trim();
  if (noComando) {
    console.log('Mensagem do commit: ' + noComando);
    return noComando;
  }
  return perguntar('Mensagem do commit: ');
}

async function main() {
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

  rodar('git', ['fetch', 'origin', 'main', '--tags']);
  const atras = capturar('git', ['rev-list', '--count', 'HEAD..origin/main']);
  if (atras !== '0') falhar('A main local está atrás da origin. Atualize antes de lançar.');

  let publicado = '';
  try {
    publicado = capturar('gh', ['release', 'view', '--repo', repo, '--json', 'tagName', '-q', '.tagName']);
  } catch (e) {
    falhar('Não consegui ler o último release no GitHub.');
  }

  let atual = versaoAtual();
  if (comparar(atual, publicado) < 0) falhar('A versão do código (' + atual + ') está atrás do release ' + publicado + '.');

  const pendente = sujo();
  const precisaVersao = comparar(atual, publicado) === 0;
  const tagPublicado = String(publicado).startsWith('v') ? String(publicado) : 'v' + publicado;
  const novos = novosDesde(tagPublicado);
  if (!pendente && precisaVersao && novos === '0') {
    falhar('Não há mudança nova para publicar depois de ' + tagPublicado + '.');
  }
  if (!pendente && !precisaVersao && adiante() === '0') {
    try {
      capturar('gh', ['release', 'view', 'v' + atual, '--repo', repo]);
      falhar('O release v' + atual + ' já existe no GitHub e não há mudança nova.');
    } catch (e) {
      if (e && e.message && e.message.includes('já existe')) throw e;
    }
  }

  if (pendente) {
    console.log('Há alterações sem commit:');
    console.log(pendente);
    if (precisaVersao) console.log('A versão sobe de ' + atual + ' para ' + proxima(publicado) + '.');
    const mensagem = await mensagemDoCommit();
    if (!mensagem) falhar('Sem mensagem, o lançamento parou.');
    if (precisaVersao) {
      atual = proxima(publicado);
      gravarVersao(atual);
    }
    rodar('git', ['add', '-A']);
    rodar('git', ['commit', '-m', mensagem]);
    atual = versaoAtual();
  } else {
    console.log('O commit já está feito.');
    if (precisaVersao) {
      atual = proxima(publicado);
      console.log('A versão sobe de ' + versaoAtual() + ' para ' + atual + '.');
      gravarVersao(atual);
      rodar('git', ['add', '-A']);
      rodar('git', ['commit', '-m', 'Publica o Workbench ' + atual + '.']);
    }
  }

  if (comparar(atual, publicado) <= 0) falhar('A versão ' + atual + ' ainda não passou do release ' + publicado + '.');

  try {
    capturar('gh', ['release', 'view', 'v' + atual, '--repo', repo]);
    falhar('O release v' + atual + ' já existe no GitHub.');
  } catch (e) {
    if (e && e.message && e.message.includes('já existe')) throw e;
  }

  if (adiante() !== '0') {
    console.log('Falta enviar o commit para o GitHub.');
    try {
      rodar('git', ['push', 'origin', 'HEAD']);
    } catch (e) {
      falhar('O envio não passou. O release não foi criado.');
    }
    if (adiante() !== '0') falhar('O envio não passou. O release não foi criado.');
  } else {
    console.log('O código já está no GitHub.');
  }

  rodar('npm', ['run', 'publicar']);
  console.log('Workbench ' + atual + ' publicado.');
}

main().catch(err => {
  console.error(err && err.message ? err.message : err);
  process.exit(1);
});
