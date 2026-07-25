(function () {
  'use strict';

  const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
  let speedIdx = 1;

  const audio = document.getElementById('audio');
  const playerBar = document.getElementById('playerBar');
  const btnPlay = document.getElementById('btnPlay');
  const btnPrev = document.getElementById('btnPrev');
  const btnNext = document.getElementById('btnNext');
  const btnSkipBack = document.getElementById('btnSkipBack');
  const btnSkipForward = document.getElementById('btnSkipForward');
  const btnSpeed = document.getElementById('btnSpeed');
  const volumeSlider = document.getElementById('volumeSlider');
  const progressTrack = document.getElementById('progressTrack');
  const progressFill = document.getElementById('progressFill');
  const progressThumb = document.getElementById('progressThumb');
  const timeCurrent = document.getElementById('timeCurrent');
  const timeTotal = document.getElementById('timeTotal');
  const playerTitle = document.getElementById('playerTitle');
  const playerEpisodeNum = document.getElementById('playerEpisodeNum');
  const playerCover = document.getElementById('playerCover');
  const miniCanvas = document.getElementById('miniVisualizer');

  let episodes = [];
  let currentIndex = -1;
  let audioCtx = null;
  let analyser = null;
  let sourceNode = null;
  let animFrame = null;

  function formatTime(sec) {
    if (!sec || !isFinite(sec)) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  function setupAnalyser() {
    if (audioCtx) return;
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      sourceNode = audioCtx.createMediaElementSource(audio);
      sourceNode.connect(analyser);
      analyser.connect(audioCtx.destination);
      drawMiniViz();
    } catch (err) {
      console.warn('Visualizer disabled:', err);
      audioCtx = null;
    }
  }

  function drawMiniViz() {
    if (!miniCanvas || !analyser) return;
    const ctx = miniCanvas.getContext('2d');
    const buf = new Uint8Array(analyser.frequencyBinCount);

    function frame() {
      const rect = miniCanvas.parentElement.getBoundingClientRect();
      miniCanvas.width = rect.width;
      miniCanvas.height = rect.height;
      analyser.getByteFrequencyData(buf);
      ctx.clearRect(0, 0, miniCanvas.width, miniCanvas.height);
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
      const barW = miniCanvas.width / buf.length;
      for (let i = 0; i < buf.length; i++) {
        const h = (buf[i] / 255) * miniCanvas.height * 0.8;
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.6;
        ctx.fillRect(i * barW, miniCanvas.height - h, barW - 1, h);
      }
      ctx.globalAlpha = 1;
      if (!audio.paused) animFrame = requestAnimationFrame(frame);
    }
    if (animFrame) cancelAnimationFrame(animFrame);
    frame();
  }

  function updatePlayButton(playing) {
    btnPlay.querySelector('.icon-play').classList.toggle('hidden', playing);
    btnPlay.querySelector('.icon-pause').classList.toggle('hidden', !playing);
  }

  function updateProgress() {
    const pct = audio.duration ? (audio.currentTime / audio.duration) * 100 : 0;
    progressFill.style.width = pct + '%';
    progressThumb.style.left = pct + '%';
    timeCurrent.textContent = formatTime(audio.currentTime);
    timeTotal.textContent = formatTime(audio.duration);
  }

  function highlightCard() {
    document.querySelectorAll('.episode-card').forEach((el, i) => {
      el.classList.toggle('playing', i === currentIndex && !audio.paused);
    });
  }

  let lastHabitReport = 0;

  function reportListen(ep) {
    if (!window.PodCastAuth?.isLoggedIn() || !ep) return;
    const now = Date.now();
    if (now - lastHabitReport < 30000) return;
    lastHabitReport = now;
    window.PodCastAuth.api('/api/users/habits/listen', {
      method: 'POST',
      body: JSON.stringify({
        episodeId: ep.id,
        episodeTitle: ep.title,
        progressSeconds: audio.currentTime,
        durationSeconds: audio.duration || 0
      })
    }).catch(() => {});
  }

  function playEpisode(index) {
    if (index < 0 || index >= episodes.length) return;
    currentIndex = index;
    const ep = episodes[index];
    audio.crossOrigin = 'anonymous';
    audio.src = window.PodCastConfig?.mediaUrl(ep.audioUrl) || ep.audioUrl;
    playerTitle.textContent = ep.title;
    playerEpisodeNum.textContent = ep.episodeNumber ? `#${ep.episodeNumber}` : '';
    if (ep.coverUrl) {
      playerCover.src = window.PodCastConfig?.mediaUrl(ep.coverUrl) || ep.coverUrl;
      playerCover.style.display = 'block';
    } else {
      playerCover.style.display = 'none';
    }
    playerBar.classList.add('visible');
    btnPrev.disabled = index <= 0;
    btnNext.disabled = index >= episodes.length - 1;
    setupAnalyser();
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    audio.play().catch(err => {
      console.error('Playback failed:', err);
      playerTitle.textContent = 'שגיאה בהשמעה – נסה שוב';
    });
    updatePlayButton(true);
    highlightCard();
    drawMiniViz();
    lastHabitReport = 0;
  }

  function togglePlay() {
    if (!audio.src) {
      if (episodes.length) playEpisode(0);
      return;
    }
    if (audio.paused) {
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
      audio.play();
      updatePlayButton(true);
      drawMiniViz();
    } else {
      audio.pause();
      updatePlayButton(false);
    }
    highlightCard();
  }

  function seekTo(e) {
    if (!audio.duration) return;
    const rect = progressTrack.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const pct = Math.max(0, Math.min(1, x / rect.width));
    audio.currentTime = pct * audio.duration;
  }

  audio.addEventListener('timeupdate', () => {
    updateProgress();
    if (currentIndex >= 0) reportListen(episodes[currentIndex]);
  });
  audio.addEventListener('loadedmetadata', updateProgress);
  audio.addEventListener('ended', () => {
    updatePlayButton(false);
    if (currentIndex >= 0) {
      lastHabitReport = 0;
      reportListen(episodes[currentIndex]);
    }
    if (currentIndex < episodes.length - 1) playEpisode(currentIndex + 1);
  });
  audio.addEventListener('play', () => { updatePlayButton(true); drawMiniViz(); });
  audio.addEventListener('pause', () => {
    updatePlayButton(false);
    if (currentIndex >= 0) {
      lastHabitReport = 0;
      reportListen(episodes[currentIndex]);
    }
  });

  btnPlay.addEventListener('click', togglePlay);
  btnPrev.addEventListener('click', () => playEpisode(currentIndex - 1));
  btnNext.addEventListener('click', () => playEpisode(currentIndex + 1));
  btnSkipBack.addEventListener('click', () => { audio.currentTime = Math.max(0, audio.currentTime - 15); });
  btnSkipForward.addEventListener('click', () => { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 30); });
  progressTrack.addEventListener('click', seekTo);
  volumeSlider.addEventListener('input', () => { audio.volume = volumeSlider.value; });
  btnSpeed.addEventListener('click', () => {
    speedIdx = (speedIdx + 1) % SPEEDS.length;
    audio.playbackRate = SPEEDS[speedIdx];
    btnSpeed.textContent = SPEEDS[speedIdx] + '×';
  });

  window.PodCastPlayer = {
    setEpisodes(list) {
      episodes = list.filter(e => e.audioUrl);
    },
    playById(id) {
      const idx = episodes.findIndex(e => e.id === id);
      if (idx >= 0) playEpisode(idx);
    },
    playIndex(idx) { playEpisode(idx); },
    getCurrentId() {
      return currentIndex >= 0 ? episodes[currentIndex]?.id : null;
    }
  };
})();
