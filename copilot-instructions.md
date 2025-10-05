# Copilot Instructions - Tap Grid PWA

## Project Overview
A progressive web app (PWA) tap-the-tile game with progressive difficulty, daily challenges, and offline-first architecture optimized for iPad persistence.

## Core Architecture

### File Structure
```
pwa-grid-final/
├── index.html          # Main UI with inline CSS
├── app.js              # Game logic and state management
├── manifest.json       # PWA manifest
├── service-worker.js   # Offline caching strategy
├── offline.html        # Fallback offline page
├── README.md           # User documentation
├── copilot-instructions.md  # This file
├── assets/
│   └── final-reward.png     # Victory image
└── icons/
    ├── icon-180.png         # iOS app icons
    ├── icon-192.png
    └── icon-512.png
```

## Technical Stack
- **Frontend**: Vanilla JavaScript (ES6+), HTML5, CSS3
- **Audio**: Web Audio API for synthesized sound effects
- **Storage**: localStorage + IndexedDB (dual persistence)
- **PWA**: Service Worker (cache-first strategy)
- **Target Platform**: iPad Safari (iOS PWA)

## Game Mechanics

### Constants (app.js)
```javascript
const INITIAL_TARGET = 250;          // Starting tap goal
const TILE_INCREMENT = 75;           // Increment per completion
const BASE_TAP_TIMEOUT_MS = 900;     // Initial timeout
const MIN_TAP_TIMEOUT_MS = 700;      // Fastest timeout
const TIMEOUT_STEP_MS = 50;          // Speed increase per segment
const SPEED_SEGMENTS = 5;            // Number of difficulty tiers
const IMAGE_DISPLAY_MS = 60000;      // Reward display duration (1 min)
```

### State Management
State object (persisted to localStorage + IndexedDB):
```javascript
{
  currentTarget: 250,           // Current tap goal (persists across failures)
  tapsCount: 0,                 // Current progress
  lastResetDay: "2025-10-03",   // Daily reset tracking
  inImagePhase: false,          // Showing reward image
  inButtonPhase: false,         // Showing "Show Image" button
  imagePhaseStartedAt: null,    // Timestamp for image phase
  imageInterrupted: false,      // Exit during reward phase
  highlightedIndex: 0           // Currently highlighted tile
}
```

### Game Flow

#### 1. Normal Gameplay
1. Random tile is highlighted (blue)
2. User taps highlighted tile → counter increments
3. Timer starts/resets (countdown based on current speed segment)
4. Wrong tile tap → buzzer sound, no progress
5. Timeout → game over sound, reset taps to 0 (target preserved)
6. Reach target → proceed to reward phase

#### 2. Reward Phase (Two-Step)
1. **Button Screen**: "Show Image" button appears with completed target
2. **Image Display**: After clicking button, reward image shows for 60 seconds
3. After timer or app exit → increment target by 75, reset to gameplay

#### 3. Daily Reset
- Triggers at local midnight (checks every 60 seconds)
- Resets `currentTarget` to 250
- Resets `tapsCount` to 0
- Preserves grid state

### Speed Progression System
- Game divided into 5 segments based on `currentTarget`
- Each segment completion triggers speed increase
- Formula: `timeout = BASE_TAP_TIMEOUT_MS - (segmentIndex * TIMEOUT_STEP_MS)`
- Example for 250 taps (5 segments of 50 taps each):
  - Segment 0 (0-49 taps): 900ms
  - Segment 1 (50-99 taps): 850ms
  - Segment 2 (100-149 taps): 800ms
  - Segment 3 (150-199 taps): 750ms
  - Segment 4 (200-249 taps): 700ms

### Responsive Grid System
- Dynamic grid sizing based on viewport
- Fixed tile size: 125px
- Auto-calculates optimal columns/rows to fill screen
- Constraints: 5-15 columns, 3-12 rows
- Recalculates on resize/orientation change
- Grid recreates if tile count changes

## Audio System

### Sound Effects (Web Audio API)
All sounds use synthesized oscillators (no audio files):

#### 1. Correct Tap Sound
- Frequency: 523Hz → 659Hz (C to E)
- Duration: 150ms
- Gain: 0.2
- Waveform: Sine

#### 2. Wrong Tap Sound (Loud & Prominent)
- Low buzzer: 140Hz → 90Hz (0.65 gain)
- Harsh harmonic: 280Hz → 180Hz (0.35 gain, square wave)
- Duration: 250ms
- Purpose: Clear negative feedback

