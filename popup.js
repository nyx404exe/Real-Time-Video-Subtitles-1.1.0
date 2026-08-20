/**
 * Real-Time Sinhala Subtitles - Extension Popup Controller
 */

document.addEventListener('DOMContentLoaded', () => {
  const $ = (id) => document.getElementById(id);

  const enableToggle = $('enableToggle');
  const statusDot = $('statusDot');
  const videoStatusText = $('videoStatusText');
  const livePreviewText = $('livePreviewText');

  const sourceLangSelect = $('sourceLangSelect');
  const apiEngineSelect = $('apiEngineSelect');
  const apiKeyGroup = $('apiKeyGroup');
  const apiKeyInput = $('apiKeyInput');

  const fontSizeSlider = $('fontSizeSlider');
  const fontSizeVal = $('fontSizeVal');
  const opacitySlider = $('opacitySlider');
  const opacityVal = $('opacityVal');
  const positionSelect = $('positionSelect');

  const saveSettingsBtn = $('saveSettingsBtn');
  const openTestPageBtn = $('openTestPageBtn');

  let pollTimer = null;

  async function getActiveTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab;
  }

  function sendToBackground(msg) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(msg, (res) => resolve(res || { ok: false }));
    });
  }

  function updateApiKeyVisibility() {
    const engine = apiEngineSelect.value;
    if (['google_cloud', 'gemini', 'deepl'].includes(engine)) {
      apiKeyGroup.style.display = 'flex';
    } else {
      apiKeyGroup.style.display = 'none';
    }
  }

  async function loadSettings() {
    const res = await sendToBackground({ type: 'getSettings' });
    if (res && res.ok && res.settings) {
      const s = res.settings;
      enableToggle.checked = s.enabled !== false;
      sourceLangSelect.value = s.sourceLang || 'auto';
      apiEngineSelect.value = s.apiEngine || 'gtx';
      apiKeyInput.value = s.apiKey || '';

      fontSizeSlider.value = s.fontSize || 22;
      fontSizeVal.textContent = `${s.fontSize || 22}px`;

      const opacityPct = s.bgOpacity !== undefined ? Math.round(s.bgOpacity * 100) : 85;
      opacitySlider.value = opacityPct;
      opacityVal.textContent = `${opacityPct}%`;

      positionSelect.value = s.position || 'bottom';
    }
    updateApiKeyVisibility();
  }

  async function saveSettings() {
    const settings = {
      enabled: enableToggle.checked,
      sourceLang: sourceLangSelect.value,
      targetLang: 'si',
      apiEngine: apiEngineSelect.value,
      apiKey: apiKeyInput.value.trim(),
      fontSize: parseInt(fontSizeSlider.value, 10),
      bgOpacity: parseFloat(opacitySlider.value) / 100,
      position: positionSelect.value
    };

    // Save in service worker
    await sendToBackground({ type: 'saveSettings', settings });

    // Notify all frames in active tab
    const tab = await getActiveTab();
    if (tab && tab.id) {
      chrome.tabs.sendMessage(tab.id, { type: 'updateSettings', settings });
    }

    videoStatusText.textContent = 'Settings Saved ✓';
    setTimeout(() => refreshTabStatus(), 1200);
  }

  async function refreshTabStatus() {
    const tab = await getActiveTab();
    if (!tab || !tab.id) {
      videoStatusText.textContent = 'No Active Tab';
      statusDot.className = 'dot-indicator';
      return;
    }

    // Query aggregated tab status from background service worker
    const res = await sendToBackground({ type: 'getTabStatus', tabId: tab.id });
    if (res && res.ok && res.status) {
      const st = res.status;
      if (st.hasVideo) {
        statusDot.className = 'dot-indicator active';
        let modeLabel = 'Captions Active ✓';
        if (st.captionMode === 'ocr') modeLabel = 'AI Vision Active ✓';
        else if (st.captionMode === 'speech') modeLabel = 'Live Speech Active ✓';
        videoStatusText.textContent = modeLabel;
      } else {
        statusDot.className = 'dot-indicator';
        videoStatusText.textContent = 'Searching Video...';
      }

      if (st.translatedText) {
        livePreviewText.textContent = st.translatedText;
      } else if (st.activeCueText) {
        livePreviewText.textContent = `(${st.activeCueText})`;
      } else {
        livePreviewText.textContent = 'වීඩියෝව Play කරන්න (Captions / Live AI Active)';
      }
    } else {
      statusDot.className = 'dot-indicator';
      videoStatusText.textContent = 'Connecting...';
    }
  }

  /* --- Event Handlers --- */
  apiEngineSelect.addEventListener('change', updateApiKeyVisibility);

  fontSizeSlider.addEventListener('input', (e) => {
    fontSizeVal.textContent = `${e.target.value}px`;
    saveSettings();
  });

  opacitySlider.addEventListener('input', (e) => {
    opacityVal.textContent = `${e.target.value}%`;
    saveSettings();
  });

  positionSelect.addEventListener('change', saveSettings);
  sourceLangSelect.addEventListener('change', saveSettings);
  enableToggle.addEventListener('change', saveSettings);
  saveSettingsBtn.addEventListener('click', saveSettings);

  openTestPageBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('test.html') });
  });

  /* --- Init & Polling --- */
  loadSettings();
  refreshTabStatus();
  pollTimer = setInterval(refreshTabStatus, 1500);
});
