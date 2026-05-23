const { app, BrowserWindow, ipcMain, shell, Notification } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { parseICS } = require('./ics_parser.js');

let mainWindow = null;

// Application storage paths
const calendarAppDataDir = path.join(app.getPath('appData'), 'campus_calendar_hub');
if (!fs.existsSync(calendarAppDataDir)) {
  fs.mkdirSync(calendarAppDataDir, { recursive: true });
}

const calendarDataFile = path.join(calendarAppDataDir, 'calendar_data.json');
const taskNoteDataFile = path.join(app.getPath('appData'), 'tasknoteapp', 'task_note_data.json');

// Default Calendar Data
const defaultCalendarURL = "https://feels.pdn.ac.lk/calendar/export_execute.php?userid=4449&authtoken=a9c6fb16d18737b14ec04501729db7d8dd2971a7&preset_what=all&preset_time=month";
const defaultSettings = {
  url: defaultCalendarURL,
  theme: "dark",
  reminderWindow: 30, // minutes before event to remind
  taskNotePath: "" // custom path to TaskNote.exe or folder
};

// Initialize configuration with mock events for demonstration
if (!fs.existsSync(calendarDataFile)) {
  const mockEvents = [
    {
      uid: "mock-1@feels.pdn.ac.lk",
      summary: "Discrete Mathematics Tutorial 3",
      description: "Complete all questions in Section A and B. Submit via FEeLS.",
      start: "2026-05-23T10:00:00",
      end: "2026-05-23T12:00:00",
      location: "Lecture Theatre 2",
      categories: ["CO1020", "Discrete Mathematics"]
    },
    {
      uid: "mock-2@feels.pdn.ac.lk",
      summary: "Electronics Lab 3 Submission",
      description: "Upload your completed lab report in PDF format.",
      start: "2026-05-25T23:59:00",
      end: "2026-05-25T23:59:00",
      location: "Online Portal",
      categories: ["EE1810", "Electronics"]
    },
    {
      uid: "mock-3@feels.pdn.ac.lk",
      summary: "Data Structures Quiz 2",
      description: "Covers Trees, Binary Search Trees, and Heaps. Bring your calculators.",
      start: "2026-05-27T14:00:00",
      end: "2026-05-27T15:30:00",
      location: "Computer Lab 1",
      categories: ["CO1030", "Data Structures"]
    }
  ];

  fs.writeFileSync(calendarDataFile, JSON.stringify({
    settings: defaultSettings,
    events: mockEvents,
    lastSync: Date.now()
  }, null, 2));
}

function getLocalData() {
  try {
    return JSON.parse(fs.readFileSync(calendarDataFile, 'utf8'));
  } catch (e) {
    return { settings: defaultSettings, events: [], lastSync: null };
  }
}

