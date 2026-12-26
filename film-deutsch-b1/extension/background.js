chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('study.html') });
});

// The badge shows how many subtitle lines are saved for the film in that tab.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type !== 'count' || !sender.tab) return;
  chrome.action.setBadgeBackgroundColor({ color: '#1f6f54' });
  chrome.action.setBadgeText({ tabId: sender.tab.id, text: String(msg.count) });
});
