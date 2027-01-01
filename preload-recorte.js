const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('recorte', {
  confirmar: caixa => ipcRenderer.send('recorte-ok', caixa),
  cancelar: () => ipcRenderer.send('recorte-cancelar')
});
