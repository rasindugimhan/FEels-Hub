// Campus Calendar Hub - Frontend Logic

// App State
let state = {
  settings: {
    url: "",
    theme: "dark",
    reminderWindow: 30
  },
  events: [],
  lastSync: null,
  currentMonth: new Date(),
  selectedDate: new Date(),
  taskNoteCategories: [],
  taskNoteTasks: []
};

// DOM Elements
const navItems = document.querySelectorAll('.nav-item');
const tabPanes = document.querySelectorAll('.tab-pane');
const pageTitle = document.getElementById('page-title');

const syncStatusDot = document.getElementById('sync-status-dot');
const syncStatusText = document.getElementById('sync-status-text');
const lastSyncTimeText = document.getElementById('last-sync-time');
const syncNowBtn = document.getElementById('sync-now-btn');

// Calendar Elements
const calendarMonthYear = document.getElementById('calendar-month-year');
const calendarDaysGrid = document.getElementById('calendar-days');
const prevMonthBtn = document.getElementById('prev-month-btn');
const nextMonthBtn = document.getElementById('next-month-btn');
const dayDetailsPanel = document.getElementById('day-details-panel');
const selectedDateTitle = document.getElementById('selected-date-title');
const selectedDateEvents = document.getElementById('selected-date-events');
const closePanelBtn = document.getElementById('close-panel-btn');

// Agenda Elements
const agendaList = document.getElementById('agenda-list');
const searchInput = document.getElementById('search-events-input');
const filterSelect = document.getElementById('filter-sync-status');

// Settings Elements
const urlInput = document.getElementById('ical-url-input');
const taskNotePathInput = document.getElementById('tasknote-path-input');
const reminderSelect = document.getElementById('reminder-window-select');
const themeSelect = document.getElementById('theme-select');
const saveSettingsBtn = document.getElementById('save-settings-btn');

// Initialization
document.addEventListener('DOMContentLoaded', async () => {
  setupNavigation();
  setupSettingsHandlers();
  setupCalendarHandlers();
  setupAgendaHandlers();
  setupTaskNoteActionHandlers();
  
  // Load local state and sync status
  await loadApplicationData();
  
  // Fetch latest TaskNote categories & tasks
  await loadTaskNoteData();
  
  // Render views
  renderAllViews();
  
  // Auto-sync any pending upcoming events to TaskNote
  await autoSyncPendingEvents();
  
  // Listen for sync status updates from the main process
  window.api.onSyncStatus((status) => {
    updateSyncStatusUI(status);
    if (status === 'success') {
      loadApplicationData().then(() => {
        loadTaskNoteData().then(async () => {
          renderAllViews();
          await autoSyncPendingEvents();
        });
      });
    }
  });

  // Periodically reload TaskNote data to verify if tasks were checked off or added externally
  setInterval(async () => {
    await loadTaskNoteData();
    renderAllViews();
  }, 15000);
});

// Load App Data from local JSON database
async function loadApplicationData() {
  const localData = await window.api.getCalendarData();
  if (localData) {
    state.settings = localData.settings || state.settings;
    state.events = localData.events || [];
    state.lastSync = localData.lastSync;
    
    // Apply theme
    applyTheme(state.settings.theme);
  }
}

// Fetch categories and tasks from TaskNote app
async function loadTaskNoteData() {
  const taskNoteData = await window.api.getTaskNoteData();
  if (taskNoteData) {
    state.taskNoteCategories = taskNoteData.categories || [];
    state.taskNoteTasks = taskNoteData.tasks || [];
  }
}

function applyTheme(theme) {
  document.body.classList.remove('theme-dark', 'theme-light');
  document.body.classList.add(`theme-${theme}`);
}

function renderAllViews() {
  renderSyncWidget();
  renderCalendar();
  renderAgenda();
  populateSettingsForm();
}

// Navigation Tab Management
function setupNavigation() {
  navItems.forEach(item => {
    item.addEventListener('click', () => {
      // Remove active from all nav buttons
      navItems.forEach(nav => nav.classList.remove('active'));
      // Add active to current button
      item.classList.add('active');
      
      const tabId = item.getAttribute('data-tab');
      
      // Hide all panels
      tabPanes.forEach(pane => pane.classList.remove('active'));
      // Show matching panel
      const targetPane = document.getElementById(tabId);
      if (targetPane) {
        targetPane.classList.add('active');
      }
      
      // Update topbar title
      pageTitle.textContent = item.textContent.trim();
    });
  });
}

