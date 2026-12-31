const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pool', {
  dados: () => ipcRenderer.invoke('dados-pool'),
  pronto: () => ipcRenderer.send('pool-pronto'),
  fechar: () => ipcRenderer.send('pool-fechar'),
  abrirSite: () => ipcRenderer.invoke('abrir-pool-site'),
  redimensionar: (largura, altura) => ipcRenderer.send('pool-redimensionar', largura, altura),
  aoAtualizar: callback => ipcRenderer.on('pool-atualizado', () => callback())
});
