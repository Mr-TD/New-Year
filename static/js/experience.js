(() => {
  const config = window.NEW_YEAR_CONFIG || {};
  const moments = Array.isArray(config.moments) ? config.moments : [];

  let currentStage = 0;
  let countdownValue = 10;
  let countdownTimer = null;
  let tornCount = 0;
  let poppedWishes = new Set();
  let letterOpened = false;
  let lightboxIndex = 0;
  let autoFireworkInterval = null;

  // Web Audio gentle celebratory chimes
  let audioCtx = null;
  let soundEnabled = false;
  let ambientLoopTimer = null;

  const stages = Array.from(document.querySelectorAll(".stage"));
  const topBackBtn = document.getElementById("topBackBtn");
  const progressPill = document.getElementById("progressPill");
  const pillBackBtn = document.getElementById("pillBackBtn");
  const confettiCannonBtn = document.getElementById("confettiCannonBtn");
  const soundToggleBtn = document.getElementById("soundToggleBtn");
  const soundLabel = document.getElementById("soundLabel");

  // --- Stage Navigation ---
  function goToStage(nextStage) {
    if (nextStage < 0 || nextStage > 7) return;
    currentStage = nextStage;

    document.body.classList.toggle("is-loading", nextStage === 0);

    stages.forEach((el) => {
      el.classList.toggle("active", Number(el.dataset.stage) === nextStage);
    });

    const showBack = nextStage >= 2;
    topBackBtn.classList.toggle("hidden", !showBack);
    progressPill.classList.toggle("hidden", !(nextStage >= 2 && nextStage <= 6));
    confettiCannonBtn.classList.toggle("hidden", !(nextStage >= 2 && nextStage <= 7));

    document.querySelectorAll("#pillDots .dot").forEach((dot) => {
      const step = Number(dot.dataset.step);
      dot.classList.toggle("active", step === nextStage);
      dot.classList.toggle("visited", step < nextStage);
    });

    if (nextStage === 2) {
      startCountdown();
    } else {
      stopCountdown();
    }

    if (nextStage === 7) {
      startAutoFireworks();
      launchFirework(window.innerWidth * 0.25, window.innerHeight * 0.28);
      setTimeout(() => launchFirework(window.innerWidth * 0.72, window.innerHeight * 0.24), 450);
    } else {
      stopAutoFireworks();
    }
  }

  function handleBack() {
    if (currentStage <= 1) return;
    goToStage(currentStage - 1);
  }

  topBackBtn.addEventListener("click", handleBack);
  pillBackBtn.addEventListener("click", handleBack);

  // --- Stage 0: Auto advance loader ---
  const loaderTimeout = setTimeout(() => {
    if (currentStage === 0) goToStage(1);
  }, 1600);

  document.getElementById("stage-0").addEventListener("click", () => {
    clearTimeout(loaderTimeout);
    goToStage(1);
  });

  // --- Stage 1: Invitation ---
  document.getElementById("startCountdownBtn").addEventListener("click", () => {
    playChime(523.25, 0.12);
    goToStage(2);
  });

  // --- Stage 2: 10-Second Countdown ---
  const countdownNumberEl = document.getElementById("countdownNumber");
  const ringProgressEl = document.getElementById("countdownRingProgress");
  const CIRCUMFERENCE = 2 * Math.PI * 94;

  function renderCountdown() {
    countdownNumberEl.textContent = countdownValue;
    countdownNumberEl.classList.remove("tick");
    void countdownNumberEl.offsetWidth;
    countdownNumberEl.classList.add("tick");
    const offset = CIRCUMFERENCE * (1 - countdownValue / 10);
    ringProgressEl.style.strokeDashoffset = String(offset);
  }

  function startCountdown() {
    stopCountdown();
    countdownValue = 10;
    renderCountdown();

    countdownTimer = setInterval(() => {
      countdownValue -= 1;
      if (countdownValue <= 0) {
        stopCountdown();
        triggerMidnightReveal();
        return;
      }
      playChime(440 + (10 - countdownValue) * 18, 0.08);
      renderCountdown();
    }, 1000);
  }

  function stopCountdown() {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  }

  function hurryCountdown() {
    if (currentStage !== 2) return;
    countdownValue -= 1;
    if (countdownValue <= 0) {
      stopCountdown();
      triggerMidnightReveal();
    } else {
      playChime(560, 0.08);
      renderCountdown();
    }
  }

  document.getElementById("countdownTapZone").addEventListener("click", hurryCountdown);
  document.getElementById("hurryCountdownBtn").addEventListener("click", hurryCountdown);

  function triggerMidnightReveal() {
    goToStage(3);
    burstSideConfetti();
    playChord([523.25, 659.25, 783.99, 1046.5]);
  }

  document.getElementById("toMomentsBtn").addEventListener("click", () => {
    playChime(659.25, 0.1);
    goToStage(4);
  });

  // --- Stage 4: Tear-Off Calendar Moments ---
  const calendarStack = document.getElementById("calendarStack");
  const tearPageBtn = document.getElementById("tearPageBtn");
  const momentsHint = document.getElementById("momentsHint");

  function renderCalendarStack() {
    calendarStack.innerHTML = "";
    tornCount = 0;
    tearPageBtn.textContent = "Tear off a page";
    tearPageBtn.classList.remove("btn-glass");
    tearPageBtn.classList.add("btn-gold");
    momentsHint.classList.remove("hidden");

    // Final underlying 2027 card
    const endPage = document.createElement("div");
    endPage.className = "calendar-page calendar-end-page";
    endPage.dataset.end = "true";
    endPage.innerHTML = `
      <span class="end-page-eyebrow">and next</span>
      <span class="end-page-year">${config.year_to || 2027}</span>
      <span class="end-page-sub">a whole new chapter</span>
    `;
    calendarStack.appendChild(endPage);

    // Render moment pages from last to first so index 0 is on top
    for (let i = moments.length - 1; i >= 0; i -= 1) {
      const m = moments[i];
      const page = document.createElement("div");
      page.className = "calendar-page";
      page.dataset.index = String(i);
      page.innerHTML = `
        <div class="page-meta">
          <span>${config.year_from || 2026}</span>
          <span>${i + 1} / ${moments.length}</span>
        </div>
        <div class="polaroid-frame" title="Tap to view larger">
          <img src="${m.image}" alt="${m.caption || "Memory"}" loading="eager" />
        </div>
        <p class="polaroid-caption">${m.caption || ""}</p>
      `;

      const frame = page.querySelector(".polaroid-frame");
      frame.addEventListener("click", (e) => {
        if (page.dataset.dragging === "true") return;
        e.stopPropagation();
        openLightbox(i);
      });

      attachSwipeTear(page);
      calendarStack.appendChild(page);
    }

    refreshStackDepth();
  }

  function refreshStackDepth() {
    const pages = Array.from(calendarStack.querySelectorAll(".calendar-page:not(.torn)"));
    pages.forEach((p) => {
      p.classList.remove("top-page", "under-1", "under-2");
    });

    if (pages.length > 0) {
      pages[pages.length - 1].classList.add("top-page");
    }
    if (pages.length > 1) {
      pages[pages.length - 2].classList.add("under-1");
    }
    if (pages.length > 2) {
      pages[pages.length - 3].classList.add("under-2");
    }
  }

  function tearTopPage(direction = "right") {
    const activePages = Array.from(
      calendarStack.querySelectorAll(".calendar-page[data-index]:not(.torn)")
    );
    if (activePages.length === 0) {
      goToStage(5);
      return;
    }

    const topPage = activePages[activePages.length - 1];
    topPage.classList.add("torn", direction === "left" ? "tearing-left" : "tearing");
    tornCount += 1;
    playChime(587.33 + tornCount * 28, 0.08);
    refreshStackDepth();

    if (tornCount >= moments.length) {
      tearPageBtn.textContent = "Keep going";
      tearPageBtn.classList.remove("btn-gold");
      tearPageBtn.classList.add("btn-glass");
      momentsHint.classList.add("hidden");
    }
  }

  function attachSwipeTear(page) {
    let startX = 0;
    let deltaX = 0;
    let isPointerDown = false;

    page.addEventListener("pointerdown", (e) => {
      if (!page.classList.contains("top-page")) return;
      isPointerDown = true;
      startX = e.clientX;
      deltaX = 0;
      page.dataset.dragging = "false";
    });

    window.addEventListener("pointermove", (e) => {
      if (!isPointerDown) return;
      deltaX = e.clientX - startX;
      if (Math.abs(deltaX) > 10) {
        page.dataset.dragging = "true";
        page.style.transition = "none";
        page.style.transform = `translateX(${deltaX}px) rotate(${deltaX * 0.06}deg)`;
      }
    });

    window.addEventListener("pointerup", () => {
      if (!isPointerDown) return;
      isPointerDown = false;
      page.style.transition = "";
      page.style.transform = "";
      if (Math.abs(deltaX) > 85) {
        tearTopPage(deltaX < 0 ? "left" : "right");
      }
      setTimeout(() => {
        page.dataset.dragging = "false";
      }, 60);
    });
  }

  tearPageBtn.addEventListener("click", () => {
    if (tornCount >= moments.length) {
      goToStage(5);
    } else {
      tearTopPage("right");
    }
  });

  // --- Lightbox Modal ---
  const photoLightbox = document.getElementById("photoLightbox");
  const lightboxImg = document.getElementById("lightboxImg");
  const lightboxCaption = document.getElementById("lightboxCaption");
  const lightboxCounter = document.getElementById("lightboxCounter");
  const lightboxThumbs = document.getElementById("lightboxThumbs");

  function openLightbox(idx) {
    lightboxIndex = idx;
    renderLightbox();
    photoLightbox.classList.remove("hidden");
  }

  function closeLightbox() {
    photoLightbox.classList.add("hidden");
  }

  function renderLightbox() {
    const m = moments[lightboxIndex];
    if (!m) return;
    lightboxImg.src = m.image;
    lightboxImg.alt = m.caption || "";
    lightboxCaption.textContent = m.caption || "";
    lightboxCounter.textContent = `${lightboxIndex + 1} / ${moments.length}`;

    lightboxThumbs.innerHTML = "";
    moments.forEach((item, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `lightbox-thumb ${idx === lightboxIndex ? "active" : ""}`;
      btn.innerHTML = `<img src="${item.image}" alt="" />`;
      btn.addEventListener("click", () => {
        lightboxIndex = idx;
        renderLightbox();
      });
      lightboxThumbs.appendChild(btn);
    });
  }

  document.getElementById("lightboxCloseBtn").addEventListener("click", closeLightbox);
  document.getElementById("lightboxPrevBtn").addEventListener("click", () => {
    lightboxIndex = (lightboxIndex - 1 + moments.length) % moments.length;
    renderLightbox();
  });
  document.getElementById("lightboxNextBtn").addEventListener("click", () => {
    lightboxIndex = (lightboxIndex + 1) % moments.length;
    renderLightbox();
  });
  photoLightbox.addEventListener("click", (e) => {
    if (e.target === photoLightbox) closeLightbox();
  });

  // --- Stage 5: Four Wishes Balloons ---
  const balloonBtns = Array.from(document.querySelectorAll(".balloon-btn"));
  const wishCards = Array.from(document.querySelectorAll(".wish-card"));
  const wishesYearReveal = document.getElementById("wishesYearReveal");
  const wishesComplete = document.getElementById("wishesComplete");

  function popWish(index, sourceEl) {
    if (poppedWishes.has(index)) return;
    poppedWishes.add(index);

    const balloon = balloonBtns.find((b) => Number(b.dataset.wishIndex) === index);
    const card = wishCards.find((c) => Number(c.dataset.wishIndex) === index);

    if (balloon) {
      const rect = balloon.getBoundingClientRect();
      burstConfettiAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 26);
      spawnPopWord(rect.left + rect.width / 2, rect.top + rect.height / 2);
      balloon.classList.add("popped");
    } else if (sourceEl) {
      const rect = sourceEl.getBoundingClientRect();
      burstConfettiAt(rect.left + rect.width / 2, rect.top, 20);
    }

    if (card) {
      card.classList.add("revealed");
      card.querySelector(".wish-placeholder").classList.add("hidden");
      card.querySelector(".wish-revealed").classList.remove("hidden");
    }

    playChime(620 + poppedWishes.size * 70, 0.12);

    if (poppedWishes.size === wishCards.length) {
      setTimeout(() => {
        wishesYearReveal.classList.remove("hidden");
        wishesComplete.classList.remove("hidden");
        burstConfettiAt(window.innerWidth / 2, window.innerHeight * 0.36, 40);
      }, 320);
    }
  }

  function spawnPopWord(x, y) {
    const el = document.createElement("span");
    el.className = "pop-floating-word";
    el.textContent = "pop!";
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 880);
  }

  balloonBtns.forEach((btn) => {
    btn.addEventListener("click", () => popWish(Number(btn.dataset.wishIndex), btn));
  });
  wishCards.forEach((card) => {
    card.addEventListener("click", () => popWish(Number(card.dataset.wishIndex), card));
  });

  document.getElementById("toLetterBtn").addEventListener("click", () => {
    playChime(740, 0.1);
    goToStage(6);
  });

  // --- Stage 6: Ribbon Gift Envelope & Letter ---
  const envelopeScene = document.getElementById("envelopeScene");
  const pullRibbonBtn = document.getElementById("pullRibbonBtn");
  const toFinaleBtn = document.getElementById("toFinaleBtn");
  const letterEyebrow = document.getElementById("letterEyebrow");

  pullRibbonBtn.addEventListener("click", () => {
    if (letterOpened) return;
    letterOpened = true;
    envelopeScene.classList.add("opened");
    letterEyebrow.textContent = `it is from ${config.sender_name || "Yours"}`;
    pullRibbonBtn.classList.add("hidden");
    toFinaleBtn.classList.remove("hidden");
    playChord([523.25, 659.25, 783.99]);
  });

  toFinaleBtn.addEventListener("click", () => {
    playChord([587.33, 739.99, 880]);
    goToStage(7);
  });

  // --- Stage 7: Finale & Reply Modal ---
  document.getElementById("watchAgainBtn").addEventListener("click", () => {
    resetExperience();
    goToStage(1);
  });

  function resetExperience() {
    renderCalendarStack();
    poppedWishes = new Set();
    balloonBtns.forEach((b) => b.classList.remove("popped"));
    wishCards.forEach((c) => {
      c.classList.remove("revealed");
      c.querySelector(".wish-placeholder").classList.remove("hidden");
      c.querySelector(".wish-revealed").classList.add("hidden");
    });
    wishesYearReveal.classList.add("hidden");
    wishesComplete.classList.add("hidden");

    letterOpened = false;
    envelopeScene.classList.remove("opened");
    letterEyebrow.textContent = "tied up with streamers";
    pullRibbonBtn.classList.remove("hidden");
    toFinaleBtn.classList.add("hidden");
  }

  const replyModal = document.getElementById("replyModal");
  const replyForm = document.getElementById("replyForm");
  const replyTextarea = document.getElementById("replyTextarea");
  const replyStatus = document.getElementById("replyStatus");

  document.getElementById("openReplyModalBtn").addEventListener("click", () => {
    replyStatus.classList.add("hidden");
    replyModal.classList.remove("hidden");
    replyTextarea.focus();
  });

  document.getElementById("replyCloseBtn").addEventListener("click", () => {
    replyModal.classList.add("hidden");
  });

  replyModal.addEventListener("click", (e) => {
    if (e.target === replyModal) replyModal.classList.add("hidden");
  });

  replyForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const message = replyTextarea.value.trim();
    if (!message) return;

    const submitBtn = document.getElementById("replySubmitBtn");
    submitBtn.disabled = true;
    try {
      if (window.NEW_YEAR_STATIC) {
        const saved = JSON.parse(localStorage.getItem("new_year_replies") || "[]");
        saved.unshift({ message, created_at: new Date().toISOString() });
        localStorage.setItem("new_year_replies", JSON.stringify(saved));
        replyStatus.textContent = "Saved on this device! ♥";
        replyStatus.classList.remove("hidden");
        replyTextarea.value = "";
        burstConfettiAt(window.innerWidth / 2, window.innerHeight / 2, 35);
        setTimeout(() => replyModal.classList.add("hidden"), 1300);
        return;
      }
      const res = await fetch("/api/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not send wish.");
      replyStatus.textContent = "Saved with love! ♥";
      replyStatus.classList.remove("hidden");
      replyTextarea.value = "";
      burstConfettiAt(window.innerWidth / 2, window.innerHeight / 2, 35);
      setTimeout(() => replyModal.classList.add("hidden"), 1300);
    } catch (err) {
      replyStatus.textContent = err.message;
      replyStatus.classList.remove("hidden");
    } finally {
      submitBtn.disabled = false;
    }
  });

  // --- Confetti Cannon Button ---
  confettiCannonBtn.addEventListener("click", () => {
    burstSideConfetti();
    playChime(784, 0.1);
  });

  // --- Starfield Canvas ---
  const starsCanvas = document.getElementById("starsCanvas");
  const starsCtx = starsCanvas.getContext("2d");
  let stars = [];

  function initStars() {
    starsCanvas.width = window.innerWidth;
    starsCanvas.height = window.innerHeight;
    const count = Math.min(130, Math.floor((window.innerWidth * window.innerHeight) / 11000));
    stars = Array.from({ length: count }, () => ({
      x: Math.random() * starsCanvas.width,
      y: Math.random() * starsCanvas.height,
      r: Math.random() * 1.5 + 0.4,
      phase: Math.random() * Math.PI * 2,
      speed: Math.random() * 0.02 + 0.008,
      gold: Math.random() > 0.78,
    }));
  }

  function animateStars() {
    starsCtx.clearRect(0, 0, starsCanvas.width, starsCanvas.height);
    for (const s of stars) {
      s.phase += s.speed;
      const alpha = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(s.phase));
      starsCtx.fillStyle = s.gold
        ? `rgba(255, 228, 128, ${alpha})`
        : `rgba(255, 255, 255, ${alpha})`;
      starsCtx.beginPath();
      starsCtx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      starsCtx.fill();
    }
    requestAnimationFrame(animateStars);
  }

  // --- Confetti Canvas ---
  const confettiCanvas = document.getElementById("confettiCanvas");
  const confettiCtx = confettiCanvas.getContext("2d");
  let confettiPieces = [];
  const CONFETTI_COLORS = ["#ffe066", "#ff7eb6", "#7ae7c7", "#8ca6ff", "#ffffff", "#ffa94d"];

  function resizeCanvases() {
    initStars();
    confettiCanvas.width = window.innerWidth;
    confettiCanvas.height = window.innerHeight;
    fireworksCanvas.width = window.innerWidth;
    fireworksCanvas.height = window.innerHeight;
  }

  function burstConfettiAt(x, y, count = 40, spreadAngle = Math.PI * 2, baseAngle = 0) {
    for (let i = 0; i < count; i += 1) {
      const ang = baseAngle + (Math.random() - 0.5) * spreadAngle;
      const speed = Math.random() * 7 + 3;
      confettiPieces.push({
        x,
        y,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - 2.5,
        w: Math.random() * 8 + 4,
        h: Math.random() * 5 + 3,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.22,
        color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        life: 1,
      });
    }
  }

  function burstSideConfetti() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    burstConfettiAt(w * 0.14, h * 0.55, 45, Math.PI * 0.7, -Math.PI * 0.35);
    burstConfettiAt(w * 0.86, h * 0.55, 45, Math.PI * 0.7, -Math.PI * 0.65);
    burstConfettiAt(w * 0.5, h * 0.18, 40, Math.PI, Math.PI * 0.5);
  }

  function animateConfetti() {
    confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    confettiPieces = confettiPieces.filter((p) => p.life > 0.02);
    for (const p of confettiPieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.16;
      p.vx *= 0.99;
      p.rot += p.vRot;
      p.life -= 0.011;

      confettiCtx.save();
      confettiCtx.globalAlpha = Math.max(0, p.life);
      confettiCtx.translate(p.x, p.y);
      confettiCtx.rotate(p.rot);
      confettiCtx.fillStyle = p.color;
      confettiCtx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      confettiCtx.restore();
    }
    requestAnimationFrame(animateConfetti);
  }

  // --- Fireworks Canvas (Stage 7) ---
  const fireworksCanvas = document.getElementById("fireworksCanvas");
  const fwCtx = fireworksCanvas.getContext("2d");
  let fwParticles = [];

  function launchFirework(x, y) {
    const palette = ["#ffe066", "#ff85b3", "#8cf0d4", "#98adff", "#ffb86c"];
    const baseColor = palette[Math.floor(Math.random() * palette.length)];
    const count = 44;
    for (let i = 0; i < count; i += 1) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.12;
      const spd = Math.random() * 3.8 + 1.4;
      fwParticles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        color: Math.random() > 0.35 ? baseColor : "#ffffff",
        life: 1,
        size: Math.random() * 2.2 + 1.2,
      });
    }
    playChime(320 + Math.random() * 280, 0.07);
  }

  function animateFireworks() {
    fwCtx.clearRect(0, 0, fireworksCanvas.width, fireworksCanvas.height);
    fwParticles = fwParticles.filter((p) => p.life > 0.02);
    for (const p of fwParticles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.04;
      p.vx *= 0.975;
      p.vy *= 0.975;
      p.life -= 0.015;

      fwCtx.globalAlpha = Math.max(0, p.life);
      fwCtx.fillStyle = p.color;
      fwCtx.beginPath();
      fwCtx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      fwCtx.fill();
    }
    fwCtx.globalAlpha = 1;
    requestAnimationFrame(animateFireworks);
  }

  function startAutoFireworks() {
    stopAutoFireworks();
    autoFireworkInterval = setInterval(() => {
      if (currentStage !== 7) return;
      const x = window.innerWidth * (0.15 + Math.random() * 0.7);
      const y = window.innerHeight * (0.14 + Math.random() * 0.34);
      launchFirework(x, y);
    }, 2200);
  }

  function stopAutoFireworks() {
    if (autoFireworkInterval) {
      clearInterval(autoFireworkInterval);
      autoFireworkInterval = null;
    }
  }

  document.getElementById("stage-7").addEventListener("click", (e) => {
    if (e.target.closest("button, a, .reply-card")) return;
    launchFirework(e.clientX, e.clientY);
  });

  // --- Soft Web Audio Synthesizer ---
  function ensureAudioCtx() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  }

  function playChime(freq = 523.25, gainLevel = 0.08) {
    if (!soundEnabled) return;
    ensureAudioCtx();
    if (!audioCtx) return;

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(gainLevel, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.65);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.68);
  }

  function playChord(freqs) {
    freqs.forEach((f, idx) => {
      setTimeout(() => playChime(f, 0.07), idx * 75);
    });
  }

  soundToggleBtn.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    soundLabel.textContent = soundEnabled ? "Sound on" : "Sound off";
    if (soundEnabled) {
      ensureAudioCtx();
      playChord([392.0, 493.88, 587.33]);
      if (!ambientLoopTimer) {
        const notes = [392.0, 440.0, 493.88, 587.33, 659.25];
        ambientLoopTimer = setInterval(() => {
          if (soundEnabled) {
            playChime(notes[Math.floor(Math.random() * notes.length)], 0.035);
          }
        }, 2800);
      }
    }
  });

  // Initialize
  window.addEventListener("resize", resizeCanvases);
  resizeCanvases();
  renderCalendarStack();
  animateStars();
  animateConfetti();
  animateFireworks();
  document.body.classList.add("is-loading");
})();
