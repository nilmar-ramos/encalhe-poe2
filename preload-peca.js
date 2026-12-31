const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('peca', {
  dados: () => ipcRenderer.invoke('dados-peca'),
  pronto: altura => ipcRenderer.send('peca-pronta', altura),
  fechar: () => ipcRenderer.send('peca-fechar'),
  abrir: () => ipcRenderer.send('peca-abrir')
});
