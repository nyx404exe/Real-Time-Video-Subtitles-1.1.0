/**
 * Sinhala Real-Time Video Subtitles - Background Service Worker
 * Advanced Multi-Engine Translation, Multimodal Vision OCR, & Iframe Frame Router
 */

const DEFAULT_GEMINI_KEY = '';

const ENDPOINTS = {
  gtx: 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&dt=t&tl=',
  google_cloud: 'https://translation.googleapis.com/language/translate/v2',
  deepl: 'https://api-free.deepl.com/v2/translate',
  deepl_pro: 'https://api.deepl.com/v2/translate',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=',
  libre: 'https://libretranslate.com/translate'
};

const CACHE_PREFIX = 'tr:si:';
const memoryCache = new Map();
const MAX_MEM_CACHE = 1000;

// Track active frame statuses per tab
const tabFrameStates = new Map();

let currentSettings = null;

async function getSettings() {
  if (!currentSettings) {
    const res = await chrome.storage.local.get('subSettings');
    currentSettings = res.subSettings || {
      enabled: true,
      sourceLang: 'auto',
      targetLang: 'si',
      fontSize: 22,
      bgOpacity: 0.85,
      position: 'bottom',
      apiEngine: 'gtx',
      apiKey: ''
    };
  }
  return currentSettings;
}

chrome.storage.onChanged.addListener((changes) => {
  if (changes.subSettings) {
    currentSettings = changes.subSettings.newValue;
  }
});