#### 3. Speed-Up Sound (Quiet)
- WarioWare-style upward sweep
- Square wave: 200Hz → 2000Hz
- Triangle harmonic: 400Hz → 4000Hz
- Sawtooth bass: 100Hz → 800Hz
- White noise punch
- Duration: 1.2s
- Master gain: 0.10 (very subtle)

#### 4. Urgency Alarm (Timer Countdown)
- 13-step pattern: 500Hz → 2280Hz
- Sawtooth main + square grit + triangle harmonics
- Master gain multiplier: 0.12 (background anxiety)
- Burst phase at 90% (rapid high-frequency spikes)
- Purpose: Create tension without distraction

#### 5. Game Over Sound
- Descending tone: 400Hz → 100Hz
- Duration: 800ms
- Exponential decay

### Audio Context Management
- Lazy initialization (user gesture required)
- Auto-resume if suspended
- Graceful fallback to console logs if unavailable

## Persistence Strategy

### Triple-Layer Persistence
1. **localStorage**: Primary storage (synchronous)
2. **IndexedDB**: Backup storage (asynchronous)
3. **Service Worker**: Asset caching (offline-first)

### Save Triggers
- After every tile tap
- On visibility change (app background/foreground)
- On beforeunload/pagehide/freeze events
- Auto-save every 30 seconds
- On state mutations (timer, phase changes)

### Critical Persistence Behaviors

#### 1. Target Preservation (CRITICAL)
- `currentTarget` MUST persist across all scenarios:
  - App restart/refresh
  - Timeout failures (only `tapsCount` resets to 0)
  - App backgrounding and return
  - Force close and reopen
  - Offline/online transitions
  - Browser tab close and reopen
- Only reset `currentTarget` to 250 on:
  - Daily reset at midnight (local time)
  - Successful completion of reward phase (increment by 75, not reset)

#### 2. Reward Phase Exit Handling (CRITICAL)
When user exits app during reward phases:

**If in Button Phase (`inButtonPhase = true`):**
- User sees "Show Image" button but hasn't clicked it yet
- On app exit (background/close/tab switch):
  1. Set `imageInterrupted = true`
  2. Save state immediately
  3. Clear any image/button timers
  4. Hide both overlays

**If in Image Phase (`inImagePhase = true`):**
- User clicked button and reward image is showing (60s timer active)
- On app exit:
  1. Set `imageInterrupted = true`
  2. Save state immediately
  3. Clear image timer
  4. Hide both overlays

**On App Return (`onVisibilityChange` when not hidden):**
- Check: `if (imageInterrupted || inImagePhase || inButtonPhase)`
- If any true, call `finalizeAfterImageSkip()` which:
  1. Increments `currentTarget` by 75
  2. Resets `tapsCount` to 0
  3. Clears all phase flags (`inButtonPhase`, `inImagePhase`, `imageInterrupted`)
  4. Hides both overlays
  5. Shows normal game grid with new target
  6. Saves state

**Result:** User never loses progress. If they exit during celebration (button or image), they return to game with incremented target as if reward completed.

#### 3. Offline Capability
- App works 100% offline after first load
- Service worker caches all assets (HTML, JS, CSS, images, icons)
- State persists in localStorage (survives offline periods)
- IndexedDB backup ensures redundancy
- No network requests needed for gameplay

### iOS-Specific Optimizations
- Multiple PWA meta tags for home screen installation
- Storage persistence API request
- Freeze/pagehide event handlers
- Viewport-fit=cover for notch support
- Touch-action: manipulation (prevent zoom)

## Critical Business Rules

### ✅ DO:
- Preserve `currentTarget` across failures (only reset on daily reset or success)
- Save state before any async operation
- Handle app exit during any phase gracefully
- Use exact matches for string replacement (include context lines)
- Test sound effects at low volumes first

### ❌ DON'T:
- Reset `currentTarget` on timeout (only reset `tapsCount`)
- Skip saving state after mutations
- Use `requestAnimationFrame` for timer (can throttle)
- Add randomness to speed increases (deterministic progression)
- Show image immediately after completion (require button click first)

## UI/UX Guidelines

### Visual Feedback
- Highlighted tile: #00b4ff (bright blue)
- Speed-up notification: Overlays counter, shows "850→800" format
- Timer bar: Orange-to-red gradient, scales horizontally
- HUD: Semi-transparent black with blur backdrop

### Animations
- Speed-up: Timer bar pulse + highlighted tile flash (400ms)
- Speed notification: Fade in/out with 1500ms display
- Button press: translateY(2px) on active state

### Accessibility
- ARIA labels on grid and counter
- Role="button" on tiles
- Keyboard navigation support (Enter/Space)
- Live region for counter updates

## Development Workflow

