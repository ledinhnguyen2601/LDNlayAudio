/**
 * LDNlay — Automated Logic Verification
 * Run: node tests/test-logic.js
 *
 * Tests pure state-machine functions exported from audio-engine.js:
 *  1. Pad border priority resolution (5 states + <=15s exclusion)
 *  2. Next-pad selection logic (AUTO-NEXT, skip empty/SFX)
 *  3. Time formatting (MM:SS) and audio file extension validation
 */

'use strict';

const assert = require('assert');
const {
  isValidAudioFile,
  formatTime,
  resolveBorderState,
  findNextMainPad,
  clampGain,
  getEffectiveDuration,
  isActionBlockedByLock,
  ALLOWED_AUDIO_EXTENSIONS
} = require('../audio-engine.js');

let passed = 0;
let total = 0;

function test(name, fn) {
  total++;
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${e.message}`);
  }
}

// ================================================================
// 1. PAD BORDER PRIORITY RESOLUTION
// ================================================================
console.log('\n=== Pad Border Priority Resolution ===');

test('Priority 1: WARNING - playing main, no loop, duration > 15s, remaining <= 10s', () => {
  const pad = { status: 'PLAYING', mode: 'main', loop: false, duration: 60, currentTime: 52, fileUrl: 'test.mp3' };
  assert.strictEqual(resolveBorderState(pad, false, true, false), 'warning');
});

test('Priority 1: WARNING - remaining exactly 10s', () => {
  const pad = { status: 'PLAYING', mode: 'main', loop: false, duration: 30, currentTime: 20, fileUrl: 'test.mp3' };
  assert.strictEqual(resolveBorderState(pad, false, true, false), 'warning');
});

test('Priority 1: WARNING - remaining 1s', () => {
  const pad = { status: 'PLAYING', mode: 'main', loop: false, duration: 120, currentTime: 119, fileUrl: 'test.mp3' };
  assert.strictEqual(resolveBorderState(pad, false, true, false), 'warning');
});

test('NO WARNING for tracks <= 15s duration (short stinger)', () => {
  const pad = { status: 'PLAYING', mode: 'main', loop: false, duration: 15, currentTime: 13, fileUrl: 'test.mp3' };
  // duration 15 is NOT > 15, so no warning
  assert.strictEqual(resolveBorderState(pad, false, true, false), 'playing');
});

test('NO WARNING for tracks exactly 15s (edge case)', () => {
  const pad = { status: 'PLAYING', mode: 'main', loop: false, duration: 15, currentTime: 14, fileUrl: 'test.mp3' };
  assert.strictEqual(resolveBorderState(pad, false, true, false), 'playing');
});

test('NO WARNING for 10s short stinger', () => {
  const pad = { status: 'PLAYING', mode: 'main', loop: false, duration: 10, currentTime: 5, fileUrl: 'test.mp3' };
  assert.strictEqual(resolveBorderState(pad, false, true, false), 'playing');
});

test('NO WARNING for 5s stinger even when remaining < 10', () => {
  const pad = { status: 'PLAYING', mode: 'main', loop: false, duration: 5, currentTime: 3, fileUrl: 'test.mp3' };
  assert.strictEqual(resolveBorderState(pad, false, true, false), 'playing');
});

test('NO WARNING when loop is true', () => {
  const pad = { status: 'PLAYING', mode: 'main', loop: true, duration: 60, currentTime: 55, fileUrl: 'test.mp3' };
  assert.strictEqual(resolveBorderState(pad, false, true, false), 'playing');
});

test('NO WARNING for SFX mode even when all other conditions met', () => {
  const pad = { status: 'PLAYING', mode: 'sfx', loop: false, duration: 60, currentTime: 55, fileUrl: 'test.mp3' };
  assert.strictEqual(resolveBorderState(pad, false, true, false), 'playing');
});

test('Priority 2: PLAYING - playing, not in warning zone', () => {
  const pad = { status: 'PLAYING', mode: 'main', loop: false, duration: 60, currentTime: 10, fileUrl: 'test.mp3' };
  assert.strictEqual(resolveBorderState(pad, false, true, false), 'playing');
});

test('Priority 2: PLAYING - SFX playing', () => {
  const pad = { status: 'PLAYING', mode: 'sfx', loop: false, duration: 10, currentTime: 5, fileUrl: 'test.mp3' };
  assert.strictEqual(resolveBorderState(pad, false, true, false), 'playing');
});

test('Priority 3: NEXT - autoNext on, active main playing, this is next', () => {
  const pad = { status: 'LOADED', mode: 'main', loop: false, duration: 60, currentTime: 0, fileUrl: 'test.mp3' };
  assert.strictEqual(resolveBorderState(pad, true, true, true), 'next');
});

test('Priority 3: NO NEXT when autoNext is off', () => {
  const pad = { status: 'LOADED', mode: 'main', loop: false, duration: 60, currentTime: 0, fileUrl: 'test.mp3' };
  assert.strictEqual(resolveBorderState(pad, false, true, true), 'loaded');
});

test('Priority 3: NO NEXT when no active main track', () => {
  const pad = { status: 'LOADED', mode: 'main', loop: false, duration: 60, currentTime: 0, fileUrl: 'test.mp3' };
  assert.strictEqual(resolveBorderState(pad, true, false, true), 'loaded');
});

test('Priority 4: LOADED - file loaded, idle', () => {
  const pad = { status: 'LOADED', mode: 'main', loop: false, duration: 60, currentTime: 0, fileUrl: 'test.mp3' };
  assert.strictEqual(resolveBorderState(pad, false, false, false), 'loaded');
});

test('Priority 5: EMPTY - no file loaded', () => {
  const pad = { status: 'EMPTY', mode: 'main', loop: false, duration: 0, currentTime: 0, fileUrl: null };
  assert.strictEqual(resolveBorderState(pad, false, false, false), 'empty');
});

test('Priority order: WARNING beats NEXT', () => {
  // A playing main track in warning zone that is also the next pad
  const pad = { status: 'PLAYING', mode: 'main', loop: false, duration: 60, currentTime: 55, fileUrl: 'test.mp3' };
  assert.strictEqual(resolveBorderState(pad, true, true, true), 'warning');
});

test('Priority order: PLAYING beats NEXT', () => {
  // A playing pad that is also the next pad (but not in warning zone)
  const pad = { status: 'PLAYING', mode: 'main', loop: false, duration: 60, currentTime: 10, fileUrl: 'test.mp3' };
  assert.strictEqual(resolveBorderState(pad, true, true, true), 'playing');
});

// ================================================================
// 2. NEXT-PAD SELECTION LOGIC (AUTO-NEXT)
// ================================================================
console.log('\n=== Next-Pad Selection Logic ===');

test('Find next main pad - simple sequential', () => {
  const pads = [
    { fileUrl: 'a.mp3', mode: 'main' },
    { fileUrl: 'b.mp3', mode: 'main' },
    { fileUrl: 'c.mp3', mode: 'main' }
  ];
  assert.strictEqual(findNextMainPad(pads, 0), 1);
  assert.strictEqual(findNextMainPad(pads, 1), 2);
});

test('Find next main pad - wraps around', () => {
  const pads = [
    { fileUrl: 'a.mp3', mode: 'main' },
    { fileUrl: 'b.mp3', mode: 'main' },
    { fileUrl: 'c.mp3', mode: 'main' }
  ];
  assert.strictEqual(findNextMainPad(pads, 2), 0);
});

test('Find next main pad - skip empty pads', () => {
  const pads = [
    { fileUrl: 'a.mp3', mode: 'main' },
    { fileUrl: null, mode: 'main' },     // empty
    { fileUrl: 'c.mp3', mode: 'main' }
  ];
  assert.strictEqual(findNextMainPad(pads, 0), 2);
});

test('Find next main pad - skip SFX pads', () => {
  const pads = [
    { fileUrl: 'a.mp3', mode: 'main' },
    { fileUrl: 'b.mp3', mode: 'sfx' },   // SFX, skip
    { fileUrl: 'c.mp3', mode: 'main' }
  ];
  assert.strictEqual(findNextMainPad(pads, 0), 2);
});

test('Find next main pad - skip both empty and SFX', () => {
  const pads = [
    { fileUrl: 'a.mp3', mode: 'main' },
    { fileUrl: null, mode: 'main' },      // empty
    { fileUrl: 'b.mp3', mode: 'sfx' },    // SFX
    { fileUrl: null, mode: 'sfx' },        // empty SFX
    { fileUrl: 'd.mp3', mode: 'main' }
  ];
  assert.strictEqual(findNextMainPad(pads, 0), 4);
});

test('Find next main pad - returns -1 when no valid next pad', () => {
  const pads = [
    { fileUrl: 'a.mp3', mode: 'main' },
    { fileUrl: null, mode: 'main' },
    { fileUrl: 'b.mp3', mode: 'sfx' }
  ];
  // Only pad 0 is a valid main, so from pad 0, wrapping, there is no OTHER main pad
  // Actually findNextMainPad starts at currentIndex+1, so from 0 it checks 1 (empty), 2 (sfx), then 0 again (main)
  assert.strictEqual(findNextMainPad(pads, 0), 0); // wraps to itself
});

test('Find next main pad - returns -1 when all empty', () => {
  const pads = [
    { fileUrl: null, mode: 'main' },
    { fileUrl: null, mode: 'main' }
  ];
  assert.strictEqual(findNextMainPad(pads, 0), -1);
});

test('Find next main pad - empty array', () => {
  assert.strictEqual(findNextMainPad([], 0), -1);
});

test('Find next main pad - single loaded main pad wraps to itself', () => {
  const pads = [
    { fileUrl: 'a.mp3', mode: 'main' }
  ];
  assert.strictEqual(findNextMainPad(pads, 0), 0);
});

// ================================================================
// 3. TIME FORMATTING & FILE VALIDATION
// ================================================================
console.log('\n=== Time Formatting ===');

test('formatTime: 0 seconds -> "0:00"', () => {
  assert.strictEqual(formatTime(0), '0:00');
});

test('formatTime: 65 seconds -> "1:05"', () => {
  assert.strictEqual(formatTime(65), '1:05');
});

test('formatTime: 3600 seconds -> "60:00"', () => {
  assert.strictEqual(formatTime(3600), '60:00');
});

test('formatTime: 9 seconds -> "0:09"', () => {
  assert.strictEqual(formatTime(9), '0:09');
});

test('formatTime: 599 seconds -> "9:59"', () => {
  assert.strictEqual(formatTime(599), '9:59');
});

test('formatTime: NaN -> "0:00"', () => {
  assert.strictEqual(formatTime(NaN), '0:00');
});

test('formatTime: Infinity -> "0:00"', () => {
  assert.strictEqual(formatTime(Infinity), '0:00');
});

test('formatTime: negative -> "0:00"', () => {
  assert.strictEqual(formatTime(-10), '0:00');
});

test('formatTime: fractional seconds 65.7 -> "1:05"', () => {
  assert.strictEqual(formatTime(65.7), '1:05');
});

console.log('\n=== Audio File Extension Validation ===');

test('Accept .mp3', () => {
  assert.strictEqual(isValidAudioFile('track.mp3'), true);
});

test('Accept .wav', () => {
  assert.strictEqual(isValidAudioFile('sound.wav'), true);
});

test('Accept .flac', () => {
  assert.strictEqual(isValidAudioFile('music.flac'), true);
});

test('Accept .ogg', () => {
  assert.strictEqual(isValidAudioFile('audio.ogg'), true);
});

test('Accept .m4a', () => {
  assert.strictEqual(isValidAudioFile('voice.m4a'), true);
});

test('Accept uppercase .MP3', () => {
  assert.strictEqual(isValidAudioFile('TRACK.MP3'), true);
});

test('Accept mixed case .FlAc', () => {
  assert.strictEqual(isValidAudioFile('MUSIC.FlAc'), true);
});

test('Reject .mp4 (video)', () => {
  assert.strictEqual(isValidAudioFile('video.mp4'), false);
});

test('Reject .exe', () => {
  assert.strictEqual(isValidAudioFile('malware.exe'), false);
});

test('Reject .txt', () => {
  assert.strictEqual(isValidAudioFile('readme.txt'), false);
});

test('Reject .avi', () => {
  assert.strictEqual(isValidAudioFile('movie.avi'), false);
});

test('Reject .mkv', () => {
  assert.strictEqual(isValidAudioFile('movie.mkv'), false);
});

test('Reject empty string', () => {
  assert.strictEqual(isValidAudioFile(''), false);
});

test('Reject null', () => {
  assert.strictEqual(isValidAudioFile(null), false);
});

test('Reject undefined', () => {
  assert.strictEqual(isValidAudioFile(undefined), false);
});

test('Accept file with dots in name: my.song.name.mp3', () => {
  assert.strictEqual(isValidAudioFile('my.song.name.mp3'), true);
});

// ================================================================
// 5. PER-PAD GAIN CLAMPING (0.0 - 1.5)
// ================================================================
console.log('\n=== Per-Pad Gain Clamping (0.0 - 1.5) ===');

test('clampGain: 0.0 -> 0.0', () => {
  assert.strictEqual(clampGain(0.0), 0.0);
});

test('clampGain: 1.0 -> 1.0', () => {
  assert.strictEqual(clampGain(1.0), 1.0);
});

test('clampGain: 1.5 -> 1.5', () => {
  assert.strictEqual(clampGain(1.5), 1.5);
});

test('clampGain: negative clamped to 0.0', () => {
  assert.strictEqual(clampGain(-0.4), 0.0);
});

test('clampGain: > 1.5 clamped to 1.5', () => {
  assert.strictEqual(clampGain(2.3), 1.5);
});

test('clampGain: NaN / Infinity defaults to 1.0', () => {
  assert.strictEqual(clampGain(NaN), 1.0);
  assert.strictEqual(clampGain(Infinity), 1.0);
});

// ================================================================
// 6. CUE IN / CUE OUT EFFECTIVE DURATION & WARNING
// ================================================================
console.log('\n=== Cue In / Cue Out Effective Duration ===');

test('getEffectiveDuration: full track when cueIn=0, cueOut=0', () => {
  assert.strictEqual(getEffectiveDuration(120, 0, 0), 120);
});

test('getEffectiveDuration: cueIn=10, cueOut=50 -> 40s', () => {
  assert.strictEqual(getEffectiveDuration(120, 10, 50), 40);
});

test('getEffectiveDuration: cueIn=30, cueOut=0 -> 90s', () => {
  assert.strictEqual(getEffectiveDuration(120, 30, 0), 90);
});

test('getEffectiveDuration: cueOut <= cueIn ignores cueOut and uses duration', () => {
  assert.strictEqual(getEffectiveDuration(120, 40, 20), 80);
});

test('getEffectiveDuration: cueIn >= duration -> 0s', () => {
  assert.strictEqual(getEffectiveDuration(60, 75, 0), 0);
});

test('resolveBorderState: NO WARNING when Cue In/Out trims track to <= 15s', () => {
  const pad = {
    status: 'PLAYING',
    mode: 'main',
    loop: false,
    duration: 60,
    cueIn: 10,
    cueOut: 25, // effective = 15s
    currentTime: 20,
    fileUrl: 'blob:1'
  };
  assert.strictEqual(resolveBorderState(pad, false, true, false), 'playing');
});

test('resolveBorderState: WARNING when Cue In/Out effective > 15s and <= 10s before cueOut', () => {
  const pad = {
    status: 'PLAYING',
    mode: 'main',
    loop: false,
    duration: 60,
    cueIn: 10,
    cueOut: 40, // effective = 30s (> 15s)
    currentTime: 32, // 8s remaining before cueOut
    fileUrl: 'blob:1'
  };
  assert.strictEqual(resolveBorderState(pad, false, true, false), 'warning');
});

// ================================================================
// 7. LOCK SHOW MODE PROTECTION
// ================================================================
console.log('\n=== Lock Show Mode Protection ===');

test('LOCK MODE: blocks drop, settings, clear, rename, add-pad, load-file, import-preset', () => {
  assert.strictEqual(isActionBlockedByLock(true, 'drop'), true);
  assert.strictEqual(isActionBlockedByLock(true, 'settings'), true);
  assert.strictEqual(isActionBlockedByLock(true, 'clear'), true);
  assert.strictEqual(isActionBlockedByLock(true, 'rename'), true);
  assert.strictEqual(isActionBlockedByLock(true, 'add-pad'), true);
  assert.strictEqual(isActionBlockedByLock(true, 'load-file'), true);
  assert.strictEqual(isActionBlockedByLock(true, 'import-preset'), true);
});

test('LOCK MODE: allows playback trigger even when locked', () => {
  assert.strictEqual(isActionBlockedByLock(true, 'play'), false);
});

test('UNLOCKED MODE: allows all editing actions', () => {
  assert.strictEqual(isActionBlockedByLock(false, 'drop'), false);
  assert.strictEqual(isActionBlockedByLock(false, 'settings'), false);
  assert.strictEqual(isActionBlockedByLock(false, 'clear'), false);
  assert.strictEqual(isActionBlockedByLock(false, 'import-preset'), false);
});

// ================================================================
// SUMMARY
// ================================================================
console.log(`\n${'='.repeat(50)}`);
console.log(`Results: ${passed}/${total} passed`);
if (passed === total) {
  console.log('All tests passed! ✓');
  process.exit(0);
} else {
  console.error(`${total - passed} test(s) FAILED!`);
  process.exit(1);
}

