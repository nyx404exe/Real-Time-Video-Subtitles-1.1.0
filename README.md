# 🇱🇰 Sinhala Real-Time Video Subtitles (Manifest V3)

> **Automated HTML5 Video Detection, AI Multimodal Vision OCR, Deep Subtitle Extraction, and Real-Time Sinhala Overlay Translation Chrome Extension.**

![Manifest V3](https://img.shields.io/badge/Manifest-V3-brightgreen.svg)
![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-blue.svg)
![License](https://img.shields.io/badge/License-MIT-yellow.svg)
![Version](https://img.shields.io/badge/Version-1.1.0-orange.svg)
![Language](https://img.shields.io/badge/Target--Lang-Sinhala%20(%E0%B6%B me%E0%B6%B1%E0%B7%8F)-red.svg)

---

## 🌟 Overview

**Sinhala Real-Time Video Subtitles** is a production-ready Google Chrome extension designed to automatically detect HTML5 videos across any webpage (YouTube, AnimeXin, Dailymotion, Netflix, custom anime streaming sites) and overlay real-time translated Sinhala (`si`) subtitles directly over the video player.

Built with modern Web APIs, shadow DOM UI encapsulation, and multimodal AI OCR technology, it seamlessly translates softsubs, hardcoded/burned-in subtitles, and live audio into natural Sinhala.

---

## 🔥 Key Features

### 1. 👁️ AI Multimodal Vision OCR (Burned-in Hardsubs)
- Uses Gemini AI Vision and CORS-safe tab snapshots to extract **burned-in hardcoded subtitles** directly from video frame pixels.
- Perfect for anime streaming sites (e.g., AnimeXin, Chinese Donghua, raw video streams) with hardsubs burned into the video canvas.

### 2. 🎯 Deep DOM & TextTrack Caption Extraction
- Hooks into HTML5 `video.textTracks` and WebVTT/SRT cues.
- Features a high-frequency (250ms) DOM scraper for custom player subtitle overlays, supporting:
  - **YouTube** (`.ytp-caption-segment`)
  - **Dailymotion** (`.dms-subtitle`)
  - **JW Player** (`.jw-text-track-cue`)
  - **Video.js** (`.vjs-text-track-display`)
  - **Plyr, ArtPlayer, DPlayer, Shaka Player**, and generic `[class*="subtitle"]` nodes.

### 3. 🎙️ Web Speech API Fallback
- Utilizes Chrome's `webkitSpeechRecognition` to capture live audio from playing tabs when no captions or hardsubs are available.

### 4. ⚡ Universal Multi-Engine Translation Pipeline
- **Google Translate Free (GTX)**: Instant zero-config free translation endpoint.
- **Google Cloud Translate API v2**: High-accuracy cloud translation.
- **Google Gemini AI (Text & Vision)**: Context-aware LLM translation.
- **DeepL API & LibreTranslate**: Support for DeepL Pro/Free and self-hosted LibreTranslate engines.
- **LRU & Persistent Storage Caching**: Hash-indexed local caching to prevent redundant API calls for recurring phrases.

### 5. 🎨 Custom Shadow DOM Subtitle Overlay
- **CSS Isolation**: Rendered inside an isolated Shadow DOM (`overlay.js`) to prevent website stylesheet leakage.
- **Unicode Sinhala Typography**: Styled with Google Fonts (`Noto Sans Sinhala`, `Iskoola Pota`, `sans-serif`).
- **Responsive Fullscreen Scaling**: Dynamically adjusts font size and bounds when toggling fullscreen.
- **Customizable Controls**: Adjustable font size (14px - 40px), background opacity (0% - 100%), and vertical positioning (Bottom / Top / Center).

### 6. 🖼️ Multi-Iframe & Cross-Origin Support
- Runs in all nested frame contexts (`"all_frames": true`) to detect embedded video players inside iframes seamlessly.

---

## 📁 Repository Structure

```
.
├── manifest.json       # Manifest V3 extension manifest (permissions, content scripts, background)
├── background.js       # Background service worker (Multi-engine translation, Gemini OCR, LRU cache)
├── content.js          # Core content script (Video detector, DOM scraper, Tab snapshot OCR, Speech fallback)
├── overlay.js          # Subtitle Overlay component using isolated Shadow DOM
├── styles.css          # Styled design system for popup UI and subtitle overlays
├── popup.html          # Extension Popup Interface (Master switch, language options, styling sliders)
├── popup.js            # Popup controller (Storage sync, active tab status aggregator)
├── test.html           # Embedded HTML5 test harness for video & caption testing
└── README.md           # Documentation & setup guide
```

---

## 🚀 Installation Guide

### Prerequisites
- **Google Chrome**, **Microsoft Edge**, or any Chromium-based browser supporting Manifest V3.

### Step-by-Step Setup

1. **Clone or Download this Repository**:
   ```bash
   git clone https://github.com/your-username/sinhala-video-subtitles-extension.git
   ```
   *(or download and extract the ZIP folder to your local computer).*

2. **Open Extensions Page**:
   - Open Google Chrome and navigate to: `chrome://extensions/`

3. **Enable Developer Mode**:
   - Toggle the **Developer mode** switch in the top right corner to **ON**.

4. **Load Unpacked Extension**:
   - Click the **Load unpacked** button in the top left corner.
   - Select the repository directory containing `manifest.json`.

5. **Ready!**
   - Pin the extension to your Chrome toolbar. Open any video webpage or launch `test.html` to start watching with real-time Sinhala subtitles!

---

## ⚙️ Configuration & Customization

Click on the extension icon in your Chrome toolbar to open the **Popup Interface**:

- **Enable/Disable Switch**: Easily toggle real-time subtitles ON or OFF.
- **Source Language**: Auto Detect (default), English (EN), Japanese (JA), Korean (KO), Spanish (ES), etc.
- **Target Language**: Fixed to **Sinhala (`සිංහල`)**.
- **Translation Engine**: Choose between **Google Translate (Free GTX)**, **Google Cloud**, **Gemini AI**, **DeepL**, or **LibreTranslate**.
- **Font Size & Opacity**: Adjust sliders to fit your screen size and visibility preferences.
- **Positioning**: Switch subtitle alignment between **Bottom**, **Top**, and **Center**.

---

## 🧪 Local Test Harness

You can test HTML5 video caption detection, speech recognition, and Sinhala overlay styling locally without leaving your browser:

1. Click the **Test Harness ↗** button inside the extension popup, or navigate directly to:
   ```text
   chrome-extension://<EXTENSION_ID>/test.html
   ```
2. Play the embedded test video and click any of the sample cue injection buttons to see real-time Sinhala translation in action!

---

## 🛡️ License

Distributed under the MIT License. See `LICENSE` for more information.

---

<p center="align">
  Crafted with ❤️ for the Sinhala Anime & Movie Community 🇱🇰
</p>
