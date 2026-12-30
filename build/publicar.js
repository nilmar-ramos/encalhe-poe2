// Gera o .exe neste computador e publica o release no GitHub.
// Uso: npm run publicar
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const versao = require('../package.json').version;
const tag = 'v' + versao;
const origem = path.join(raiz, 'dist', 'Anuncios Parados POE2.exe');
const envio = path.join(raiz, 'dist', 'Anuncios-Parados-POE2.exe');
const leia = path.join(raiz, 'LEIA-ME.txt');

function rodar(cmd, args) {
  // No Windows o npm é um .cmd e precisa do shell. O gh recebe os argumentos
  // direto, senão um título com espaço se parte no meio.
  const peloShell = cmd === 'npm' && process.platform === 'win32';
  execFileSync(peloShell ? 'npm.cmd' : cmd, args, { cwd: raiz, stdio: 'inherit', shell: peloShell });
}

rodar('npm', ['run', 'build']);
if (!fs.existsSync(origem)) throw new Error('O build não gerou dist\\Anuncios Parados POE2.exe');
fs.copyFileSync(origem, envio);
fs.copyFileSync(leia, path.join(raiz, 'dist', 'LEIA-ME.txt'));
rodar('gh', ['release', 'create', tag, envio, leia, '--title', 'Anúncios Parados POE2 ' + tag, '--generate-notes']);
fs.unlinkSync(envio);
console.log('Release ' + tag + ' publicado.');
