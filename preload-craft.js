const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('craftPrint', {
  dados: () => ipcRenderer.invoke('dados-craft-print'),
  ocrPaths: () => ipcRenderer.invoke('ocr-paths'),
  pagina: peca => ipcRenderer.invoke('pagina-tiers', peca),
  pronto: altura => ipcRenderer.send('craft-print-pronto', altura),
  fechar: () => ipcRenderer.send('craft-print-fechar'),
  abrir: url => ipcRenderer.send('craft-print-abrir', url),
  trocarPeca: peca => ipcRenderer.send('craft-print-peca', peca),
  aoImagem: callback => ipcRenderer.on('craft-print-imagem', (_event, dados) => callback(dados))
});
