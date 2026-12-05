/* Harte Growth, de film.
 * Opbouw: elke <section class="chapter"> heeft een .scene (vaste beeldlaag) en een .copy (echte tekst).
 * In filmmodus krijgt elke scène drie scroll-gekoppelde delen:
 *   in    -> .scene-in vervaagt erin terwijl het hoofdstuk binnenschuift
 *   bouw  -> de scène-tijdlijn scrubt terwijl de tekst vast staat (sticky)
 *   uit   -> .scene vervaagt weg vóórdat het volgende hoofdstuk verschijnt (na elkaar, nooit over
 *            elkaar heen: er is geen snap, dus elke tussenstand moet er goed uitzien)
 * In/uit zitten op verschillende elementen, zodat ze elkaar nooit overschrijven.
 * Zonder JS of met prefers-reduced-motion blijft alles statisch: CSS toont het eindbeeld.
 */
(function () {
  'use strict';

  var FILM_SECONDS = 70;   // lengte van de "film" voor de tijdcode
  var FPS = 25;
  var REST_OFFSET = 0.06;  // rustpunt ligt 6% van een scherm vóór het einde van de bouw

  var root = document.documentElement;
  var chapters = Array.prototype.slice.call(document.querySelectorAll('.chapter'));
  var links = Array.prototype.slice.call(document.querySelectorAll('.tl-clips a'));
  var tcEl = document.getElementById('tc');
  var nowEl = document.getElementById('tl-now');
  var fill = document.querySelector('.tl-fill');
  var head = document.querySelector('.tl-head');
  var LANG = (root.lang || 'nl').slice(0, 2).toLowerCase();
  if (['nl', 'en', 'es'].indexOf(LANG) < 0) LANG = 'nl';
  // teksten die dit script zelf schrijft, in de taal van de pagina
  var TXT = {
    nl: { video: 'Voorbeeldvideo', videoPortrait: 'Voorbeeldvideo, staand formaat', sending: 'Versturen...',
          fail: 'Versturen is niet gelukt. Je gegevens staan er nog. Probeer het opnieuw, of stuur ons direct een bericht.',
          waFail: 'Hoi! Het formulier lukte niet, dus ik stuur het zo. Mijn naam is ', waBtn: 'Stuur via WhatsApp' },
    en: { video: 'Example video', videoPortrait: 'Example video, portrait format', sending: 'Sending...',
          fail: "Sending didn't work. Your details are still here. Try again, or message us directly.",
          waFail: "Hi! The form didn't work, so I'm sending it this way. My name is ", waBtn: 'Send via WhatsApp' },
    es: { video: 'Vídeo de ejemplo', videoPortrait: 'Vídeo de ejemplo, formato vertical', sending: 'Enviando...',
          fail: 'No se ha podido enviar. Tus datos siguen aquí. Inténtalo de nuevo o escríbenos directamente.',
          waFail: '¡Hola! El formulario no funcionó, así que os lo envío por aquí. Me llamo ', waBtn: 'Enviar por WhatsApp' }
  }[LANG];

  setupFab();
  fillPrice();
  setupForm();
  setupLeadLinks(); // knoppen naar het formulier kiezen alvast de juiste wens
  setupReelStrip(); // Media: echte video's als tegels, spelen af bij hover
  setupMenu();
  setupMore();
  setupTuck();

  if (!window.gsap || !window.ScrollTrigger) return; // CDN niet geladen: statische versie blijft staan

  // Lichte modus: databesparing aan of een toestel met weinig geheugen. De film blijft, maar video's
  // spelen gewoon af in plaats van mee te lopen met het scrollen (terugspoelen is zwaar voor zo'n toestel).
  var conn = navigator.connection || {};
  var LITE = !!conn.saveData || (navigator.deviceMemory && navigator.deviceMemory <= 2) ||
    /(^|-)2g$/.test(conn.effectiveType || '');
  if (LITE) root.classList.add('film-lite');

  gsap.registerPlugin(ScrollTrigger, ScrollToPlugin);
  ScrollTrigger.config({ ignoreMobileResize: true });
  setupPhone(); // telefoon zonder film: brede sites + WhatsApp-gesprek op scroll

  /* ---------- Scènes: per hoofdstuk een functie die de bouw-tijdlijn vult ---------- */
  var SCENES = {};
  // Mobiel: in deze hoofdstukken komt eerst het beeld (de opbouw, zonder tekst), daarna de tekst over het
  // eindbeeld. Show, then tell. Opening en Media houden de tekst vooraf: daar is de tekst de aanloop.
  var PAYOFF = { fundament: 1, verkeer: 1, opvolging: 1, prijs: 1 }; // prijs = Pakketten

  // 1. Opening: echte klantsites zweven los in 3D (desktop: laptops + telefoons, mobiel: telefoons).
  //    Scrollen: één site komt groot naar voren, de rest vliegt naar buiten weg. Kort: ±1 scherm scrollen.
  //    Plek per kaart: [x, y] als deel van de beeldbreedte/-hoogte vanaf het midden, schaal, kanteling.
  var fly = document.querySelector('.fly');
  var stack = fly;
  var SPOTS = {
    desk: {
      'd-acmen': [0, 0.02, 0.5, 0, -10], 'd-timecargo': [-0.25, -0.28, 0.38, -3, 14], 'd-amexpat': [0.25, -0.29, 0.36, 3, -14],
      'd-sunkey': [0.25, 0.28, 0.38, 2, -12], 'm-acmen': [-0.4, 0.2, 0.34, -6, 16], 'm-timecargo': [0.43, -0.02, 0.32, 6, -18],
      'm-sunkey': [-0.12, 0.3, 0.3, -3, 8], 'm-amexpat': [-0.43, -0.06, 0.3, -5, 18]
    },
    mob: {
      'm-timecargo': [-0.34, -0.18, 0.33, -11, 0], 'm-acmen': [-0.12, -0.22, 0.39, -3, 0],
      'm-sunkey': [0.12, -0.22, 0.39, 3, 0], 'm-amexpat': [0.34, -0.18, 0.33, 11, 0]
    }
  };
  SCENES.opening = function (tl, s) {
    if (!fly) return;
    var spots = s.mobile ? SPOTS.mob : SPOTS.desk;
    var cards = toArray(fly.querySelectorAll('.fl')).filter(function (c) { return spots[c.dataset.k]; });
    var main = fly.querySelector(s.mobile ? '.fl-m.fl-main' : '.fl-d.fl-main');
    var W = function () { return fly.clientWidth; }, H = function () { return fly.clientHeight; };
    gsap.set(fly, { perspective: 1400 });
    var n = 0;
    cards.forEach(function (c) {
      var p = spots[c.dataset.k];
      var from = { x: function () { return p[0] * W(); }, y: function () { return p[1] * H(); }, scale: p[2], rotation: p[3], rotationY: p[4], autoAlpha: 1 };
      if (c === main) {
        tl.fromTo(c, from, { x: 0, y: 0, scale: 1, rotation: 0, rotationY: 0, duration: 0.8, ease: 'power2.inOut' }, 0);
      } else {
        tl.fromTo(c, from, {
          x: function () { return p[0] * W() * 2.6 + (p[0] < 0 ? -1 : 1) * W() * 0.15; }, y: function () { return p[1] * H() * 2.2; },
          scale: p[2] * 0.85, rotation: p[3] * 2.5, autoAlpha: 0, duration: 0.55, ease: 'power2.in'
        }, 0.04 + 0.05 * n++);
      }
    });
    tl.set({}, {}, 1);
  };
  // Leven: kaarten zweven zachtjes (stopt buiten beeld), laptops laden na de eerste render (alleen desktop),
  // desktop: het geheel kantelt licht mee met de muis (quickTo).
  function wallLife(mobile) {
    if (!fly) return function () {};
    if (!mobile) afterFirstRender(function () {
      toArray(fly.querySelectorAll('img[data-src]')).forEach(function (img) { img.src = img.dataset.src; img.removeAttribute('data-src'); });
    });
    var floats = toArray(fly.querySelectorAll('.fl-f')).map(function (f, i) {
      return gsap.fromTo(f, { y: -7, rotation: -0.6 }, { y: 7, rotation: 0.6, duration: 2.6 + (i % 4) * 0.45, ease: 'sine.inOut', yoyo: true, repeat: -1, delay: -i * 0.7 });
    });
    ScrollTrigger.create({
      trigger: '#opening', start: 'top bottom', end: 'bottom top',
      onToggle: function (self) { floats.forEach(function (t) { if (self.isActive) t.resume(); else t.pause(); }); }
    });
    if (mobile || !window.matchMedia('(pointer: fine)').matches) return function () { floats.forEach(function (t) { t.kill(); }); };
    gsap.set(fly, { transformPerspective: 1800 });
    var ry = gsap.quickTo(fly, 'rotationY', { duration: 1, ease: 'power3' }), rx = gsap.quickTo(fly, 'rotationX', { duration: 1, ease: 'power3' });
    var move = function (e) {
      if (window.scrollY > window.innerHeight * 1.5) return;
      ry((e.clientX / window.innerWidth - 0.5) * 10);
      rx((e.clientY / window.innerHeight - 0.5) * -7);
    };
    window.addEventListener('mousemove', move, { passive: true });
    return function () { window.removeEventListener('mousemove', move); floats.forEach(function (t) { t.kill(); }); };
  }
  // Kop in losse woorden (één keer), zodat hij woord voor woord kan opkomen. De tekst zelf blijft gelijk.
  function splitWords(h) {
    if (!h) return [];
    if (!h.dataset.split) {
      h.dataset.split = '1';
      var esc = function (t) { return t.replace(/&/g, '&amp;').replace(/</g, '&lt;'); };
      h.innerHTML = h.textContent.trim().split(/\s+/).map(function (w) { return '<span class="w"><i>' + esc(w) + '</i></span>'; }).join(' ');
    }
    return toArray(h.querySelectorAll('.w > i'));
  }
  function stackIntro(s) {
    var words = splitWords(document.getElementById('opening-h'));
    var rest = toArray(document.querySelectorAll('#opening .copy-body > :not(h1)'));
    var parts = fly ? toArray(fly.querySelectorAll('.fl-in')).filter(visible) : [];
    return gsap.timeline()
      .call(function () { root.classList.remove('intro'); }, null, 0)
      .fromTo(words, { yPercent: 110 }, { yPercent: 0, duration: 0.8, stagger: 0.04, ease: 'expo.out' }, 0)
      .fromTo(rest, { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.6, stagger: 0.05, ease: 'power3.out' }, 0.25)
      .fromTo(parts, { autoAlpha: 0, y: 90, scale: 0.7 }, { autoAlpha: 1, y: 0, scale: 1, duration: 1, stagger: { each: 0.06, from: 'random' }, ease: 'expo.out' }, 0.05);
  }

  // 2. Media: losse foto's vallen in de bak, schuiven op de tijdlijn, krijgen cuts, tekst en geluid,
  //    en spelen af als afgewerkte 9:16-video in het programmascherm.
  var media = { video: null, hasVideo: false, t0: 0.64, span: 0.3 };
  var mediaActive = false; // resultaatvideo in beeld -> afspelen
  var mediaResultAt = 0.7; // deel van de Media-opbouw waarop de resultaatlaag (mobiel) volledig op is; zie hieronder
  var clipVideo = document.querySelector('.shot-video'); // ruwe clip in de bak

  SCENES.media = function (tl, s) {
    var only = s.mobile ? ':not(.is-extra)' : '';
    var shots = toArray(s.q('.shot' + only));
    var clips = toArray(s.q('.clip' + only));
    var edit = s.scene.querySelector('.edit');
    var lane = s.scene.querySelector('.lane-v1');
    var narrow = function () { return edit.offsetWidth < 600; };

    // Doelpositie van elke foto: het miniatuurtje van zijn clip op V1, relatief aan .edit.
    function delta(i) {
      var from = offsetIn(shots[i], edit);
      var to = offsetIn(clips[i].querySelector('.clip-thumb'), edit);
      return { x: to.x - from.x, y: to.y - from.y, scale: to.h / from.h };
    }

    tl.fromTo(shots, { yPercent: -140, autoAlpha: 0, rotation: 0 }, {
        yPercent: 0, autoAlpha: 1,
        rotation: function (i, el) { return s.mobile ? 0 : Number(el.dataset.r || 0); },
        duration: 0.12, stagger: 0.02, ease: 'power2.out'
      }, 0)
      .fromTo(clips, { autoAlpha: 0 }, { autoAlpha: 0, duration: 0.01 }, 0)
      .fromTo(s.q('.cut'), { scaleY: 0 }, { scaleY: 0, duration: 0.01 }, 0)
      .fromTo(s.q('.title-clip'), { scaleX: 0 }, { scaleX: 0, duration: 0.01 }, 0)
      .fromTo(s.q('.title-clip span'), { autoAlpha: 0 }, { autoAlpha: 0, duration: 0.01 }, 0)
      .fromTo(s.q('.wave'), { scaleX: 0 }, { scaleX: 0, duration: 0.01 }, 0)
      .fromTo(s.q('.edit-head'), { x: 0, autoAlpha: 0 }, { x: 0, autoAlpha: 0, duration: 0.01 }, 0);

    // foto's naar de tijdlijn, één voor één
    shots.forEach(function (shot, i) {
      var at = 0.22 + i * (0.26 / shots.length);
      tl.to(shot, {
        x: function () { return delta(i).x; },
        y: function () { return delta(i).y; },
        scale: function () { return delta(i).scale; },
        rotation: 0, duration: 0.08, ease: 'power2.inOut'
      }, at)
        .to(shot, { autoAlpha: 0, duration: 0.015 }, at + 0.08)
        .to(clips[i], { autoAlpha: 1, duration: 0.015 }, at + 0.075);
    });

    tl.to(s.q('.bin .edit-label'), { autoAlpha: 0.35, duration: 0.05 }, 0.48)
      .to(toArray(s.q('.cut')).filter(visible), { scaleY: 1, duration: 0.04, stagger: 0.012, ease: 'back.out(3)' }, 0.5)
      .to(s.q('.title-clip'), { scaleX: 1, duration: 0.06, ease: 'power2.out' }, 0.56)
      .to(s.q('.title-clip span'), { autoAlpha: 1, duration: 0.02 }, 0.61)
      .to(s.q('.wave'), { scaleX: 1, duration: 0.08, ease: 'power1.out' }, 0.56)
      .to(s.q('.edit-head'), { autoAlpha: 1, duration: 0.02 }, 0.6)
      .to(s.q('.edit-head'), { x: function () { return lane.offsetWidth; }, duration: media.span, ease: 'none' }, media.t0);

    // smal scherm: tijdlijn dimt, resultaat komt als laag erover
    tl.fromTo(s.q('.edit-main'), { autoAlpha: 1 }, {
      autoAlpha: function () { return narrow() ? 0.3 : 1; }, duration: 0.06
    }, 0.6)
      .fromTo(s.q('.program'), { autoAlpha: function () { return narrow() ? 0 : 1; }, scale: function () { return narrow() ? 0.9 : 1; } }, {
        autoAlpha: 1, scale: 1, duration: 0.06, ease: 'power2.out'
      }, 0.6);

  };

  // 3. Fundament: voorbeeldsite Studio Halm (fictief architectenbureau) in het browservenster, in HTML nagebouwd.
  //    De tijdlijn speelt de effecten van die site af op het scrollen: kop uit het masker, de kaart wordt
  //    volledig beeld, de foto krimpt in de letters van HALM, de projecten schuiven horizontaal voorbij en aan
  //    het eind springt de WhatsApp-knop erin. Alleen transform/opacity/clip-path: licht voor de GPU.
  //    Ook gebruikt voor de telefoon zonder film (setupPhone), met een eigen scrub-tijdlijn.
  function halmBuild(tl, b) {
    var one = function (sel) { return b.querySelector(sel); };
    var all = function (sel) { return b.querySelectorAll(sel); };
    var view = one('.halm'), track = one('.hm-track');
    if (!view || !track) return;
    var travel = function () { return -Math.max(0, track.scrollWidth - (view.clientWidth - 2 * track.offsetLeft)); };
    var card = 'inset(61% 33% 4% 33% round 1.2cqw)';
    tl.fromTo(one('.br-url'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.04 }, 0)
      // laden: de kaart schuift van onderen op, de kop komt regel voor regel uit het masker
      .fromTo(one('.hm-frame'), { clipPath: 'inset(100% 33% 4% 33% round 1.2cqw)' }, { clipPath: card, duration: 0.1, ease: 'power3.out' }, 0.02)
      .fromTo(all('.hm-l > span'), { yPercent: 110 }, { yPercent: 0, duration: 0.08, stagger: 0.025, ease: 'power3.out' }, 0.02)
      .fromTo(all('.hm-hero .hm-nav, .hm-eyebrow, .hm-sub, .hm-btn'), { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.07, stagger: 0.015, ease: 'power2.out' }, 0.05)
      // de kaart wordt volledig beeld
      .fromTo(one('.hm-frame'), { clipPath: card }, { clipPath: 'inset(0% 0% 0% 0% round 0cqw)', duration: 0.2, ease: 'power2.inOut', immediateRender: false }, 0.17)
      .fromTo(one('.hm-frame img'), { scale: 1.18 }, { scale: 1, duration: 0.2, ease: 'power2.inOut' }, 0.17)
      .to(one('.hm-copy'), { yPercent: -28, autoAlpha: 0, duration: 0.12, ease: 'power1.in' }, 0.17)
      .to(one('.hm-hero .hm-nav'), { color: '#EFECE6', duration: 0.04 }, 0.3)
      .fromTo(one('.hm-cap'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.04 }, 0.33)
      // HALM: de foto krimpt in de letters
      .fromTo(one('.hm-mask'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.02 }, 0.42)
      .fromTo(one('.hm-word'), { scale: 7 }, { scale: 1, duration: 0.18, ease: 'power2.inOut' }, 0.42)
      .fromTo(one('.hm-full'), { autoAlpha: 1, scale: 1 }, { autoAlpha: 0, scale: 0.9, duration: 0.09, ease: 'power2.inOut' }, 0.42)
      .fromTo(all('.hm-under span'), { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.04, stagger: 0.012 }, 0.57)
      // projecten: de pagina schuift omhoog, daarna loopt de rij horizontaal voorbij
      .fromTo(one('.hm-work'), { autoAlpha: 1, yPercent: 100 }, { yPercent: 0, duration: 0.08, ease: 'power2.inOut' }, 0.66)
      .fromTo(track, { x: 0 }, { x: travel, duration: 0.22 }, 0.74)
      .fromTo(one('.hm-wa'), { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 1, scale: 1, duration: 0.05, ease: 'back.out(2.6)' }, 0.86);
  }
  SCENES.fundament = function (tl, s) { halmBuild(tl, s.scene.querySelector('.browser')); };

  // 4. Verkeer: een zoekpagina die meescrollt. De vraag wordt getypt, het AI-overzicht noemt de villa, op de
  //    kaart springt zijn pin eruit en in de gewone resultaten klimt hij van onder naar plek 1. Illustratie.
  //    In de HTML staat alles al in het eindbeeld; de animatie bouwt het op.
  var typedQuery = null; // oorspronkelijke zoekvraag, terug bij opruimen (reduced motion)
  SCENES.verkeer = function (tl, s) {
    var page = s.scene.querySelector('.s-page'), view = s.scene.querySelector('.s-view'), stick = s.scene.querySelector('.s-stick');
    var typed = s.scene.querySelector('.s-typed'), query = typedQuery = typedQuery || typed.textContent, type = { n: 0 };
    var rows = toArray(s.q('.res')).filter(visible);
    var you = rows[0];
    var others = rows.slice(1);
    var step = function () { return rows[1].offsetTop - rows[0].offsetTop; };
    var travel = function () { return Math.max(0, page.offsetHeight - view.clientHeight); };
    // pagina zo ver omhoog dat een blok net onder de bovenrand staat (nooit verder dan de pagina lang is)
    var scrollTo = function (sel) {
      var el = s.scene.querySelector(sel);
      return function () { return -Math.min(travel(), Math.max(0, el.offsetTop - stick.offsetHeight - view.clientHeight * 0.03)); };
    };

    tl.fromTo(s.q('.br-url'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.03 }, 0.12)
      .fromTo(type, { n: 0 }, { n: query.length, duration: 0.12, onUpdate: function () { typed.textContent = query.slice(0, Math.round(type.n)); } }, 0.16)
      .fromTo(s.q('.s-tabs'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.03 }, 0.28)
      // AI-overzicht: blok opent, tekst komt in, de villanaam wordt gemarkeerd
      .fromTo(s.q('.s-ai'), { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.06, ease: 'power2.out' }, 0.3)
      .fromTo(s.q('.s-ai-t'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.05 }, 0.33)
      .fromTo(s.q('.s-ai mark'), { '--hl': '0%' }, { '--hl': '100%', duration: 0.06, ease: 'power2.inOut' }, 0.38)
      .fromTo(s.q('.s-local'), { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.06, ease: 'power2.out' }, 0.34)
      // naar de kaart: pins vallen, die van jou springt en jouw vermelding licht op
      .fromTo(stick, { autoAlpha: 0, yPercent: -100 }, { autoAlpha: 1, yPercent: 0, duration: 0.04, ease: 'power2.out' }, 0.44)
      .fromTo(page, { y: 0 }, { y: scrollTo('.s-local'), duration: 0.1, ease: 'power2.inOut' }, 0.44)
      .fromTo(s.q('.pin'), { autoAlpha: 0, yPercent: -120 }, { autoAlpha: 1, yPercent: 0, duration: 0.05, stagger: 0.02, ease: 'bounce.out' }, 0.49)
      .fromTo(s.q('.pin-you'), { scale: 1 }, { scale: 1.35, duration: 0.04, yoyo: true, repeat: 1, ease: 'power1.inOut', transformOrigin: '0% 100%' }, 0.57)
      .fromTo(s.q('.pl-you'), { backgroundColor: 'rgba(255,246,244,0)', boxShadow: 'inset 0px 0 0 #FF3B30' }, { backgroundColor: 'rgba(255,246,244,1)', boxShadow: 'inset 3px 0 0 #FF3B30', duration: 0.05 }, 0.58)
      // naar de gewone resultaten: jouw site klimt naar boven
      .to(page, { y: scrollTo('.serp-list'), duration: 0.1, ease: 'power2.inOut' }, 0.65)
      .fromTo(rows, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.05, stagger: 0.015 }, 0.66)
      .fromTo(you, { y: function () { return step() * others.length; } }, { y: 0, duration: 0.24, ease: 'power2.inOut' }, 0.72)
      .fromTo(s.q('.chart'), { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.08, ease: 'power2.out' }, 0.72)
      .fromTo(s.q('.chart-cover'), { scaleX: 1 }, { scaleX: 0, duration: 0.26, ease: 'power1.inOut' }, 0.74);
    // mobiel: de camera komt dichterbij op het moment dat jij omhoog klimt
    if (s.mobile) tl.fromTo(s.q('.serp-wrap'), { scale: 1 }, { scale: 1.08, transformOrigin: '50% 40%', duration: 0.22, ease: 'power2.inOut' }, 0.7);

    // de anderen schuiven één plek omlaag op het moment dat jij ze passeert (onderste eerst)
    others.forEach(function (row, i) {
      var passAt = 0.72 + 0.24 * ((others.length - 1 - i) + 0.5) / others.length;
      tl.fromTo(row, { y: function () { return -step(); } }, { y: 0, duration: 0.07, ease: 'power2.inOut' }, passAt - 0.035);
    });
  };

  // 5. Opvolging: bericht komt binnen, 'typt...', automatisch antwoord, klant reageert, samenvatting schuift uit.
  SCENES.opvolging = function (tl, s) {
    var msgs = toArray(s.q('.msg'));
    var typing = s.scene.querySelector('.typing');
    var pop = function (el, at) {
      tl.fromTo(el, { autoAlpha: 0, scale: 0.85, y: 10 }, { autoAlpha: 1, scale: 1, y: 0, duration: 0.06, ease: 'back.out(2)' }, at);
    };

    tl.fromTo(s.q('.phone'), { y: 30 }, { y: 0, duration: 0.1, ease: 'power2.out' }, 0)
      .fromTo(s.q('.ph-day'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.04 }, 0.04);
    pop(msgs[0], 0.05);
    tl.fromTo(typing, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.03 }, 0.16)
      .to(typing.children, { y: -4, duration: 0.025, ease: 'sine.inOut', yoyo: true, repeat: 5, stagger: 0.012 }, 0.18)
      .to(typing, { autoAlpha: 0, duration: 0.02 }, 0.34);
    pop(msgs[1], 0.34);
    pop(msgs[2], 0.54);
    tl.fromTo(s.q('.summary'), { autoAlpha: 0, x: 40 }, { autoAlpha: 1, x: 0, duration: 0.1, ease: 'power3.out' }, 0.7)
      .fromTo(s.q('.summary dl > div'), { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.05, stagger: 0.03 }, 0.78);
  };

  // 6. Pakketten: drie maandpakketten komen één voor één binnen, de bedragen tellen op van 0, daarna
  //    stappen de andere twee terug en licht Growth op (ring + label). Onderaan schuift de website-regel in.
  //    De bedragen staan in de HTML al goed (statische versie); hier tellen ze alleen op tijdens het scrollen.
  SCENES.prijs = function (tl, s) {
    var cards = toArray(s.q('.pl-card'));
    var pick = s.scene.querySelector('.pl-card.is-pick');
    var rest = cards.filter(function (c) { return c !== pick; });
    tl.fromTo(s.q('.pl-label'), { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.05, ease: 'power2.out' }, 0.02)
      .fromTo(cards, { autoAlpha: 0, y: 46, scale: 0.94 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.14, stagger: 0.09, ease: 'power3.out' }, 0.05)
      .fromTo(s.q('.pl-line'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.05, stagger: 0.06 }, 0.2);
    toArray(s.q('.pl-price b[data-to]')).forEach(function (b, i) {
      var to = Number(b.dataset.to), n = { v: 0 };
      tl.fromTo(n, { v: 0 }, {
        v: to, duration: 0.18, ease: 'power2.out',
        onUpdate: function () { b.textContent = String(Math.round(n.v)); }
      }, 0.1 + i * 0.09);
    });
    tl.fromTo(s.q('.pl-ring'), { autoAlpha: 0, scale: 1.06 }, { autoAlpha: 1, scale: 1, duration: 0.08, ease: 'power2.out' }, 0.52)
      .to(rest, { opacity: 0.5, duration: 0.1 }, 0.52)
      .to(pick, { scale: 1.035, duration: 0.1, ease: 'power2.inOut' }, 0.52)
      .fromTo(s.q('.pl-tag'), { autoAlpha: 0, yPercent: -10, scale: 0.7 }, { autoAlpha: 1, yPercent: -50, scale: 1, duration: 0.06, ease: 'back.out(2.6)' }, 0.58)
      .fromTo(s.q('.pl-site'), { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: 0.08, ease: 'power2.out' }, 0.7);
    // mobiel: de camera duwt in op het gekozen pakket
    if (s.mobile) tl.fromTo(s.q('.plans'), { scale: 1 }, { scale: 1.03, transformOrigin: '50% 45%', duration: 0.2, ease: 'power2.inOut' }, 0.6);
    growthChart(tl, s, 0.95);
  };

  // Pakketten, tweede deel: de kaarten maken plaats voor een groeigrafiek. De lijn tekent zichzelf (met gloed en
  // een stip die meeloopt), wordt per pakket steiler en de pakketlabels springen op als de lijn ze passeert.
  // Daarna het echte A/C Men-cijfer. Alles loopt mee met het scrollen.
  function growthChart(tl, s, t0) {
    var g = s.scene.querySelector('.growth');
    if (!g || s.mobile) return;
    var line = g.querySelector('.gr-line'), glow = g.querySelector('.gr-glow');
    var dot = g.querySelector('.gr-dot'), halo = g.querySelector('.gr-halo');
    var clip = g.querySelector('.gr-clip');
    var len = line.getTotalLength();
    var chips = toArray(g.querySelectorAll('.gr-chip'));
    var draw = { p: 0 };
    var at = function (p) {
      var pt = line.getPointAtLength(p * len);
      dot.setAttribute('cx', pt.x); dot.setAttribute('cy', pt.y);
      halo.setAttribute('cx', pt.x); halo.setAttribute('cy', pt.y);
      clip.setAttribute('width', Math.max(0, pt.x));
      g.style.setProperty('--glow', p.toFixed(3));
    };
    gsap.set([line, glow], { strokeDasharray: len, strokeDashoffset: len });
    at(0);
    tl.to(s.q('.plans'), { autoAlpha: 0, y: -40, scale: 0.94, duration: 0.14, ease: 'power2.in' }, t0)
      .fromTo(g, { autoAlpha: 0, y: 50, scale: 0.95 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.16, ease: 'power3.out' }, t0 + 0.08)
      .fromTo(g.querySelectorAll('.gr-grid line'), { scaleX: 0, transformOrigin: '0% 50%' }, { scaleX: 1, duration: 0.12, stagger: 0.025, ease: 'power2.out' }, t0 + 0.14)
      .fromTo(g.querySelectorAll('.gr-phase line'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.05, stagger: 0.18 }, t0 + 0.34)
      .fromTo([line, glow], { strokeDashoffset: len }, { strokeDashoffset: 0, duration: 0.62, ease: 'power1.inOut' }, t0 + 0.26)
      .fromTo(draw, { p: 0 }, { p: 1, duration: 0.62, ease: 'power1.inOut', onUpdate: function () { at(draw.p); } }, t0 + 0.26);
    [0.22, 0.56, 0.9].forEach(function (f, i) {
      tl.fromTo(chips[i], { autoAlpha: 0, scale: 0.6, xPercent: -50, yPercent: -135 }, { autoAlpha: 1, scale: 1, xPercent: -50, yPercent: -135, duration: 0.06, ease: 'back.out(2.4)' }, t0 + 0.26 + 0.62 * f);
    });
    tl.fromTo(g.querySelector('.gr-proof'), { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.1, ease: 'power2.out' }, t0 + 0.9)
      .to(g, { scale: 1.02, duration: 0.25, ease: 'power1.inOut' }, t0 + 0.9);
  }

  // Laadt pas na de eerste render (load-event + idle), zodat de homepage snel verschijnt.
  function afterFirstRender(fn) {
    var idle = function () {
      if (window.requestIdleCallback) requestIdleCallback(fn, { timeout: 1500 });
      else setTimeout(fn, 200);
    };
    if (document.readyState === 'complete') idle();
    else window.addEventListener('load', idle, { once: true });
  }
  function pick(el, key) {
    var mobile = window.matchMedia('(max-width: 767px)').matches;
    return (mobile && el.dataset[key + 'Mobile']) || el.dataset[key];
  }

  // Beelden van Media (foto's, miniaturen, clip, posters) en het resultaat pas laden als Media in zicht komt:
  // ze staan in de vaste beeldlaag, dus loading="lazy" zou ze meteen laden en de eerste schermvulling vertragen.
  function loadMediaAssets() {
    mediaAssetsRequested = true;
    // Geen loading="lazy": in een vaste, (nog) onzichtbare laag met transforms beslist elke browser anders
    // of een beeld 'in beeld' is (Safari laadde ze niet). Wij beslissen zelf: alles wat getoond wordt, laadt.
    var mobile = window.matchMedia('(max-width: 767px)').matches;
    Array.prototype.forEach.call(document.querySelectorAll('#media img[data-src]'), function (img) {
      if (mobile && img.closest('.is-extra')) return; // mobiel verborgen extra's: niet laden
      img.src = img.dataset.src;
      img.removeAttribute('data-src');
    });
    if (clipVideo && clipVideo.dataset.src) {
      clipVideo.poster = clipVideo.dataset.poster;
      clipVideo.src = clipVideo.dataset.src;
      clipVideo.removeAttribute('data-src');
    }
    loadMediaVideo();
  }

  // Wordt het scherm breder (telefoon gedraaid, venster groter), dan alsnog de extra foto's laden.
  var wideMq = window.matchMedia('(max-width: 767px)');
  var onWidth = function () { if (!wideMq.matches && mediaAssetsRequested) loadMediaAssets(); };
  if (wideMq.addEventListener) wideMq.addEventListener('change', onWidth);
  var mediaAssetsRequested = false;

  function loadMediaVideo() {
    var video = document.querySelector('video[data-slot="media-result"]');
    if (!video) return;
    if (video.dataset.loaded) return;
    video.dataset.loaded = '1';
    if (video.dataset.poster) video.poster = video.dataset.poster;
    video.preload = root.classList.contains('film-on') ? 'auto' : 'metadata';
    video.addEventListener('loadedmetadata', function () {
      if (!isFinite(video.duration) || !video.duration) return; // kapot bestand: de poster blijft staan
      media.video = video;
      media.hasVideo = true;
      if (!root.classList.contains('film-on')) {
        // statische versie: gewoon afspeelbaar met bediening
        video.controls = true;
        video.removeAttribute('tabindex');
        video.setAttribute('aria-label', TXT.video);
        video.closest('.scene').removeAttribute('aria-hidden');
      } else {
        // speelt gewoon af (loop, gedempt) zolang Media in beeld is; anders gepauzeerd
        video.loop = true;
        if (mediaActive) play(video);
      }
      ScrollTrigger.update();
    }, { once: true });
    video.src = pick(video, 'src');
    video.load();
  }

  /* ---------- Opening: 16:9 ruw materiaal -> 9:16 resultaat ---------- */
  var op = {
    mon: document.querySelector('.op-mon'),
    v16: document.querySelector('.op-v16'),
    v9: document.querySelector('.op-v9'),
    fmt: document.querySelector('.op-format'),
    portrait: false,
    loaded: false
  };

  function loadV9() {
    if (op.loaded || !op.v9) return;
    op.loaded = true;
    op.v9.poster = pick(op.v9, 'poster');
    op.v9.preload = 'auto';
    op.v9.src = pick(op.v9, 'src');
    op.v9.load();
  }
  function play(v) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }

  // De opening speelt gewoon af, in een loop. Alleen de wissel 16:9 -> 9:16 hangt aan het scrollen; bij de
  // wissel neemt de ene video de tijd van de andere over, zodat het beeld doorloopt.
  function seek(v, t) {
    if (v.readyState < 1) return;
    try { v.currentTime = t; } catch (e) {}
  }
  var openingVisible = true;
  function playOpening() {
    if (!openingVisible) return;
    play(op.portrait && op.loaded ? op.v9 : op.v16);
  }

  // Transform voor de staande stand: de 9:16-strook wordt zo groot als (en staat waar) het
  // 9:16-scherm van Media, zodat de video daar naadloos in overgaat. Mobiel: vult het hele scherm (Reel).
  function portraitTarget(mobile) {
    var mon = op.mon, box = mon.parentElement;
    var W = mon.offsetWidth, H = mon.offsetHeight;
    var mx = mon.offsetLeft + W / 2, my = mon.offsetTop + H / 2;
    var pf = document.querySelector('#media .program-frame');
    var edit = document.querySelector('#media .edit');
    var k, cx, cy;
    if (!mobile && pf && edit && edit.offsetWidth >= 600) {
      var r = offsetIn(pf, document.querySelector('#media .scene-in'));
      k = r.h / H; cx = r.x + r.w / 2; cy = r.y + r.h / 2;
    } else {
      k = Math.max(box.offsetHeight / H, box.offsetWidth / (W * 0.3164)); // mobiel: vult het scherm, als een Reel
      cx = box.offsetWidth / 2; cy = box.offsetHeight / 2;
    }
    return { k: k, x: cx - mx, y: cy - my, shift: (0.3418 - 0.025) * W + 10 };
  }

  function setOpening(portrait, mobile, instant) {
    op.portrait = portrait;
    var d = instant ? 0 : 0.8, ease = 'power3.inOut';
    var q = function (sel) { return op.mon.querySelectorAll(sel); };
    var t = portrait ? portraitTarget(mobile) : { k: 1, x: 0, y: 0, shift: 0 };
    var common = { duration: d, ease: ease, overwrite: 'auto' };

    gsap.to(op.mon, Object.assign({ x: t.x, y: t.y, scale: t.k }, common));
    gsap.to(q('.op-mask'), Object.assign({ scaleX: portrait ? 1 : 0 }, common));
    gsap.to(q('.c-tl, .c-bl, .mon-meta'), Object.assign({ x: t.shift }, common));
    gsap.to(q('.c-tr, .c-br'), Object.assign({ x: -t.shift }, common));
    // labels en hoeken meeschalen tegengaan: ze blijven even groot (en dun) als in de liggende stand
    gsap.to(q('.mon-meta, .op-format'), Object.assign({ scale: 1 / t.k }, common));
    gsap.to(q('.c-tl'), Object.assign({ scale: 1 / t.k, transformOrigin: 'left top' }, common));
    gsap.to(q('.c-tr'), Object.assign({ scale: 1 / t.k, transformOrigin: 'right top' }, common));
    gsap.to(q('.c-bl'), Object.assign({ scale: 1 / t.k, transformOrigin: 'left bottom' }, common));
    gsap.to(q('.c-br'), Object.assign({ scale: 1 / t.k, transformOrigin: 'right bottom' }, common));
    gsap.to(q('.op-ring'), { autoAlpha: portrait ? 0 : 1, duration: d * 0.6, overwrite: 'auto' });
    gsap.to(q('.op-window'), { autoAlpha: portrait ? 1 : 0, duration: d * 0.6, delay: portrait ? d * 0.4 : 0, overwrite: 'auto' });
    gsap.delayedCall(d * 0.5, function () { op.fmt.textContent = op.portrait ? '9:16' : '16:9'; });

    // De staande video neemt bij de wissel de tijd van de liggende over, dus het beeld loopt door.
    if (portrait) {
      loadV9();
      var fadeIn = function () {
        if (!op.portrait) return;
        seek(op.v9, op.v16.currentTime);
        playOpening();
        gsap.to(op.v9, {
          autoAlpha: 1, duration: d * 0.45, delay: instant ? 0 : d * 0.25, overwrite: 'auto',
          // 16:9 verbergen: anders lekt een haarlijn langs de afgeronde rand (en hij hoeft niet mee te zoeken)
          onComplete: function () { if (op.portrait) { gsap.set(op.v16, { autoAlpha: 0 }); op.v16.pause(); } }
        });
      };
      if (op.v9.readyState >= 2) fadeIn();
      else op.v9.addEventListener('loadeddata', fadeIn, { once: true });
    } else {
      gsap.set(op.v16, { autoAlpha: 1 });
      if (op.loaded && !op.v9.paused) seek(op.v16, op.v9.currentTime);
      playOpening();
      gsap.to(op.v9, { autoAlpha: 0, duration: d * 0.45, overwrite: 'auto', onComplete: function () { if (!op.portrait) op.v9.pause(); } });
    }
  }

  // Media neemt het beeld over: zelfde tijdstip, stilgezet als preview tot de montage 'afspeelt'.
  // De staande opening landt op het 9:16-scherm van Media en gaat daar over in het eerste frame
  // van het resultaat. De opening zet zichzelf stil (scheelt rekenwerk), de ruwe clip in de bak speelt.
  function handOverToMedia() {
    if (clipVideo) play(clipVideo);
  }
  // Terug naar de opening: de video loopt weer door.
  function backToOpening() {
    if (clipVideo) clipVideo.pause();
  }

  // Reduced motion (of geen filmmodus): meteen de staande 9:16-stand, zonder autoplay.
  function staticOpening(on) {
    if (!op.mon) return;
    op.mon.classList.toggle('is-static-portrait', on);
    if (!on) return;
    op.v16.pause();
    loadV9();
    op.fmt.textContent = '9:16';
    op.v9.controls = true;
    op.v9.setAttribute('aria-label', TXT.videoPortrait);
    op.mon.closest('.scene').removeAttribute('aria-hidden');
  }

  function openingIntro(s) {
    var tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
    tl.set(s.q('.bar'), { scaleY: 1 })
      .set(s.q('.op-v16'), { autoAlpha: 0.15 })
      .set(s.q('.mon-meta, .corner, .op-format'), { autoAlpha: 0 })
      .call(function () { root.classList.remove('intro'); })
      .to(s.q('.op-v16'), { autoAlpha: 1, duration: 1.4, ease: 'power1.inOut' }, 0.35)
      .to(s.q('.bar'), { scaleY: 0, duration: 1.2, ease: 'expo.inOut' }, 0.2)
      .to(s.q('.mon-meta, .corner, .op-format'), { autoAlpha: 1, duration: 0.4, stagger: 0.05 }, 1.1);
    return tl;
  }

  /* ---------- Hulpjes ---------- */
  function toArray(list) { return Array.prototype.slice.call(list); }
  function visible(el) { return el.offsetParent !== null; }
  // positie + maat van el binnen ancestor, zonder transforms (offset-keten)
  function offsetIn(el, ancestor) {
    var x = 0, y = 0, node = el;
    var w = el.offsetWidth, h = el.offsetHeight;
    if (el instanceof SVGElement) {
      var r = el.getBoundingClientRect(), a = ancestor.getBoundingClientRect();
      var k = ancestor.offsetWidth / a.width || 1; // corrigeer voor schaal van de scène
      return { x: (r.left - a.left) * k, y: (r.top - a.top) * k, w: r.width * k, h: r.height * k };
    }
    while (node && node !== ancestor) { x += node.offsetLeft; y += node.offsetTop; node = node.offsetParent; }
    return { x: x, y: y, w: w, h: h };
  }


  /* ---------- Filmmodus ---------- */
  var film = null; // { rests: [], max }

  var mm = gsap.matchMedia();
  mm.add({
    // film alleen vanaf 768px breed; op een telefoon is het een gewone pagina (zie film.css, 'Telefoon')
    motion: '(prefers-reduced-motion: no-preference) and (min-width: 768px)',
    reduce: '(prefers-reduced-motion: reduce)', // zonder deze roept matchMedia de functie niet aan op desktop
    mobile: '(max-width: 767px)'
  }, function (ctx) {
    if (!ctx.conditions.motion) {
      staticOpening(true);
      afterFirstRender(loadMediaAssets);
      return function () { staticOpening(false); };
    }
    var mobile = ctx.conditions.mobile;
    root.classList.add('film-on');

    var builds = {};
    var buildChapter = function (chapter) {
      var id = chapter.id;
      var scene = chapter.querySelector('.scene');
      var inner = scene.querySelector('.scene-in');
      var payoff = mobile && PAYOFF[id];
      var body = chapter.querySelector('.copy-body');
      var s = {
        chapter: chapter, scene: scene, inner: inner, mobile: mobile,
        q: function (sel) { return scene.querySelectorAll(sel); }
      };

      if (id === 'contact') {
        // 7. Contact: het beeld uit de opening komt terug, de sluiter gaat helemaal dicht en het podium
        //    verdwijnt. Klaar vóór het rustpunt, zodat formulier en FAQ daarna alleen in beeld staan.
        gsap.timeline({
          defaults: { ease: 'none' },
          // loopt terwijl Contact van onderaf binnenkomt; klaar voordat de tekst het beeld bereikt
          scrollTrigger: { trigger: chapter, start: 'top bottom', end: 'top 65%', scrub: true }
        })
          .fromTo(inner, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.15 }, 0)
          .fromTo(s.q('.bar'), { scaleY: 0 }, { scaleY: 1, duration: 0.5, ease: 'power2.in' }, 0.1)
          // al vervagen terwijl de sluiter dichtgaat: nooit een vol zwart vlak als je hier stopt
          .to(inner, { autoAlpha: 0, duration: 0.35, ease: 'power1.in' }, 0.3);
      } else if (id !== 'opening') {
        gsap.fromTo(inner, { autoAlpha: 0, scale: 0.97 }, {
          autoAlpha: 1, scale: 1, ease: 'none',
          // komt pas op als de vorige scène weg is (die is klaar bij 'bottom 45%' = deze 'top 45%')
          scrollTrigger: {
            trigger: chapter, start: 'top 45%', end: 'top 15%', scrub: true,
            // Media neemt de staande video over van de opening: zelfde beeld, zelfde moment
            onEnter: id === 'media' ? handOverToMedia : null,
            onLeaveBack: id === 'media' ? backToOpening : null
          }
        });
      }
      if (id !== 'contact') {
        // vóór Contact sneller weg: daar neemt de sluitende sluiter het beeld over
        var beforeContact = chapter.nextElementSibling && chapter.nextElementSibling.id === 'contact';
        // desktop: de staande opening landt op het 9:16-scherm van Media en lost daar kort over in het
        // resultaat (ander materiaal, dus een korte cross-dissolve in plaats van een lange overlap)
        var intoMedia = id === 'opening' && !mobile && !!op.mon; // alleen met de oude video-opening
        gsap.fromTo(scene, { autoAlpha: 1 }, {
          autoAlpha: 0, ease: 'none',
          scrollTrigger: {
            trigger: chapter, scrub: true,
            // mobiel heeft geen sluiter-overgang naar Contact: daar blijft Prijs staan tot Contact opkomt
            start: beforeContact ? (mobile ? 'bottom 55%' : 'bottom 92%') : intoMedia ? 'bottom 45%' : 'bottom 75%',
            end: beforeContact ? (mobile ? 'bottom 25%' : 'bottom 68%') /* desktop: de groeigrafiek blijft staan tot Contact opkomt */ : intoMedia ? 'bottom 25%' : 'bottom 45%'
          }
        });
      }

      if (SCENES[id]) {
        var tl = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: {
            // de opbouw begint al tijdens het invaden, zodat een scène nooit als lege huls in beeld staat
            trigger: chapter, start: id === 'opening' ? (mobile ? 'top -15%' : 'top top') : 'top 45%', // mobiel: de telefoon groeit terwijl de tekst wegschuift
            // mobiel payoff: de opbouw is af op het moment dat de tekst onderin binnenkomt
            end: payoff ? 'top bottom' : 'bottom bottom', endTrigger: payoff ? body : chapter,
            scrub: mobile ? 0.4 : 0.6, // mobiel ook iets vertraagd: voelt als een camerabeweging i.p.v. schokkerig
            invalidateOnRefresh: true
          }
        });
        SCENES[id](tl, s);
        // bouw eindigt op 90%, zodat het rustpunt een af beeld laat zien
        tl.set({}, {}, tl.duration() / 0.9);
        builds[id] = tl.scrollTrigger;
        if (id === 'media') mediaResultAt = 0.66 / tl.duration(); // resultaatlaag is op bij tijd 0.66
      }

      if (payoff) {
        // Tijdens de opbouw staat er geen tekst: het beeld zakt naar het midden van het hele scherm en onderin
        // staat alleen een klapbordje (scènenummer + naam). Komt de tekst binnen, dan kantelt de camera omhoog
        // (beeld schuift naar boven de tekstzone) en verdwijnt het klapbordje.
        var n = chapters.indexOf(chapter) + 1;
        var cap = document.createElement('p');
        cap.className = 'scene-cap';
        cap.setAttribute('aria-hidden', 'true');
        cap.innerHTML = '<i></i>SC ' + (n < 10 ? '0' : '') + n + ' · ' + (links[n - 1] ? links[n - 1].textContent.trim() : id);
        inner.appendChild(cap); // in de beeldlaag: vaagt in en uit met de scène
        var drop = function () {
          var cs = getComputedStyle(inner);
          return Math.max(0, (parseFloat(cs.paddingBottom) - parseFloat(cs.paddingTop)) / 2);
        };
        var payoffTl = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: { trigger: body, start: 'top bottom', end: 'top 55%', scrub: 0.4, invalidateOnRefresh: true }
        });
        payoffTl
          .fromTo(inner, { y: drop }, { y: 0, duration: 1, ease: 'power2.inOut' }, 0)
          // het klapbordje beweegt tegen de kanteling in, zodat het stil onderin het scherm blijft staan
          .fromTo(cap, { y: function () { return -drop(); } }, { y: 0, duration: 1, ease: 'power2.inOut' }, 0)
          .fromTo(cap, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.35 }, 0);
        // Pakketten: de tekst is lang; de kaarten treden terug zodra de tekst er is
        if (id === 'prijs') payoffTl.fromTo(s.q('.plans'), { opacity: 1 }, { opacity: 0.2, duration: 0.8 }, 0.2);
      }

      if (id === 'opening') {
        if (window.scrollY < window.innerHeight * 0.5) introTl = stack ? stackIntro(s) : openingIntro(s);
        else root.classList.remove('intro'); // halverwege de pagina binnengekomen: geen intro
      }
    };

    // Snelheid op mobiel: alleen Opening en Media meteen opbouwen; de andere hoofdstukken (die pas na een
    // paar schermen scrollen in beeld komen) in losse stukjes direct daarna. Eerst bouwde film.js alles in
    // één keer, waardoor een gemiddelde telefoon bij het openen ruim een halve seconde niet reageerde.
    var later = [], dead = false, introTl = null, started = false;
    chapters.forEach(function (chapter) {
      if (chapter.id === 'opening' || chapter.id === 'media') buildChapter(chapter); else later.push(chapter);
    });
    var buildNext = function () {
      if (dead) return;
      var ch = later.shift();
      if (!ch) { ScrollTrigger.refresh(); return; }
      ctx.add(function () { buildChapter(ch); });
      setTimeout(buildNext, 0);
    };
    // pas beginnen als de openingsanimatie klaar is (anders hapert die), of meteen bij de eerste scroll/tik
    var startLater = function () {
      if (started) return;
      started = true;
      window.removeEventListener('scroll', startLater);
      window.removeEventListener('touchstart', startLater);
      setTimeout(buildNext, 0);
    };
    if (introTl) {
      introTl.eventCallback('onComplete', startLater);
      window.addEventListener('scroll', startLater, { passive: true });
      window.addEventListener('touchstart', startLater, { passive: true });
      setTimeout(startLater, 2500); // vangnet
    } else startLater();

    var stackOff = wallLife(mobile);

    // Resultaat (3,5 MB) pas laden als Media in zicht komt (Media begint 1,7 scherm lager, dus pas na
    // de eerste scroll); de ruwe clip speelt alleen in Media.
    ScrollTrigger.create({
      trigger: '#media', start: 'top 130%', once: true,
      onEnter: loadMediaAssets
    });
    ScrollTrigger.create({
      trigger: '#media', start: 'top 45%', end: 'bottom 45%',
      onToggle: function (self) {
        if (!clipVideo) return;
        if (self.isActive) play(clipVideo); else clipVideo.pause();
      }
    });

    // Resultaat: speelt gewoon af (geen scrub meer), alleen zolang het 9:16-scherm in beeld is.
    // Buiten beeld gepauzeerd, zodat er niets op de achtergrond decodeert. De foto's/tijdlijn blijven op scroll.
    var mediaBuild = builds.media;
    ScrollTrigger.create({
      trigger: '#media',
      start: mobile
        ? function () { return mediaBuild.start + (mediaBuild.end - mediaBuild.start) * mediaResultAt; }
        : 'top 85%',
      end: 'bottom top',
      onToggle: function (self) {
        mediaActive = self.isActive;
        if (!media.hasVideo) return;
        if (self.isActive) play(media.video); else media.video.pause();
      }
    });
    document.addEventListener('visibilitychange', function () {
      if (!media.hasVideo) return;
      if (document.hidden) media.video.pause(); else if (mediaActive) play(media.video);
    });

    // Opening: de video speelt af in een loop (gedempt). Halverwege de opening wordt het frame staand
    // (getriggerde animatie van ±0,8 s); de staande video neemt de tijd van de liggende over.
    if (op.mon) {
      op.v16.loop = true; op.v9.loop = true;
      op.v16.preload = 'auto';
      op.v16.load();
      op.v16.addEventListener('loadeddata', playOpening, { once: true });
      afterFirstRender(loadV9);

      var scrubST = ScrollTrigger.create({ trigger: '#opening', start: 'top top', end: mobile ? 'bottom 75%' : 'bottom 45%' });
      // alleen afspelen zolang de opening in beeld is
      ScrollTrigger.create({
        trigger: '#opening', start: 'top bottom', end: 'bottom top',
        onToggle: function (self) {
          openingVisible = self.isActive;
          if (self.isActive) playOpening(); else { op.v16.pause(); if (op.loaded) op.v9.pause(); }
        }
      });

      ScrollTrigger.create({
        trigger: '#opening', end: 'max',
        start: function () { return scrubST.start + (scrubST.end - scrubST.start) * 0.5; },
        onEnter: function () { setOpening(true, mobile, false); },
        onLeaveBack: function () { setOpening(false, mobile, false); }
      });
      // binnengekomen voorbij de wissel (bv. herladen halverwege): direct staand, op de juiste tijd
      requestAnimationFrame(function () {
        if (scrubST.progress >= 0.5) setOpening(true, mobile, true);
      });
    }

    // Mobiel: de scène dimt licht (naar 70%) zolang er een tekstblok in beeld is; ertussen is hij helder.
    if (mobile) {
      var dimEl = document.querySelector('.stage-dim');
      var bodies = toArray(document.querySelectorAll('.copy-body'));
      var dims = bodies.map(function () { return 0; });
      var applyDim = function () { dimEl.style.opacity = (Math.max.apply(null, dims) * 0.3).toFixed(3); };
      bodies.forEach(function (body, i) {
        // Media: de tekst plakt daar de hele scène onderin (film.css), dus meten over het hoofdstuk
        var sticky = body.closest('#media');
        ScrollTrigger.create({
          trigger: sticky || body, start: 'top bottom', end: 'bottom top',
          onUpdate: function (self) {
            var p = self.progress;
            dims[i] = p < 0.18 ? p / 0.18 : p > 0.82 ? (1 - p) / 0.18 : 1; // zacht in, vast, zacht uit
            applyDim();
          },
          onLeave: function () { dims[i] = 0; applyDim(); },
          onLeaveBack: function () { dims[i] = 0; applyDim(); }
        });
      });
    }

    // Geen automatische snap: de bezoeker bepaalt zelf waar hij stopt, zoals bij een video.
    // De rustpunten zijn er alleen voor de tijdlijn-markeringen en ankerlinks.
    ScrollTrigger.create({
      start: 0, end: 'max',
      onRefresh: function () {
        measure(builds, mobile);
        if (op.portrait) setOpening(true, mobile, true); // nieuwe maat na resize
      }
    });

    return function () {
      dead = true;
      if (op.v16) { op.v16.pause(); if (op.loaded) op.v9.pause(); }
      stackOff();
      root.classList.remove('film-on', 'intro');
      film = null;
      op.portrait = false;
      if (typedQuery) document.querySelector('.s-typed').textContent = typedQuery;
      // tellers terug op hun echte bedrag (statische versie)
      toArray(document.querySelectorAll('.pl-price b[data-to]')).forEach(function (b) { b.textContent = b.dataset.to; });
      toArray(document.querySelectorAll('.scene-cap')).forEach(function (el) { el.remove(); });
      if (op.mon) gsap.set([op.mon].concat(toArray(op.mon.querySelectorAll('.op-mask, .corner, .mon-meta, .op-format, .op-ring, .op-window, .op-v9, .op-v16'))), { clearProps: 'all' });
    };
  });

  // Tijdcode, afspeelkop en actief hoofdstuk volgen de scrollpositie in beide modi
  // (ook bij reduced motion: het is een voortgangsindicator, geen decoratieve beweging).
  ScrollTrigger.create({
    start: 0, end: 'max',
    onRefresh: function (self) { sizeClips(); update(self); },
    onUpdate: update
  });

  function measure(builds, mobile) {
    var vh = window.innerHeight;
    var max = ScrollTrigger.maxScroll(window);
    var hdr = document.querySelector('.hdr').offsetHeight;
    var rests = chapters.map(function (ch) {
      if (ch.id === 'opening') return 0;
      if (ch.id === 'contact') return Math.min(max, ch.offsetTop - hdr);
      // mobiel: het tekstblok staat dan onderin in beeld; bij payoff-hoofdstukken is dat aan het eind,
      // over het afgebouwde beeld
      if (mobile) return PAYOFF[ch.id] ? Math.min(max, ch.offsetTop + ch.offsetHeight - vh) : ch.offsetTop;
      var st = builds[ch.id];
      return st ? st.end - vh * REST_OFFSET : ch.offsetTop;
    });
    film = { rests: rests, max: max };
  }

  // clipbreedtes op de tijdlijn volgen de echte scrolllengte per hoofdstuk
  function sizeClips() {
    var vh = window.innerHeight;
    var max = ScrollTrigger.maxScroll(window);
    chapters.forEach(function (ch, i) {
      var li = links[i] && links[i].parentNode;
      if (!li) return;
      var next = chapters[i + 1] ? chapters[i + 1].offsetTop : max + vh;
      var len = Math.max(next - ch.offsetTop - (chapters[i + 1] ? 0 : vh), vh * 0.4);
      li.style.flexGrow = String(len);
    });
  }

  /* ---------- Tijdcode + tijdlijn ---------- */
  var lastFrame = -1;
  var lastActive = -1;
  function update(self) {
    var p = self.progress || 0;
    root.classList.toggle('has-scrolled', window.scrollY > 8); // scroll-hint verdwijnt
    fill.style.transform = 'scaleX(' + p.toFixed(4) + ')';
    head.style.transform = 'translateX(' + (p * 100).toFixed(3) + '%)';

    var frame = Math.round(p * FILM_SECONDS * FPS);
    if (frame !== lastFrame) {
      lastFrame = frame;
      tcEl.textContent = timecode(frame);
    }

    var y = window.scrollY + window.innerHeight * 0.5;
    var active = 0;
    chapters.forEach(function (ch, i) { if (ch.offsetTop <= y) active = i; });
    if (active !== lastActive) {
      lastActive = active;
      links.forEach(function (a, i) {
        if (i === active) a.setAttribute('aria-current', 'location');
        else a.removeAttribute('aria-current');
      });
      if (nowEl && links[active]) nowEl.textContent = links[active].textContent.trim();
    }
  }

  function timecode(frame) {
    var ff = frame % FPS;
    var total = Math.floor(frame / FPS);
    var ss = total % 60, mm = Math.floor(total / 60) % 60, hh = Math.floor(total / 3600);
    return [hh, mm, ss, ff].map(function (n) { return n < 10 ? '0' + n : String(n); }).join(':');
  }

  /* ---------- Ankerlinks (tijdlijn, menu, oude homepage-ankers): naar het juiste hoofdstuk ---------- */
  // Oude ankers van de vorige homepage blijven werken (links van buitenaf, bladwijzers).
  var ALIASES = { werkwijze: 'media', voorbeeld: 'media', prijzen: 'prijs', pakketten: 'prijs' };

  function targetFor(hash) {
    var id = decodeURIComponent((hash || '').replace(/^#/, ''));
    if (!id) return null;
    id = ALIASES[id] || id;
    var el = document.getElementById(id);
    if (!el) return null;
    var i = chapters.indexOf(el);
    return { el: el, id: id, index: i };
  }

  function scrollYFor(t) {
    if (t.index >= 0) return film.rests[t.index];
    // iets binnen een hoofdstuk (bv. #faq in Contact): net onder de header
    var hdr = document.querySelector('.hdr').offsetHeight;
    return t.el.getBoundingClientRect().top + window.scrollY - hdr - 16;
  }

  function jumpTo(t, smooth) {
    var heading = t.index >= 0 ? t.el.querySelector('h1, h2') : t.el.querySelector('h2, h3') || t.el;
    var y = Math.max(0, scrollYFor(t));
    var done = function () { if (heading) heading.focus({ preventScroll: true }); };
    if (!smooth) { window.scrollTo(0, y); return; }
    var dist = Math.abs(window.scrollY - y) / window.innerHeight;
    gsap.to(window, {
      scrollTo: { y: y, autoKill: true },
      duration: Math.min(1.8, 0.5 + dist * 0.18),
      ease: 'power2.inOut',
      onComplete: done
    });
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"], a[href^="/#"]');
    if (!a || !film) return; // statisch: de browser springt zelf (aliassen staan als id in de HTML)
    var t = targetFor(a.getAttribute('href').replace(/^\//, ''));
    if (!t) return;
    e.preventDefault();
    jumpTo(t, true);
    history.replaceState(null, '', '#' + t.id);
  });

  // Direct binnenkomen op /#media (of een oud anker zoals /#prijzen): naar het rustpunt.
  window.addEventListener('load', function () {
    if (!film || !location.hash) return;
    var t = targetFor(location.hash);
    if (t && t.index !== 0) jumpTo(t, false);
  });

  /* ---------- Formulier: zelfde velden en functie als het oude formulier op de homepage ---------- */
  function setupForm() {
    var form = document.getElementById('lead-form');
    if (!form || !window.fetch) return; // zonder fetch post het formulier gewoon naar de function
    var done = document.getElementById('lead-done');
    var status = form.querySelector('.form-status');
    var btn = form.querySelector('button[type="submit"]');
    var label = btn.textContent;

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var data = {
        naam: form.naam.value.trim(),
        contact: form.contact.value.trim(),
        wens: form.wens.value,
        branche: form.branche.value,
        website: form.website.value.trim(),
        talen: form.talen.value.trim(),
        bericht: form.bericht.value.trim(),
        'bot-field': form['bot-field'].value,
        lang: LANG,
        page: location.pathname
      };
      btn.disabled = true;
      btn.textContent = TXT.sending;
      status.hidden = true;

      fetch('/.netlify/functions/send-video-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      })
        .then(function (res) { if (!res.ok) throw new Error('status ' + res.status); })
        .then(function () {
          if (window.hgTrack) window.hgTrack('generate_lead', { form: 'homepage', wens: data.wens, branche: data.branche, lang: LANG });
          form.hidden = true;
          done.hidden = false;
          done.focus();
          if (window.ScrollTrigger) ScrollTrigger.refresh();
        })
        .catch(function () {
          var text = encodeURIComponent(TXT.waFail + (data.naam || '...') + '.');
          status.innerHTML = '<p>' + TXT.fail + '</p>' +
            '<p><a class="link" href="https://wa.me/34603103974?text=' + text + '" target="_blank" rel="noopener">' + TXT.waBtn + '</a></p>';
          status.hidden = false;
          btn.disabled = false;
          btn.textContent = label;
        });
    });
  }

  /* ---------- Links naar #contact met data-wens: zet die keuze alvast in het formulier ---------- */
  function setupLeadLinks() {
    var sel = document.getElementById('f-wens');
    if (!sel) return;
    toArray(document.querySelectorAll('a[data-wens]')).forEach(function (a) {
      a.addEventListener('click', function () {
        var i = parseInt(a.getAttribute('data-wens'), 10);
        if (i >= 0 && i < sel.options.length) sel.selectedIndex = i;
        if (window.hgTrack) window.hgTrack('cta_click', { cta: 'contact', from: (a.closest('.chapter') || {}).id || '', lang: LANG });
      });
    });
  }

  /* ---------- Media: tegels met echt videowerk. Poster staat er altijd; de video laadt pas bij hover
   * (muis) of focus, zodat de homepage niet zwaarder wordt. Op touch en bij minder beweging alleen de poster. */
  function setupReelStrip() {
    var tiles = toArray(document.querySelectorAll('.reel-strip a'));
    if (!tiles.length) return;
    var canHover = window.matchMedia && matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches;
    tiles.forEach(function (a) {
      a.addEventListener('click', function () {
        if (window.hgTrack) window.hgTrack('video_tile_click', { target: a.getAttribute('href'), lang: LANG });
      });
      if (!canHover) return;
      var v = a.querySelector('video');
      if (!v) return;
      var start = function () {
        if (!v.src) { v.src = v.getAttribute('data-src'); }
        var pr = v.play();
        a.classList.add('is-playing');
        if (pr && pr.catch) pr.catch(function () { a.classList.remove('is-playing'); });
      };
      var stop = function () { v.pause(); a.classList.remove('is-playing'); };
      a.addEventListener('mouseenter', start);
      a.addEventListener('focus', start);
      a.addEventListener('mouseleave', stop);
      a.addEventListener('blur', stop);
    });
  }

  /* ---------- Telefoon (< 768px, geen film): brede sites en het WhatsApp-gesprek op scroll ----------
   * Hero: de brede A/C Men-site wisselt rustig van taal (adresbalk en taallabels lopen mee).
   * Fundament: de voorbeeldsite (Studio Halm) staat in de brede weergave (720px ontworpen, geschaald naar de
   *   schermbreedte); de effecten van die site spelen af terwijl het venster voorbij scrollt.
   * Opvolging: de telefoon blijft staan (pin) terwijl het gesprek bericht voor bericht binnenkomt; de tekst
   *   staat eronder en komt pas in beeld als het gesprek af is. Bij minder beweging staat alles meteen. */
  function setupPhone() {
    var pm = gsap.matchMedia();
    pm.add({ phone: '(max-width: 767px)', motion: '(prefers-reduced-motion: no-preference)' }, function (c) {
      if (!c.conditions.phone || root.classList.contains('film-on')) return;
      var motion = c.conditions.motion;
      var offs = [];

      // Fundament: schaal van het browservenster
      var fScene = document.querySelector('#fundament .scene-in');
      var browser = fScene && fScene.querySelector('.browser');
      var fit = function () {
        if (!browser) return;
        fScene.style.setProperty('--bs', (fScene.clientWidth / 720).toFixed(4));
      };
      fit();
      window.addEventListener('resize', fit);
      offs.push(function () { window.removeEventListener('resize', fit); if (fScene) fScene.style.removeProperty('--bs'); });

      // Hero: taalwissel
      var fig = document.querySelector('#opening .fl-d.fl-main');
      var img = fig && fig.querySelector('img');
      var url = fig && fig.querySelector('.fl-bar span');
      var langs = [LANG].concat(['nl', 'en', 'es'].filter(function (l) { return l !== LANG; }));
      var timer = null, chips = null, shot = null, next = null;
      if (img) {
        shot = document.createElement('div');
        shot.className = 'fl-shot';
        img.parentNode.insertBefore(shot, img);
        shot.appendChild(img);
        next = img.cloneNode(false);
        next.className = 'fl-next'; next.alt = ''; next.removeAttribute('fetchpriority');
        shot.appendChild(next);
        chips = document.createElement('div');
        chips.className = 'fl-langs';
        chips.setAttribute('aria-hidden', 'true');
        chips.innerHTML = langs.map(function (l) { return '<span>' + l.toUpperCase() + '</span>'; }).join('');
        fig.appendChild(chips);
        var at = 0;
        var mark = function () { toArray(chips.children).forEach(function (el, i) { el.classList.toggle('is-on', i === at); }); };
        mark();
        var src = function (l) { return '/media/reel/acmen-' + l + '-d.webp'; };
        var step = function () {
          at = (at + 1) % langs.length;
          var l = langs[at];
          var pre = new Image();
          pre.onload = function () {
            next.src = pre.src;
            gsap.fromTo(next, { autoAlpha: 0 }, {
              autoAlpha: 1, duration: 0.6, ease: 'power1.inOut',
              onComplete: function () { img.src = pre.src; gsap.set(next, { autoAlpha: 0 }); }
            });
            if (url) url.textContent = 'theacmen.es/' + l;
            mark();
          };
          pre.src = src(l);
        };
        if (motion) {
          // binnenkomst: de site kantelt zacht naar voren
          gsap.fromTo(fig, { rotationX: 14, y: 26, scale: 0.95, transformOrigin: '50% 100%' }, { rotationX: 0, y: 0, scale: 1, duration: 1.2, ease: 'expo.out', delay: 0.15 });
          ScrollTrigger.create({
            trigger: fig, start: 'top bottom', end: 'bottom top',
            onToggle: function (self) {
              clearInterval(timer);
              if (self.isActive) timer = setInterval(step, 2600);
            }
          });
        }
        offs.push(function () {
          clearInterval(timer);
          if (shot && shot.parentNode) { shot.parentNode.insertBefore(img, shot); shot.remove(); }
          if (chips) chips.remove();
          img.src = src(LANG); if (url) url.textContent = 'theacmen.es/' + LANG;
        });
      }

      if (motion) {
        // Fundament: de effecten van de voorbeeldsite spelen af terwijl het venster voorbij scrollt
        if (browser && browser.querySelector('.halm')) {
          halmBuild(gsap.timeline({
            defaults: { ease: 'none' },
            scrollTrigger: { trigger: fScene, start: 'top 90%', end: 'bottom 45%', scrub: 0.6, invalidateOnRefresh: true } // af terwijl het venster nog onder de kopbalk uit staat
          }), browser);
        }

        // Opvolging: het gesprek komt binnen terwijl de telefoon blijft staan
        var phone = document.querySelector('#opvolging .phone');
        if (phone) {
          var hdr = document.querySelector('.hdr');
          var parts = toArray(phone.querySelectorAll('.ph-body > .msg, .ph-body > .out-slot'));
          var tl = gsap.timeline({
            defaults: { ease: 'none' },
            scrollTrigger: {
              trigger: phone, pin: true, scrub: 0.5, anticipatePin: 1, invalidateOnRefresh: true,
              start: function () { return 'top ' + ((hdr ? hdr.offsetHeight : 0) + 16); },
              end: function () { return '+=' + Math.round(window.innerHeight * 1.4); }
            }
          });
          var t = 0.04;
          parts.forEach(function (el) {
            if (el.classList.contains('out-slot')) {
              var typing = el.querySelector('.typing'), msg = el.querySelector('.msg');
              tl.fromTo(msg, { autoAlpha: 0 }, { autoAlpha: 0, duration: 0.001 }, 0);
              tl.fromTo(typing, { autoAlpha: 0, scale: 0.8 }, { autoAlpha: 1, scale: 1, duration: 0.04 }, t)
                .to(typing.children, { y: -3, duration: 0.03, yoyo: true, repeat: 3, stagger: 0.012, ease: 'sine.inOut' }, t + 0.03)
                .to(typing, { autoAlpha: 0, duration: 0.03 }, t + 0.13);
              t += 0.14;
              tl.fromTo(msg, { autoAlpha: 0, scale: 0.88, y: 12 }, { autoAlpha: 1, scale: 1, y: 0, duration: 0.06, ease: 'back.out(2)', immediateRender: false }, t);
            } else {
              tl.fromTo(el, { autoAlpha: 0, scale: 0.88, y: 12 }, { autoAlpha: 1, scale: 1, y: 0, duration: 0.06, ease: 'back.out(2)' }, t);
            }
            t += 0.14;
          });
          tl.set({}, {}, t + 0.08); // even rust: het hele gesprek staat er
          // samenvatting komt op als je verder scrollt
          gsap.fromTo('#opvolging .summary dl > div', { autoAlpha: 0, y: 10 }, {
            autoAlpha: 1, y: 0, duration: 0.5, stagger: 0.08, ease: 'power2.out',
            scrollTrigger: { trigger: '#opvolging .summary', start: 'top 85%', toggleActions: 'play none none reverse' }
          });
        }
      }

      ScrollTrigger.refresh();
      return function () { offs.forEach(function (f) { f(); }); };
    });
  }

  /* ---------- Mobiel: header klapt in bij naar beneden scrollen, komt terug bij omhoog ----------
   * Alleen de rij met logo en menu schuift weg; de tijdlijn met tijdcode blijft als dun balkje staan.
   * Het beeld loopt al door tot onder dat balkje (film.css), dus het podium wordt ~48px hoger. */
  function setupTuck() {
    var hdr = document.querySelector('.hdr');
    var btn = document.querySelector('.menu-btn');
    if (!hdr) return;
    var mq = window.matchMedia('(max-width: 767px)');
    var lastY = window.scrollY, acc = 0, tucked = false;
    var set = function (v) {
      if (v === tucked) return;
      tucked = v;
      root.classList.toggle('hdr-tuck', v);
    };
    window.addEventListener('scroll', function () {
      var y = window.scrollY, d = y - lastY;
      lastY = y;
      var menuOpen = btn && btn.getAttribute('aria-expanded') === 'true';
      if (!mq.matches || !root.classList.contains('film-on') || y < 80 || menuOpen) { acc = 0; set(false); return; }
      if (d === 0) return;
      if ((d > 0) !== (acc > 0)) acc = 0; // richting gewisseld: opnieuw tellen
      acc += d;
      if (acc > 24) set(true);
      else if (acc < -24) set(false);
    }, { passive: true });
    hdr.addEventListener('focusin', function () { set(false); }); // toetsenbord: header altijd bereikbaar
    if (btn) btn.addEventListener('click', function () { set(false); });
  }

  /* ---------- Lees meer: op mobiel dicht (kop + één zin zichtbaar), op desktop altijd open ---------- */
  function setupMore() {
    var mq = window.matchMedia('(max-width: 767px)');
    var all = document.querySelectorAll('details.more');
    var apply = function () {
      Array.prototype.forEach.call(all, function (d) { if (mq.matches) d.removeAttribute('open'); else d.setAttribute('open', ''); });
    };
    apply();
    if (mq.addEventListener) mq.addEventListener('change', apply);
    // open/dicht verandert de hoogte van het tekstblok, en daarmee waar de opbouw eindigt
    // Eén refresh per frame: bij het laden klappen alle blokken tegelijk dicht (vijf toggles), en elke
    // refresh kost op een telefoon ruim 100 ms.
    var queued = 0;
    var refreshSoon = function () {
      if (queued) return;
      queued = requestAnimationFrame(function () { queued = 0; if (window.ScrollTrigger) ScrollTrigger.refresh(); });
    };
    Array.prototype.forEach.call(all, function (d) {
      d.addEventListener('toggle', refreshSoon);
    });
  }

  /* ---------- Menu (onder 900px achter een knop) ---------- */
  function setupMenu() {
    var btn = document.querySelector('.menu-btn');
    var nav = document.getElementById('hdr-menu');
    if (!btn || !nav) return;
    var wide = window.matchMedia('(min-width: 900px)');
    function set(open, focusBtn) {
      nav.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', String(open));
      if (!open && focusBtn) btn.focus();
    }
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') !== 'true';
      set(open);
      if (open) { var first = nav.querySelector('a'); if (first) first.focus(); }
    });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) set(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('is-open')) set(false, true);
    });
    document.addEventListener('click', function (e) {
      if (nav.classList.contains('is-open') && !nav.contains(e.target) && !btn.contains(e.target)) set(false);
    });
    var onWide = function () { if (wide.matches) set(false); };
    if (wide.addEventListener) wide.addEventListener('change', onWide);
  }

  /* ---------- Prijs: één bron (de tekst in hoofdstuk Prijs), overgenomen in het exportvenster ---------- */
  function fillPrice() {
    var now = document.querySelector('[data-price]');
    var was = document.querySelector('[data-price-was]');
    Array.prototype.forEach.call(document.querySelectorAll('[data-price-copy]'), function (el) {
      var src = el.getAttribute('data-price-copy') === 'was' ? was : now;
      if (src) el.textContent = src.textContent.trim();
      else if (el.getAttribute('data-price-copy') === 'was') el.remove();
    });
  }

  /* ---------- WhatsApp-knop: weg als het toetsenbord open is ---------- */
  function setupFab() {
    var fab = document.querySelector('.wa-fab');
    if (!fab) return;
    var coarse = window.matchMedia('(pointer: coarse)');
    document.addEventListener('focusin', function (e) {
      if (coarse.matches && e.target.matches('input, textarea, select')) fab.classList.add('is-tucked');
    });
    document.addEventListener('focusout', function () { fab.classList.remove('is-tucked'); });

    // Mobiel: zolang Contact (formulier + FAQ, over de volle breedte) in beeld is, gaat de knop opzij,
    // anders dekt hij de rechterkant van velden af. WhatsApp blijft bereikbaar via de links in Contact.
    var contact = document.getElementById('contact');
    if (!contact) return;
    var narrow = window.matchMedia('(max-width: 767px)');
    var sync = function () {
      var r = contact.getBoundingClientRect();
      var inView = r.top < window.innerHeight * 0.85 && r.bottom > 0;
      fab.classList.toggle('is-away', narrow.matches && inView);
    };
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    sync();
  }
})();
