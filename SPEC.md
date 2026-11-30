# LDNlay — Specification (Single Source of Truth)

##########################################################
PART 1. PRODUCT OVERVIEW
##########################################################
LDNlay is a lightweight, zero-latency live stage/event soundboard & jingle player designed for sound engineers running live shows.
Core requirements:
- Works 100% OFFLINE with zero external dependencies.
- Audio-only strict filter: accepts ONLY pure audio files (`.mp3`, `.wav`, `.flac`, `.ogg`, `.m4a`). Rejects video/MP4 files to prevent codec hangs and RAM spikes.
- Low RAM/CPU footprint: properly revokes Object URLs (`URL.revokeObjectURL`) and disconnects Web Audio nodes when tracks are cleared/replaced so memory never leaks during long events.
- Instant trigger (zero latency) with smooth 1.5s automatic crossfade when switching main tracks, plus an SFX overlay mode for applause/stingers.

##########################################################
PART 2. UI / UX DESIGN (DARK STUDIO UI)
##########################################################
2.1 Viewport & Theme:
- Single-screen layout locked to `100vh` (`overflow: hidden` on body; internal scroll only inside the pad grid if > 21 pads).
- Dark Studio background `#0d131f`, panel surface `#131c2e`, pad base `#162033`, primary text `#f1f5f9`, muted text `#7c8ba1`.
- Font: system sans-serif stack (`'Segoe UI', Roboto, Helvetica, Arial, sans-serif`) with `font-variant-numeric: tabular-nums` on all timers so numbers never jitter.
- Icons: clean inline SVGs or crisp Unicode symbols (`⊞`, `▶`, `❚❚`, `■`, `↻`, `✏️`, `✕`, `🔊`).

2.2 Layout Structure (4 vertical zones):
- Zone 1 - Top Header (`height: ~44px`):
  - Left: Square grid logo icon + brand title `LDNlay` (`LDN` white, `lay` cyan `#00d2ff`).
  - Right:
    - Toggle button `AUTO-NEXT: TẮT` / `AUTO-NEXT: BẬT` (highlights yellow/amber when active).
    - Split action button: `+ THÊM PAD` (adds 1 empty pad) + dropdown arrow `▼` (opens multi-file picker to bulk-load audio files into empty pads).
- Zone 2 - Status & Spectrum Panel (Rounded card `border-radius: 10px`, subtle border):
  - Left: Status badge (`SẴN SÀNG` in cyan `#0ea5e9` when idle; `ĐANG PHÁT` in emerald `#10b981` when playing).
  - Center: Current track title (uppercase, single-line ellipsis, max-width 360px), large countdown clock `00:00` (`42px` bold), and subtitle `THỜI GIAN CÒN LẠI`.
  - Right: Two real-time frequency spectrum `<canvas>` boxes (`160x44px` each) labeled `L-CHANNEL` and `R-CHANNEL`, plus `ĐỘ DÀI` total duration readout (`0:00`).
- Zone 3 - Pad Grid (`flex: 1`):
  - CSS Grid: 7 columns (`repeat(7, 1fr)`), default 14 pads (2 rows x 7 cols), gap `12px`.
  - Each Pad (`border-radius: 10px`, `border-width: 2px`) contains:
    - Top-left hotkey badge (`1`–`7` for row 1, `Q`–`U` for row 2).
    - Top-right quick action bar (visible on hover or when playing): Loop toggle (`↻`), Rename (`✏️`), Clear (`✕`).
    - Center play icon (`▶` or `+` when empty) and track title (uppercase, max 3 lines clamped).
    - Bottom-right mode tag (`SFX ĐÈ` if overlay mode, `LOOP` if looping).
    - Background horizontal progress fill bar (`z-index: 0`) sweeping from `0%` to `100%` left-to-right as the track plays.
- Zone 4 - Bottom Transport Bar (`height: ~56px`):
  - Left: Status label + active track title.
  - Center: `Stop (■)`, `Play/Pause (▶ / ❚❚)`, `Global Loop (↻)`, and interactive `Seek Bar` (`<input type="range">`).
  - Right: Remaining time readout (`0:00`) + `Master Volume` slider (`0.0` to `1.0`).

