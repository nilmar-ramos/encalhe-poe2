// Gera o .exe neste computador e publica o release no GitHub.
// Uso: npm run publicar
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const versao = require('../package.json').version;
const tag = 'v' + versao;
const repo = 'nilmar-ramos/encalhe-poe2';
const origem = path.join(raiz, 'dist', 'Workbench.exe');
// Os nomes antigos vão junto para quem ainda está numa versão anterior conseguir atualizar.
const envioEncalhe = path.join(raiz, 'dist', 'Encalhe.exe');
const envioAntigo = path.join(raiz, 'dist', 'Anuncios-Parados-POE2.exe');
const leia = path.join(raiz, 'LEIA-ME.txt');

function rodar(cmd, args) {
  // No Windows o npm é um .cmd e precisa do shell. O gh recebe os argumentos
  // direto, senão um título com espaço se parte no meio.
  const peloShell = cmd === 'npm' && process.platform === 'win32';
  execFileSync(peloShell ? 'npm.cmd' : cmd, args, { cwd: raiz, stdio: 'inherit', shell: peloShell });
}

try {
  execFileSync('gh', ['release', 'view', tag, '--repo', repo], { cwd: raiz, stdio: 'ignore' });
  throw new Error('O release ' + tag + ' já existe no GitHub. Suba a versão antes de publicar.');
} catch (e) {
  if (e && e.message && e.message.includes('já existe')) throw e;
}

rodar('npm', ['run', 'build']);
if (!fs.existsSync(origem)) throw new Error('O build não gerou dist\\Workbench.exe');
fs.copyFileSync(origem, envioEncalhe);
fs.copyFileSync(origem, envioAntigo);
fs.copyFileSync(leia, path.join(raiz, 'dist', 'LEIA-ME.txt'));
rodar('gh', ['release', 'create', tag, origem, envioEncalhe, envioAntigo, leia, '--title', 'Workbench ' + tag, '--generate-notes']);
fs.unlinkSync(envioEncalhe);
fs.unlinkSync(envioAntigo);
console.log('Release ' + tag + ' publicado.');
