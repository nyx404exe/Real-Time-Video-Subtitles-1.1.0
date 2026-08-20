/**
 * Real-Time Sinhala Subtitles - Content Script
 * 
 * Features:
 * 1. Multi-Iframe Video Detection & Status Reporter
 * 2. Deep DOM Subtitle Scraper for Dailymotion, AnimeXin, JW Player, Video.js, etc.
 * 3. CORS-Safe Multimodal Tab Screenshot OCR Fallback
 * 4. Continuous Real-Time Subtitle Translation & Shadow DOM Rendering
 */

(() => {
  'use strict';

  if (window.__sinhalaSubLoadedV2) return;
  window.__sinhalaSubLoadedV2 = true;

  const state = {
    enabled: true,
    sourceLang: 'auto',
    targetLang: 'si',
    fontSize: 22,
    bgOpacity: 0.85,
    position: 'bottom',
    
    // Video & Overlay
    activeVideo: null,
    overlay: null,
    
    // Subtitle Pipeline
    captionMode: 'idle',
    activeCueText: '',
    translatedText: '',
    lastSentText: '',
    
    // OCR
    ocrCanvas: null,
    ocrCtx: null,
    ocrInterval: null,
    isOcrInFlight: false,
    useTabCapture: false,
    
    // Speech Recognition
    recognition: null,
    isListening: false,
    
    // Timers
    debounceTimer: null,
    domCheckInterval: null,
    statusReportInterval: null
  };

  function sendToBackground(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => resolve(res || { ok: false }));
      } catch (_) {
        resolve({ ok: false });
      }
    });
  }

  async function loadSettings() {
    const res = await sendToBackground({ type: 'getSettings' });
    if (res && res.ok && res.settings) {
      state.enabled = res.settings.enabled !== false;
      state.sourceLang = res.settings.sourceLang || 'auto';
      state.targetLang = res.settings.targetLang || 'si';
      state.fontSize = res.settings.fontSize || 22;
      state.bgOpacity = res.settings.bgOpacity !== undefined ? res.settings.bgOpacity : 0.85;
      state.position = res.settings.position || 'bottom';
    }
    applyOverlaySettings();
  }

  function applyOverlaySettings() {
    if (state.overlay) {
      state.overlay.setStyle({
        fontSize: state.fontSize,
        bgOpacity: state.bgOpacity,
        position: state.position,
        enabled: state.enabled
      });
    }
  }

  /* --- Video Detector --- */
  function findVideoElement() {
    const videos = Array.from(document.querySelectorAll('video'));
    if (videos.length === 0) return null;

    let playing = videos.find((v) => !v.paused && v.readyState >= 2);
    if (!playing) {
      playing = videos.reduce((largest, v) => {
        const r1 = v.getBoundingClientRect();
        const r2 = largest ? largest.getBoundingClientRect() : { width: 0, height: 0 };
        return r1.width * r1.height > r2.width * r2.height ? v : largest;
      }, null);
    }
    return playing;
  }

  function attachToVideo(video) {
    if (!video || state.activeVideo === video) return;

    detachCurrentVideo();
    state.activeVideo = video;

    if (window.SubtitleOverlay) {
      state.overlay = new window.SubtitleOverlay(video);
      applyOverlaySettings();
      state.overlay.setBadgeStatus('සිංහල Auto Sub', true);
    }

    video.addEventListener('play', onVideoPlay);
    video.addEventListener('pause', onVideoPause);
    video.addEventListener('ended', onVideoEnded);

    startSubtitlePipeline();
  }

  function detachCurrentVideo() {
    stopOcrLoop();
    stopSpeechRecognition();
    if (state.overlay) {
      state.overlay.destroy();
      state.overlay = null;
    }
    if (state.activeVideo) {
      state.activeVideo.removeEventListener('play', onVideoPlay);
      state.activeVideo.removeEventListener('pause', onVideoPause);
      state.activeVideo.removeEventListener('ended', onVideoEnded);
      state.activeVideo = null;
    }
  }

  function scanForVideos() {
    const video = findVideoElement();
    if (video) {
      attachToVideo(video);
    }
    reportFrameStatus();
  }

  function reportFrameStatus() {
    sendToBackground({
      type: 'reportFrameStatus',
      status: {
        hasVideo: !!state.activeVideo,
        captionMode: state.captionMode,
        activeCueText: state.activeCueText,
        translatedText: state.translatedText,
        enabled: state.enabled,
        sourceLang: state.sourceLang,
        fontSize: state.fontSize,
        bgOpacity: state.bgOpacity,
        position: state.position
      }
    });
  }

  /* --- Subtitle Extraction Pipeline --- */
  function startSubtitlePipeline() {
    if (!state.activeVideo) return;

    // 1. Deep DOM Subtitle Scraper
    startDomSubtitleScanner();

    // 2. HTML5 TextTracks
    setupTextTrackListeners();

    // 3. Multimodal Video Frame OCR (Burned-in Subtitles)
    startOcrLoop();

    // 4. Speech Recognition Fallback
    if (state.captionMode === 'idle') {
      startSpeechRecognition();
    }
  }

  /* --- Deep DOM Subtitle Scraper --- */
  function startDomSubtitleScanner() {
    clearInterval(state.domCheckInterval);
    state.domCheckInterval = setInterval(() => {
      if (!state.enabled) return;

      const selectors = [
        '.ytp-caption-segment',
        '.caption-window',
        '.jw-text-track-cue',
        '.vjs-text-track-display',
        '.plyr__captions',
        '.dplayer-subtitle',
        '.art-subtitle',
        '.shaka-text-container',
        '.dms-subtitle',
        '[class*="subtitle"]',
        '[class*="caption"]',
        '[class*="sub-title"]',
        '[id*="subtitle"]',
        '[id*="caption"]'
      ];

      let extracted = '';
      for (const sel of selectors) {
        const els = Array.from(document.querySelectorAll(sel));
        if (els.length > 0) {
          const text = els.map((el) => el.textContent.trim()).filter(Boolean).join(' ');
          if (text && text.length >= 2 && text !== 'Video' && text !== 'Play') {
            extracted = text;
            break;
          }
        }
      }

      if (extracted && extracted !== state.activeCueText) {
        state.captionMode = 'dom';
        state.activeCueText = extracted;
        processTextForTranslation(extracted);
      }
    }, 250);
  }

  function setupTextTrackListeners() {
    if (!state.activeVideo || !state.activeVideo.textTracks) return;
    const tracks = state.activeVideo.textTracks;

    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      if (track.kind === 'subtitles' || track.kind === 'captions') {
        track.addEventListener('cuechange', () => {
          if (!state.enabled || !track.activeCues || track.activeCues.length === 0) return;
          const cue = track.activeCues[0];
          if (cue && cue.text) {
            const cleanText = cue.text.replace(/<[^>]+>/g, '').trim();
            if (cleanText && cleanText !== state.activeCueText) {
              state.captionMode = 'texttrack';
              state.activeCueText = cleanText;
              processTextForTranslation(cleanText);
            }
          }
        });
      }
    }
  }

  /* --- Multimodal OCR Loop (CORS Taint Safe) --- */
  function startOcrLoop() {
    stopOcrLoop();
    if (!state.ocrCanvas) {
      state.ocrCanvas = document.createElement('canvas');
      state.ocrCtx = state.ocrCanvas.getContext('2d');
    }

    state.ocrInterval = setInterval(async () => {
      if (!state.enabled || !state.activeVideo || state.activeVideo.paused || state.isOcrInFlight) return;
      if (state.captionMode === 'dom' || state.captionMode === 'texttrack') return;

      state.isOcrInFlight = true;

      try {
        let base64 = '';
        if (!state.useTabCapture) {
          const video = state.activeVideo;
          const vw = video.videoWidth || video.clientWidth;
          const vh = video.videoHeight || video.clientHeight;
          if (vw && vh) {
            const subHeight = Math.floor(vh * 0.35);
            const subTop = vh - subHeight;
            state.ocrCanvas.width = vw;
            state.ocrCanvas.height = subHeight;

            state.ocrCtx.drawImage(video, 0, subTop, vw, subHeight, 0, 0, vw, subHeight);
            base64 = state.ocrCanvas.toDataURL('image/jpeg', 0.85);
          }
        }
      } catch (err) {
        // Tainted canvas exception on cross-origin iframe video -> switch to tab screenshot capture
        state.useTabCapture = true;
      }

      let res = null;
      if (state.useTabCapture) {
        res = await sendToBackground({
          type: 'captureAndTranslateTab',
          targetLang: state.targetLang
        });
      } else {
        res = await sendToBackground({
          type: 'translateFrame',
          base64Image: base64,
          targetLang: state.targetLang
        });
      }

      state.isOcrInFlight = false;

      if (res && res.ok && res.text) {
        state.captionMode = 'ocr';
        state.translatedText = res.text;
        if (state.overlay) {
          state.overlay.setText(res.text);
          state.overlay.setBadgeStatus('AI Vision OCR ✓');
        }
      }
    }, 1200);
  }

  function stopOcrLoop() {
    clearInterval(state.ocrInterval);
    state.ocrInterval = null;
  }

  /* --- Web Speech API Fallback --- */
  function startSpeechRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition || state.isListening) return;

    try {
      state.recognition = new SpeechRecognition();
      state.recognition.continuous = true;
      state.recognition.interimResults = true;
      state.recognition.lang = state.sourceLang === 'auto' ? 'en-US' : state.sourceLang;

      state.recognition.onresult = (event) => {
        if (!state.enabled) return;

        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          transcript += event.results[i][0].transcript;
        }

        const speech = transcript.trim();
        if (speech && speech !== state.activeCueText) {
          state.captionMode = 'speech';
          state.activeCueText = speech;
          processTextForTranslation(speech);
        }
      };

      state.recognition.onend = () => {
        state.isListening = false;
        if (state.enabled && state.activeVideo && !state.activeVideo.paused) {
          try {
            state.recognition.start();
            state.isListening = true;
          } catch (_) {}
        }
      };

      state.recognition.start();
      state.isListening = true;
      if (state.overlay) {
        state.overlay.setBadgeStatus('Live Speech AI ✓');
      }
    } catch (_) {}
  }

  function stopSpeechRecognition() {
    if (state.recognition && state.isListening) {
      try { state.recognition.stop(); } catch (_) {}
      state.isListening = false;
    }
  }

  /* --- Translation Dispatch --- */
  function processTextForTranslation(rawText) {
    if (!rawText || !state.enabled) return;

    clearTimeout(state.debounceTimer);
    state.debounceTimer = setTimeout(async () => {
      if (rawText === state.lastSentText) return;
      state.lastSentText = rawText;

      const res = await sendToBackground({
        type: 'translate',
        text: rawText,
        sourceLang: state.sourceLang,
        targetLang: state.targetLang
      });

      if (res && res.ok && res.text) {
        state.translatedText = res.text;
        if (state.overlay) {
          state.overlay.setText(res.text, rawText);
        }
      }
      reportFrameStatus();
    }, 150);
  }

  function onVideoPlay() {
    startSubtitlePipeline();
    if (state.overlay) state.overlay.updatePosition();
  }

  function onVideoPause() {
    stopSpeechRecognition();
  }

  function onVideoEnded() {
    if (state.overlay) state.overlay.setText('');
    stopSpeechRecognition();
  }

  /* --- Extension Messaging Handler --- */
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return;

    switch (msg.type) {
      case 'getStatus':
        sendResponse({
          ok: true,
          hasVideo: !!state.activeVideo,
          captionMode: state.captionMode,
          activeCueText: state.activeCueText,
          translatedText: state.translatedText,
          enabled: state.enabled,
          sourceLang: state.sourceLang,
          fontSize: state.fontSize,
          bgOpacity: state.bgOpacity,
          position: state.position
        });
        return true;

      case 'updateSettings':
        if (msg.settings) {
          state.enabled = msg.settings.enabled !== false;
          state.sourceLang = msg.settings.sourceLang || state.sourceLang;
          state.targetLang = msg.settings.targetLang || state.targetLang;
          state.fontSize = msg.settings.fontSize || state.fontSize;
          state.bgOpacity = msg.settings.bgOpacity !== undefined ? msg.settings.bgOpacity : state.bgOpacity;
          state.position = msg.settings.position || state.position;
          applyOverlaySettings();

          if (!state.enabled && state.overlay) {
            state.overlay.setText('');
            stopOcrLoop();
            stopSpeechRecognition();
          }
        }
        sendResponse({ ok: true });
        return true;

      case 'scan':
        scanForVideos();
        sendResponse({ ok: true, hasVideo: !!state.activeVideo });
        return true;
    }
  });

  /* --- Init & Observers --- */
  loadSettings();
  scanForVideos();

  const observer = new MutationObserver(() => {
    if (!state.activeVideo || !document.contains(state.activeVideo)) {
      scanForVideos();
    }
  });
  observer.observe(document.body || document.documentElement, { childList: true, subtree: true });

  setInterval(scanForVideos, 2000);
})();
