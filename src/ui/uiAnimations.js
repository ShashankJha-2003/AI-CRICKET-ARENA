import gsap from 'gsap';

/**
 * GSAP UI choreography helpers for page transitions, menu entrances,
 * scoreboard transitions, and tactile sports button hover animations.
 */

export function animatePageTransition(
  stageElement,
  renderCallback,
  { customEntrance = false, onAfterEnter = null } = {},
) {
  if (!stageElement) {
    return;
  }

  gsap.killTweensOf(stageElement);
  const existingChildren = stageElement.querySelectorAll('[data-anim]');
  if (existingChildren.length > 0) {
    gsap.killTweensOf(existingChildren);
  }

  const hasContent = stageElement.childElementCount > 0;

  const enterNext = () => {
    renderCallback();
    gsap.set(stageElement, { opacity: 1, y: 0 });
    if (!customEntrance) {
      runScreenEntrance(stageElement, onAfterEnter);
    } else if (onAfterEnter) {
      onAfterEnter();
    }
  };

  if (!hasContent) {
    enterNext();
    return;
  }

  gsap.to(stageElement, {
    opacity: 0,
    y: -12,
    duration: 0.18,
    ease: 'power2.in',
    onComplete: enterNext,
  });
}

export function runScreenEntrance(container, onComplete = null) {
  if (!container) {
    return;
  }

  const animTargets = container.querySelectorAll('[data-anim]');
  if (animTargets.length === 0) {
    gsap.fromTo(
      container,
      { opacity: 0, y: 18 },
      { opacity: 1, y: 0, duration: 0.38, ease: 'power3.out', onComplete },
    );
    return;
  }

  gsap.fromTo(
    animTargets,
    { opacity: 0, y: 22, scale: 0.975 },
    {
      opacity: 1,
      y: 0,
      scale: 1,
      duration: 0.48,
      stagger: 0.055,
      ease: 'power3.out',
      clearProps: 'transform',
      onComplete,
    },
  );
}

export function animateMenuEntrance(container) {
  if (!container) {
    return;
  }

  const emblem = container.querySelector('[data-menu-emblem]');
  const headerItems = container.querySelectorAll('[data-menu-header]');
  const modeCards = container.querySelectorAll('[data-menu-card]');
  const secondaryItems = container.querySelectorAll('[data-menu-secondary]');

  const tl = gsap.timeline();

  if (emblem) {
    tl.fromTo(
      emblem,
      { opacity: 0, scale: 0.78, y: -14 },
      { opacity: 1, scale: 1, y: 0, duration: 0.52, ease: 'back.out(1.6)', clearProps: 'transform' },
    );
  }

  if (headerItems.length > 0) {
    tl.fromTo(
      headerItems,
      { opacity: 0, y: 18 },
      { opacity: 1, y: 0, duration: 0.42, stagger: 0.07, ease: 'power3.out', clearProps: 'transform' },
      '-=0.3',
    );
  }

  if (modeCards.length > 0) {
    tl.fromTo(
      modeCards,
      { opacity: 0, y: 28, scale: 0.96 },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: 0.48,
        stagger: 0.08,
        ease: 'power3.out',
        clearProps: 'transform',
      },
      '-=0.22',
    );
  }

  if (secondaryItems.length > 0) {
    tl.fromTo(
      secondaryItems,
      { opacity: 0, y: 16 },
      { opacity: 1, y: 0, duration: 0.36, stagger: 0.06, ease: 'power2.out', clearProps: 'transform' },
      '-=0.26',
    );
  }

  return tl;
}

export function animateScoreboardEntrance(hudRoot) {
  if (!hudRoot) {
    return;
  }

  const topBar = hudRoot.querySelector('[data-hud-top]');
  const bottomBug = hudRoot.querySelector('[data-hud-bottom]');
  const statCells = hudRoot.querySelectorAll('[data-hud-stat]');

  const tl = gsap.timeline();

  if (topBar) {
    tl.fromTo(
      topBar,
      { opacity: 0, y: -28 },
      { opacity: 1, y: 0, duration: 0.45, ease: 'power3.out', clearProps: 'transform' },
    );
  }

  if (bottomBug) {
    tl.fromTo(
      bottomBug,
      { opacity: 0, y: 36, scale: 0.98 },
      { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: 'power3.out', clearProps: 'transform' },
      '-=0.32',
    );
  }

  if (statCells.length > 0) {
    tl.fromTo(
      statCells,
      { opacity: 0, y: 10 },
      { opacity: 1, y: 0, duration: 0.3, stagger: 0.045, ease: 'power2.out', clearProps: 'transform' },
      '-=0.28',
    );
  }

  return tl;
}

export function animateScoreboardExit(hudRoot, onComplete) {
  if (!hudRoot || hudRoot.classList.contains('is-hidden')) {
    onComplete?.();
    return;
  }

  const topBar = hudRoot.querySelector('[data-hud-top]');
  const bottomBug = hudRoot.querySelector('[data-hud-bottom]');

  const tl = gsap.timeline({ onComplete });
  if (topBar) {
    tl.to(topBar, { opacity: 0, y: -20, duration: 0.2, ease: 'power2.in' }, 0);
  }
  if (bottomBug) {
    tl.to(bottomBug, { opacity: 0, y: 24, duration: 0.2, ease: 'power2.in' }, 0);
  }
  if (!topBar && !bottomBug) {
    onComplete?.();
  }
}

/**
 * Attaches crisp GSAP hover & press effects to interactive sports buttons/cards.
 */
export function bindButtonHoverEffects(container, onHoverCue = null) {
  if (!container) {
    return;
  }

  const buttons = container.querySelectorAll('.js-sport-btn');
  for (const btn of buttons) {
    const icon = btn.querySelector('[data-btn-icon]');
    const sheen = btn.querySelector('[data-btn-sheen]');

    btn.addEventListener('mouseenter', () => {
      onHoverCue?.();
      gsap.to(btn, {
        y: -3,
        scale: 1.015,
        duration: 0.22,
        ease: 'power2.out',
        overwrite: 'auto',
      });
      if (icon) {
        gsap.to(icon, {
          scale: 1.12,
          rotate: -4,
          duration: 0.24,
          ease: 'back.out(2)',
          overwrite: 'auto',
        });
      }
      if (sheen) {
        gsap.fromTo(
          sheen,
          { xPercent: -130, opacity: 0.55 },
          { xPercent: 180, opacity: 0, duration: 0.65, ease: 'power2.out', overwrite: 'auto' },
        );
      }
    });

    btn.addEventListener('mouseleave', () => {
      gsap.to(btn, {
        y: 0,
        scale: 1,
        duration: 0.24,
        ease: 'power2.out',
        overwrite: 'auto',
      });
      if (icon) {
        gsap.to(icon, {
          scale: 1,
          rotate: 0,
          duration: 0.24,
          ease: 'power2.out',
          overwrite: 'auto',
        });
      }
    });

    btn.addEventListener('mousedown', () => {
      gsap.to(btn, {
        y: 0,
        scale: 0.985,
        duration: 0.08,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    });

    btn.addEventListener('mouseup', () => {
      gsap.to(btn, {
        y: -3,
        scale: 1.015,
        duration: 0.14,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    });
  }
}
