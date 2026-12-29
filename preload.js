const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('app', {
  buscarAnuncios: (conta, liga) => ipcRenderer.invoke('buscar-anuncios', conta, liga),
  listarLigas: () => ipcRenderer.invoke('listar-ligas'),
  abrirBuscaNavegador: (conta, liga) => ipcRenderer.invoke('abrir-busca-navegador', conta, liga),
  entrarComConta: () => ipcRenderer.invoke('entrar-com-conta'),
  contaDaSessao: () => ipcRenderer.invoke('conta-da-sessao'),
  lerConfig: () => ipcRenderer.invoke('ler-config'),
  salvarConfig: cfg => ipcRenderer.invoke('salvar-config', cfg),
  sairDaConta: () => ipcRenderer.invoke('sair-da-conta'),
  cotacao: liga => ipcRenderer.invoke('cotacao', liga),
  compararMercado: (item, liga, conta) => ipcRenderer.invoke('comparar-mercado', item, liga, conta),
  abrirItemNavegador: (item, liga) => ipcRenderer.invoke('abrir-item-navegador', item, liga),
  avisarParados: dados => ipcRenderer.invoke('avisar-parados', dados),
  aoVerParados: callback => ipcRenderer.on('ver-parados', () => callback()),
  guiaBau: dados => ipcRenderer.invoke('guia-bau', dados),
  verificarVersao: () => ipcRenderer.invoke('verificar-versao'),
  atualizarApp: () => ipcRenderer.invoke('atualizar-app'),
  aoProgredirAtualizacao: callback => ipcRenderer.on('progresso-atualizacao', (event, p) => callback(p)),
  abrirRelease: () => ipcRenderer.invoke('abrir-release'),
  aoDetectarConta: callback => ipcRenderer.on('conta-detectada', (event, conta) => callback(conta))
});
