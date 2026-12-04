import { createExtensionController, REFRESH_ALARM_NAME } from './controller.mjs';

const controller = createExtensionController({
  storage: chrome.storage.local,
  action: chrome.action,
  alarms: chrome.alarms,
  onStateUpdated(snapshot) {
    chrome.runtime.sendMessage({ type: 'state.updated', snapshot }).catch(() => {
      // No popup or side panel listener is active; ignore.
    });
  },
});

chrome.runtime.onInstalled.addListener(() => {
  void controller.initialize();
});

chrome.runtime.onStartup.addListener(() => {
  void controller.initialize();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm?.name === REFRESH_ALARM_NAME) {
    void controller.refreshState({ refresh: true });
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;
  if (!['geo.get', 'geo.refresh', 'prefs.set', 'state.snapshot'].includes(message.type)) {
    return false;
  }
  controller.handleMessage(message)
    .then((res) => sendResponse(res))
    .catch((err) => sendResponse({ error: err?.message || '操作失败' }));
  return true;
});
