import { useEffect, useMemo, useRef, useState } from 'react';
import '../landing.css';
import type { PublicStats } from '../types';
import { fetchPublicStats, submitDemoRequest } from '../lib/api';
import { getQueuedVisits } from '../lib/idb';

interface Props {
  onLaunchDashboard: () => void;
  onLaunchInspector: () => void;
  visitorEmail?: string;
  onSwitchGoogleAccount?: () => void;
  canInstallApp?: boolean;
  onInstallApp?: () => void;
}

declare global {
  interface Window {
    gsap?: {
      registerPlugin: (...args: unknown[]) => void;
      context: (fn: () => void, scope?: Element | null) => { revert: () => void };
      ticker: {
        add: (fn: (time: number) => void) => void;
        remove: (fn: (time: number) => void) => void;
        lagSmoothing: (val: number) => void;
      };
      to: (target: unknown, vars: Record<string, unknown>) => unknown;
      from: (target: unknown, vars: Record<string, unknown>) => unknown;
      set: (target: unknown, vars: Record<string, unknown>) => void;
      matchMedia: () => {
        add: (q: string, fn: () => void) => void;
        revert: () => void;
      };
    };
    ScrollTrigger?: {
      update: () => void;
      refresh: () => void;
      batch: (targets: string, vars: Record<string, unknown>) => void;
      create: (vars: Record<string, unknown>) => void;
    };
    Lenis?: new (opts: { lerp: number }) => {
      on: (ev: string, fn: () => void) => void;
      raf: (t: number) => void;
      scrollTo: (target: Element, opts?: { offset?: number }) => void;
      destroy: () => void;
    };
  }
}

const WHEEL_OPTIONS = [
  ['Municipal corporation', 'Nagar palika', 'Cantonment board', 'Smart city SPV'],
  ['Unregistered buildings', 'Under-assessed floors', 'Missing mutations', 'Stale surveys'],
  ['AI gap detection', 'Offline field audit', 'GIS overlay', 'Revenue reconciliation'],
];

const EMPTY_STATS: PublicStats = {
  wards_mapped: 0,
  properties_scanned: 0,
  leakage_flagged_inr: 0,
  field_audits_done: 0,
  matched_count: 0,
  under_assessed_count: 0,
  not_in_register_count: 0,
  expected_total_tax: 0,
  register_total_tax: 0,
};

