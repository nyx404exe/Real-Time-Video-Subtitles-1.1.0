/**
 * SubtitleOverlay Component
 * Manages Shadow DOM subtitle overlay attached over HTML5 video elements.
 */
(() => {
  'use strict';

  if (window.SubtitleOverlay) return;

  class SubtitleOverlay {
    constructor(video) {
      this.video = video;
      this.host = null;
      this.shadow = null;
      this.box = null;
      this.textSpan = null;
      this.sourceSpan = null;
      this.badge = null;
      this.options = {
        fontSize: 22,
        bgOpacity: 0.85,
        textColor: '#ffffff',
        position: 'bottom', // 'bottom' | 'top' | 'center'
        enabled: true
      };

      this._onResize = this._onResize.bind(this);
      this._onFullscreenChange = this._onFullscreenChange.bind(this);

      this.init();
    }

    init() {
      if (!this.video) return;

      // Create host element
      this.host = document.createElement('div');
      this.host.className = 'sinhala-sub-overlay-host';

      // Attach Shadow DOM for scope isolation
      this.shadow = this.host.attachShadow({ mode: 'open' });

      // Embed CSS inside Shadow DOM
      const style = document.createElement('style');
      style.textContent = `
        :host {
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          pointer-events: none;
          z-index: 2147483647;
          display: flex;
          flex-direction: column;
          justify-content: flex-end;
          align-items: center;
          overflow: hidden;
          box-sizing: border-box;
          font-family: 'Noto Sans Sinhala', 'Iskoola Pota', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        }
        :host(.pos-top) { justify-content: flex-start; }
        :host(.pos-center) { justify-content: center; }

        .sub-box {
          pointer-events: auto;
          margin-bottom: 5%;
          margin-top: 20px;
          max-width: 88%;
          padding: 8px 18px;
          background: rgba(0, 0, 0, var(--bg-opacity, 0.85));
          border-radius: 8px;
          text-align: center;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5);
          transition: opacity 0.2s ease-in-out, transform 0.15s ease-out, background-color 0.2s ease;
          backdrop-filter: blur(2px);
          display: none;
        }
        .sub-box.visible {
          display: inline-block;
        }
        .sub-box.pos-top {
          margin-top: 40px;
          margin-bottom: 0;
        }

        .sub-text {
          color: var(--text-color, #ffffff);
          font-size: var(--font-size, 22px);
          font-weight: 600;
          line-height: 1.4;
          letter-spacing: 0.3px;
          text-shadow: 0 2px 4px rgba(0,0,0,0.9), 0 0 2px rgba(0,0,0,0.8);
          white-space: pre-wrap;
          word-break: break-word;
        }

        .sub-source {
          display: block;
          font-size: 0.72em;
          color: #a0aec0;
          margin-top: 4px;
          font-weight: 400;
          font-style: italic;
        }

        .sub-badge {
          position: absolute;
          top: 12px;
          right: 12px;
          background: rgba(15, 23, 42, 0.85);
          color: #38bdf8;
          border: 1px solid rgba(56, 189, 248, 0.3);
          font-size: 11px;
          font-weight: 700;
          padding: 4px 10px;
          border-radius: 20px;
          letter-spacing: 0.5px;
          opacity: 0;
          transition: opacity 0.3s ease;
          pointer-events: none;
        }
        :host(:hover) .sub-badge, .sub-badge.visible {
          opacity: 1;
        }
      `;
      this.shadow.appendChild(style);

      // Create subtitle box & elements inside Shadow DOM
      this.box = document.createElement('div');
      this.box.className = 'sub-box';

      this.textSpan = document.createElement('div');
      this.textSpan.className = 'sub-text';

      this.sourceSpan = document.createElement('div');
      this.sourceSpan.className = 'sub-source';
      this.sourceSpan.style.display = 'none';

      this.box.appendChild(this.textSpan);
      this.box.appendChild(this.sourceSpan);
      this.shadow.appendChild(this.box);

      this.badge = document.createElement('div');
      this.badge.className = 'sub-badge';
      this.badge.textContent = 'සිංහල Auto Sub';
      this.shadow.appendChild(this.badge);

      // Attach host to video container or parent
      this.attachToDOM();

      // Listen for window resize & fullscreen change
      window.addEventListener('resize', this._onResize);
      document.addEventListener('fullscreenchange', this._onFullscreenChange);
      document.addEventListener('webkitfullscreenchange', this._onFullscreenChange);

      this.updatePosition();
    }

    attachToDOM() {
      if (!this.video || !this.host) return;

      const parent = this.video.parentElement;
      if (parent) {
        const computed = window.getComputedStyle(parent);
        if (computed.position === 'static') {
          parent.style.position = 'relative';
        }
        parent.appendChild(this.host);
      } else {
        document.body.appendChild(this.host);
      }
    }

    setText(sinhalaText, sourceText = '') {
      if (!this.textSpan || !this.box) return;

      const text = (sinhalaText || '').trim();
      if (!text || !this.options.enabled) {
        this.box.classList.remove('visible');
        return;
      }

      this.textSpan.textContent = text;
      if (sourceText && sourceText !== text) {
        this.sourceSpan.textContent = sourceText;
        this.sourceSpan.style.display = 'block';
      } else {
        this.sourceSpan.style.display = 'none';
      }

      this.box.classList.add('visible');
      this.updatePosition();
    }

    setStyle(opts = {}) {
      this.options = { ...this.options, ...opts };
      if (!this.host || !this.box) return;

      if (opts.fontSize) {
        const sz = typeof opts.fontSize === 'number' ? `${opts.fontSize}px` : opts.fontSize;
        this.host.style.setProperty('--font-size', sz);
      }
      if (opts.bgOpacity !== undefined) {
        this.host.style.setProperty('--bg-opacity', opts.bgOpacity);
      }
      if (opts.textColor) {
        this.host.style.setProperty('--text-color', opts.textColor);
      }
      if (opts.position) {
        this.host.classList.remove('pos-top', 'pos-center');
        this.box.classList.remove('pos-top');
        if (opts.position === 'top') {
          this.host.classList.add('pos-top');
          this.box.classList.add('pos-top');
        } else if (opts.position === 'center') {
          this.host.classList.add('pos-center');
        }
      }
      if (opts.enabled !== undefined) {
        if (!opts.enabled) this.box.classList.remove('visible');
      }
    }

    setBadgeStatus(text, showBriefly = false) {
      if (!this.badge) return;
      this.badge.textContent = text || 'සිංහල Auto Sub';
      if (showBriefly) {
        this.badge.classList.add('visible');
        setTimeout(() => this.badge.classList.remove('visible'), 3000);
      }
    }

    updatePosition() {
      if (!this.video || !this.host) return;

      const rect = this.video.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        // Match host dimensions to video if attached to body or absolute container
        if (this.host.parentElement === document.body) {
          this.host.style.position = 'fixed';
          this.host.style.left = `${rect.left}px`;
          this.host.style.top = `${rect.top}px`;
          this.host.style.width = `${rect.width}px`;
          this.host.style.height = `${rect.height}px`;
        } else {
          this.host.style.position = 'absolute';
          this.host.style.left = '0px';
          this.host.style.top = '0px';
          this.host.style.width = '100%';
          this.host.style.height = '100%';
        }
      }
    }

    _onResize() {
      this.updatePosition();
    }

    _onFullscreenChange() {
      setTimeout(() => this.updatePosition(), 100);
    }

    destroy() {
      window.removeEventListener('resize', this._onResize);
      document.removeEventListener('fullscreenchange', this._onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', this._onFullscreenChange);

      if (this.host && this.host.parentElement) {
        this.host.parentElement.removeChild(this.host);
      }
      this.host = null;
      this.shadow = null;
      this.box = null;
      this.textSpan = null;
    }
  }

  window.SubtitleOverlay = SubtitleOverlay;
})();
