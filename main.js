const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');


// ── Путь к файлам (работает и в dev, и после сборки) ──────
function appFile(...parts) {
  const base = app.isPackaged
    ? path.join(process.resourcesPath, 'app')
    : __dirname;
  return path.join(base, ...parts);
}

// ── Пути к данным ──────────────────────────────────────────
const DATA_DIR = app.getPath('userData');
const DOCTORS_FILE  = path.join(DATA_DIR, 'doctors.json');
const PATIENTS_FILE = path.join(DATA_DIR, 'patients.json');
const CLINICS_FILE  = path.join(DATA_DIR, 'clinics.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

function ensureFile(filePath, defaultValue) {
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(defaultValue, null, 2), 'utf8');
  }
}

function readJSON(filePath, defaultValue) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch { return defaultValue; }
}

function writeJSON(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

// ── Инициализация файлов данных ────────────────────────────
function initDataFiles() {
  ensureFile(DOCTORS_FILE,  []);
  ensureFile(PATIENTS_FILE, []);
  ensureFile(CLINICS_FILE,  ['Стоматологическая клиника "Орхидея"', 'Направляет врач лично']);
  ensureFile(SETTINGS_FILE, { theme: 'light', lastDoctor: null });
}

// ── Windows ────────────────────────────────────────────────
let loginWin = null;
let mainWin  = null;

function createLoginWindow() {
  loginWin = new BrowserWindow({
    width: 480,
    height: 600,
    resizable: false,
    frame: false,
    center: true,
    title: 'DentLogic Clinic',
    webPreferences: {
      preload: appFile('preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false
    }
  });

  const loginPath = appFile('src', 'login.html');
  loginWin.loadFile(loginPath).catch(err => {
    dialog.showErrorBox('Ошибка загрузки', 'Не найден файл: ' + loginPath + '\n' + err.message);
  });

  loginWin.webContents.on('did-fail-load', (e, code, desc, url) => {
    dialog.showErrorBox('Ошибка рендера', `code=${code}\ndesc=${desc}\nurl=${url}`);
  });
}

function createMainWindow(doctor) {
  mainWin = new BrowserWindow({
    width: 1280,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: `DentLogic Clinic — ${doctor.name}`,
    webPreferences: {
      preload: appFile('preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false
    }
  });

  const appPath = appFile('src', 'app.html');
  mainWin.loadFile(appPath).catch(err => {
    dialog.showErrorBox('Ошибка загрузки', 'Не найден файл: ' + appPath + '\n' + err.message);
  });

  // Передаём данные врача после загрузки
  mainWin.webContents.once('did-finish-load', () => {
    mainWin.webContents.send('init-doctor', doctor);
  });

  mainWin.on('closed', () => { mainWin = null; });
}

// ── App lifecycle ──────────────────────────────────────────
app.whenReady().then(() => {
  initDataFiles();
  createLoginWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createLoginWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ── IPC: Авторизация ───────────────────────────────────────
ipcMain.handle('auth:getDoctors', () => readJSON(DOCTORS_FILE, []));

ipcMain.handle('auth:login', (_, { id, pin }) => {
  const doctors = readJSON(DOCTORS_FILE, []);
  const doctor = doctors.find(d => d.id === id);
  if (!doctor) return { ok: false, error: 'Врач не найден' };
  if (doctor.pin !== pin) return { ok: false, error: 'Неверный PIN' };
  return { ok: true, doctor };
});

ipcMain.handle('auth:addDoctor', (_, { name, pin, email }) => {
  const doctors = readJSON(DOCTORS_FILE, []);
  const id = Date.now().toString();
  doctors.push({ id, name, pin, email });
  writeJSON(DOCTORS_FILE, doctors);
  return { ok: true, id };
});

ipcMain.handle('auth:deleteDoctor', (_, { id, pin }) => {
  const doctors = readJSON(DOCTORS_FILE, []);
  const doctor = doctors.find(d => d.id === id);
  if (!doctor || doctor.pin !== pin) return { ok: false, error: 'Неверный PIN' };
  writeJSON(DOCTORS_FILE, doctors.filter(d => d.id !== id));
  return { ok: true };
});

ipcMain.on('auth:openMain', (_, doctor) => {
  createMainWindow(doctor);
  if (loginWin) { loginWin.close(); loginWin = null; }
});

ipcMain.on('auth:logout', () => {
  if (mainWin) { mainWin.close(); mainWin = null; }
  createLoginWindow();
});

// ── IPC: Пациенты ──────────────────────────────────────────
ipcMain.handle('db:getPatients', () => readJSON(PATIENTS_FILE, []));

ipcMain.handle('db:savePatient', (_, patient) => {
  const list = readJSON(PATIENTS_FILE, []);
  const idx = list.findIndex(p => p.id === patient.id);
  if (idx >= 0) list[idx] = patient;
  else list.unshift({ ...patient, id: Date.now().toString() });
  writeJSON(PATIENTS_FILE, list);
  return { ok: true };
});

ipcMain.handle('db:deletePatient', (_, id) => {
  const list = readJSON(PATIENTS_FILE, []);
  writeJSON(PATIENTS_FILE, list.filter(p => p.id !== id));
  return { ok: true };
});

// ── IPC: Клиники ───────────────────────────────────────────
ipcMain.handle('clinics:get', () => readJSON(CLINICS_FILE, []));

ipcMain.handle('clinics:save', (_, clinics) => {
  writeJSON(CLINICS_FILE, clinics);
  return { ok: true };
});

// ── IPC: Экспорт базы ──────────────────────────────────────
ipcMain.handle('db:export', async () => {
  const { filePath } = await dialog.showSaveDialog(mainWin, {
    title: 'Экспорт базы пациентов',
    defaultPath: `DentLogic_patients_${new Date().toISOString().slice(0,10)}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (!filePath) return { ok: false };
  const data = readJSON(PATIENTS_FILE, []);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  return { ok: true, filePath };
});

ipcMain.handle('db:import', async () => {
  const { filePaths } = await dialog.showOpenDialog(mainWin, {
    title: 'Импорт базы пациентов',
    filters: [{ name: 'JSON', extensions: ['json'] }],
    properties: ['openFile']
  });
  if (!filePaths.length) return { ok: false };
  try {
    const imported = JSON.parse(fs.readFileSync(filePaths[0], 'utf8'));
    const existing = readJSON(PATIENTS_FILE, []);
    const merged = [...existing];
    for (const p of imported) {
      if (!merged.find(e => e.id === p.id)) merged.push(p);
    }
    writeJSON(PATIENTS_FILE, merged);
    return { ok: true, count: imported.length };
  } catch { return { ok: false, error: 'Ошибка чтения файла' }; }
});

// ── IPC: Системное ─────────────────────────────────────────
ipcMain.handle('app:getVersion', () => app.getVersion());
ipcMain.handle('app:getDataPath', () => DATA_DIR);

ipcMain.on('window:minimize', () => {
  const win = BrowserWindow.getFocusedWindow();
  if (win) win.minimize();
});
ipcMain.on('window:maximize', () => {
  const win = BrowserWindow.getFocusedWindow();
  if (win) win.isMaximized() ? win.unmaximize() : win.maximize();
});
ipcMain.on('window:close', () => {
  const win = BrowserWindow.getFocusedWindow();
  if (win) win.close();
});
