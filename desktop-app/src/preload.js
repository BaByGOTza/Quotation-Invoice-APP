const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('quotationApp', {
  listCompanies: () => ipcRenderer.invoke('companies:list'),
  chooseLogo: () => ipcRenderer.invoke('companies:chooseLogo'),
  deactivateCompany: id => ipcRenderer.invoke('companies:deactivate', id),
  listCustomers: companyId => ipcRenderer.invoke('customers:list', companyId),
  saveCustomer: (companyId, customer) => ipcRenderer.invoke('customers:save', { companyId, customer }),
  listDocuments: filters => ipcRenderer.invoke('documents:list', filters),
  getDocument: id => ipcRenderer.invoke('documents:get', id),
  openPdf: pdfPath => ipcRenderer.invoke('documents:openPdf', pdfPath),
  saveCompany: company => ipcRenderer.invoke('companies:save', company),
  saveDocument: document => ipcRenderer.invoke('documents:save', document)
});
