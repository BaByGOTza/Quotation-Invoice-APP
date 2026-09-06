const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('quotationApp', {
  listCompanies: () => ipcRenderer.invoke('companies:list'),
  saveCompany: company => ipcRenderer.invoke('companies:save', company),
  saveDocument: document => ipcRenderer.invoke('documents:save', document)
});
