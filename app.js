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
  let showLocked = false;
  let settingsPadIndex = null;

  // ===== ENGINE & STORAGE =====
  const engine = new LDNlayAudioEngine();
  const storage = new LDNlayStorage();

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
  const btnLockShow = document.getElementById('btn-lock-show');
  const padSettingsOverlay = document.getElementById('pad-settings-overlay');
  const padSettingsTitle = document.getElementById('pad-settings-title');
  const btnClosePadSettings = document.getElementById('btn-close-pad-settings');
  const btnSettingLoad = document.getElementById('btn-setting-load');
  const btnSettingRename = document.getElementById('btn-setting-rename');
  const padGainSlider = document.getElementById('pad-gain-slider');
  const padGainValue = document.getElementById('pad-gain-value');
  const padCueIn = document.getElementById('pad-cue-in');
  const padCueOut = document.getElementById('pad-cue-out');
  const btnCueInNow = document.getElementById('btn-cue-in-now');
  const btnCueOutNow = document.getElementById('btn-cue-out-now');
  const btnSettingLoop = document.getElementById('btn-setting-loop');
  const btnSettingMode = document.getElementById('btn-setting-mode');
  const btnSettingClear = document.getElementById('btn-setting-clear');
  const fileInputSingle = document.getElementById('file-input-single');
  const fileInputBulk = document.getElementById('file-input-bulk');
  const fileInputPreset = document.getElementById('file-input-preset');
  const btnPresetMenu = document.getElementById('btn-preset-menu');
  const presetMenuEl = document.getElementById('preset-menu');
  const btnExportPreset = document.getElementById('btn-export-preset');
  const btnImportPreset = document.getElementById('btn-import-preset');
  const toastContainerEl = document.getElementById('toast-container');

  // ===== PAD DATA MODEL =====
  function createPadState(index) {
    return {
      index: index,
      fileUrl: null,
      fileBlob: null,
      originalFileName: null,
      fileName: null,
      displayName: null,
      status: 'EMPTY', // EMPTY | LOADED | PLAYING
      mode: 'main',    // main | sfx
      loop: false,
      gain: 1.0,
      cueIn: 0,
      cueOut: 0,
      duration: 0,
      currentTime: 0
    };
  }

  // ===== LOCK MODE HELPER =====
  function checkLockBlocked(action) {
    if (isActionBlockedByLock(showLocked, action)) {
      showToast('Đang bật Khóa Show!', 'warn');
      return true;
    }
    return false;
  }

  function setShowLocked(locked) {
    showLocked = Boolean(locked);
    document.body.classList.toggle('show-locked', showLocked);
    if (btnLockShow) {
      btnLockShow.textContent = showLocked ? '🔒 KHÓA SHOW' : '🔓 MỞ KHÓA';
      btnLockShow.classList.toggle('active', showLocked);
    }
    if (showLocked) {
      closePadSettings();
    }
  }

  // ===== TOAST HELPER =====
  function showToast(message, type = 'info') {
    if (!toastContainerEl) return;
    const el = document.createElement('div');
    el.className = 'toast' + (type === 'warn' ? ' toast-warn' : '');
    el.textContent = message;
    toastContainerEl.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 2600);
  }

  // ===== INDEXEDDB PERSISTENCE =====
  function savePadToStorage(index) {
    const pad = pads[index];
    if (!pad) return;
    if (pad.fileUrl === null || !pad.fileBlob) {
      storage.deletePad(index).catch((err) => console.warn('Delete pad storage error:', err));
      return;
    }
    storage.savePad({
      index: pad.index,
      fileBlob: pad.fileBlob,
      originalFileName: pad.originalFileName || (pad.fileName + '.mp3'),
      fileName: pad.fileName,
      displayName: pad.displayName,
      mode: pad.mode,
      loop: pad.loop,
      gain: pad.gain,
      cueIn: pad.cueIn,
      cueOut: pad.cueOut
    }).catch((err) => console.warn('Save pad storage error:', err));
  }

  function saveShowSettings() {
    storage.saveSetting('padCount', pads.length).catch(() => {});
    storage.saveSetting('autoNext', autoNext).catch(() => {});
    storage.saveSetting('globalLoop', globalLoop).catch(() => {});
    storage.saveSetting('masterVolume', Number(masterVolumeEl.value)).catch(() => {});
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

    let longPressTimer = null;
    let longPressTriggered = false;

    // Click handler
    el.addEventListener('click', (e) => {
      if (longPressTriggered) {
        longPressTriggered = false;
        return;
      }
      // Don't trigger pad click if clicking action buttons
      if (e.target.closest('.pad-actions')) return;
      handlePadClick(index);
    });

    // Touch long-press (500ms) for pad settings on mobile/tablet
    el.addEventListener('touchstart', (e) => {
      if (e.target.closest('.pad-actions')) return;
      longPressTriggered = false;
      longPressTimer = setTimeout(() => {
        longPressTriggered = true;
        openPadSettings(index);
      }, 500);
    }, { passive: true });

    el.addEventListener('touchmove', () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    }, { passive: true });

    el.addEventListener('touchend', () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    });

    el.addEventListener('touchcancel', () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    });

    // Right-click for pad settings on PC
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openPadSettings(index);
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
    const effDur = getEffectiveDuration(pad.duration, pad.cueIn, pad.cueOut);
    if (pad.status === 'PLAYING' && effDur > 0) {
      const elapsed = Math.max(0, pad.currentTime - (pad.cueIn || 0));
      const pct = Math.max(0, Math.min(100, (elapsed / effDur) * 100));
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

    // Empty pad: open file picker (blocked in lock mode)
    if (pad.fileUrl === null) {
      if (checkLockBlocked('load-file')) return;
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
  function loadFileToPad(index, file, options = {}) {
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
    pad.fileBlob = file;
    pad.originalFileName = file.name;
    pad.fileName = file.name.replace(/\.[^.]+$/, ''); // Strip extension
    pad.displayName = options.displayName !== undefined ? options.displayName : null;
    pad.mode = options.mode || 'main';
    pad.loop = options.loop !== undefined ? options.loop : false;
    pad.gain = options.gain !== undefined ? options.gain : 1.0;
    pad.cueIn = options.cueIn !== undefined ? options.cueIn : 0;
    pad.cueOut = options.cueOut !== undefined ? options.cueOut : 0;
    pad.status = 'LOADED';
    pad.currentTime = 0;
    pad.duration = 0;

    // Wait for metadata to get duration
    audio.addEventListener('loadedmetadata', () => {
      pad.duration = audio.duration || 0;
    });

    // Store engine's URL reference
    const trackInfo = engine.tracks.get(index);
    if (trackInfo) {
      pad.fileUrl = trackInfo.url;
    }

    engine.setTrackGain(index, pad.gain);
    engine.setTrackCuePoints(index, pad.cueIn, pad.cueOut);

    updatePadDOM(index);
    if (!options.skipSave) {
      savePadToStorage(index);
      saveShowSettings();
    }
  }

  // ===== DROP HANDLER =====
  function handleDrop(startIndex, files) {
    if (checkLockBlocked('drop')) return;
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
  function addEmptyPad(skipSave = false) {
    if (!skipSave && checkLockBlocked('add-pad')) return;
    const newIndex = pads.length;
    pads.push(createPadState(newIndex));
    renderPadGrid();
    if (!skipSave) {
      saveShowSettings();
    }
  }

  // ===== CLEAR PAD =====
  function clearPad(index) {
    if (checkLockBlocked('clear')) return;
    const pad = pads[index];
    if (!pad) return;

    engine.cleanupTrack(index);
    pad.fileUrl = null;
    pad.fileBlob = null;
    pad.originalFileName = null;
    pad.fileName = null;
    pad.displayName = null;
    pad.status = 'EMPTY';
    pad.duration = 0;
    pad.currentTime = 0;
    pad.loop = false;
    pad.mode = 'main';
    pad.gain = 1.0;
    pad.cueIn = 0;
    pad.cueOut = 0;

    updatePadDOM(index);
    savePadToStorage(index);
  }

  // ===== RENAME PAD =====
  function renamePad(index) {
    if (checkLockBlocked('rename')) return;
    const pad = pads[index];
    if (!pad || pad.fileUrl === null) return;

    const currentName = pad.displayName || pad.fileName || '';
    const newName = prompt('Đổi tên hiển thị:', currentName);
    if (newName !== null && newName.trim() !== '') {
      pad.displayName = newName.trim();
      updatePadDOM(index);
      savePadToStorage(index);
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
    savePadToStorage(index);
  }

  // ===== TOGGLE PAD MODE =====
  function togglePadMode(index) {
    const pad = pads[index];
    if (!pad) return;
    pad.mode = pad.mode === 'main' ? 'sfx' : 'main';
    updatePadDOM(index);
    savePadToStorage(index);

    if (settingsPadIndex === index) {
      syncPadSettingsModal(index);
    }
  }

  // ===== PAD SETTINGS MODAL =====
  function openPadSettings(index) {
    if (checkLockBlocked('settings')) return;
    const pad = pads[index];
    if (!pad || !padSettingsOverlay) return;

    settingsPadIndex = index;
    syncPadSettingsModal(index);
    padSettingsOverlay.style.display = 'flex';
  }

  function syncPadSettingsModal(index) {
    const pad = pads[index];
    if (!pad) return;
    const hotkey = index < 7 ? HOTKEYS_ROW1[index] : (index < 14 ? HOTKEYS_ROW2[index - 7] : `#${index + 1}`);
    const name = pad.displayName || pad.fileName || 'Ô trống';
    padSettingsTitle.textContent = `Cài đặt Pad [${hotkey}] — ${name}`;

    const gainPct = Math.round((typeof pad.gain === 'number' ? pad.gain : 1.0) * 100);
    padGainSlider.value = gainPct;
    padGainValue.textContent = gainPct + '%';

    padCueIn.value = pad.cueIn || 0;
    padCueOut.value = pad.cueOut || 0;

    btnSettingLoop.textContent = pad.loop ? '🔁 Lặp lại (Loop): BẬT' : '🔁 Lặp lại (Loop): TẮT';
    btnSettingLoop.classList.toggle('active', pad.loop);

    btnSettingMode.textContent = pad.mode === 'main'
      ? '⚡ Chế độ: Nhạc nền (MAIN)'
      : '⚡ Chế độ: Hiệu ứng đè (SFX)';
    btnSettingMode.classList.toggle('active', pad.mode === 'sfx');
  }

  function closePadSettings() {
    if (padSettingsOverlay) {
      padSettingsOverlay.style.display = 'none';
    }
    settingsPadIndex = null;
  }

  if (btnClosePadSettings) {
    btnClosePadSettings.addEventListener('click', closePadSettings);
  }

  if (padSettingsOverlay) {
    padSettingsOverlay.addEventListener('click', (e) => {
      if (e.target === padSettingsOverlay) {
        closePadSettings();
      }
    });
  }

  if (btnSettingLoad) {
    btnSettingLoad.addEventListener('click', () => {
      if (settingsPadIndex === null) return;
      const idx = settingsPadIndex;
      closePadSettings();
      fileInputSingle.dataset.targetPad = idx;
      fileInputSingle.click();
    });
  }

  if (btnSettingRename) {
    btnSettingRename.addEventListener('click', () => {
      if (settingsPadIndex === null) return;
      renamePad(settingsPadIndex);
      syncPadSettingsModal(settingsPadIndex);
    });
  }

  if (padGainSlider) {
    padGainSlider.addEventListener('input', () => {
      if (settingsPadIndex === null) return;
      const pad = pads[settingsPadIndex];
      if (!pad) return;
      const gainVal = clampGain(Number(padGainSlider.value) / 100);
      pad.gain = gainVal;
      padGainValue.textContent = Math.round(gainVal * 100) + '%';
      engine.setTrackGain(settingsPadIndex, gainVal);
      savePadToStorage(settingsPadIndex);
    });
  }

  function applyCuePointsFromInputs() {
    if (settingsPadIndex === null) return;
    const pad = pads[settingsPadIndex];
    if (!pad) return;
    pad.cueIn = Math.max(0, Number(padCueIn.value) || 0);
    pad.cueOut = Math.max(0, Number(padCueOut.value) || 0);
    engine.setTrackCuePoints(settingsPadIndex, pad.cueIn, pad.cueOut);
    savePadToStorage(settingsPadIndex);
  }

  if (padCueIn) padCueIn.addEventListener('change', applyCuePointsFromInputs);
  if (padCueOut) padCueOut.addEventListener('change', applyCuePointsFromInputs);

  if (btnCueInNow) {
    btnCueInNow.addEventListener('click', () => {
      if (settingsPadIndex === null) return;
      const audio = engine.getAudio(settingsPadIndex);
      const pos = audio ? audio.currentTime : pads[settingsPadIndex].currentTime;
      padCueIn.value = Math.round((pos || 0) * 10) / 10;
      applyCuePointsFromInputs();
      showToast(`Đã đặt Cue In: ${padCueIn.value}s`);
    });
  }

  if (btnCueOutNow) {
    btnCueOutNow.addEventListener('click', () => {
      if (settingsPadIndex === null) return;
      const audio = engine.getAudio(settingsPadIndex);
      const pos = audio ? audio.currentTime : pads[settingsPadIndex].currentTime;
      padCueOut.value = Math.round((pos || 0) * 10) / 10;
      applyCuePointsFromInputs();
      showToast(`Đã đặt Cue Out: ${padCueOut.value}s`);
    });
  }

  if (btnSettingLoop) {
    btnSettingLoop.addEventListener('click', () => {
      if (settingsPadIndex === null) return;
      togglePadLoop(settingsPadIndex);
      syncPadSettingsModal(settingsPadIndex);
    });
  }

  if (btnSettingMode) {
    btnSettingMode.addEventListener('click', () => {
      if (settingsPadIndex === null) return;
      togglePadMode(settingsPadIndex);
      syncPadSettingsModal(settingsPadIndex);
    });
  }

  if (btnSettingClear) {
    btnSettingClear.addEventListener('click', () => {
      if (settingsPadIndex === null) return;
      const idx = settingsPadIndex;
      closePadSettings();
      clearPad(idx);
    });
  }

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
  if (btnLockShow) {
    btnLockShow.addEventListener('click', () => {
      setShowLocked(!showLocked);
      showToast(showLocked ? 'Đã bật Khóa Show!' : 'Đã mở Khóa Show!', showLocked ? 'warn' : 'info');
    });
  }

  btnAutoNext.addEventListener('click', () => {
    autoNext = !autoNext;
    btnAutoNext.textContent = autoNext ? 'AUTO-NEXT: BẬT' : 'AUTO-NEXT: TẮT';
    btnAutoNext.classList.toggle('active', autoNext);
    saveShowSettings();
  });

  btnAddPad.addEventListener('click', () => {
    addEmptyPad();
  });

  btnBulkLoad.addEventListener('click', () => {
    fileInputBulk.click();
  });

  // ===== PRESET MENU (EXPORT / IMPORT .JSON) =====
  if (btnPresetMenu && presetMenuEl) {
    btnPresetMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = presetMenuEl.style.display === 'block';
      presetMenuEl.style.display = isOpen ? 'none' : 'block';
    });

    document.addEventListener('click', (e) => {
      if (!presetMenuEl.contains(e.target) && e.target !== btnPresetMenu) {
        presetMenuEl.style.display = 'none';
      }
    });
  }

  if (btnExportPreset) {
    btnExportPreset.addEventListener('click', () => {
      presetMenuEl.style.display = 'none';
      exportPreset();
    });
  }

  if (btnImportPreset) {
    btnImportPreset.addEventListener('click', () => {
      presetMenuEl.style.display = 'none';
      if (checkLockBlocked('import-preset')) return;
      fileInputPreset.click();
    });
  }

  if (fileInputPreset) {
    fileInputPreset.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      importPreset(file);
      fileInputPreset.value = '';
    });
  }

  async function exportPreset() {
    try {
      const exportedPads = [];
      for (const pad of pads) {
        if (pad.fileUrl !== null && pad.fileBlob) {
          const audioData = await LDNlayStorage.blobToDataUrl(pad.fileBlob);
          exportedPads.push({
            index: pad.index,
            originalFileName: pad.originalFileName || (pad.fileName + '.mp3'),
            fileName: pad.fileName,
            displayName: pad.displayName,
            mode: pad.mode,
            loop: pad.loop,
            gain: pad.gain,
            cueIn: pad.cueIn,
            cueOut: pad.cueOut,
            audioData: audioData
          });
        }
      }

      const preset = {
        app: 'LDNlay',
        version: 2,
        exportedAt: new Date().toISOString(),
        settings: {
          padCount: pads.length,
          autoNext: autoNext,
          globalLoop: globalLoop,
          masterVolume: Number(masterVolumeEl.value)
        },
        pads: exportedPads
      };

      const jsonStr = JSON.stringify(preset, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateTag = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `LDNlay-KichBan-${dateTag}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(`Đã xuất kịch bản (${exportedPads.length} bài)!`);
    } catch (err) {
      console.error('Export preset error:', err);
      showToast('Lỗi khi xuất kịch bản!', 'warn');
    }
  }

  async function importPreset(file) {
    try {
      const text = await file.text();
      const preset = JSON.parse(text);
      if (!preset || preset.app !== 'LDNlay' || !Array.isArray(preset.pads)) {
        showToast('File kịch bản .json không hợp lệ!', 'warn');
        return;
      }

      // Stop all current playback and clean up
      engine.panicFadeOut();
      for (let i = 0; i < pads.length; i++) {
        engine.cleanupTrack(i);
      }
      await storage.clearAllPads();

      const settings = preset.settings || {};
      const targetPadCount = Math.max(DEFAULT_PAD_COUNT, settings.padCount || DEFAULT_PAD_COUNT);
      pads = [];
      for (let i = 0; i < targetPadCount; i++) {
        pads.push(createPadState(i));
      }

      autoNext = Boolean(settings.autoNext);
      btnAutoNext.textContent = autoNext ? 'AUTO-NEXT: BẬT' : 'AUTO-NEXT: TẮT';
      btnAutoNext.classList.toggle('active', autoNext);

      globalLoop = Boolean(settings.globalLoop);
      btnGlobalLoop.classList.toggle('active', globalLoop);

      if (typeof settings.masterVolume === 'number') {
        masterVolumeEl.value = settings.masterVolume;
        engine.setMasterVolume(settings.masterVolume / 100);
      }

      renderPadGrid();

      let loadedCount = 0;
      for (const item of preset.pads) {
        while (item.index >= pads.length) {
          pads.push(createPadState(pads.length));
        }
        if (item.audioData) {
          const blob = LDNlayStorage.dataUrlToBlob(item.audioData);
          const fileName = item.originalFileName || (item.fileName ? item.fileName + '.mp3' : `track-${item.index}.mp3`);
          const restoredFile = new File([blob], fileName, { type: blob.type || 'audio/mpeg' });
          loadFileToPad(item.index, restoredFile, {
            displayName: item.displayName,
            mode: item.mode || 'main',
            loop: Boolean(item.loop),
            gain: typeof item.gain === 'number' ? item.gain : 1.0,
            cueIn: typeof item.cueIn === 'number' ? item.cueIn : 0,
            cueOut: typeof item.cueOut === 'number' ? item.cueOut : 0
          });
          loadedCount++;
        }
      }

      renderPadGrid();
      updateAllPadDOMs();
      saveShowSettings();
      showToast(`Đã nhập kịch bản mới (${loadedCount} bài)!`);
    } catch (err) {
      console.error('Import preset error:', err);
      showToast('Không thể đọc file kịch bản .json!', 'warn');
    }
  }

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
    saveShowSettings();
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
    saveShowSettings();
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

          // Enforce Cue Out boundary if configured
          const cueIn = pad.cueIn || 0;
          const cueOut = pad.cueOut || 0;
          if (cueOut > cueIn && pad.duration > 0 && pad.currentTime >= cueOut) {
            const useLoop = pad.loop || (pad.mode === 'main' && globalLoop);
            if (useLoop) {
              audio.currentTime = cueIn;
              pad.currentTime = cueIn;
            } else {
              engine.stopTrack(i);
              handleTrackEnded(i);
              return;
            }
          }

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

        const cueIn = pad.cueIn || 0;
        const cueOut = pad.cueOut || 0;
        const effDur = getEffectiveDuration(pad.duration, cueIn, cueOut);
        const endPoint = (cueOut > cueIn && cueOut <= pad.duration) ? cueOut : pad.duration;
        const remaining = Math.max(0, endPoint - pad.currentTime);
        countdownClockEl.textContent = formatTime(remaining);
        totalDurationEl.textContent = formatTime(effDur);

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

        const cueIn = pad.cueIn || 0;
        const cueOut = pad.cueOut || 0;
        const endPoint = (cueOut > cueIn && cueOut <= pad.duration) ? cueOut : pad.duration;
        const remaining = Math.max(0, endPoint - pad.currentTime);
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
    const isTauri = Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);
    const isHttp = window.location.protocol === 'https:' ||
      (window.location.protocol === 'http:' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'));

    if (!isTauri && isHttp && 'serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch((err) => {
          console.warn('Service Worker registration failed:', err);
        });
      });
    }
  }

  // ===== RESTORE FROM INDEXEDDB =====
  async function restoreFromStorage() {
    try {
      const [savedPadCount, savedAutoNext, savedGlobalLoop, savedVolume, savedPads] = await Promise.all([
        storage.loadSetting('padCount'),
        storage.loadSetting('autoNext'),
        storage.loadSetting('globalLoop'),
        storage.loadSetting('masterVolume'),
        storage.loadAllPads()
      ]);

      const targetCount = Math.max(DEFAULT_PAD_COUNT, savedPadCount || DEFAULT_PAD_COUNT);
      if (targetCount > pads.length) {
        while (pads.length < targetCount) {
          pads.push(createPadState(pads.length));
        }
        renderPadGrid();
      }

      if (typeof savedAutoNext === 'boolean') {
        autoNext = savedAutoNext;
        btnAutoNext.textContent = autoNext ? 'AUTO-NEXT: BẬT' : 'AUTO-NEXT: TẮT';
        btnAutoNext.classList.toggle('active', autoNext);
      }

      if (typeof savedGlobalLoop === 'boolean') {
        globalLoop = savedGlobalLoop;
        btnGlobalLoop.classList.toggle('active', globalLoop);
      }

      if (typeof savedVolume === 'number') {
        masterVolumeEl.value = savedVolume;
        engine.setMasterVolume(savedVolume / 100);
      }

      if (savedPads && savedPads.length > 0) {
        for (const rec of savedPads) {
          while (rec.index >= pads.length) {
            pads.push(createPadState(pads.length));
          }
          if (rec.fileBlob) {
            const fileName = rec.originalFileName || (rec.fileName ? rec.fileName + '.mp3' : `track-${rec.index}.mp3`);
            const file = new File([rec.fileBlob], fileName, { type: rec.fileBlob.type || 'audio/mpeg' });
            loadFileToPad(rec.index, file, {
              displayName: rec.displayName,
              mode: rec.mode || 'main',
              loop: Boolean(rec.loop),
              gain: typeof rec.gain === 'number' ? rec.gain : 1.0,
              cueIn: typeof rec.cueIn === 'number' ? rec.cueIn : 0,
              cueOut: typeof rec.cueOut === 'number' ? rec.cueOut : 0,
              skipSave: true
            });
          }
        }
        renderPadGrid();
        updateAllPadDOMs();
      }
    } catch (err) {
      console.warn('Restore from IndexedDB failed:', err);
    }
  }

  // ===== STARTUP =====
  initPads();
  restoreFromStorage();
  registerServiceWorker();
  requestAnimationFrame(animationLoop);

})();