// Sync Widget rendering and handlers
function renderSyncWidget() {
  if (state.lastSync) {
    const diffMs = Date.now() - state.lastSync;
    const diffMins = Math.floor(diffMs / 60000);
    
    if (diffMins < 1) {
      lastSyncTimeText.textContent = "Last sync: Just now";
    } else if (diffMins < 60) {
      lastSyncTimeText.textContent = `Last sync: ${diffMins} min${diffMins > 1 ? 's' : ''} ago`;
    } else {
      const hours = Math.floor(diffMins / 60);
      lastSyncTimeText.textContent = `Last sync: ${hours} hour${hours > 1 ? 's' : ''} ago`;
    }
  } else {
    lastSyncTimeText.textContent = "Last sync: Never";
  }
}

function updateSyncStatusUI(status) {
  syncStatusDot.className = 'status-dot';
  
  if (status === 'syncing') {
    syncStatusDot.classList.add('yellow');
    syncStatusText.textContent = 'Syncing...';
    syncNowBtn.disabled = true;
    syncNowBtn.style.opacity = '0.6';
  } else if (status === 'success') {
    syncStatusDot.classList.add('green');
    syncStatusText.textContent = 'Synced';
    syncNowBtn.disabled = false;
    syncNowBtn.style.opacity = '1';
  } else if (status.startsWith('error')) {
    syncStatusDot.classList.add('red');
    syncStatusText.textContent = 'Sync Failed';
    syncNowBtn.disabled = false;
    syncNowBtn.style.opacity = '1';
    
    // Display error message
    const errorMsg = status.replace('error: ', '');
    window.api.showNotification("Calendar Sync Failed", errorMsg);
  }
}

function setupSettingsHandlers() {
  syncNowBtn.addEventListener('click', async () => {
    updateSyncStatusUI('syncing');
    await window.api.syncCalendar();
  });
  
  saveSettingsBtn.addEventListener('click', async () => {
    const settings = {
      url: urlInput.value.trim(),
      reminderWindow: parseInt(reminderSelect.value, 10),
      theme: themeSelect.value,
      taskNotePath: taskNotePathInput ? taskNotePathInput.value.trim() : ""
    };
    
    if (!settings.url) {
      alert("Calendar export URL cannot be empty.");
      return;
    }
    
    const updated = await window.api.saveSettings(settings);
    if (updated) {
      state.settings = updated.settings;
      applyTheme(state.settings.theme);
      window.api.showNotification("Settings Saved", "Your synchronization preferences have been updated.");
      
      // Dynamic verification of TaskNote connection with new custom path
      if (typeof checkAndUpdateTaskNoteStatus === 'function') {
        await checkAndUpdateTaskNoteStatus();
      }
      
      // Auto sync after setting new URL
      updateSyncStatusUI('syncing');
      await window.api.syncCalendar();
    }
  });

  const githubLink = document.getElementById('author-github');
  const telegramLink = document.getElementById('author-telegram');
  if (githubLink) {
    githubLink.addEventListener('click', (e) => {
      e.preventDefault();
      window.api.openExternal('https://github.com/rasindugimhan');
    });
  }
  if (telegramLink) {
    telegramLink.addEventListener('click', (e) => {
      e.preventDefault();
      window.api.openExternal('https://t.me/rasindugimhan');
    });
  }
}

function populateSettingsForm() {
  urlInput.value = state.settings.url || "";
  if (taskNotePathInput) {
    taskNotePathInput.value = state.settings.taskNotePath || "";
  }
  reminderSelect.value = state.settings.reminderWindow || "30";
  themeSelect.value = state.settings.theme || "dark";
}

// Calendar View Logic
function setupCalendarHandlers() {
  prevMonthBtn.addEventListener('click', () => {
    state.currentMonth.setMonth(state.currentMonth.getMonth() - 1);
    renderCalendar();
  });

  nextMonthBtn.addEventListener('click', () => {
    state.currentMonth.setMonth(state.currentMonth.getMonth() + 1);
    renderCalendar();
  });
  
  closePanelBtn.addEventListener('click', () => {
    dayDetailsPanel.classList.add('hidden');
  });
}

