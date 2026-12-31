const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('selecao', {
  pronta: rect => ipcRenderer.send('selecao-pronta', rect),
  cancelar: () => ipcRenderer.send('selecao-cancelar')
});
