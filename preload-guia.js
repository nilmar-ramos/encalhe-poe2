const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('guia', {
  dados: () => ipcRenderer.invoke('dados-guia'),
  pronto: altura => ipcRenderer.send('guia-pronto', altura),
  fechar: () => ipcRenderer.send('guia-fechar')
});
