const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('preco', {
  dados: () => ipcRenderer.invoke('dados-preco'),
  pronto: () => ipcRenderer.send('preco-pronto'),
  fechar: () => ipcRenderer.send('preco-fechar'),
  buscar: escolha => ipcRenderer.invoke('buscar-preco', escolha),
  abrirSite: () => ipcRenderer.invoke('abrir-preco-site'),
  redimensionar: (largura, altura) => ipcRenderer.send('preco-redimensionar', largura, altura),
  mover: (dx, dy) => ipcRenderer.send('preco-mover', dx, dy),
  ajustar: pedido => ipcRenderer.send('preco-ajustar', pedido || {}),
  mouse: dentro => ipcRenderer.send('preco-mouse', !!dentro),
  aoAtualizar: callback => ipcRenderer.on('preco-atualizado', () => callback())
});
