/**
 * LDNlay Audio Engine
 * Web Audio API routing: HTMLAudioElement -> MediaElementSourceNode -> TrackGainNode
 *   -> MasterGainNode -> ChannelSplitter(2) -> [AnalyserL, AnalyserR] + destination
 *
 * Features:
 *  - Lazy AudioContext init (48kHz) on first user gesture
 *  - 1.5s linear crossfade between MAIN tracks
 *  - SFX overlay (plays on top of MAIN without crossfade)
 *  - Strict memory cleanup: revokeObjectURL, disconnect nodes
 *  - Stereo L/R analysers with fftSize=64
 */

// Allowed audio extensions (lowercase, with dot)
const ALLOWED_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.flac', '.ogg', '.m4a'];

/**
 * Validate whether a filename has an allowed audio extension.
 * @param {string} filename
 * @returns {boolean}
 */
function isValidAudioFile(filename) {
  if (!filename || typeof filename !== 'string') return false;
  const lower = filename.toLowerCase();
  return ALLOWED_AUDIO_EXTENSIONS.some(ext => lower.endsWith(ext));
}

/**
 * Format seconds into MM:SS string.
 * @param {number} totalSeconds
 * @returns {string}
 */
function formatTime(totalSeconds) {
  if (!isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return mins + ':' + (secs < 10 ? '0' : '') + secs;
}

/**
 * Clamp per-pad gain to [0.0, 1.5] (0% to 150%).
 * @param {number} val
 * @returns {number}
 */
function clampGain(val) {
  if (typeof val !== 'number' || !isFinite(val)) return 1.0;
  return Math.max(0, Math.min(1.5, val));
}

/**
 * Compute effective playback duration taking Cue In and Cue Out into account.
 * cueOut <= 0 or cueOut <= cueIn means play until end of track.
 * @param {number} duration
 * @param {number} cueIn
 * @param {number} cueOut
 * @returns {number}
 */
function getEffectiveDuration(duration, cueIn, cueOut) {
  const safeDur = (typeof duration === 'number' && isFinite(duration) && duration > 0) ? duration : 0;
  if (safeDur === 0) return 0;
  const start = (typeof cueIn === 'number' && isFinite(cueIn) && cueIn > 0)
    ? Math.min(cueIn, safeDur)
    : 0;
  const end = (typeof cueOut === 'number' && isFinite(cueOut) && cueOut > start && cueOut <= safeDur)
    ? cueOut
    : safeDur;
  return Math.max(0, end - start);
}

/**
 * Check whether an editing action is blocked when LOCK MODE is active.
 * @param {boolean} isLocked
 * @param {string} action
 * @returns {boolean}
 */
function isActionBlockedByLock(isLocked, action) {
  if (!isLocked) return false;
  const blockedActions = new Set([
    'drop',
    'settings',
    'clear',
    'rename',
    'add-pad',
    'load-file',
    'import-preset'
  ]);
  return blockedActions.has(action);
}

/**
 * Resolve pad border state based on priority order.
 * Returns one of: 'warning' | 'playing' | 'next' | 'loaded' | 'empty'
 *
 * @param {object} pad - { status, mode, loop, duration, currentTime, fileUrl, cueIn?, cueOut? }
 * @param {boolean} autoNext - global auto-next toggle
 * @param {boolean} hasActiveMainTrack - is any main track currently playing?
 * @param {boolean} isNextPad - is this the computed next pad?
 * @returns {string}
 */
function resolveBorderState(pad, autoNext, hasActiveMainTrack, isNextPad) {
  const cueIn = pad.cueIn || 0;
  const cueOut = pad.cueOut || 0;
  const effDuration = getEffectiveDuration(pad.duration, cueIn, cueOut);
  const endPoint = (cueOut > cueIn && cueOut <= pad.duration) ? cueOut : pad.duration;
  const remaining = Math.max(0, endPoint - pad.currentTime);

  // Priority 1: Ending soon warning
  if (
    pad.status === 'PLAYING' &&
    pad.mode === 'main' &&
    pad.loop === false &&
    effDuration > 15 &&
    remaining <= 10
  ) {
    return 'warning';
  }

  // Priority 2: Playing normal
  if (pad.status === 'PLAYING') {
    return 'playing';
  }

  // Priority 3: Next in queue
  if (autoNext && hasActiveMainTrack && isNextPad) {
    return 'next';
  }

  // Priority 4: Loaded / Ready
  if (pad.fileUrl !== null) {
    return 'loaded';
  }

  // Priority 5: Empty slot
  return 'empty';
}

/**
 * Find the next MAIN pad index for auto-next, skipping empty and SFX pads.
 * Wraps around. Returns -1 if none found.
 *
 * @param {Array} pads - array of pad objects
 * @param {number} currentIndex - index of the currently playing MAIN pad
 * @returns {number}
 */
function findNextMainPad(pads, currentIndex) {
  if (!pads || pads.length === 0) return -1;
  const len = pads.length;
  for (let i = 1; i <= len; i++) {
    const idx = (currentIndex + i) % len;
    const p = pads[idx];
    if (p && p.fileUrl !== null && p.mode === 'main') {
      return idx;
    }
  }
  return -1;
}


/**
 * LDNlayAudioEngine class
 */
class LDNlayAudioEngine {
  constructor() {
    /** @type {AudioContext|null} */
    this.ctx = null;
    /** @type {GainNode|null} */
    this.masterGain = null;
    /** @type {ChannelSplitterNode|null} */
    this.splitter = null;
    /** @type {AnalyserNode|null} */
    this.analyserL = null;
    /** @type {AnalyserNode|null} */
    this.analyserR = null;

    /** @type {Map<number, TrackInfo>} padIndex -> TrackInfo */
    this.tracks = new Map();

    /** @type {number|null} index of currently playing MAIN pad */
    this.activeMainIndex = null;

    /** @type {number|null} fade interval id for crossfade */
    this._fadeInterval = null;

    // Crossfade duration in ms
    this.CROSSFADE_MS = 1500;
    this.FADE_STEP_MS = 20;
  }

  /**
   * Lazily initialize the AudioContext on first user gesture.
   * Must be called from a click/keydown handler.
   */
  ensureContext() {
    if (this.ctx) {
      // Resume if suspended (browser autoplay policy)
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      return;
    }

    this.ctx = new (window.AudioContext || window.webkitAudioContext)({
      sampleRate: 48000
    });

    // Master gain
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 1.0;

    // Channel splitter for stereo analysis
    this.splitter = this.ctx.createChannelSplitter(2);

    // L analyser
    this.analyserL = this.ctx.createAnalyser();
    this.analyserL.fftSize = 64;
    this.analyserL.smoothingTimeConstant = 0.6;

    // R analyser
    this.analyserR = this.ctx.createAnalyser();
    this.analyserR.fftSize = 64;
    this.analyserR.smoothingTimeConstant = 0.6;

    // Connect: masterGain -> destination
    this.masterGain.connect(this.ctx.destination);

    // Connect: masterGain -> splitter -> analysers
    this.masterGain.connect(this.splitter);
    this.splitter.connect(this.analyserL, 0); // Left channel
    this.splitter.connect(this.analyserR, 1); // Right channel
  }

  /**
   * Set master volume (0.0 to 1.0).
   * @param {number} val
   */
  setMasterVolume(val) {
    if (this.masterGain) {
      this.masterGain.gain.value = Math.max(0, Math.min(1, val));
    }
  }

  /**
   * Load an audio file into a pad track slot.
   * Returns the created HTMLAudioElement.
   *
   * @param {number} padIndex
   * @param {File} file
   * @returns {HTMLAudioElement}
   */
  loadTrack(padIndex, file) {
    this.ensureContext();

    // Clean up existing track if any
    if (this.tracks.has(padIndex)) {
      this.cleanupTrack(padIndex);
    }

    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'auto';
    audio.src = url;

    // Create Web Audio nodes
    const source = this.ctx.createMediaElementSource(audio);
    const gainNode = this.ctx.createGain();
    gainNode.gain.value = 1.0;

    // Connect: source -> gainNode -> masterGain
    source.connect(gainNode);
    gainNode.connect(this.masterGain);

    const trackInfo = {
      audio: audio,
      url: url,
      source: source,
      gainNode: gainNode,
      gain: 1.0,
      cueIn: 0,
      cueOut: 0,
      fileName: file.name
    };

    this.tracks.set(padIndex, trackInfo);
    return audio;
  }

  /**
   * Set per-pad gain (0.0 to 1.5).
   * @param {number} padIndex
   * @param {number} gainVal
   */
  setTrackGain(padIndex, gainVal) {
    const clamped = clampGain(gainVal);
    const track = this.tracks.get(padIndex);
    if (track) {
      track.gain = clamped;
      track.gainNode.gain.value = clamped;
    }
  }

  /**
   * Set per-pad Cue In / Cue Out points (in seconds).
   * @param {number} padIndex
   * @param {number} cueIn
   * @param {number} cueOut
   */
  setTrackCuePoints(padIndex, cueIn, cueOut) {
    const track = this.tracks.get(padIndex);
    if (track) {
      track.cueIn = Math.max(0, Number(cueIn) || 0);
      track.cueOut = Math.max(0, Number(cueOut) || 0);
    }
  }

  /**
   * Play a pad's track.
   * @param {number} padIndex
   * @param {string} mode - 'main' or 'sfx'
   * @param {boolean} loop
   * @param {Function} [onEnded] - callback when track ends
   */
  playTrack(padIndex, mode, loop, onEnded) {
    this.ensureContext();
    const track = this.tracks.get(padIndex);
    if (!track) return;

    const startTime = (track.cueIn > 0 && (!track.audio.duration || track.cueIn < track.audio.duration))
      ? track.cueIn
      : 0;
    const targetGain = typeof track.gain === 'number' ? track.gain : 1.0;

    if (mode === 'main') {
      // If the same MAIN pad is already playing, retrigger from cueIn
      if (this.activeMainIndex === padIndex) {
        track.audio.currentTime = startTime;
        track.gainNode.gain.value = targetGain;
        return;
      }

      // If another MAIN pad is playing, crossfade out
      if (this.activeMainIndex !== null && this.tracks.has(this.activeMainIndex)) {
        this._crossfadeOut(this.activeMainIndex);
      }

      // Start new MAIN track
      this.activeMainIndex = padIndex;
      track.gainNode.gain.value = targetGain;
    }
    // SFX mode: just play overlaid, no crossfade

    track.gainNode.gain.value = targetGain;
    track.audio.loop = loop;
    track.audio.currentTime = startTime;

    // Set ended handler
    track.audio.onended = () => {
      if (mode === 'main' && this.activeMainIndex === padIndex) {
        this.activeMainIndex = null;
      }
      if (onEnded) onEnded(padIndex);
    };

    track.audio.play().catch(() => {
      // Autoplay blocked — user must interact first
    });
  }

  /**
   * Pause the track on a pad.
   * @param {number} padIndex
   */
  pauseTrack(padIndex) {
    const track = this.tracks.get(padIndex);
    if (track) {
      track.audio.pause();
    }
  }

  /**
   * Resume playback on a pad.
   * @param {number} padIndex
   */
  resumeTrack(padIndex) {
    this.ensureContext();
    const track = this.tracks.get(padIndex);
    if (track) {
      track.audio.play().catch(() => { });
    }
  }

  /**
   * Stop the track on a pad (pause + reset to 0).
   * @param {number} padIndex
   */
  stopTrack(padIndex) {
    const track = this.tracks.get(padIndex);
    if (track) {
      track.audio.pause();
      track.audio.currentTime = track.cueIn || 0;
      track.gainNode.gain.value = typeof track.gain === 'number' ? track.gain : 1.0;
      if (this.activeMainIndex === padIndex) {
        this.activeMainIndex = null;
      }
    }
  }

  /**
   * Seek active main track to a position (0 to duration).
   * @param {number} time
   */
  seekActiveMain(time) {
    if (this.activeMainIndex !== null) {
      const track = this.tracks.get(this.activeMainIndex);
      if (track) {
        track.audio.currentTime = Math.max(0, Math.min(time, track.audio.duration || 0));
      }
    }
  }

  /**
   * Get the audio element for a pad.
   * @param {number} padIndex
   * @returns {HTMLAudioElement|null}
   */
  getAudio(padIndex) {
    const track = this.tracks.get(padIndex);
    return track ? track.audio : null;
  }

  /**
   * Cleanup a track: pause, revoke URL, disconnect nodes.
   * @param {number} padIndex
   */
  cleanupTrack(padIndex) {
    const track = this.tracks.get(padIndex);
    if (!track) return;

    track.audio.pause();
    track.audio.onended = null;
    track.audio.src = '';

    // Revoke object URL to free memory
    if (track.url) {
      URL.revokeObjectURL(track.url);
    }

    // Disconnect Web Audio nodes
    try {
      track.source.disconnect();
    } catch (e) { /* already disconnected */ }
    try {
      track.gainNode.disconnect();
    } catch (e) { /* already disconnected */ }

    if (this.activeMainIndex === padIndex) {
      this.activeMainIndex = null;
    }

    this.tracks.delete(padIndex);
  }

  /**
   * Crossfade out a track over 1.5 seconds, then pause and reset.
   * @param {number} padIndex
   * @private
   */
  _crossfadeOut(padIndex) {
    const track = this.tracks.get(padIndex);
    if (!track) return;

    const steps = this.CROSSFADE_MS / this.FADE_STEP_MS;
    const decrement = track.gainNode.gain.value / steps;
    let currentStep = 0;

    // Clear any existing fade
    if (track._fadeInterval) {
      clearInterval(track._fadeInterval);
    }

    track._fadeInterval = setInterval(() => {
      currentStep++;
      const newVal = Math.max(0, track.gainNode.gain.value - decrement);
      track.gainNode.gain.value = newVal;

      if (currentStep >= steps || newVal <= 0) {
        clearInterval(track._fadeInterval);
        track._fadeInterval = null;
        track.audio.pause();
        track.audio.currentTime = track.cueIn || 0;
        track.gainNode.gain.value = typeof track.gain === 'number' ? track.gain : 1.0;
      }
    }, this.FADE_STEP_MS);
  }

  /**
   * Panic fade-out: fade ALL playing tracks over 1.5s.
   * @param {Function} [onComplete] - called when all fades finish
   */
  panicFadeOut(onComplete) {
    const playingIndices = [];
    for (const [idx, track] of this.tracks) {
      if (!track.audio.paused) {
        playingIndices.push(idx);
      }
    }

    if (playingIndices.length === 0) {
      if (onComplete) onComplete();
      return;
    }

    let completed = 0;
    const total = playingIndices.length;
    const steps = this.CROSSFADE_MS / this.FADE_STEP_MS;

    for (const idx of playingIndices) {
      const track = this.tracks.get(idx);
      if (!track) { completed++; continue; }

      const decrement = track.gainNode.gain.value / steps;
      let currentStep = 0;

      if (track._fadeInterval) {
        clearInterval(track._fadeInterval);
      }

      track._fadeInterval = setInterval(() => {
        currentStep++;
        const newVal = Math.max(0, track.gainNode.gain.value - decrement);
        track.gainNode.gain.value = newVal;

        if (currentStep >= steps || newVal <= 0) {
          clearInterval(track._fadeInterval);
          track._fadeInterval = null;
          track.audio.pause();
          track.audio.currentTime = track.cueIn || 0;
          track.gainNode.gain.value = typeof track.gain === 'number' ? track.gain : 1.0;
          completed++;
          if (completed >= total && onComplete) {
            onComplete();
          }
        }
      }, this.FADE_STEP_MS);
    }

    this.activeMainIndex = null;
  }

  /**
   * Get frequency data from L or R analyser.
   * @param {'L'|'R'} channel
   * @returns {Uint8Array|null}
   */
  getFrequencyData(channel) {
    const analyser = channel === 'L' ? this.analyserL : this.analyserR;
    if (!analyser) return null;
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);
    return data;
  }
}

// Export for Node.js tests (pure functions only)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    isValidAudioFile,
    formatTime,
    resolveBorderState,
    findNextMainPad,
    clampGain,
    getEffectiveDuration,
    isActionBlockedByLock,
    ALLOWED_AUDIO_EXTENSIONS
  };
}

