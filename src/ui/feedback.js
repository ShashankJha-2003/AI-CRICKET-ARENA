import gsap from 'gsap';

/**
 * Broadcast-styled GSAP callout, timing feedback banner, and FOUR/SIX celebration overlay.
 */
export class FeedbackUI {
  constructor(rootElement) {
    this.root = rootElement;
    this.hideTimer = null;
  }

  show({ title, subtitle = '', tone = 'emerald', durationMs = 2000 }) {
    if (!this.root) {
      return;
    }

    this.#clearTimer();

    this.root.innerHTML = `
      <div class="feedback-banner feedback-banner--${tone}">
        <span class="feedback-banner__accent"></span>
        <div class="feedback-banner__copy">
          <strong class="feedback-banner__title">${this.#escapeHtml(title)}</strong>
          ${subtitle ? `<span class="feedback-banner__sub">${this.#escapeHtml(subtitle)}</span>` : ''}
        </div>
      </div>
    `;

    const banner = this.root.querySelector('.feedback-banner');
    gsap.fromTo(
      banner,
      { y: -18, opacity: 0, scale: 0.94 },
      { y: 0, opacity: 1, scale: 1, duration: 0.24, ease: 'back.out(1.6)' },
    );

    this.hideTimer = setTimeout(() => {
      gsap.to(banner, {
        y: -12,
        opacity: 0,
        duration: 0.22,
        ease: 'power2.in',
        onComplete: () => {
          this.root.innerHTML = '';
        },
      });
    }, durationMs);
  }

  /**
   * Dramatic stadium broadcast FOUR / SIX celebration animation.
   */
  showBoundaryCelebration({ runs = 4, shotType = '', distanceMeters = 68, durationMs = 1750 }) {
    if (!this.root) {
      return;
    }

    this.#clearTimer();
    const isSix = runs === 6;
    const headline = isSix ? 'SIX!' : 'FOUR!';
    const badge = isSix ? 'MAXIMUM • INTO THE STANDS' : 'BOUNDARY • ACROSS THE ROPE';

    this.root.innerHTML = `
      <div class="boundary-callout ${isSix ? 'boundary-callout--six' : 'boundary-callout--four'}">
        <span class="boundary-callout__badge">${badge}</span>
        <strong class="boundary-callout__headline">${headline}</strong>
        <span class="boundary-callout__meta">${this.#escapeHtml(shotType)} &bull; ${distanceMeters}m</span>
      </div>
    `;

    const el = this.root.querySelector('.boundary-callout');
    gsap.fromTo(
      el,
      { scale: 0.55, opacity: 0, y: 24 },
      { scale: 1, opacity: 1, y: 0, duration: 0.34, ease: 'back.out(1.9)' },
    );

    this.hideTimer = setTimeout(() => {
      gsap.to(el, {
        scale: 1.08,
        opacity: 0,
        y: -16,
        duration: 0.28,
        ease: 'power2.in',
        onComplete: () => {
          this.root.innerHTML = '';
        },
      });
    }, durationMs);
  }

  /**
   * Dramatic stadium broadcast WICKET! celebration banner when stumps shatter.
   */
  showWicketCelebration({ deliveryLabel = 'FAST BALL', speedKmh = 142, accuracy = 92, durationMs = 1900 }) {
    if (!this.root) {
      return;
    }

    this.#clearTimer();

    this.root.innerHTML = `
      <div class="boundary-callout boundary-callout--wicket">
        <span class="boundary-callout__badge">BOWLED &bull; STUMPS SHATTERED</span>
        <strong class="boundary-callout__headline">WICKET!</strong>
        <span class="boundary-callout__meta">${this.#escapeHtml(deliveryLabel)} &bull; ${speedKmh} KM/H &bull; ${accuracy}% ACCURACY</span>
      </div>
    `;

    const el = this.root.querySelector('.boundary-callout');
    gsap.fromTo(
      el,
      { scale: 0.5, opacity: 0, y: 24 },
      { scale: 1, opacity: 1, y: 0, duration: 0.34, ease: 'back.out(2)' },
    );

    this.hideTimer = setTimeout(() => {
      gsap.to(el, {
        scale: 1.08,
        opacity: 0,
        y: -16,
        duration: 0.28,
        ease: 'power2.in',
        onComplete: () => {
          this.root.innerHTML = '';
        },
      });
    }, durationMs);
  }

  clear() {
    this.#clearTimer();
    if (this.root) {
      const active = this.root.firstElementChild;
      if (active) {
        gsap.killTweensOf(active);
      }
      this.root.innerHTML = '';
    }
  }

  #clearTimer() {
    if (this.hideTimer) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }

  #escapeHtml(text) {
    return String(text ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