/* --- Extension Message Router --- */
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return;

  const tabId = sender.tab ? sender.tab.id : null;

  switch (msg.type) {
    case 'translate':
      handleTranslate(msg.text, msg.sourceLang || 'auto', msg.targetLang || 'si')
        .then((translated) => sendResponse({ ok: true, text: translated }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;

    case 'translateFrame':
      handleFrameOCR(msg.base64Image, msg.targetLang || 'si')
        .then((translatedText) => sendResponse({ ok: true, text: translatedText }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;

    case 'captureAndTranslateTab':
      captureTabAndTranslate(sender.tab ? sender.tab.windowId : null, msg.targetLang || 'si')
        .then((translatedText) => sendResponse({ ok: true, text: translatedText }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;

    case 'reportFrameStatus':
      if (tabId) {
        if (!tabFrameStates.has(tabId)) tabFrameStates.set(tabId, new Map());
        const frames = tabFrameStates.get(tabId);
        frames.set(sender.frameId || 0, msg.status);
      }
      sendResponse({ ok: true });
      return true;

    case 'getTabStatus':
      getAggregatedTabStatus(msg.tabId)
        .then((status) => sendResponse({ ok: true, status }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;

    case 'fetchText':
      fetch(msg.url, { credentials: 'omit' })
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP Error ${r.status}`);
          return r.text();
        })
        .then((text) => sendResponse({ ok: true, text }))
        .catch((e) => sendResponse({ ok: false, error: String(e) }));
      return true;

    case 'getSettings':
      getSettings().then((settings) => sendResponse({ ok: true, settings }));
      return true;

    case 'saveSettings':
      chrome.storage.local.set({ subSettings: msg.settings })
        .then(() => {
          currentSettings = msg.settings;
          sendResponse({ ok: true });
        })
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;

    case 'clearCache':
      memoryCache.clear();
      chrome.storage.local.clear().then(() => sendResponse({ ok: true }));
      return true;
  }
});

/* --- Tab Status Aggregator across Iframes --- */
async function getAggregatedTabStatus(tabId) {
  if (!tabId) return { hasVideo: false };

  // Query all frames in tab
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, { type: 'getStatus' }, { frameId: undefined }, (results) => {
      // Find the frame that actually has a video
      if (tabFrameStates.has(tabId)) {
        const frames = tabFrameStates.get(tabId);
        for (const st of frames.values()) {
          if (st && st.hasVideo) {
            return resolve(st);
          }
        }
      }
      resolve({ hasVideo: false });
    });
  });
}

/* --- Tab Screenshot OCR (Bypasses CORS Tainted Canvas on Cross-Origin Video I-frames) --- */
async function captureTabAndTranslate(windowId, targetLang = 'si') {
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: 'jpeg', quality: 75 });
    if (!dataUrl) return '';
    return await handleFrameOCR(dataUrl, targetLang);
  } catch (err) {
    return '';
  }
}

/* --- Caching Helpers --- */
function hashString(str) {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return (hash >>> 0).toString(36);
}

async function getCachedTranslation(sourceText, targetLang) {
  const key = hashString(`${targetLang}:${sourceText}`);
  if (memoryCache.has(key)) return memoryCache.get(key);

  const storageKey = CACHE_PREFIX + key;
  const store = await chrome.storage.local.get(storageKey);
  if (store[storageKey]) {
    const val = store[storageKey];
    memoryCache.set(key, val);
    return val;
  }
  return null;
}

async function setCachedTranslation(sourceText, targetLang, translatedText) {
  if (!translatedText) return;
  const key = hashString(`${targetLang}:${sourceText}`);
  
  if (memoryCache.size >= MAX_MEM_CACHE) {
    const firstKey = memoryCache.keys().next().value;
    memoryCache.delete(firstKey);
  }
  memoryCache.set(key, translatedText);

  const storageKey = CACHE_PREFIX + key;
  try {
    await chrome.storage.local.set({ [storageKey]: translatedText });
  } catch (_) {}
}

/* --- Translation Pipeline --- */
async function handleTranslate(text, sourceLang = 'auto', targetLang = 'si') {
  if (!text || !text.trim()) return '';

  const cleanText = text.trim();
  const cached = await getCachedTranslation(cleanText, targetLang);
  if (cached) return cached;

  const settings = await getSettings();
  const engine = settings.apiEngine || 'gtx';
  const apiKey = settings.apiKey || '';

  let result = '';
  try {
    switch (engine) {
      case 'google_cloud':
        result = await translateGoogleCloud(cleanText, sourceLang, targetLang, apiKey);
        break;
      case 'gemini':
        result = await translateGeminiText(cleanText, targetLang, apiKey);
        break;
      case 'deepl':
        result = await translateDeepL(cleanText, targetLang, apiKey);
        break;
      case 'libre':
        result = await translateLibre(cleanText, sourceLang, targetLang);
        break;
      case 'gtx':
      default:
        result = await translateGTX(cleanText, sourceLang, targetLang);
        break;
    }
  } catch (err) {
    result = await translateGTX(cleanText, sourceLang, targetLang);
  }

  if (result) {
    await setCachedTranslation(cleanText, targetLang, result);
  }
  return result;
}

/* --- Multimodal AI Vision OCR --- */
async function handleFrameOCR(base64Image, targetLang = 'si') {
  if (!base64Image) return '';
  
  const settings = await getSettings();
  const apiKey = settings.apiKey || DEFAULT_GEMINI_KEY;
  if (!apiKey) return '';

  const url = `${ENDPOINTS.gemini}${apiKey}`;
  const base64Data = base64Image.replace(/^data:image\/\w+;base64,/, '');

  const payload = {
    contents: [
      {
        parts: [
          {
            text: "Extract any English or foreign subtitle text visible near the bottom of this video frame, and translate it directly into natural Sinhala (සිංහල). Return ONLY the Sinhala translation text. If there is no subtitle text in the frame, return absolutely NOTHING."
          },
          {
            inline_data: {
              mime_type: "image/jpeg",
              data: base64Data
            }
          }
        ]
      }
    ]
  };

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) return '';
    const data = await res.json();
    const txt = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return txt.trim();
  } catch (e) {
    return '';
  }
}

/* --- Engine Adapters --- */
async function translateGTX(text, sourceLang, targetLang) {
  const sl = sourceLang === 'auto' ? 'auto' : sourceLang;
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${targetLang}&dt=t&q=${encodeURIComponent(text)}`;
  
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GTX HTTP ${res.status}`);
  
  const data = await res.json();
  if (data && data[0] && Array.isArray(data[0])) {
    return data[0].map((part) => part[0]).filter(Boolean).join(' ');
  }
  throw new Error('Invalid GTX response format');
}

async function translateGoogleCloud(text, sourceLang, targetLang, apiKey) {
  if (!apiKey) return translateGTX(text, sourceLang, targetLang);

  const url = `${ENDPOINTS.google_cloud}?key=${apiKey}`;
  const payload = { q: text, target: targetLang, format: 'text' };
  if (sourceLang && sourceLang !== 'auto') payload.source = sourceLang;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error(`Google Cloud API ${res.status}`);

  const data = await res.json();
  return data.data.translations[0].translatedText;
}

async function translateGeminiText(text, targetLang, apiKey) {
  if (!apiKey) return translateGTX(text, 'auto', targetLang);

  const url = `${ENDPOINTS.gemini}${apiKey}`;
  const prompt = `Translate into natural Sinhala (සිංහල). Return ONLY the Sinhala translation.\nText: "${text}"`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
  });
  if (!res.ok) throw new Error(`Gemini API ${res.status}`);

  const data = await res.json();
  return (data.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
}

async function translateDeepL(text, targetLang, apiKey) {
  if (!apiKey) return translateGTX(text, 'auto', targetLang);

  const isPro = !apiKey.endsWith(':fx');
  const baseUrl = isPro ? ENDPOINTS.deepl_pro : ENDPOINTS.deepl;

  const body = new URLSearchParams();
  body.append('auth_key', apiKey);
  body.append('text', text);
  body.append('target_lang', targetLang.toUpperCase());

  const res = await fetch(baseUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });
  if (!res.ok) throw new Error(`DeepL API ${res.status}`);

  const data = await res.json();
  return data.translations[0].text;
}

async function translateLibre(text, sourceLang, targetLang) {
  const res = await fetch(ENDPOINTS.libre, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      q: text,
      source: sourceLang === 'auto' ? 'auto' : sourceLang,
      target: targetLang
    })
  });
  if (!res.ok) throw new Error(`LibreTranslate HTTP ${res.status}`);

  const data = await res.json();
  return data.translatedText;
}
