const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dentlogic', {
  // ── Авторизация ──
  auth: {
    getDoctors:   ()           => ipcRenderer.invoke('auth:getDoctors'),
    login:        (id, pin)    => ipcRenderer.invoke('auth:login', { id, pin }),
    addDoctor:    (data)       => ipcRenderer.invoke('auth:addDoctor', data),
    deleteDoctor: (id, pin)    => ipcRenderer.invoke('auth:deleteDoctor', { id, pin }),
    openMain:     (doctor)     => ipcRenderer.send('auth:openMain', doctor),
    logout:       ()           => ipcRenderer.send('auth:logout'),
  },

  // ── База пациентов ──
  db: {
    getPatients:   ()        => ipcRenderer.invoke('db:getPatients'),
    savePatient:   (patient) => ipcRenderer.invoke('db:savePatient', patient),
    deletePatient: (id)      => ipcRenderer.invoke('db:deletePatient', id),
    export:        ()        => ipcRenderer.invoke('db:export'),
    import:        ()        => ipcRenderer.invoke('db:import'),
  },

  // ── Клиники ──
  clinics: {
    get:  ()        => ipcRenderer.invoke('clinics:get'),
    save: (clinics) => ipcRenderer.invoke('clinics:save', clinics),
  },

  // ── Системное ──
  app: {
    getVersion:  () => ipcRenderer.invoke('app:getVersion'),
    getDataPath: () => ipcRenderer.invoke('app:getDataPath'),
  },

  window: {
    minimize: () => ipcRenderer.send('window:minimize'),
    maximize: () => ipcRenderer.send('window:maximize'),
    close:    () => ipcRenderer.send('window:close'),
  },

  // ── События от main ──
  on: (channel, callback) => {
    const allowed = ['init-doctor'];
    if (allowed.includes(channel)) {
      ipcRenderer.on(channel, (_, data) => callback(data));
    }
  }
});
