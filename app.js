/**
 * LDNlay — App Controller (app.js)
 *
 * Wires UI rendering, 60fps animation loop (countdown, progress, L/R spectrum),
 * 5-state border resolver, AUTO-NEXT queue, Drag & Drop, Context Menu,
 * and keyboard shortcuts (1-7, Q-U, Space, Esc).
 */

(function () {
  'use strict';

  // ===== CONSTANTS =====
  const HOTKEYS_ROW1 = ['1', '2', '3', '4', '5', '6', '7'];
  const HOTKEYS_ROW2 = ['Q', 'W', 'E', 'R', 'T', 'Y', 'U'];
  const ALL_HOTKEYS = [...HOTKEYS_ROW1, ...HOTKEYS_ROW2];
  const DEFAULT_PAD_COUNT = 14;
  const ACCEPT_EXTENSIONS = '.mp3,.wav,.flac,.ogg,.m4a,audio/*';

  // ===== STATE =====
  let pads = []; // Array of pad state objects
  let autoNext = false;
  let globalLoop = false;
  let contextMenuPadIndex = null;

  // ===== ENGINE =====
  const engine = new LDNlayAudioEngine();

  // ===== DOM REFS =====
  const padGridEl = document.getElementById('pad-grid');
  const statusBadgeEl = document.getElementById('status-badge');
  const statusPanelEl = document.getElementById('status-panel');
  const currentTrackTitleEl = document.getElementById('current-track-title');
  const countdownClockEl = document.getElementById('countdown-clock');
  const totalDurationEl = document.getElementById('total-duration');
  const canvasLeftEl = document.getElementById('canvas-left');
  const canvasRightEl = document.getElementById('canvas-right');
  const ctxL = canvasLeftEl.getContext('2d');
  const ctxR = canvasRightEl.getContext('2d');
  const transportStatusEl = document.getElementById('transport-status');
  const transportTrackEl = document.getElementById('transport-track');
  const transportRemainingEl = document.getElementById('transport-remaining');
  const seekBarEl = document.getElementById('seek-bar');
  const masterVolumeEl = document.getElementById('master-volume');
  const btnAutoNext = document.getElementById('btn-auto-next');
  const btnAddPad = document.getElementById('btn-add-pad');
  const btnBulkLoad = document.getElementById('btn-bulk-load');
  const btnStop = document.getElementById('btn-stop');
  const btnPlayPause = document.getElementById('btn-play-pause');
  const btnGlobalLoop = document.getElementById('btn-global-loop');
  const contextMenuEl = document.getElementById('context-menu');
  const fileInputSingle = document.getElementById('file-input-single');
  const fileInputBulk = document.getElementById('file-input-bulk');

  // ===== PAD DATA MODEL =====
  function createPadState(index) {
    return {
      index: index,
      fileUrl: null,
      fileName: null,
      displayName: null,
      status: 'EMPTY', // EMPTY | LOADED | PLAYING
      mode: 'main',    // main | sfx
      loop: false,
      duration: 0,
      currentTime: 0
    };
  }

  // ===== INIT PADS =====
  function initPads() {
    pads = [];
    for (let i = 0; i < DEFAULT_PAD_COUNT; i++) {
      pads.push(createPadState(i));
    }
    renderPadGrid();
  }

  // ===== RENDER PAD GRID =====
  function renderPadGrid() {
    padGridEl.innerHTML = '';
    pads.forEach((pad, i) => {
      const el = createPadElement(pad, i);
      padGridEl.appendChild(el);
    });
  }

  function createPadElement(pad, index) {
    const el = document.createElement('div');
    el.className = 'pad state-empty';
    el.dataset.index = index;

    // Hotkey label
    const hotkeyLabel = index < 7 ? HOTKEYS_ROW1[index] : (index < 14 ? HOTKEYS_ROW2[index - 7] : '');

    el.innerHTML = `
      <div class="pad-progress-fill" data-role="progress"></div>
      <span class="pad-hotkey">${hotkeyLabel}</span>
      <div class="pad-actions">
        <button data-action="loop" title="Lặp lại (↻)">↻</button>
        <button data-action="rename" title="Đổi tên (✏️)">✏️</button>
        <button data-action="clear" title="Xóa (✕)">✕</button>
      </div>
      <div class="pad-content">
        <div class="pad-play-icon">+</div>
        <div class="pad-title"></div>
      </div>
      <span class="pad-mode-tag"></span>
    `;

    // Click handler
    el.addEventListener('click', (e) => {
      // Don't trigger pad click if clicking action buttons
      if (e.target.closest('.pad-actions')) return;
      handlePadClick(index);
    });

    // Right-click for context menu
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showContextMenu(e, index);
    });

    // Drag & Drop
    el.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      el.classList.add('drag-over');
    });

    el.addEventListener('dragleave', () => {
      el.classList.remove('drag-over');
    });

    el.addEventListener('drop', (e) => {
      e.preventDefault();
      el.classList.remove('drag-over');
      handleDrop(index, e.dataTransfer.files);
    });

    // Action button handlers
    el.querySelector('[data-action="loop"]').addEventListener('click', (e) => {
      e.stopPropagation();
      togglePadLoop(index);
    });

    el.querySelector('[data-action="rename"]').addEventListener('click', (e) => {
      e.stopPropagation();
      renamePad(index);
    });

    el.querySelector('[data-action="clear"]').addEventListener('click', (e) => {
      e.stopPropagation();
      clearPad(index);
    });

    return el;
  }

  // ===== UPDATE SINGLE PAD DOM =====
  function updatePadDOM(index) {
    const pad = pads[index];
    if (!pad) return;
    const el = padGridEl.children[index];
    if (!el) return;

    // Determine border state
    const hasActiveMain = engine.activeMainIndex !== null;
    const nextIdx = hasActiveMain ? findNextMainPad(pads, engine.activeMainIndex) : -1;
    const isNextPad = (nextIdx === index);
    const borderState = resolveBorderState(pad, autoNext, hasActiveMain, isNextPad);

    // Remove all state classes and set current
    el.classList.remove('state-empty', 'state-loaded', 'state-next', 'state-playing', 'state-warning');
    el.classList.add('state-' + borderState);

    // Play icon
    const playIconEl = el.querySelector('.pad-play-icon');
    if (pad.fileUrl === null) {
      playIconEl.textContent = '+';
    } else if (pad.status === 'PLAYING') {
      playIconEl.textContent = '❚❚';
    } else {
      playIconEl.textContent = '▶';
    }

    // Title
    const titleEl = el.querySelector('.pad-title');
    const displayText = pad.displayName || pad.fileName || '';
    titleEl.textContent = displayText;

    // Progress fill
    const progressEl = el.querySelector('[data-role="progress"]');
    if (pad.status === 'PLAYING' && pad.duration > 0) {
      const pct = (pad.currentTime / pad.duration) * 100;
      progressEl.style.width = pct + '%';
    } else {
      progressEl.style.width = '0%';
    }

    // Mode tag
    const modeTagEl = el.querySelector('.pad-mode-tag');
    if (pad.mode === 'sfx' && pad.fileUrl !== null) {
      modeTagEl.textContent = 'SFX ĐÈ';
      modeTagEl.className = 'pad-mode-tag visible sfx';
    } else if (pad.loop && pad.fileUrl !== null) {
      modeTagEl.textContent = 'LOOP';
      modeTagEl.className = 'pad-mode-tag visible loop';
    } else {
      modeTagEl.className = 'pad-mode-tag';
    }

    // Loop button highlight
    const loopBtn = el.querySelector('[data-action="loop"]');
    if (pad.loop) {
      loopBtn.classList.add('loop-active');
    } else {
      loopBtn.classList.remove('loop-active');
    }
  }

  // ===== PAD CLICK =====
  function handlePadClick(index) {
    engine.ensureContext();
    const pad = pads[index];

    // Empty pad: open file picker
    if (pad.fileUrl === null) {
      fileInputSingle.dataset.targetPad = index;
      fileInputSingle.click();
      return;
    }

    // Playing pad: retrigger or toggle based on mode
    if (pad.status === 'PLAYING') {
      if (pad.mode === 'main' && engine.activeMainIndex === index) {
        // Retrigger from start
        engine.playTrack(index, 'main', pad.loop, (i) => handleTrackEnded(i));
      } else if (pad.mode === 'sfx') {
        // Stop SFX
        engine.stopTrack(index);
        pad.status = 'LOADED';
        pad.currentTime = 0;
      }
      return;
    }

    // Loaded pad: start playing
    playPad(index);
  }

  function playPad(index) {
    engine.ensureContext();
    const pad = pads[index];
    if (!pad || pad.fileUrl === null) return;

    const useLoop = pad.loop || (pad.mode === 'main' && globalLoop);

    engine.playTrack(index, pad.mode, useLoop, (i) => handleTrackEnded(i));
    pad.status = 'PLAYING';

    // If a different main was playing and this is main, mark old as loaded
    if (pad.mode === 'main') {
      pads.forEach((p, i) => {
        if (i !== index && p.status === 'PLAYING' && p.mode === 'main') {
          p.status = 'LOADED';
          p.currentTime = 0;
        }
      });
    }
  }

  // ===== TRACK ENDED =====
  function handleTrackEnded(padIndex) {
    const pad = pads[padIndex];
    if (!pad) return;

    pad.status = 'LOADED';
    pad.currentTime = 0;

    // Auto-next logic
    if (autoNext && pad.mode === 'main' && !pad.loop) {
      const nextIdx = findNextMainPad(pads, padIndex);
      if (nextIdx >= 0) {
        playPad(nextIdx);
      }
    }
  }

  // ===== LOAD FILE INTO PAD =====
  function loadFileToPad(index, file) {
    if (!isValidAudioFile(file.name)) {
      return; // Silently reject non-audio files
    }

    engine.ensureContext();

    // Cleanup existing
    if (pads[index].fileUrl !== null) {
      engine.cleanupTrack(index);
    }

    const audio = engine.loadTrack(index, file);
    const pad = pads[index];
    pad.fileUrl = URL.createObjectURL(file);
    pad.fileName = file.name.replace(/\.[^.]+$/, ''); // Strip extension
    pad.displayName = null;
    pad.status = 'LOADED';
    pad.currentTime = 0;
    pad.duration = 0;

    // Wait for metadata to get duration
    audio.addEventListener('loadedmetadata', () => {
      pad.duration = audio.duration || 0;
    });

    // Also revoke the extra object URL we created for pad state
    // (the engine already has its own URL)
    URL.revokeObjectURL(pad.fileUrl);
    // Store engine's URL reference instead
    const trackInfo = engine.tracks.get(index);
    if (trackInfo) {
      pad.fileUrl = trackInfo.url;
    }

    updatePadDOM(index);
  }

  // ===== DROP HANDLER =====
  function handleDrop(startIndex, files) {
    if (!files || files.length === 0) return;

    const validFiles = Array.from(files).filter(f => isValidAudioFile(f.name));
    if (validFiles.length === 0) return;

    engine.ensureContext();
    let targetIdx = startIndex;

    for (const file of validFiles) {
      // If target pad doesn't exist, add a new one
      while (targetIdx >= pads.length) {
        addEmptyPad();
      }
      loadFileToPad(targetIdx, file);
      targetIdx++;
    }

    renderPadGrid();
  }

  // ===== ADD EMPTY PAD =====
  function addEmptyPad() {
    const newIndex = pads.length;
    pads.push(createPadState(newIndex));
    renderPadGrid();
  }

  // ===== CLEAR PAD =====
  function clearPad(index) {
    const pad = pads[index];
    if (!pad) return;

    engine.cleanupTrack(index);
    pad.fileUrl = null;
    pad.fileName = null;
    pad.displayName = null;
    pad.status = 'EMPTY';
    pad.duration = 0;
    pad.currentTime = 0;
    pad.loop = false;
    pad.mode = 'main';

    updatePadDOM(index);
  }

  // ===== RENAME PAD =====
  function renamePad(index) {
    const pad = pads[index];
    if (!pad || pad.fileUrl === null) return;

    const currentName = pad.displayName || pad.fileName || '';
    const newName = prompt('Đổi tên hiển thị:', currentName);
    if (newName !== null && newName.trim() !== '') {
      pad.displayName = newName.trim();
      updatePadDOM(index);
    }
  }

  // ===== TOGGLE PAD LOOP =====
  function togglePadLoop(index) {
    const pad = pads[index];
    if (!pad) return;
    pad.loop = !pad.loop;

    // Update audio element loop property if loaded
    const audio = engine.getAudio(index);
    if (audio) {
      audio.loop = pad.loop || (pad.mode === 'main' && globalLoop);
    }

    updatePadDOM(index);
  }

  // ===== TOGGLE PAD MODE =====
  function togglePadMode(index) {
    const pad = pads[index];
    if (!pad) return;
    pad.mode = pad.mode === 'main' ? 'sfx' : 'main';
    updatePadDOM(index);

    // Update context menu text if open
    updateContextMenuModeLabel(index);
  }

  // ===== CONTEXT MENU =====
  function showContextMenu(e, index) {
    contextMenuPadIndex = index;
    const pad = pads[index];

    contextMenuEl.style.display = 'block';
    contextMenuEl.style.left = e.clientX + 'px';
    contextMenuEl.style.top = e.clientY + 'px';

    // Keep menu in viewport
    const rect = contextMenuEl.getBoundingClientRect();
    if (rect.right > window.innerWidth) {
      contextMenuEl.style.left = (window.innerWidth - rect.width - 8) + 'px';
    }
    if (rect.bottom > window.innerHeight) {
      contextMenuEl.style.top = (window.innerHeight - rect.height - 8) + 'px';
    }

    updateContextMenuModeLabel(index);
  }

  function updateContextMenuModeLabel(index) {
    const pad = pads[index];
    if (!pad) return;
    const modeBtn = contextMenuEl.querySelector('[data-action="toggle-mode"]');
    if (modeBtn) {
      modeBtn.textContent = pad.mode === 'main'
        ? '⚡ Chế độ: Nhạc nền (MAIN)'
        : '⚡ Chế độ: Hiệu ứng đè (SFX)';
    }
  }

  function hideContextMenu() {
    contextMenuEl.style.display = 'none';
    contextMenuPadIndex = null;
  }

  // Context menu actions
  contextMenuEl.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || contextMenuPadIndex === null) return;
    const action = btn.dataset.action;
    const idx = contextMenuPadIndex;

    switch (action) {
      case 'load-file':
        fileInputSingle.dataset.targetPad = idx;
        fileInputSingle.click();
        break;
      case 'rename':
        renamePad(idx);
        break;
      case 'toggle-loop':
        togglePadLoop(idx);
        break;
      case 'toggle-mode':
        togglePadMode(idx);
        break;
      case 'clear':
        clearPad(idx);
        break;
    }

    hideContextMenu();
  });

  // Hide context menu on click elsewhere
  document.addEventListener('click', (e) => {
    if (!contextMenuEl.contains(e.target)) {
      hideContextMenu();
    }
  });

  // ===== FILE INPUT HANDLERS =====
  fileInputSingle.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const targetIdx = parseInt(fileInputSingle.dataset.targetPad, 10);
    if (isNaN(targetIdx)) return;

    loadFileToPad(targetIdx, file);
    // Reset input so same file can be re-selected
    fileInputSingle.value = '';
  });

  fileInputBulk.addEventListener('change', (e) => {
    const files = Array.from(e.target.files).filter(f => isValidAudioFile(f.name));
    if (files.length === 0) return;

    engine.ensureContext();

    // Fill into empty pads
    let fileIdx = 0;
    for (let i = 0; i < pads.length && fileIdx < files.length; i++) {
      if (pads[i].fileUrl === null) {
        loadFileToPad(i, files[fileIdx]);
        fileIdx++;
      }
    }

    // If more files remain, add new pads
    while (fileIdx < files.length) {
      const newIdx = pads.length;
      pads.push(createPadState(newIdx));
      loadFileToPad(newIdx, files[fileIdx]);
      fileIdx++;
    }

    renderPadGrid();
    fileInputBulk.value = '';
  });

  // ===== HEADER BUTTONS =====
  btnAutoNext.addEventListener('click', () => {
    autoNext = !autoNext;
    btnAutoNext.textContent = autoNext ? 'AUTO-NEXT: BẬT' : 'AUTO-NEXT: TẮT';
    btnAutoNext.classList.toggle('active', autoNext);
  });

  btnAddPad.addEventListener('click', () => {
    addEmptyPad();
  });

  btnBulkLoad.addEventListener('click', () => {
    fileInputBulk.click();
  });

  // ===== TRANSPORT BAR =====
  btnStop.addEventListener('click', () => {
    engine.ensureContext();
    if (engine.activeMainIndex !== null) {
      const idx = engine.activeMainIndex;
      engine.stopTrack(idx);
      pads[idx].status = 'LOADED';
      pads[idx].currentTime = 0;
    }
    // Also stop all SFX
    pads.forEach((pad, i) => {
      if (pad.status === 'PLAYING' && pad.mode === 'sfx') {
        engine.stopTrack(i);
        pad.status = 'LOADED';
        pad.currentTime = 0;
      }
    });
  });

  btnPlayPause.addEventListener('click', () => {
    engine.ensureContext();
    if (engine.activeMainIndex !== null) {
      const idx = engine.activeMainIndex;
      const audio = engine.getAudio(idx);
      if (audio) {
        if (audio.paused) {
          engine.resumeTrack(idx);
          pads[idx].status = 'PLAYING';
        } else {
          engine.pauseTrack(idx);
          pads[idx].status = 'LOADED';
        }
      }
    }
  });

  btnGlobalLoop.addEventListener('click', () => {
    globalLoop = !globalLoop;
    btnGlobalLoop.classList.toggle('active', globalLoop);

    // Update loop on all currently loaded main tracks
    pads.forEach((pad, i) => {
      if (pad.fileUrl !== null && pad.mode === 'main') {
        const audio = engine.getAudio(i);
        if (audio) {
          audio.loop = pad.loop || globalLoop;
        }
      }
    });
  });

  // Seek bar interaction
  let isSeeking = false;
  seekBarEl.addEventListener('mousedown', () => { isSeeking = true; });
  seekBarEl.addEventListener('touchstart', () => { isSeeking = true; });
  seekBarEl.addEventListener('input', () => {
    if (engine.activeMainIndex !== null) {
      const pad = pads[engine.activeMainIndex];
      if (pad && pad.duration > 0) {
        const time = (seekBarEl.value / 1000) * pad.duration;
        engine.seekActiveMain(time);
      }
    }
  });
  seekBarEl.addEventListener('mouseup', () => { isSeeking = false; });
  seekBarEl.addEventListener('touchend', () => { isSeeking = false; });

  // Master volume
  masterVolumeEl.addEventListener('input', () => {
    engine.setMasterVolume(masterVolumeEl.value / 100);
  });

  // ===== KEYBOARD SHORTCUTS =====
  document.addEventListener('keydown', (e) => {
    // Ignore when typing in input/textarea/prompt
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) {
      return;
    }

    const key = e.key.toUpperCase();

    // Pad triggers: 1-7 (row 1), Q-U (row 2)
    const row1Index = HOTKEYS_ROW1.indexOf(key);
    if (row1Index >= 0 && row1Index < pads.length) {
      e.preventDefault();
      handlePadClick(row1Index);
      return;
    }

    const row2Index = HOTKEYS_ROW2.indexOf(key);
    if (row2Index >= 0) {
      const padIdx = row2Index + 7;
      if (padIdx < pads.length) {
        e.preventDefault();
        handlePadClick(padIdx);
      }
      return;
    }

    // Space: Play/Pause active main
    if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      engine.ensureContext();
      if (engine.activeMainIndex !== null) {
        const idx = engine.activeMainIndex;
        const audio = engine.getAudio(idx);
        if (audio) {
          if (audio.paused) {
            engine.resumeTrack(idx);
            pads[idx].status = 'PLAYING';
          } else {
            engine.pauseTrack(idx);
            pads[idx].status = 'LOADED';
          }
        }
      }
      return;
    }

    // Escape: Panic fade-out
    if (e.key === 'Escape') {
      e.preventDefault();
      engine.ensureContext();
      engine.panicFadeOut(() => {
        pads.forEach(p => {
          if (p.status === 'PLAYING') {
            p.status = 'LOADED';
            p.currentTime = 0;
          }
        });
      });
      // Immediately mark all as "fading" (status will update when fade completes)
      return;
    }
  });

  // ===== 60 FPS ANIMATION LOOP =====
  function animationLoop() {
    updatePlayingPadStates();
    updateStatusPanel();
    updateTransportBar();
    renderSpectrumCanvases();
    updateAllPadDOMs();
    requestAnimationFrame(animationLoop);
  }

  function updatePlayingPadStates() {
    pads.forEach((pad, i) => {
      if (pad.status === 'PLAYING') {
        const audio = engine.getAudio(i);
        if (audio) {
          pad.currentTime = audio.currentTime || 0;
          pad.duration = audio.duration || 0;

          // Check if audio actually ended or paused externally
          if (audio.paused && audio.currentTime === 0) {
            pad.status = 'LOADED';
          }
        }
      }
    });
  }

  function updateStatusPanel() {
    const activeMainIdx = engine.activeMainIndex;
    let isAnyPlaying = false;
    let warningActive = false;

    if (activeMainIdx !== null) {
      const pad = pads[activeMainIdx];
      const audio = engine.getAudio(activeMainIdx);

      if (pad && audio && pad.status === 'PLAYING') {
        isAnyPlaying = true;
        const displayName = pad.displayName || pad.fileName || '—';
        currentTrackTitleEl.textContent = displayName;

        const remaining = Math.max(0, pad.duration - pad.currentTime);
        countdownClockEl.textContent = formatTime(remaining);
        totalDurationEl.textContent = formatTime(pad.duration);

        // Check warning condition
        const borderState = resolveBorderState(pad, autoNext,
          engine.activeMainIndex !== null,
          false);
        if (borderState === 'warning') {
          warningActive = true;
        }
      }
    }

    // Also check SFX playing
    if (!isAnyPlaying) {
      pads.forEach(p => {
        if (p.status === 'PLAYING') isAnyPlaying = true;
      });
    }

    // Status badge
    if (isAnyPlaying) {
      statusBadgeEl.textContent = 'ĐANG PHÁT';
      statusBadgeEl.className = 'status-badge status-playing';
    } else {
      statusBadgeEl.textContent = 'SẴN SÀNG';
      statusBadgeEl.className = 'status-badge status-idle';
      currentTrackTitleEl.textContent = '—';
      countdownClockEl.textContent = '00:00';
      totalDurationEl.textContent = '0:00';
    }

    // Panel warning flash
    if (warningActive) {
      statusPanelEl.classList.add('warning-flash');
    } else {
      statusPanelEl.classList.remove('warning-flash');
    }
  }

  function updateTransportBar() {
    const activeMainIdx = engine.activeMainIndex;

    if (activeMainIdx !== null) {
      const pad = pads[activeMainIdx];
      const audio = engine.getAudio(activeMainIdx);

      if (pad && audio && pad.status === 'PLAYING') {
        transportStatusEl.textContent = 'ĐANG PHÁT';
        transportStatusEl.className = 'transport-status playing';
        transportTrackEl.textContent = pad.displayName || pad.fileName || '—';

        const remaining = Math.max(0, pad.duration - pad.currentTime);
        transportRemainingEl.textContent = formatTime(remaining);

        // Update seek bar
        if (!isSeeking && pad.duration > 0) {
          seekBarEl.value = Math.floor((pad.currentTime / pad.duration) * 1000);
        }

        // Update play/pause button
        btnPlayPause.textContent = audio.paused ? '▶' : '❚❚';
        return;
      }
    }

    // No active main
    transportStatusEl.textContent = 'SẴN SÀNG';
    transportStatusEl.className = 'transport-status';
    transportTrackEl.textContent = '—';
    transportRemainingEl.textContent = '0:00';
    btnPlayPause.textContent = '▶';

    if (!isSeeking) {
      seekBarEl.value = 0;
    }
  }

  function renderSpectrumCanvases() {
    renderSpectrum(ctxL, engine.getFrequencyData('L'), canvasLeftEl);
    renderSpectrum(ctxR, engine.getFrequencyData('R'), canvasRightEl);
  }

  function renderSpectrum(ctx, data, canvas) {
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (!data || data.length === 0) return;

    // Use all frequency bins (fftSize=64 gives 32 bins)
    const barCount = data.length;
    const barWidth = Math.max(1, (w / barCount) - 1);
    const gap = 1;

    for (let i = 0; i < barCount; i++) {
      const val = data[i] / 255;
      const barHeight = val * h;
      const x = i * (barWidth + gap);

      // Gradient from cyan to emerald
      const r = Math.floor(0 + val * 16);
      const g = Math.floor(210 - val * 25);
      const b = Math.floor(255 - val * 130);
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fillRect(x, h - barHeight, barWidth, barHeight);
    }
  }

  function updateAllPadDOMs() {
    pads.forEach((pad, i) => {
      updatePadDOM(i);
    });
  }

  // ===== PWA SERVICE WORKER =====
  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch((err) => {
          console.warn('Service Worker registration failed:', err);
        });
      });
    }
  }

  // ===== STARTUP =====
  initPads();
  registerServiceWorker();
  requestAnimationFrame(animationLoop);

})();

