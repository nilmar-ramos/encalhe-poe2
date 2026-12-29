// Grava o ícone e o nome do app no .exe sem depender do winCodeSign.
const fs = require('fs');
const path = require('path');
const ResEdit = require('resedit');

exports.default = async function (ctx) {
  if (ctx.electronPlatformName !== 'win32') return;
  const nome = ctx.packager.appInfo.productFilename;
  const versao = ctx.packager.appInfo.version;
  const exePath = path.join(ctx.appOutDir, nome + '.exe');
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);

  const ico = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(__dirname, '..', 'assets', 'icone.ico')));
  const grupos = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const grupo = grupos[0] || { id: 1, lang: 1033 };
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, grupo.id, grupo.lang, ico.icons.map(i => i.data));

  const info = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
  if (info) {
    const lang = info.getAllLanguagesForStringValues()[0] || { lang: 1033, codepage: 1200 };
    const [a, b, c] = versao.split('.').map(Number);
    info.setFileVersion(a, b, c, 0, lang.lang);
    info.setProductVersion(a, b, c, 0, lang.lang);
    info.setStringValues(lang, {
      FileDescription: 'Anúncios Parados POE2',
      ProductName: nome,
      InternalName: nome,
      OriginalFilename: nome + '.exe',
      CompanyName: nome,
      LegalCopyright: nome
    });
    info.outputToResourceEntries(res.entries);
  }

  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
};
