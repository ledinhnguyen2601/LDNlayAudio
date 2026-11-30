'use strict';

const { app, BrowserWindow } = require('electron');
const path = require('path');

// Đảm bảo tên app & userData cố định trên Windows để IndexedDB (LDNlayDB) không bị mất giữa các lần mở
app.setName('LDNlay');
app.setAppUserModelId('com.ldnlay.soundboard');
app.setPath('userData', path.join(app.getPath('appData'), 'LDNlay'));

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    title: 'LDNlay – Bảng Phát Âm Thanh Sự Kiện',
    width: 1280,
    height: 760,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#0d131f',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, 'dist-web', 'index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