function renderCalendar() {
  const month = state.currentMonth.getMonth();
  const year = state.currentMonth.getFullYear();
  
  // Format Month Title
  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  calendarMonthYear.textContent = `${monthNames[month]} ${year}`;
  
  calendarDaysGrid.innerHTML = '';
  
  // Get first day of month and total days
  const firstDayIndex = new Date(year, month, 1).getDay();
  const totalDays = new Date(year, month + 1, 0).getDate();
  const prevMonthTotalDays = new Date(year, month, 0).getDate();
  
  // Render Prev Month trailing days
  for (let i = firstDayIndex - 1; i >= 0; i--) {
    const dayNum = prevMonthTotalDays - i;
    const dateObj = new Date(year, month - 1, dayNum);
    createDayCell(dayNum, dateObj, true);
  }
  
  // Render Current Month days
  const today = new Date();
  for (let i = 1; i <= totalDays; i++) {
    const dateObj = new Date(year, month, i);
    const isToday = dateObj.getDate() === today.getDate() && 
                    dateObj.getMonth() === today.getMonth() && 
                    dateObj.getFullYear() === today.getFullYear();
    createDayCell(i, dateObj, false, isToday);
  }
  
  // Render Next Month leading days
  const gridCells = calendarDaysGrid.children.length;
  const remainingCells = 42 - gridCells; // 6 rows of 7 days
  for (let i = 1; i <= remainingCells; i++) {
    const dateObj = new Date(year, month + 1, i);
    createDayCell(i, dateObj, true);
  }
  
  // Refresh drawer details if it's currently open
  if (!dayDetailsPanel.classList.contains('hidden')) {
    renderDayDetails(state.selectedDate);
  }
}

function createDayCell(dayNum, dateObj, isOtherMonth, isToday = false) {
  const cell = document.createElement('div');
  cell.className = 'cal-day';
  if (isOtherMonth) cell.classList.add('other-month');
  if (isToday) cell.classList.add('today');
  
  cell.innerHTML = `<span class="day-number">${dayNum}</span>`;
  
  // Check for events on this date
  const dateEvents = getEventsForDate(dateObj);
  
  if (dateEvents.length > 0) {
    const dotsContainer = document.createElement('div');
    dotsContainer.className = 'day-events-dots';
    
    dateEvents.slice(0, 4).forEach(event => {
      const dot = document.createElement('span');
      dot.className = 'event-dot';
      
      if (isEventSynced(event)) {
        dot.classList.add('synced');
      }
      dotsContainer.appendChild(dot);
    });
    
    cell.appendChild(dotsContainer);
  }
  
  cell.addEventListener('click', () => {
    state.selectedDate = dateObj;
    // Highlight selected cell
    document.querySelectorAll('.cal-day').forEach(c => c.style.borderColor = '');
    cell.style.borderColor = 'var(--accent-secondary)';
    
    renderDayDetails(dateObj);
  });
  
  calendarDaysGrid.appendChild(cell);
}

function getEventsForDate(date) {
  const dateString = date.toDateString();
  return state.events.filter(event => {
    if (!event.start) return false;
    return new Date(event.start).toDateString() === dateString;
  });
}

function getEventCourseCode(event) {
  // 1. Check categories for a match like CO1030 or EE1810
  if (event.categories && Array.isArray(event.categories)) {
    for (const cat of event.categories) {
      const match = cat.match(/\b([A-Z]{2,4}\d{4})\b/i);
      if (match) {
        return match[1].toUpperCase();
      }
    }
  }
  // 2. Check summary for a match
  if (event.summary) {
    const match = event.summary.match(/\b([A-Z]{2,4}\d{4})\b/i);
    if (match) {
      return match[1].toUpperCase();
    }
  }
  // 3. Fallback: Check description for a match
  if (event.description) {
    const match = event.description.match(/\b([A-Z]{2,4}\d{4})\b/i);
    if (match) {
      return match[1].toUpperCase();
    }
  }
  return null;
}

function formatTaskTitleForSync(event) {
  const courseCode = getEventCourseCode(event);
  if (courseCode) {
    // Check if the summary already starts with the course code (with or without brackets)
    const normalizedSummary = event.summary.trim();
    const startsWithCode = new RegExp(`^\\[?${courseCode}\\]?\\b`, 'i').test(normalizedSummary);
    if (!startsWithCode) {
      return `[${courseCode}] ${normalizedSummary}`;
    }
  }
  return event.summary.trim();
}

function isEvaluationEvent(event) {
  const summary = (event.summary || '').toLowerCase();
  const desc = (event.description || '').toLowerCase();
  return /teacher'?s?\s*evaluation|course'?s?\s*evaluation/i.test(summary) || 
         /teacher'?s?\s*evaluation|course'?s?\s*evaluation/i.test(desc);
}

