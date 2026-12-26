const badge = (tabId, text, color = '#1f6f54') => {
  chrome.action.setBadgeBackgroundColor({ tabId, color });
  chrome.action.setBadgeText({ tabId, text });
};

chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: chrome.runtime.getURL('study.html') }));

// While a film plays, the badge shows how many subtitle lines are saved.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type === 'count' && sender.tab) badge(sender.tab.id, String(msg.count));
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'save', title: 'Save “%s” to my German notes', contexts: ['selection'] });
});
chrome.contextMenus.onClicked.addListener((info, tab) => saveFromTab(tab, info.frameId, info.selectionText));
chrome.commands.onCommand.addListener((command, tab) => { if (command === 'save-word') saveFromTab(tab, 0, ''); });

// Runs inside the page: returns the selection and the sentence around it.
function readSelection() {
  const selection = getSelection();
  const text = selection.toString().replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const node = selection.anchorNode;
  const block = (node.nodeType === 1 ? node : node.parentElement).closest('p, li, h1, h2, h3, h4, blockquote, td, div') || node.parentElement;
  const sentence = (block?.innerText || '').split(/(?<=[.!?…])\s+|\n+/).map((s) => s.trim()).find((s) => s.includes(text));
  return { text, sentence: sentence?.length <= 400 ? sentence : '' };
}

// Runs inside the page: a short confirmation that disappears by itself.
function showToast(message) {
  document.getElementById('filmdeutsch-toast')?.remove();
  const toast = Object.assign(document.createElement('div'), { id: 'filmdeutsch-toast', textContent: message });
  toast.setAttribute('role', 'status');
  toast.style.cssText = 'all:initial;position:fixed;right:20px;bottom:20px;z-index:2147483647;padding:12px 16px;border-radius:8px;background:#1f6f54;color:#fff;font:15px system-ui,sans-serif;max-width:320px';
  document.documentElement.append(toast);
  setTimeout(() => toast.remove(), 2500);
}

let queue = Promise.resolve();
function addClip(clip) {
  // One save at a time, so two quick saves cannot overwrite each other.
  const result = queue.then(async () => {
    const { clips = [] } = await chrome.storage.local.get('clips');
    if (clips.some((c) => c.text.toLowerCase() === clip.text.toLowerCase())) return false;
    await chrome.storage.local.set({ clips: [...clips, clip] });
    return true;
  });
  queue = result.catch(() => {});
  return result;
}

async function saveFromTab(tab, frameId = 0, selectionText = '') {
  const target = { tabId: tab.id, frameIds: [frameId] };
  // Some pages (the Chrome Web Store, PDFs) refuse scripts. The word is still saved, without its sentence.
  const found = await chrome.scripting.executeScript({ target, func: readSelection }).then(([r]) => r.result).catch(() => null);
  const text = (found?.text || selectionText).replace(/\s+/g, ' ').trim().slice(0, 400);
  if (!text) return badge(tab.id, '!', '#b7791f');
  const url = tab.url || '';
  const added = await addClip({
    id: crypto.randomUUID(), text, sentence: found?.sentence || '', url,
    site: url.startsWith('http') ? new URL(url).hostname.replace(/^www\./, '') : '', added: Date.now(),
  });
  badge(tab.id, '✓');
  const short = text.length > 40 ? `${text.slice(0, 40)}…` : text;
  await chrome.scripting.executeScript({ target, func: showToast, args: [added ? `Saved: ${short}` : `Already in your notes: ${short}`] }).catch(() => {});
}