2.3 Context Menu (Right-click on any Pad):
- Floating dark menu (`#1e293b`) with actions:
  1. `📂 Chọn file âm thanh...` (Load/Replace audio file)
  2. `✏️ Đổi tên hiển thị` (Rename pad label)
  3. `🔁 Bật/Tắt lặp lại (Loop)`
  4. `⚡ Chế độ: Nhạc nền (MAIN) / Hiệu ứng đè (SFX)`
  5. `🗑️ Xóa nhạc khỏi ô`

##########################################################
PART 3. PAD BORDER STATE MACHINE & WARNING LOGIC
##########################################################
Every Pad MUST render exactly ONE border state based on the strict priority order below (highest priority first):

1. PRIORITY 1 - ENDING SOON WARNING (Flashing Red `#ef4444`):
   - Trigger condition (ALL must be true):
     - Pad is currently playing (`status === 'PLAYING'`)
     - `mode === 'main'`
     - `loop === false`
     - Total track duration `> 15` seconds (short stingers `<= 15s` must NOT trigger warning)
     - Remaining time `<= 10` seconds (`duration - currentTime <= 10`)
   - Visual effect:
     - The active Pad border flashes red (`#ef4444`) smoothly (`0.7s` alternate animation).
     - SIMULTANEOUSLY, the entire top **Status & Spectrum Panel** border/glow flashes red (`#ef4444`) in sync so the operator never misses the cue.

2. PRIORITY 2 - PLAYING NORMAL (Solid Green `#10b981`):
   - Trigger condition: Pad is currently playing (`status === 'PLAYING'`) and Priority 1 is false.
   - Visual effect: Solid emerald green border (`#10b981`) with soft green glow and horizontal progress fill inside the pad.

3. PRIORITY 3 - NEXT IN QUEUE (Solid Yellow `#eab308`):
   - Trigger condition: `autoNext === true`, an active `main` track is currently playing, and this Pad is the very next loaded `main` pad in index order (wrapping around if needed, or strictly sequential).
   - Visual effect: Solid yellow border (`#eab308`) with subtle amber glow so the operator sees which track fires next.

4. PRIORITY 4 - LOADED / READY (Solid Blue `#0ea5e9`):
   - Trigger condition: Pad has a valid audio file loaded (`fileUrl !== null`) and is idle/paused.
   - Visual effect: Solid sky-blue border (`#0ea5e9`).

5. PRIORITY 5 - EMPTY SLOT (White `#ffffff`):
   - Trigger condition: Pad has no audio file (`fileUrl === null`).
   - Visual effect: Crisp white dashed/thin border (`rgba(255, 255, 255, 0.55)`).

##########################################################
PART 4. AUDIO ENGINE & INTERACTION LOGIC
##########################################################
4.1 Web Audio API Routing Graph (`audio-engine.js`):
- Initialize `AudioContext` lazily on first user gesture at `48000 Hz`.
- Routing per loaded Pad:
  `HTMLAudioElement` -> `MediaElementAudioSourceNode` -> `TrackGainNode` -> `MasterGainNode` -> `ChannelSplitterNode(2)` -> `[AnalyserNode_L (ch 0), AnalyserNode_R (ch 1)]` + `AudioContext.destination`.
- Use `fftSize = 64` on both analysers for crisp 24-bar stereo spectrum rendering at 60fps.

4.2 Playback & Crossfade Rules:
- Click Empty Pad: Opens single-file audio picker (`accept=".mp3,.wav,.flac,.ogg,.m4a,audio/*"`).
- Drag & Drop: Dropping valid audio files onto any Pad loads them immediately (if multiple files are dropped, fill starting from target Pad sequentially, auto-creating new pads if grid is full). Reject non-audio files cleanly.
- Click Active Playing Pad (Instant Retrigger): Immediately seeks `currentTime = 0` and continues playback without fade-out (essential when an MC misses a cue).
- Click Another `MAIN` Pad while a `MAIN` Pad is playing:
  - Old `MAIN` track smoothly fades its `TrackGainNode` linearly from `1.0` to `0.0` over `1.5 seconds`, then pauses, resets `currentTime = 0`, and disconnects/cleans its fade interval.
  - New `MAIN` track starts playing immediately at full gain (`1.0`).