function isEventSynced(event) {
  if (!state.taskNoteTasks || state.taskNoteTasks.length === 0) return false;
  if (!event.start) return false;
  
  const eventDateString = new Date(event.start).toDateString();
  const formattedSyncedTitle = formatTaskTitleForSync(event).toLowerCase();
  const originalTitle = event.summary.trim().toLowerCase();
  
  return state.taskNoteTasks.some(task => {
    const taskTitle = task.title.trim().toLowerCase();
    
    // An event is synced if the task title matches either the formatted title or the original title
    const titleMatches = (taskTitle === formattedSyncedTitle) || (taskTitle === originalTitle);
    
    return titleMatches &&
           task.customReminder && 
           new Date(task.customReminder).toDateString() === eventDateString;
  });
}

async function autoSyncPendingEvents() {
  if (!state.events || state.events.length === 0) return;
  
  const now = new Date();
  let syncCount = 0;
  
  for (const event of state.events) {
    // Skip teacher and course evaluations
    if (isEvaluationEvent(event)) continue;

    // Check if event is in the past
    if (event.end) {
      if (new Date(event.end) < now) continue;
    } else if (event.start) {
      if (new Date(event.start) < now) continue;
    }
    
    // Check if it's already synced
    if (isEventSynced(event)) continue;
    
    // Construct task representation
    const startDate = event.start ? new Date(event.start) : null;
    let customReminder = null;
    if (startDate) {
      const yyyy = startDate.getFullYear();
      const MM = String(startDate.getMonth() + 1).padStart(2, '0');
      const dd = String(startDate.getDate()).padStart(2, '0');
      const hh = String(startDate.getHours()).padStart(2, '0');
      const mm = String(startDate.getMinutes()).padStart(2, '0');
      const ss = String(startDate.getSeconds()).padStart(2, '0');
      customReminder = `${yyyy}-${MM}-${dd}T${hh}:${mm}:${ss}`;
    }
    
    // Automatic category matching
    let categoryId = "";
    const courseCode = getEventCourseCode(event);
    if (courseCode && state.taskNoteCategories) {
      const matchingCat = state.taskNoteCategories.find(cat => 
        cat.name.trim().toLowerCase() === courseCode.toLowerCase() ||
        cat.name.trim().toLowerCase().includes(courseCode.toLowerCase())
      );
      if (matchingCat) {
        categoryId = matchingCat.id;
      }
    }
    
    const taskPayload = {
      title: formatTaskTitleForSync(event),
      customReminder: customReminder,
      categoryId: categoryId
    };
    
    const res = await window.api.syncToTaskNote(taskPayload);
    if (res && res.success) {
      syncCount++;
    }
  }
  
  if (syncCount > 0) {
    // Re-load TaskNote tasks state and refresh
    await loadTaskNoteData();
    renderAllViews();
    window.api.showNotification("Auto Sync Completed", `${syncCount} new upcoming event(s) auto-added to TaskNote.`);
  }
}