### Making Changes
1. **Read context first**: Check current state of files before editing
2. **Precise replacements**: Include 3-5 lines of context before/after target
3. **Test sound changes**: Reduce volume first, then iterate
4. **Verify persistence**: Changes must save to localStorage + IndexedDB
5. **Check daily reset**: Ensure changes respect reset logic

### Common Patterns

#### Adding a new state property:
```javascript
// 1. Add to state object initialization
let state = {
  // ...existing properties...
  newProperty: defaultValue
};

// 2. Add to ensureDailyReset() if it should reset daily
state.newProperty = defaultValue;

// 3. Save after mutations
saveState();
```

#### Creating a new sound:
```javascript
function playNewSound() {
  const ctx = getAudioContext();
  if (!ctx) {
    console.log('Fallback message');
    return;
  }

  try {
    const startTime = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, startTime);
    masterGain.gain.exponentialRampToValueAtTime(0.5, startTime + 0.05);
    masterGain.connect(ctx.destination);

    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(440, startTime);
    osc.connect(masterGain);
    osc.start(startTime);
    osc.stop(startTime + 0.2);
  } catch (e) {
    console.warn('Sound failed:', e);
  }
}
```

## Testing Checklist

### Core Functionality
- [ ] Tapping correct tile increments counter
- [ ] Tapping wrong tile plays error sound, no increment
- [ ] Timer counts down visually and in ms display
- [ ] Timeout resets taps to 0, preserves target
- [ ] Reaching target shows button screen
- [ ] Button click shows image and starts 60s timer
- [ ] Target increments by 75 after reward phase
- [ ] Daily reset at midnight works

### Persistence
- [ ] State persists across page refresh
- [ ] State persists across app close (home button)
- [ ] State persists across app kill (force close)
- [ ] Exit during button screen → skip to next challenge
- [ ] Exit during image display → skip to next challenge
- [ ] localStorage and IndexedDB contain same state

### Responsive
- [ ] Grid resizes on orientation change
- [ ] Grid fills screen on different devices
- [ ] Tiles remain square and tappable
- [ ] HUD doesn't block tiles
- [ ] Safe area insets respected (notch devices)

### Audio
- [ ] All sounds play on user interaction
- [ ] Volumes are balanced (not too loud/quiet)
- [ ] Sound works after resuming from background
- [ ] Graceful fallback if Web Audio unavailable

## Known Issues & Solutions

### Issue: Timer not updating
**Cause**: Using `requestAnimationFrame` which throttles in background
**Solution**: Use `requestAnimationFrame` so the timer stays smooth even when the tab throttles less aggressively.

### Issue: Target resets on failure
**Cause**: `resetRunDueToTimeout()` was resetting `currentTarget`
**Solution**: Only reset `tapsCount`, preserve `currentTarget`

### Issue: Image shows immediately after completion
**Cause**: Old flow went directly to image
**Solution**: Two-step flow with button screen first

### Issue: State lost on iPad after 24 hours
**Cause**: iOS eviction of localStorage
**Solution**: Dual persistence (localStorage + IndexedDB) + periodic saves

## Performance Considerations

- **Grid creation**: Only recreate DOM if tile count changes
- **Timer updates**: `requestAnimationFrame` loop (browser-synced), avoids manual interval drift
- **Sound synthesis**: Reuse audio context, stop oscillators after use
- **State saves**: Debounce on rapid interactions (tap handler saves every time)
- **Cache strategy**: Cache-first for instant offline load

## Future Enhancement Ideas
- Leaderboard with daily/weekly high scores
- Multiple themes/color schemes
- Haptic feedback on correct/wrong taps
- Achievement system (e.g., "10 days in a row")
- Multiplayer mode (race to complete target)
- Custom challenges (time trials, accuracy mode)
- Analytics (average speed, accuracy rate)

## Browser Compatibility
- **Primary**: Safari iOS 14+ (iPad)
- **Secondary**: Chrome 90+, Edge 90+, Firefox 88+
- **Web Audio**: All modern browsers (fallback to console)
- **Service Worker**: All modern browsers
- **IndexedDB**: All modern browsers

## Deployment Notes
- Static hosting (GitHub Pages, Netlify, Vercel)
- No build step required (vanilla JS)
- HTTPS required for Service Worker
- Manifest icons must be accessible from root

## Code Style Guide
- Use `const` for constants, `let` for variables
- Camelcase for functions and variables
- UPPERCASE_SNAKE_CASE for module-level constants
- Single quotes for strings
- 2-space indentation
- Semicolons required
- Comments above complex logic
- Function names should be verbs (e.g., `startTimer`, `resetGame`)
