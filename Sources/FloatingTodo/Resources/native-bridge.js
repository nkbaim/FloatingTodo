(() => {
  'use strict';

  const send = (type, payload = {}) => {
    const handler = window.webkit?.messageHandlers?.native;
    if (handler) handler.postMessage({ type, ...payload });
  };

  let position = { x: 0, y: 0 };
  let shortcutCallback = null;
  const deepSeekRequests = new Map();
  const reminderRequests = new Map();
  const autoLaunchKey = 'floatingtodo.autoLaunch';
  const backupFolderKey = 'floatingtodo.backupFolder';
  const deepSeekKeyKey = 'floatingtodo.deepseekApiKey';

  const notifyDeepSeekKeyStatus = message => {
    document.dispatchEvent(new CustomEvent('ft-deepseek-key-status', {
      detail: { success: true, hasKey: Boolean(localStorage.getItem(deepSeekKeyKey)), message }
    }));
  };

  const reminderRequest = (type, payload = {}, timeoutMs = 30000) => {
    const requestID = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reminderRequests.delete(requestID);
        reject(new Error('提醒事项请求超时，请重试'));
      }, timeoutMs);
      reminderRequests.set(requestID, { resolve, reject, timeout });
      send(type, { requestID, ...payload });
    });
  };

  const currentLayout = () => {
    if (document.getElementById('inspirationOverlay')?.classList.contains('show')) return 'inspiration';
    if (document.getElementById('pomodoroOverlay')?.classList.contains('show')) return 'pomodoro';
    if (document.getElementById('calendarOverlay')?.classList.contains('show')) return 'calendar';
    if (document.getElementById('settingsOverlay')?.classList.contains('show')) return 'settings';
    if (document.getElementById('aiOverlay')?.classList.contains('show')) return 'ai';
    if (!document.body.classList.contains('ft-collapsed')) return 'panel';
    return 'collapsed';
  };

  window.api = {
    setPanelOpen(open) {
      send('layout', { mode: open ? 'panel' : 'collapsed' });
    },
    setIgnoreMouse() {},
    getWinPos() { return Promise.resolve({ ...position }); },
    moveWin(x, y) { send('moveWindow', { x, y }); },
    moveWinEnd() { send('moveWindowEnd'); },
    getAutoLaunch() { return Promise.resolve(localStorage.getItem(autoLaunchKey) === 'true'); },
    setAutoLaunch(enabled) {
      localStorage.setItem(autoLaunchKey, String(Boolean(enabled)));
      send('autoLaunch', { enabled: Boolean(enabled) });
    },
    registerGlobalShortcuts(shortcuts) { send('registerShortcuts', { shortcuts }); },
    onGlobalShortcut(callback) { shortcutCallback = callback; },
    saveText(content, name) { send('saveFile', { content, name }); },
    importText() { send('importFile'); },
    copyText(text) { send('copyText', { text }); },
    getBackupFolder() { return Promise.resolve(localStorage.getItem(backupFolderKey) || ''); },
    chooseBackupFolder() { send('chooseBackupFolder'); },
    clearBackupFolder() { send('clearBackupFolder'); },
    autoBackup(content) { send('backupData', { content }); },
    getReminderAccessStatus() { return reminderRequest('reminderAccessStatus'); },
    requestReminderAccess() { return reminderRequest('requestReminderAccess', {}, 120000); },
    syncReminders(todos, deletedItems) {
      return reminderRequest('syncReminders', { todos, deletedItems });
    },
    getDeepSeekKeyStatus() { notifyDeepSeekKeyStatus(''); },
    setDeepSeekKey(key) {
      const value = String(key || '').trim();
      if (value) localStorage.setItem(deepSeekKeyKey, value);
      else localStorage.removeItem(deepSeekKeyKey);
      notifyDeepSeekKeyStatus(value ? 'API Key 已保存到本机应用配置' : 'API Key 已移除');
    },
    callDeepSeek(messages) {
      const requestID = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          deepSeekRequests.delete(requestID);
          reject(new Error('DeepSeek 请求超时，请重试'));
        }, 75000);
        deepSeekRequests.set(requestID, { resolve, reject, timeout });
        send('callDeepSeek', { requestID, messages, apiKey: localStorage.getItem(deepSeekKeyKey) || '' });
      });
    }
  };

  window.__ftSetShellExpanded = () => send('layout', { mode: currentLayout() });
  window.__ftGetDragBase = () => ({ ...position });
  window.__ftNativeUpdatePosition = (x, y) => { position = { x, y }; };
  window.__ftNativeShortcut = action => shortcutCallback?.(action);
  window.__ftNativeAutoLaunch = (enabled, message = '') => {
    localStorage.setItem(autoLaunchKey, String(Boolean(enabled)));
    document.dispatchEvent(new CustomEvent('ft-auto-launch', { detail: { enabled, message } }));
  };
  window.__ftNativeShortcutRegistration = (success, message = '') => {
    document.dispatchEvent(new CustomEvent('ft-shortcut-registration', { detail: { success, message } }));
  };
  window.__ftNativeBackupFolder = (path = '') => {
    if (path) localStorage.setItem(backupFolderKey, path);
    else localStorage.removeItem(backupFolderKey);
    document.dispatchEvent(new CustomEvent('ft-backup-folder', { detail: { path } }));
  };
  window.__ftNativeBackupStatus = (success, message = '') => {
    document.dispatchEvent(new CustomEvent('ft-backup-status', { detail: { success, message } }));
  };
  window.__ftNativeImportData = (content = '', error = '') => {
    document.dispatchEvent(new CustomEvent('ft-import-data', { detail: { content, error } }));
  };
  window.__ftNativeDeepSeekResult = (requestID, content = '', error = '') => {
    const pending = deepSeekRequests.get(requestID);
    if (!pending) return;
    clearTimeout(pending.timeout);
    deepSeekRequests.delete(requestID);
    if (error) pending.reject(new Error(error));
    else pending.resolve(content);
  };
  window.__ftNativeReminderResult = (requestID, result = {}, error = '') => {
    const pending = reminderRequests.get(requestID);
    if (pending) {
      clearTimeout(pending.timeout);
      reminderRequests.delete(requestID);
      if (error) pending.reject(new Error(error));
      else pending.resolve(result);
    }
    document.dispatchEvent(new CustomEvent('ft-reminder-result', { detail: { result, error } }));
  };
  window.__ftNativeReminderStoreChanged = () => {
    document.dispatchEvent(new CustomEvent('ft-reminder-store-changed'));
  };
})();