function renderDayDetails(date) {
  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  
  selectedDateTitle.textContent = `${dayNames[date.getDay()]}, ${monthNames[date.getMonth()]} ${date.getDate()}`;
  selectedDateEvents.innerHTML = '';
  
  const dateEvents = getEventsForDate(date);
  
  if (dateEvents.length === 0) {
    selectedDateEvents.innerHTML = `
      <div class="no-events-placeholder">
        <p>No events scheduled for this day</p>
      </div>
    `;
  } else {
    dateEvents.forEach(event => {
      const item = document.createElement('div');
      item.className = 'panel-event-item';
      
      const timeStr = event.start ? new Date(event.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'All Day';
      const isSynced = isEventSynced(event);
      
      item.innerHTML = `
        <h4 style="color: ${isSynced ? 'var(--accent-success)' : 'var(--text-main)'}">${event.summary}</h4>
        <div class="panel-event-time">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
          ${timeStr} ${isSynced ? '• <span style="color:var(--accent-success)">Synced to TaskNote</span>' : ''}
        </div>
      `;
      
      item.addEventListener('click', () => {
        // Switch to agenda tab, set filters, and scroll to event
        const agendaTabBtn = document.getElementById('nav-agenda-btn');
        agendaTabBtn.click();
        
        searchInput.value = event.summary;
        renderAgenda();
      });
      
      selectedDateEvents.appendChild(item);
    });
  }
  
  dayDetailsPanel.classList.remove('hidden');
}

// Agenda View Logic
function setupAgendaHandlers() {
  searchInput.addEventListener('input', renderAgenda);
  filterSelect.addEventListener('change', renderAgenda);
}

function renderAgenda() {
  agendaList.innerHTML = '';
  
  const searchVal = searchInput.value.toLowerCase().trim();
  const filterVal = filterSelect.value;
  const now = new Date();
  
  // Sort events chronologically (upcoming first)
  const filteredEvents = state.events.filter(event => {
    // Exclude past activities
    if (event.end) {
      if (new Date(event.end) < now) return false;
    } else if (event.start) {
      if (new Date(event.start) < now) return false;
    }

    // Search filter
    if (searchVal && !event.summary.toLowerCase().includes(searchVal) && !(event.description && event.description.toLowerCase().includes(searchVal))) {
      return false;
    }
    
    // Status filter
    const isSynced = isEventSynced(event);
    if (filterVal === 'synced' && !isSynced) return false;
    if (filterVal === 'pending' && isSynced) return false;
    
    return true;
  }).sort((a, b) => {
    if (!a.start) return 1;
    if (!b.start) return -1;
    return new Date(a.start).getTime() - new Date(b.start).getTime();
  });
  
  if (filteredEvents.length === 0) {
    agendaList.innerHTML = `
      <div class="no-events-placeholder" style="padding: 60px 0;">
        <p>No upcoming events found matching criteria</p>
      </div>
    `;
    return;
  }
  
  filteredEvents.forEach(event => {
    const card = document.createElement('div');
    const isSynced = isEventSynced(event);
    card.className = `agenda-card ${isSynced ? 'synced' : 'pending'}`;
    
    const startDate = event.start ? new Date(event.start) : null;
    const endDate = event.end ? new Date(event.end) : null;
    
    let timeStr = "All Day";
    if (startDate) {
      timeStr = startDate.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) + ' at ' + 
                startDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      if (endDate && endDate.toDateString() === startDate.toDateString()) {
        timeStr += ' - ' + endDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      }
    }
    
    let descHtml = "";
    if (event.description) {
      descHtml = `<div class="agenda-card-desc">${event.description}</div>`;
    }
    
    let locationHtml = "";
    if (event.location) {
      locationHtml = `
        <div class="meta-pill location">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a8 8 0 0 0-8 8c0 5.25 8 12 8 12s8-6.75 8-12a8 8 0 0 0-8-8z"></path><circle cx="12" cy="10" r="3"></circle></svg>
          ${event.location}
        </div>
      `;
    }
    
    // Category Selector Options for TaskNote integration
    let categoriesOptionsHtml = '<option value="">(None)</option>';
    state.taskNoteCategories.forEach(cat => {
      categoriesOptionsHtml += `<option value="${cat.id}">${cat.name}</option>`;
    });
    
    const isEvaluation = isEvaluationEvent(event);
    
    let syncBarHtml = "";
    if (!isEvaluation) {
      syncBarHtml = `
        <div class="sync-action-bar">
          <div class="sync-options">
            <label>Add to TaskNote category:</label>
            <select class="sync-category-select" ${isSynced ? 'disabled' : ''}>
              ${categoriesOptionsHtml}
            </select>
          </div>
          <button class="sync-action-btn ${isSynced ? 'synced' : ''}" ${isSynced ? 'disabled' : ''}>
            ${isSynced ? `
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
              Synced
            ` : `
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"></path></svg>
              Add to TaskNote
            `}
          </button>
        </div>
      `;
    } else {
      syncBarHtml = `
        <div class="sync-action-bar" style="justify-content: flex-end; opacity: 0.6;">
          <span style="font-size: 0.85rem; font-style: italic; color: var(--text-muted); display: flex; align-items: center; gap: 5px;">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--text-muted)"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
            Evaluation task (not synced to TaskNote)
          </span>
        </div>
      `;
    }
    
    card.innerHTML = `
      <div class="agenda-card-header">
        <div>
          <h3 class="agenda-card-title">${event.summary}</h3>
          <div class="agenda-card-time">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
            ${timeStr}
          </div>
        </div>
      </div>
      
      ${descHtml}
      
      <div class="agenda-card-meta">
        ${locationHtml}
        ${event.categories ? event.categories.map(c => `
          <div class="meta-pill category-tag">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>
            ${c}
          </div>
        `).join('') : ''}
      </div>
      
      ${syncBarHtml}
    `;
    
    // Add Sync Handler
    if (!isSynced && !isEvaluation) {
      const syncBtn = card.querySelector('.sync-action-btn');
      const catSelect = card.querySelector('.sync-category-select');
      
      syncBtn.addEventListener('click', async () => {
        syncBtn.disabled = true;
        syncBtn.textContent = 'Syncing...';
        
        // Construct task representation
        // Moodle export dates are ISO, we slice them up for customReminder format: YYYY-MM-DDTHH:MM:SS
        let customReminder = null;
        if (startDate) {
          const yyyy = startDate.getFullYear();
          const MM = String(startDate.getMonth() + 1).padStart(2, '0');
          const dd = String(startDate.getDate()).padStart(2, '0');
          const hh = String(startDate.getHours()).padStart(2, '0');
          const mm = String(startDate.getMinutes()).padStart(2, '0');
          const ss = String(startDate.getSeconds()).padStart(2, '0');
          customReminder = `${yyyy}-${MM}-${dd}T${hh}:${mm}:${ss}`;
        }
        
        const taskPayload = {
          title: formatTaskTitleForSync(event),
          customReminder: customReminder,
          categoryId: catSelect.value
        };
        
        const res = await window.api.syncToTaskNote(taskPayload);
        
        if (res.success) {
          window.api.showNotification("Task Synchronized", `"${event.summary}" was added to TaskNote.`);
          
          // Re-load TaskNote tasks state and refresh
          await loadTaskNoteData();
          renderAllViews();
        } else {
          syncBtn.disabled = false;
          syncBtn.innerHTML = `
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"></path></svg>
            Add to TaskNote
          `;
          alert(`Sync failed: ${res.error}`);
        }
      });
    }
    
    agendaList.appendChild(card);
  });
}

