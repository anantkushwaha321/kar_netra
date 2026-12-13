(function () {
  // Reduced-motion wale users ke liye effects band
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!window.gsap || !window.ScrollTrigger || !window.Lenis) {
    console.warn('Scroll libraries load nahi hui');
    return;
  }

  gsap.registerPlugin(ScrollTrigger);

  // ---------- CSS inject ----------
  const style = document.createElement('style');
  style.textContent = `
    html.lenis, html.lenis body { height: auto; }
    .lenis.lenis-smooth { scroll-behavior: auto !important; }
    #kn-progress {
      position: fixed; top: 0; left: 0; width: 100%; height: 3px; z-index: 99999;
      transform: scaleX(0); transform-origin: left; pointer-events: none;
      background: linear-gradient(90deg, #7c5cff, #00d4ff);
    }
  `;
  document.head.appendChild(style);

  // ---------- 1. Smooth scroll ----------
  const lenis = new Lenis({ lerp: 0.09 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);

  // Anchor links (#features etc.) smooth scroll
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || a.getAttribute('href') === '#') return;
    try {
      const target = document.querySelector(a.getAttribute('href'));
      if (target) { e.preventDefault(); lenis.scrollTo(target, { offset: -70 }); }
    } catch (_) {}
  });

  // ---------- 2. Scroll progress bar ----------
  const bar = document.createElement('div');
  bar.id = 'kn-progress';
  document.body.appendChild(bar);
  gsap.to(bar, {
    scaleX: 1, ease: 'none',
    scrollTrigger: { start: 0, end: 'max', scrub: 0.3 },
  });

  // ---------- Baaki effects: React render hone ke baad ----------
  let initialized = false;

  function initEffects() {
    if (initialized) return;
    initialized = true;

    const root = document.getElementById('root');
    const top = root.children.length === 1 ? root.children[0] : root;
    let blocks = [...root.querySelectorAll('section')];
    if (!blocks.length) {
      blocks = [...top.children].filter((el) => !/^(HEADER|NAV|SCRIPT|STYLE)$/.test(el.tagName));
    }
    const hero = blocks[0];

    // ---- 3. Hero intro + scroll pe parallax fade ----
    if (hero) {
      gsap.from(hero.querySelectorAll('h1, p, a, button'), {
        y: 40, opacity: 0, duration: 0.9, stagger: 0.1, delay: 0.1,
        ease: 'power3.out', clearProps: 'transform,opacity',
      });
      gsap.to(hero, {
        yPercent: 10, opacity: 0.25, ease: 'none',
        scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true },
      });
    }

    // ---- 4. Har section scroll pe slide-up + fade ----
    blocks.slice(1).forEach((block) => {
      gsap.from(block, {
        y: 60, opacity: 0, duration: 1, ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: block, start: 'top 85%', once: true },
      });
    });

    // ---- 5. Headings ka clip reveal ----
    root.querySelectorAll('h2, h3').forEach((h) => {
      gsap.fromTo(h,
        { clipPath: 'inset(0 0 100% 0)', y: 30 },
        {
          clipPath: 'inset(0 0 0% 0)', y: 0, duration: 0.9, ease: 'power3.out',
          clearProps: 'clipPath,transform',
          scrollTrigger: { trigger: h, start: 'top 88%', once: true },
        });
    });

    // ---- 6. Cards: grid/flex containers auto-detect, stagger + 3D tilt ----
    const canHover = window.matchMedia('(hover: hover)').matches;
    root.querySelectorAll('*').forEach((el) => {
      if (el.closest('header, nav, footer, [data-kn-card]')) return;
      const d = getComputedStyle(el).display;
      if (d !== 'grid' && d !== 'flex') return;
      const cards = [...el.children].filter((c) => c.offsetHeight > 80 && c.offsetWidth > 120);
      if (cards.length < 3 || cards.length > 14) return;

      cards.forEach((c) => c.setAttribute('data-kn-card', ''));

      gsap.from(cards, {
        y: 70, opacity: 0, scale: 0.96, duration: 0.9, stagger: 0.12,
        ease: 'power3.out', clearProps: 'transform,opacity',
        scrollTrigger: { trigger: el, start: 'top 85%', once: true },
      });

      if (canHover) {
        cards.forEach((c) => {
          c.addEventListener('pointermove', (e) => {
            const r = c.getBoundingClientRect();
            const x = (e.clientX - r.left) / r.width - 0.5;
            const y = (e.clientY - r.top) / r.height - 0.5;
            gsap.to(c, {
              rotationY: x * 10, rotationX: -y * 10, transformPerspective: 900,
              duration: 0.4, ease: 'power2.out', overwrite: 'auto',
            });
          });
          c.addEventListener('pointerleave', () => {
            gsap.to(c, { rotationX: 0, rotationY: 0, duration: 0.6, ease: 'power3.out', overwrite: 'auto' });
          });
        });
      }
    });

    // ---- 7. Badi images ka parallax ----
    root.querySelectorAll('img').forEach((img) => {
      if (img.offsetHeight < 120) return;
      gsap.fromTo(img, { yPercent: -6 }, {
        yPercent: 6, ease: 'none',
        scrollTrigger: { trigger: img, start: 'top bottom', end: 'bottom top', scrub: true },
      });
    });

    ScrollTrigger.refresh();
  }

  // React ka content aane tak wait karo
  const root = document.getElementById('root');
  let timer;
  const mo = new MutationObserver(() => {
    if (root.querySelector('section, h1, h2')) {
      clearTimeout(timer);
      timer = setTimeout(() => { mo.disconnect(); initEffects(); }, 400);
    }
  });
  mo.observe(root, { childList: true, subtree: true });

  // Safety net
  window.addEventListener('load', () => {
    setTimeout(() => { mo.disconnect(); initEffects(); ScrollTrigger.refresh(); }, 1500);
  });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => ScrollTrigger.refresh());
  }
})();