function saveLocalData(data) {
  try {
    fs.writeFileSync(calendarDataFile, JSON.stringify(data, null, 2));
  } catch (e) {
    console.error("Failed to save calendar data:", e);
  }
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1050,
    height: 750,
    minWidth: 800,
    minHeight: 600,
    title: "Campus Calendar Hub",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  mainWindow.loadFile('index.html');

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Background scheduler for reminders
let notificationTracker = new Set();
function checkReminders() {
  try {
    const data = getLocalData();
    const now = new Date();
    const reminderWindowMs = (data.settings.reminderWindow || 30) * 60 * 1000;
    
    data.events.forEach(event => {
      if (!event.start) return;
      
      const eventStart = new Date(event.start);
      const timeDiff = eventStart.getTime() - now.getTime();
      
      // Trigger notification if event starts within the notification window
      // and hasn't already been notified in this session
      if (timeDiff > 0 && timeDiff <= reminderWindowMs) {
        const eventId = `${event.uid}_${eventStart.getTime()}`;
        if (!notificationTracker.has(eventId)) {
          showNotification(
            "Upcoming Event Reminder",
            `"${event.summary}" is starting in ${Math.round(timeDiff / 60000)} minutes!`
          );
          notificationTracker.add(eventId);
        }
      }
    });
  } catch (e) {
    console.error("Reminder check failed:", e);
  }
}

function showNotification(title, body) {
  if (Notification.isSupported()) {
    new Notification({ title, body }).show();
  }
}

app.whenReady().then(() => {
  createMainWindow();
  
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });

  // Run reminder checks every minute
  setInterval(checkReminders, 60000);
  // Initial check after 5 seconds
  setTimeout(checkReminders, 5000);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// IPC Handlers

// Expose internal data
ipcMain.handle('get-calendar-data', () => {
  return getLocalData();
});

// Save user settings
ipcMain.handle('save-settings', (event, settings) => {
  const data = getLocalData();
  data.settings = Object.assign({}, data.settings, settings);
  saveLocalData(data);
  return data;
});

// Fetch & parse iCal
ipcMain.handle('sync-calendar', async () => {
  const data = getLocalData();
  const url = data.settings.url || defaultCalendarURL;
  
  if (mainWindow) mainWindow.webContents.send('sync-status', 'syncing');
  
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP Error: ${response.status} ${response.statusText}`);
    }
    
    const text = await response.text();
    
    // Check if the response is HTML (e.g. login redirect)
    if (text.trim().startsWith('<!DOCTYPE html>') || text.includes('<html')) {
      throw new Error("Calendar link redirected to a login page. Please update your token in settings.");
    }
    
    const events = parseICS(text);
    
    data.events = events;
    data.lastSync = Date.now();
    saveLocalData(data);
    
    if (mainWindow) mainWindow.webContents.send('sync-status', 'success');
    return { success: true, data };
  } catch (e) {
    console.error("Failed to sync calendar feed:", e);
    if (mainWindow) mainWindow.webContents.send('sync-status', `error: ${e.message}`);
    return { success: false, error: e.message, data };
  }
});

// Fetch TaskNote app database file
ipcMain.handle('get-tasknote-data', () => {
  try {
    if (fs.existsSync(taskNoteDataFile)) {
      return JSON.parse(fs.readFileSync(taskNoteDataFile, 'utf8'));
    }
    return { tasks: [], categories: [] };
  } catch (e) {
    console.error("Failed to read TaskNote database:", e);
    return { tasks: [], categories: [] };
  }
});

// Write synced task back into TaskNote JSON database file
ipcMain.handle('sync-to-tasknote', (event, task) => {
  try {
    let taskNoteData = { tasks: [], notes: [], categories: [], settings: {} };
    
    if (fs.existsSync(taskNoteDataFile)) {
      try {
        taskNoteData = JSON.parse(fs.readFileSync(taskNoteDataFile, 'utf8'));
      } catch (e) {
        console.error("Stale or invalid TaskNote database format, overwriting...");
      }
    }
    
    // Check for duplicates in TaskNote
    const duplicate = taskNoteData.tasks.find(t => 
      t.title === task.title && 
      t.customReminder === task.customReminder
    );
    
    if (duplicate) {
      return { success: true, alreadyExists: true };
    }
    
    // Add new task
    taskNoteData.tasks.push({
      id: Date.now().toString(),
      title: task.title,
      reminders: [],
      customReminder: task.customReminder,
      done: false,
      createdAt: Date.now(),
      categoryId: task.categoryId || ""
    });
    
    fs.writeFileSync(taskNoteDataFile, JSON.stringify(taskNoteData, null, 2));
    return { success: true };
  } catch (e) {
    console.error("Failed to sync task to TaskNote:", e);
    return { success: false, error: e.message };
  }
});

ipcMain.on('open-external', (event, url) => {
  shell.openExternal(url);
});

ipcMain.on('show-notification', (event, title, body) => {
  showNotification(title, body);
});

// TaskNote Launcher & Installer IPCs
function getTaskNoteExecutablePath() {
  // 1. First check if a custom path is specified in settings
  try {
    const data = getLocalData();
    if (data && data.settings && data.settings.taskNotePath) {
      const customPath = data.settings.taskNotePath.trim();
      if (customPath && fs.existsSync(customPath)) {
        const stat = fs.statSync(customPath);
        if (stat.isDirectory()) {
          const exePath = path.join(customPath, 'TaskNote.exe');
          if (fs.existsSync(exePath)) {
            return exePath;
          }
        } else if (stat.isFile()) {
          return customPath;
        }
      }
    }
  } catch (err) {
    console.error("Error checking custom TaskNote path setting:", err);
  }

  // 2. Fall back to standard search paths, including the new M&S Softwares directories
  const home = app.getPath('home');
  const possiblePaths = [
    path.join(home, 'AppData', 'Local', 'Programs', 'tasknoteapp', 'TaskNote.exe'),
    path.join(home, 'AppData', 'Local', 'Programs', 'TaskNote', 'TaskNote.exe'),
    path.join(home, 'AppData', 'Local', 'Programs', 'task-note', 'TaskNote.exe'),
    path.join(home, 'AppData', 'Local', 'Programs', 'task-note-app', 'TaskNote.exe'),
    // M&S Softwares standard 32-bit & 64-bit Program Files installation layouts
    'C:\\Program Files (x86)\\M&S Softwares\\TaskNote\\TaskNote\\TaskNote.exe',
    'C:\\Program Files (x86)\\M&S Softwares\\TaskNote\\TaskNote.exe',
    'C:\\Program Files\\M&S Softwares\\TaskNote\\TaskNote\\TaskNote.exe',
    'C:\\Program Files\\M&S Softwares\\TaskNote\\TaskNote.exe'
  ];
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) {
      return p;
    }
  }
  return null;
}

function getTaskNoteInstallerPath() {
  const home = app.getPath('home');
  const desktop = app.getPath('desktop');
  const possiblePaths = [
    path.join(desktop, 'TaskNote Installer.exe'),
    path.join(home, 'Desktop', 'TaskNote Installer.exe'),
    path.join(home, 'OneDrive', 'Desktop', 'TaskNote Installer.exe'),
    path.join(desktop, 'TaskNote Setup 1.0.0.exe'),
    path.join(home, 'Desktop', 'TaskNote Setup 1.0.0.exe'),
    path.join(home, 'OneDrive', 'Desktop', 'TaskNote Setup 1.0.0.exe'),
    'f:\\Apps\\TaskNote\\dist\\TaskNote Setup 1.0.0.exe'
  ];
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) {
      return p;
    }
  }
  return null;
}

ipcMain.handle('check-tasknote-installed', () => {
  return getTaskNoteExecutablePath() !== null;
});

ipcMain.handle('launch-tasknote', async () => {
  const exePath = getTaskNoteExecutablePath();
  if (exePath) {
    const err = await shell.openPath(exePath);
    if (err) {
      console.error("Failed to launch TaskNote:", err);
      return { success: false, error: err };
    }
    return { success: true };
  }
  return { success: false, error: "TaskNote is not installed." };
});

ipcMain.handle('install-tasknote', async () => {
  const installerPath = getTaskNoteInstallerPath();
  if (installerPath) {
    const err = await shell.openPath(installerPath);
    if (err) {
      console.error("Failed to run TaskNote installer:", err);
      return { success: false, error: err };
    }
    return { success: true };
  }
  return { success: false, error: "TaskNote Installer not found on your Desktop. Please place 'TaskNote Installer.exe' on your Desktop." };
});