// TaskNote Status, Launcher & Installer Integration Controller
let taskNoteInstalled = false;

async function checkAndUpdateTaskNoteStatus() {
  taskNoteInstalled = await window.api.checkTaskNoteInstalled();
  const badge = document.getElementById('tasknote-badge');
  const actionBtn = document.getElementById('tasknote-action-btn');
  const actionText = document.getElementById('tasknote-action-text');
  
  if (!badge || !actionBtn || !actionText) return;
  
  if (taskNoteInstalled) {
    // Installed state styling
    badge.className = 'integration-badge';
    badge.innerHTML = '<span class="pulse-dot"></span> TaskNote Connected';
    
    actionBtn.className = 'glass-action-btn';
    actionText.textContent = 'Open TaskNote Widget';
    actionBtn.querySelector('svg').innerHTML = `
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
      <polyline points="15 3 21 3 21 9"></polyline>
      <line x1="10" y1="14" x2="21" y2="3"></line>
    `;
  } else {
    // Uninstalled/Not Detected state styling
    badge.className = 'integration-badge uninstalled-badge';
    badge.innerHTML = '<span class="pulse-dot"></span> TaskNote Not Detected';
    
    actionBtn.className = 'glass-action-btn install-state';
    actionText.textContent = 'Install TaskNote';
    actionBtn.querySelector('svg').innerHTML = `
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
      <polyline points="7 10 12 15 17 10"></polyline>
      <line x1="12" y1="15" x2="12" y2="3"></line>
    `;
  }
}

function setupTaskNoteActionHandlers() {
  const actionBtn = document.getElementById('tasknote-action-btn');
  if (!actionBtn) return;
  
  actionBtn.addEventListener('click', async () => {
    if (taskNoteInstalled) {
      const res = await window.api.launchTaskNote();
      if (res && res.success) {
        window.api.showNotification("TaskNote Launched", "Opening TaskNote application...");
      } else {
        alert(res.error || "Failed to launch TaskNote.");
      }
    } else {
      window.api.showNotification("Starting Installation", "Running TaskNote setup installer...");
      const res = await window.api.installTaskNote();
      if (!res || !res.success) {
        alert(res.error || "Failed to start TaskNote installer.");
      }
    }
  });
  
  // Execute checks immediately
  checkAndUpdateTaskNoteStatus();
  
  // Real-time automatic polling check every 3 seconds to transition UI state dynamically
  setInterval(checkAndUpdateTaskNoteStatus, 3000);
}

