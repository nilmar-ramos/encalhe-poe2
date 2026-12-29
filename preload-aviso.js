const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('aviso', {
  dados: () => ipcRenderer.invoke('dados-aviso'),
  pronto: altura => ipcRenderer.send('aviso-pronto', altura),
  fechar: () => ipcRenderer.send('aviso-fechar'),
  abrir: () => ipcRenderer.send('aviso-abrir')
});