- Click an `SFX` Pad: Plays immediately overlaid on top of any active `MAIN` track without stopping or fading the `MAIN` track.
- `AUTO-NEXT` behavior: When `autoNext === true` and the active `MAIN` track finishes (`ended` event, `loop === false`), automatically trigger the yellow-bordered `NEXT` pad.

4.3 Keyboard Shortcuts (ignore when typing in prompt/input):
- `1`–`7` and `Q`–`U`: Trigger Pads 0 to 13 respectively.
- `Space`: Toggle Play/Pause on the active `MAIN` track.
- `Escape`: Panic Fade-Out — smoothly fades out ALL currently playing tracks over `1.5 seconds` and resets UI to `SẴN SÀNG`.

4.4 Memory Management:
- When clearing a pad or replacing its audio file, MUST call `audio.pause()`, `URL.revokeObjectURL(oldUrl)`, disconnect `MediaElementAudioSourceNode` and `TrackGainNode`, and remove from the internal `tracks` Map.

##########################################################
PART 5. FOLDER STRUCTURE & TESTS
##########################################################
5.1 Folder Structure (do not change):
LDNlay/
├── SPEC.md
├── REPORT.md
├── README.md
├── index.html
├── style.css
├── audio-engine.js
├── app.js
└── tests/
└── test-logic.js

5.2 Automated Logic Verification (`tests/test-logic.js`):
- Write a standalone Node.js test script (`node tests/test-logic.js`, using Node's built-in `assert` module with zero external packages) that tests pure state-machine functions:
  1. Pad border priority resolution (verifying all 5 colors: Red warning > Green playing > Yellow next > Blue loaded > White empty, plus ensuring tracks `<= 15s` do NOT flash red).
  2. Next-pad selection logic when `AUTO-NEXT` is enabled (skipping empty pads and `SFX` pads).
  3. Time formatting (`MM:SS`) and audio file extension validation (accepting `.mp3/.wav/.flac/.ogg/.m4a`, rejecting `.mp4/.exe/.txt`).

##########################################################
PART 6. EXECUTION STEPS (run all in order, one commit each)
##########################################################
S0  Create `SPEC.md` (verbatim copy of Parts 1–6) and `REPORT.md` (with checklist S0–S6). Run `git init`, create `.gitignore` (`.DS_Store`, `Thumbs.db`), create folder `tests/`. Commit `'S0: init spec and project structure'`.
S1  Create `index.html` and `style.css`: implement the 4-zone Dark Studio UI, `100vh` layout, 7x2 Pad Grid, 5 border color states, red flashing warning animations for both Pad and top Status Panel, and Context Menu. Commit `'S1: build UI layout and border state styles'`.
S2  Create `audio-engine.js`: implement `LDNlayAudioEngine` with `48kHz` `AudioContext`, stereo `ChannelSplitterNode` + L/R `AnalyserNode`, `1.5s` linear crossfade, SFX overlay support, and strict `URL.revokeObjectURL` / node cleanup. Commit `'S2: implement Web Audio engine and stereo splitter'`.
S3  Create `app.js`: wire UI rendering, 60fps `requestAnimationFrame` loop (countdown timer, progress fill, L/R canvas spectrum), 5-state border resolver, `AUTO-NEXT` queue logic, Drag & Drop, Context Menu, and keyboard shortcuts (`1-7`, `Q-U`, `Space`, `Esc`). Commit `'S3: wire app state machine and interactions'`.
S4  Create `tests/test-logic.js` and run `node tests/test-logic.js` to verify state transitions, `<= 15s` warning exclusion, `AUTO-NEXT` pointer, and file validation. Fix any bugs found until all assertions pass. Commit `'S4: add and pass automated logic tests'`.
S5  Write comprehensive Vietnamese `README.md`: product overview, 5 border color guide, keyboard shortcuts table, live event operation guide, and verification test instructions. Commit `'S5: write Vietnamese documentation'`.
S6  Final review: re-read `SPEC.md`, verify every requirement in Parts 1–5 is met, update final checklist and "Assumptions" in `REPORT.md`. Commit `'S6: final verification and report'`. Reply in chat with at most 5 lines.

