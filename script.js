(() => {
  const deck = document.getElementById('deck');
  const slides = Array.from(deck.querySelectorAll('.slide'));
  const total = slides.length;

  const progressFill   = document.getElementById('progress-fill');
  const currentEl      = document.getElementById('current-slide');
  const totalEl        = document.getElementById('total-slides');
  const prevBtn        = document.getElementById('prev-btn');
  const nextBtn        = document.getElementById('next-btn');
  const indexView      = document.getElementById('index-view');
  const indexGrid      = document.getElementById('index-grid');

  let current = 0;
  let idleTimer = null;

  totalEl.textContent = String(total);

  // ----------------------------------------------
  //  Slide navigation
  // ----------------------------------------------
  function goTo(target, opts = {}) {
    target = Math.max(0, Math.min(total - 1, target));
    if (target === current && !opts.force) return;

    const prev = slides[current];
    const next = slides[target];

    prev.classList.remove('is-active');
    prev.classList.add('is-leaving');

    requestAnimationFrame(() => {
      next.classList.add('is-active');
      next.classList.remove('is-leaving');
    });

    setTimeout(() => {
      prev.classList.remove('is-leaving');
    }, 700);

    // Video del reveal: play con 1s de delay al entrar, pause+reset al salir
    handleSlideVideo(prev, next);

    // Animación fade de las formas (slide 7)
    handleFormasFade(prev, next);

    // Reintenta enganchar el teclado en iframes (por si en el primer load
    // aún no estaban listos)
    ensureIframeKeyboard();

    current = target;
    updateChrome();

    // Re-evaluar idle (cancela timer si entramos a slide de generador)
    resetIdle();
  }

  // ----------------------------------------------
  //  Fade entre los 3 SVG de formas (slide 7)
  //  Al entrar en la slide: 0 visible. +2s: 0→1. +2s: 1→2 (queda fijo).
  //  Al salir: reset al frame 0 para que la próxima entrada recomience.
  // ----------------------------------------------
  const formasFade = document.getElementById('formas-fade');
  let formasTimers = [];

  function resetFormasFade() {
    formasTimers.forEach(t => clearTimeout(t));
    formasTimers = [];
    if (!formasFade) return;
    const frames = formasFade.querySelectorAll('.formas-frame');
    frames.forEach((f, i) => f.classList.toggle('is-visible', i === 0));
  }

  function playFormasFade() {
    if (!formasFade) return;
    resetFormasFade();
    const frames = formasFade.querySelectorAll('.formas-frame');
    if (frames.length < 2) return;
    // +2s: cross-fade 0 → 1 (último, queda fijo)
    formasTimers.push(setTimeout(() => {
      frames[0].classList.remove('is-visible');
      frames[1].classList.add('is-visible');
    }, 2000));
  }

  function handleFormasFade(prevSlide, nextSlide) {
    const prevHasFormas = prevSlide && prevSlide.contains(formasFade);
    const nextHasFormas = nextSlide && nextSlide.contains(formasFade);
    if (prevHasFormas) resetFormasFade();
    if (nextHasFormas) playFormasFade();
  }

  // ----------------------------------------------
  //  Carrusel horizontal (slide 5) — wheel vertical → scroll horizontal
  // ----------------------------------------------
  const carouselTrack = document.getElementById('carousel-track');
  if (carouselTrack) {
    carouselTrack.addEventListener('wheel', (e) => {
      // Si el usuario hace scroll vertical (deltaY), lo convertimos a horizontal
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        carouselTrack.scrollBy({ left: e.deltaY, behavior: 'auto' });
      }
    }, { passive: false });
  }

  // ----------------------------------------------
  //  Video del reveal (slide 4)
  // ----------------------------------------------
  let revealVideoTimer = null;

  function handleSlideVideo(prevSlide, nextSlide) {
    const prevVideo = prevSlide && prevSlide.querySelector('video');
    const nextVideo = nextSlide && nextSlide.querySelector('video');

    // Al salir: pausar y rebobinar
    if (prevVideo) {
      clearTimeout(revealVideoTimer);
      prevVideo.pause();
      try { prevVideo.currentTime = 0; } catch (e) {}
    }

    // Al entrar: esperar 1s y reproducir
    if (nextVideo) {
      clearTimeout(revealVideoTimer);
      revealVideoTimer = setTimeout(() => {
        const playPromise = nextVideo.play();
        if (playPromise && playPromise.catch) {
          playPromise.catch(() => { /* el autoplay policy puede bloquear; sin sonido suele ir */ });
        }
      }, 1000);
    }
  }

  function next() { goTo(current + 1); }
  function prev() { goTo(current - 1); }

  function updateChrome() {
    currentEl.textContent = String(current + 1);
    const pct = total > 1 ? (current / (total - 1)) * 100 : 100;
    progressFill.style.width = pct + '%';
    prevBtn.disabled = current === 0;
    nextBtn.disabled = current === total - 1;
  }

  // ----------------------------------------------
  //  Keyboard
  // ----------------------------------------------
  // Solo TEXTAREA, contentEditable o INPUT con tipos donde se escribe texto
  // bloquean ciertas teclas. Los sliders (range), color, checkbox, radio,
  // etc. NO bloquean: las flechas siempre navegan slides.
  const TEXT_INPUT_TYPES = new Set([
    'text', 'email', 'password', 'search', 'url', 'tel', 'number', 'date',
    'datetime-local', 'month', 'time', 'week'
  ]);

  function isTypingTarget(target) {
    if (!target) return false;
    if (target.isContentEditable) return true;
    const tag = target.tagName;
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT') return TEXT_INPUT_TYPES.has((target.type || 'text').toLowerCase());
    return false;
  }

  function handleKeydown(e) {
    const typing = isTypingTarget(e.target);

    switch (e.key) {
      // Las flechas y PageUp/Down SIEMPRE navegan slides, incluso si el
      // foco está en un slider o un color picker del generador.
      case 'ArrowRight':
      case 'PageDown':
        e.preventDefault();
        e.stopPropagation();
        if (indexView.classList.contains('is-open')) closeIndex();
        else next();
        break;
      case 'ArrowLeft':
      case 'PageUp':
        e.preventDefault();
        e.stopPropagation();
        if (indexView.classList.contains('is-open')) closeIndex();
        else prev();
        break;

      // Espacio: navega, pero solo si NO está escribiendo en un input de texto
      case ' ':
        if (typing) return;
        e.preventDefault();
        if (indexView.classList.contains('is-open')) closeIndex();
        else next();
        break;

      // Home / End: ir a primera / última slide, salvo en input de texto
      case 'Home':
        if (typing) return;
        e.preventDefault();
        goTo(0);
        break;
      case 'End':
        if (typing) return;
        e.preventDefault();
        goTo(total - 1);
        break;

      // F = fullscreen, pero permite escribir la letra "f" en text inputs
      case 'f':
      case 'F':
        if (typing) return;
        e.preventDefault();
        toggleFullscreen();
        break;

      // Escape siempre, también dentro de inputs
      case 'Escape':
        e.preventDefault();
        if (indexView.classList.contains('is-open')) closeIndex();
        else openIndex();
        break;
    }
    resetIdle();
  }
  // Adjuntamos en CAPTURE phase en window Y document — capture corre antes
  // que cualquier listener bubble del propio deck o de un iframe. Si uno
  // dispara (con stopPropagation), el otro no vuelve a disparar.
  window.addEventListener('keydown', handleKeydown, true);
  document.addEventListener('keydown', handleKeydown, true);

  // ----------------------------------------------
  //  Iframe keyboard forwarding
  //  Cuando hay un iframe (los generadores), las flechas se quedan
  //  atrapadas dentro del iframe en cuanto le haces click. Adjuntamos
  //  el mismo handler al document del iframe para que la navegación
  //  siga funcionando aunque el foco esté dentro.
  // ----------------------------------------------
  function attachIframeKeyboard(iframe) {
    try {
      const doc = iframe.contentDocument;
      if (!doc) return;
      // Evitar duplicar handlers si ya está adjunto
      if (doc.__deckKeyboardAttached) return;
      doc.__deckKeyboardAttached = true;
      // Teclado: en CAPTURE phase para correr antes del listener del propio
      // generador. Solo en document (no en window) para evitar doble disparo.
      doc.addEventListener('keydown', handleKeydown, true);
      // Actividad: reenvio mousemove/click/touch al deck padre para que
      // las flechas de navegación NO desaparezcan mientras el usuario
      // está usando el generador (si no, el deck cree que está idle).
      doc.addEventListener('mousemove', resetIdle, { passive: true });
      doc.addEventListener('click',     resetIdle, { passive: true });
      doc.addEventListener('touchstart', resetIdle, { passive: true });
      doc.addEventListener('pointermove', resetIdle, { passive: true });
    } catch (err) {
      // Cross-origin: no podemos acceder al document. No pasa nada.
    }
  }

  function attachAllIframes() {
    document.querySelectorAll('iframe').forEach(iframe => {
      if (iframe.__deckListenerSet) return;
      iframe.__deckListenerSet = true;
      // Si ya está cargado, adjuntar ahora
      if (iframe.contentDocument && iframe.contentDocument.readyState === 'complete') {
        attachIframeKeyboard(iframe);
      }
      // Y siempre escuchar el evento load por si recarga
      iframe.addEventListener('load', () => attachIframeKeyboard(iframe));
    });
  }
  attachAllIframes();

  // Re-asegurarse al cambiar de slide (por si el iframe no estaba listo al inicio)
  function ensureIframeKeyboard() {
    document.querySelectorAll('iframe').forEach(iframe => {
      attachIframeKeyboard(iframe);
    });
  }

  // ----------------------------------------------
  //  Mouse / touch navigation
  // ----------------------------------------------
  prevBtn.addEventListener('click', () => { prev(); resetIdle(); });
  nextBtn.addEventListener('click', () => { next(); resetIdle(); });

  let touchStartX = null;
  let touchStartY = null;
  document.addEventListener('touchstart', (e) => {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });

  document.addEventListener('touchend', (e) => {
    if (touchStartX === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) next();
      else prev();
    }
    touchStartX = null;
    touchStartY = null;
  }, { passive: true });

  // ----------------------------------------------
  //  Fullscreen
  // ----------------------------------------------
  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  }

  // ----------------------------------------------
  //  Idle / chrome hiding
  //  En slides de generador (iframes), NO ocultamos las flechas para que
  //  el usuario siempre tenga un fallback de navegación visible.
  // ----------------------------------------------
  function isOnGeneratorSlide() {
    const activeSlide = slides[current];
    return activeSlide && activeSlide.classList.contains('slide--generator');
  }

  function resetIdle() {
    document.body.classList.remove('is-idle');
    clearTimeout(idleTimer);
    // No programar idle si estamos en una slide de generador
    if (isOnGeneratorSlide()) return;
    idleTimer = setTimeout(() => {
      document.body.classList.add('is-idle');
    }, 4000);
  }
  document.addEventListener('mousemove', resetIdle);
  document.addEventListener('click', resetIdle);
  resetIdle();

  // ----------------------------------------------
  //  Index view
  // ----------------------------------------------
  function buildIndex() {
    const titles = {
      1:  'Recap · El moodboard',
      2:  'Moodboard · Isotipo',
      3:  'Moodboard · Logotipo',
      4:  'Moodboard · Color',
      5:  'Portada · El manual',
      6:  'Cuatro pilares',
      7:  'Reveal · Imagotipo sobre gradient',
      8:  'Construcción · El logotipo',
      9:  'Isotipo · Figuras',
      10: 'Isotipo · Espacio de acción',
      11: 'El isotipo · el símbolo',
      12: 'Solo logotipo',
      13: 'Versión vertical',
      14: 'Variaciones de fondo',
      15: 'Una sola tinta · Monocroma',
      16: 'Espacio de seguridad',
      17: 'Paleta cromática',
      18: 'Proporción 50·30·20',
      19: 'Tipografía · Familia',
      20: 'Jerarquía tipográfica',
      21: 'Generador del logo',
      22: 'Generador de fondos',
      23: 'Carrusel · Aplicaciones fotográficas',
      24: 'Cierre'
    };
    slides.forEach((slide, i) => {
      const btn = document.createElement('button');
      btn.className = 'index-thumb';
      btn.innerHTML = `
        <span class="idx-num">${String(i + 1).padStart(2, '0')}</span>
        <span class="idx-title">${titles[i + 1] || `Slide ${i + 1}`}</span>
      `;
      btn.addEventListener('click', () => {
        goTo(i);
        closeIndex();
      });
      indexGrid.appendChild(btn);
    });
  }

  function openIndex() {
    indexView.classList.add('is-open');
    indexView.setAttribute('aria-hidden', 'false');
  }

  function closeIndex() {
    indexView.classList.remove('is-open');
    indexView.setAttribute('aria-hidden', 'true');
  }

  // ----------------------------------------------
  //  Init
  // ----------------------------------------------
  buildIndex();
  slides[0].classList.add('is-active');
  updateChrome();

  function handleHash() {
    const n = parseInt(location.hash.replace('#', ''), 10);
    if (!isNaN(n) && n >= 1 && n <= total) {
      goTo(n - 1);
    }
  }
  window.addEventListener('hashchange', handleHash);
  handleHash();
})();
