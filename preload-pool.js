const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pool', {
  dados: () => ipcRenderer.invoke('dados-pool'),
  pronto: () => ipcRenderer.send('pool-pronto'),
  fechar: () => ipcRenderer.send('pool-fechar'),
  abrirSite: () => ipcRenderer.invoke('abrir-pool-site'),
  textoCopiado: () => ipcRenderer.invoke('pool-clipboard'),
  lerPrint: () => ipcRenderer.invoke('pool-ler-print'),
  lerPrintColado: () => ipcRenderer.invoke('pool-ler-print-colado'),
  redimensionar: (largura, altura) => ipcRenderer.send('pool-redimensionar', largura, altura),
  mover: (dx, dy) => ipcRenderer.send('pool-mover', dx, dy),
  mouse: dentro => ipcRenderer.send('pool-mouse', !!dentro),
  aoAtualizar: callback => ipcRenderer.on('pool-atualizado', () => callback())
});