export function LandingPage({
  onLaunchDashboard,
  onLaunchInspector,
  visitorEmail,
  onSwitchGoogleAccount,
  canInstallApp,
  onInstallApp,
}: Props) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [stats, setStats] = useState<PublicStats>(EMPTY_STATS);
  const [queuedCount, setQueuedCount] = useState(0);
  const [wheelValues, setWheelValues] = useState<[string, string, string]>([
    'Municipal corporation',
    'Unregistered buildings',
    'AI gap detection',
  ]);
  const [spinning, setSpinning] = useState(false);
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    fetchPublicStats()
      .then(setStats)
      .catch(() => {
        // Keep clean zero empty state when backend unavailable
      });
    getQueuedVisits()
      .then((q) => setQueuedCount(q.length))
      .catch(() => {});
  }, []);

  // 32-tile map grid derived strictly from real DB status ratios (neutral empty tiles when 0)
  const mapCells = useMemo(() => {
    const total = stats.matched_count + stats.under_assessed_count + stats.not_in_register_count;
    if (total === 0) {
      return Array.from({ length: 32 }, () => 'transparent');
    }
    const missingSlots = Math.round((stats.not_in_register_count / total) * 32);
    const underSlots = Math.round((stats.under_assessed_count / total) * 32);
    return Array.from({ length: 32 }, (_, idx) => {
      if (idx < missingSlots) return '#ff5a36';
      if (idx < missingSlots + underSlots) return '#d7ff3a';
      return '#fff';
    });
  }, [stats]);

  const barHeights = useMemo(() => {
    const total = Math.max(1, stats.matched_count + stats.under_assessed_count + stats.not_in_register_count);
    if (stats.matched_count + stats.under_assessed_count + stats.not_in_register_count === 0) {
      return ['18%', '18%', '18%', '18%', '18%'];
    }
    const mPct = Math.max(20, Math.round((stats.matched_count / total) * 100));
    const uPct = Math.max(20, Math.round((stats.under_assessed_count / total) * 100));
    const nPct = Math.max(20, Math.round((stats.not_in_register_count / total) * 100));
    return [`${mPct}%`, `${uPct}%`, `${nPct}%`, `${Math.round((mPct + uPct) / 2)}%`, `${Math.round(nPct * 0.7)}%`];
  }, [stats]);

  const revWidths = useMemo(() => {
    const exp = stats.expected_total_tax;
    if (exp <= 0) return ['0%', '0%', '0%'];
    const regPct = Math.min(100, Math.round((stats.register_total_tax / exp) * 100));
    const gapPct = Math.min(100, Math.round((stats.leakage_flagged_inr / exp) * 100));
    return ['100%', `${regPct}%`, `${gapPct}%`];
  }, [stats]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const rm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (rm || !window.gsap || !window.ScrollTrigger) return;

    const gsap = window.gsap;
    const ScrollTrigger = window.ScrollTrigger;
    gsap.registerPlugin(ScrollTrigger);

    let lenisInstance: InstanceType<NonNullable<typeof window.Lenis>> | null = null;
    let rafCallback: ((t: number) => void) | null = null;

    if (window.Lenis) {
      lenisInstance = new window.Lenis({ lerp: 0.09 });
      lenisInstance.on('scroll', ScrollTrigger.update);
      rafCallback = (t: number) => lenisInstance?.raf(t * 1000);
      gsap.ticker.add(rafCallback);
      gsap.ticker.lagSmoothing(0);
    }

    const handleAnchorClick = (e: Event) => {
      const targetEl = e.target as HTMLElement | null;
      const a = targetEl?.closest('a[href^="#"]') as HTMLAnchorElement | null;
      if (!a) return;
      const href = a.getAttribute('href');
      if (!href || href === '#') return;
      const dest = root.querySelector(href);
      if (dest && lenisInstance) {
        e.preventDefault();
        lenisInstance.scrollTo(dest, { offset: -10 });
      }
    };
    root.addEventListener('click', handleAnchorClick);

    let mmq: { add: (q: string, fn: () => void) => void; revert: () => void } | null = null;

    const ctx = gsap.context(() => {
      gsap.to('#bar', {
        scaleX: 1,
        ease: 'none',
        scrollTrigger: { start: 0, end: 'max', scrub: 0.3 },
      });

      gsap.from('.l span', {
        yPercent: 115,
        duration: 1.2,
        stagger: 0.14,
        ease: 'expo.out',
        delay: 0.1,
      });
      gsap.from('.hero .mono, .hb', {
        opacity: 0,
        y: 24,
        duration: 0.55,
        delay: 0.25,
        stagger: 0.1,
      });
      gsap.from('.st', {
        scale: 0,
        rotation: -40,
        duration: 0.9,
        stagger: 0.12,
        delay: 0.9,
        ease: 'back.out(2)',
      });
      root.querySelectorAll<HTMLElement>('.st').forEach((s) => {
        const shift = Number(s.dataset.s || 0);
        gsap.to(s, {
          y: shift,
          ease: 'none',
          scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true },
        });
      });

      gsap.set('.sh .mono, .sh h2, .we li, .wheels > *, .cta h2, .cta form', { opacity: 0, y: 50 });
      ScrollTrigger.batch('.sh .mono, .sh h2, .we li, .wheels > *, .cta h2, .cta form', {
        start: 'top 90%',
        once: true,
        onEnter: (b: unknown) => {
          gsap.to(b, { opacity: 1, y: 0, duration: 1, stagger: 0.1, ease: 'power3.out', overwrite: true });
        },
      });

      mmq = gsap.matchMedia();
      mmq.add('(min-width: 800px)', () => {
        const tr = root.querySelector('#track') as HTMLElement | null;
        if (!tr) return;
        gsap.to(tr, {
          x: () => -(tr.scrollWidth - window.innerWidth),
          ease: 'none',
          scrollTrigger: {
            trigger: '#work',
            start: 'top top',
            end: () => '+=' + (tr.scrollWidth - window.innerWidth + 300),
            pin: true,
            pinSpacing: true,
            scrub: 0.8,
            invalidateOnRefresh: true,
          },
        });
        gsap.from('.card', {
          rotation: (i: number) => (i % 2 ? 4 : -4),
          y: 60,
          opacity: 0,
          duration: 1,
          stagger: 0.1,
          scrollTrigger: { trigger: '#work', start: 'top 70%', once: true },
        });
        root.querySelectorAll('.bars i').forEach((b, i) => {
          gsap.from(b, {
            scaleY: 0,
            duration: 0.9,
            delay: 0.3 + i * 0.08,
            scrollTrigger: { trigger: '#work', start: 'top 40%', once: true },
          });
        });
      });

      gsap.from('.big', {
        yPercent: 60,
        duration: 1.2,
        ease: 'expo.out',
        scrollTrigger: { trigger: '.big', start: 'top 100%', once: true },
      });

      ScrollTrigger.refresh();
    }, root);

    return () => {
      root.removeEventListener('click', handleAnchorClick);
      mmq?.revert();
      ctx.revert();
      if (rafCallback) gsap.ticker.remove(rafCallback);
      lenisInstance?.destroy();
    };
  }, []);

  const handleSpin = () => {
    if (spinning) return;
    setSpinning(true);
    [0, 1, 2].forEach((idx) => {
      let elapsed = 0;
      const iv = window.setInterval(() => {
        setWheelValues((prev) => {
          const next = [...prev] as [string, string, string];
          next[idx] = WHEEL_OPTIONS[idx][Math.floor(Math.random() * WHEEL_OPTIONS[idx].length)];
          return next;
        });
        elapsed += 70;
        if (elapsed > 900 + idx * 450) {
          window.clearInterval(iv);
          if (idx === 2) setSpinning(false);
        }
      }, 70);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    try {
      await submitDemoRequest(email.trim());
      setSubmitted(true);
      setEmail('');
    } catch (err) {
      setSubmitError((err as Error).message || 'Could not submit request');
    }
  };

  return (
    <div ref={rootRef} className="kn-ed">
      <div id="bar" />

      <nav className="ed-nav">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '9px' }}>
          <img src="/icon.svg" alt="KarNetra" style={{ width: '26px', height: '26px', borderRadius: '7px', display: 'block' }} />
          <b>KarNetra</b>
        </span>
        <div className="lk">
          <a href="#work">What we do</a>
          <a href="#we">Approach</a>
          <a href="#numbers">Numbers</a>
          <a href="#start">Start</a>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {onInstallApp && (
            <button type="button" className="btn ghost sm" onClick={onInstallApp}>
              {canInstallApp ? 'Install App ↓' : 'Get App ↓'}
            </button>
          )}
          <button type="button" className="btn sm" onClick={onLaunchDashboard}>
            Open live audit →
          </button>
        </div>
      </nav>

      <header className="hero wrap" id="top">
        <span className="st mono" style={{ top: '150px', right: '6%', background: 'var(--sky)', transform: 'rotate(7deg)' }} data-s="-60">
          AI + GIS
        </span>
        <span className="st mono" style={{ top: '260px', right: '22%', background: 'var(--pink)', transform: 'rotate(-6deg)' }} data-s="-110">
          Offline-first
        </span>
        <span className="st mono" style={{ top: '210px', right: '2%', background: 'var(--sun)', transform: 'rotate(-3deg)' }} data-s="-30">
          Built for ULBs
        </span>
        <p className="mono" style={{ marginBottom: '22px' }}>
          Municipal property tax audit platform ✺ India
        </p>
        <h1>
          <span className="l">
            <span>See every</span>
          </span>
          <span className="l">
            <span>property. Detect</span>
          </span>
          <span className="l">
            <span>
              <em>every tax gap.</em>
            </span>
          </span>
        </h1>
        <div className="hb">
          <p>
            KarNetra maps every parcel, flags the ones missing from the tax roll, and lets field teams verify them offline.
          </p>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <a className="btn" href="#work">
              See how it works ↓
            </a>
            <button type="button" className="btn ghost" onClick={onLaunchInspector}>
              Inspector PWA →
            </button>
            <a className="btn ghost" href="/api/public/download-apk" download="KarNetra.apk">
              Download APK ↓
            </a>
            {onInstallApp && (
              <button type="button" className="btn ghost" onClick={onInstallApp}>
                {canInstallApp ? 'Install App ↗' : 'App Mode ↗'}
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="mq" aria-hidden="true">
        <div id="mq">
          <span>Map every parcel ✺ Spot the unregistered ✺ Verify offline ✺ Close the gap ✺</span>
          <span>Map every parcel ✺ Spot the unregistered ✺ Verify offline ✺ Close the gap ✺</span>
          <span>Map every parcel ✺ Spot the unregistered ✺ Verify offline ✺ Close the gap ✺</span>
          <span>Map every parcel ✺ Spot the unregistered ✺ Verify offline ✺ Close the gap ✺</span>
        </div>
      </div>

      <div>
        <section className="hz" id="work">
          <div className="sh wrap">
            <p className="mono">What KarNetra does</p>
            <h2>
              One platform.
              <br />
              Five jobs.
            </h2>
          </div>
          <div className="track" id="track">
            <article className="card" style={{ background: 'var(--sky)', cursor: 'pointer' }} onClick={onLaunchDashboard}>
              <div>
                <span className="mono">01</span>
                <h3>GIS property mapping</h3>
                <p>Every building and plot on one live ward map, colored by tax status.</p>
              </div>
              <div className="viz">
                <div className="map" id="map">
                  {mapCells.map((bg, idx) => (
                    <i key={idx} style={{ background: bg }} />
                  ))}
                </div>
              </div>
            </article>

            <article className="card" style={{ background: 'var(--lime)', cursor: 'pointer' }} onClick={onLaunchDashboard}>
              <div>
                <span className="mono">02</span>
                <h3>AI gap detection</h3>
                <p>Compares imagery and records to flag buildings missing from the roll.</p>
              </div>
              <div className="viz bars">
                {barHeights.map((h, i) => (
                  <i key={i} style={{ height: h }} />
                ))}
              </div>
            </article>

            <article className="card" style={{ background: 'var(--pink)', cursor: 'pointer' }} onClick={onLaunchInspector}>
              <div>
                <span className="mono">03</span>
                <h3>Offline field verification</h3>
                <p>Surveyors verify on a phone with no network, then sync when back online.</p>
              </div>
              <div className="viz">
                <div className="ph">
                  <span className="mono">FIELD QUEUE</span>
                  <s />
                  <s />
                  <span className="mono">Queued: {queuedCount}</span>
                </div>
              </div>
            </article>

            <article className="card" style={{ background: 'var(--sun)', cursor: 'pointer' }} onClick={onLaunchDashboard}>
              <div>
                <span className="mono">04</span>
                <h3>Revenue reconciliation</h3>
                <p>See assessed, collected and missing revenue side by side, ward by ward.</p>
              </div>
              <div className="viz">
                <div className="rc">
                  {revWidths.map((w, i) => (
                    <div key={i}>
                      <i style={{ width: w }} />
                    </div>
                  ))}
                </div>
              </div>
            </article>

            <article className="card" style={{ background: '#fff', cursor: 'pointer' }} onClick={onLaunchDashboard}>
              <div>
                <span className="mono">05</span>
                <h3>Audit-ready reports</h3>
                <p>Every flag has a trail: source, photo, surveyor, timestamp.</p>
              </div>
              <div className="viz">
                <div className="pp">
                  <i />
                  <i />
                  <i />
                </div>
              </div>
            </article>
          </div>
        </section>
      </div>

      <section className="we wrap" id="we">
        <div className="sh" style={{ paddingLeft: 0 }}>
          <p className="mono">Approach</p>
          <h2>We…</h2>
        </div>
        <ul>
          <li>
            Map every parcel<span>Satellite, survey and tax data in one view.</span>
          </li>
          <li>
            Find the unregistered<span>AI flags what the roll has missed.</span>
          </li>
          <li>
            Verify in the field<span>Works with zero signal.</span>
          </li>
          <li>
            Close the gap<span>Link each finding to recoverable revenue.</span>
          </li>
          <li>
            Keep it auditable<span>A clear trail for every decision.</span>
          </li>
        </ul>
      </section>

      <section className="stats wrap" id="numbers">
        <p className="mono" style={{ marginBottom: '12px' }}>
          Live Database Numbers
        </p>
        <h2>
          We’ve been
          <br />
          busy.
        </h2>
        <div className="sg">
          <div>
            <strong>{stats.wards_mapped.toLocaleString('en-IN')}</strong>
            <small>Wards mapped</small>
          </div>
          <div>
            <strong>{stats.properties_scanned.toLocaleString('en-IN')}</strong>
            <small>Properties scanned</small>
          </div>
          <div>
            <strong>₹{Math.round(stats.leakage_flagged_inr).toLocaleString('en-IN')}</strong>
            <small>Leakage flagged</small>
          </div>
          <div>
            <strong>{stats.field_audits_done.toLocaleString('en-IN')}</strong>
            <small>Field audits done</small>
          </div>
        </div>
        <p className="note mono">
          {stats.wards_mapped === 0
            ? 'No ward datasets uploaded yet. Open live audit to ingest GeoJSON footprints and property registers.'
            : 'Live aggregate figures from connected municipal database.'}
        </p>
      </section>

      <section className="wheels wrap">
        <p className="mono" style={{ marginBottom: '14px' }}>
          Not sure where to start?
        </p>
        <h2>Spin the wheels for a little inspiration.</h2>
        <div className="wg">
          <div className="wh">
            <span className="mono">Who</span>
            <b>{wheelValues[0]}</b>
          </div>
          <div className="wh">
            <span className="mono">Problem</span>
            <b>{wheelValues[1]}</b>
          </div>
          <div className="wh">
            <span className="mono">Fix</span>
            <b>{wheelValues[2]}</b>
          </div>
        </div>
        <button className="btn dk" id="spin" type="button" onClick={handleSpin}>
          Spin ↻
        </button>
      </section>

      <section className="cta wrap" id="start">
        <h2>
          Audits shouldn’t take a year.
          <br />
          <u>Start yours.</u>
        </h2>
        <form id="f" onSubmit={handleSubmit}>
          <input
            id="em"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Your work email"
            aria-label="Your work email"
          />
          <button className="btn" type="submit">
            {submitted ? 'Request saved ✓' : 'Request demo →'}
          </button>
        </form>
        {submitError && (
          <p className="mono" style={{ marginTop: '10px', color: 'var(--red)' }}>
            {submitError}
          </p>
        )}
      </section>

      <footer className="wrap">
        <div className="fl">
          <div>
            <a href="#work">What we do</a>
            <a href="#we">Approach</a>
            <a href="#numbers">Numbers</a>
            <a href="#start">Contact</a>
          </div>
          <span>Until every property is on the map, we survey.</span>
        </div>
        <div className="big">KARNETRA</div>
        <div className="fn mono" style={{ position: 'relative', zIndex: 10, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <span>© 2026 KarNetra. See every property.</span>
          {visitorEmail && onSwitchGoogleAccount && (
            <button
              type="button"
              onClick={onSwitchGoogleAccount}
              style={{
                background: 'none',
                border: 0,
                color: 'inherit',
                font: 'inherit',
                textTransform: 'uppercase',
                cursor: 'pointer',
                textDecoration: 'underline',
              }}
            >
              Signed in: {visitorEmail} (Switch Google Account)
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
