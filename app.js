// app.js - Tap Grid PWA
let GRID_COLUMNS = 10;
let GRID_ROWS = 5;
let TILE_COUNT = GRID_COLUMNS * GRID_ROWS;
const SPEED_SEGMENTS = 5;
const BASE_TAP_TIMEOUT_MS = 900;
const MIN_TAP_TIMEOUT_MS = 700;
const TIMEOUT_STEP_MS = 50;
const STORAGE_KEY = 'tapgrid_game_state_v2';
const LAST_HIDDEN_AT_KEY = 'tapgrid_last_hidden_at_v2';
const DB_NAME = 'TapGridGameDB_v2';
const DB_STORE = 'tapgridGameState_v2';
const DB_STATE_KEY = 'tapgrid_current_state_v2';

// Goal selection: 0=75, 1=150, 2=225, 3=300, 4=400, etc.
function getTargetForGoal(goalNumber) {
  if (goalNumber === 0) return 75;
  if (goalNumber === 1) return 150;
  if (goalNumber === 2) return 225;
  if (goalNumber === 3) return 300;
  return goalNumber * 100;
}

let state = {
  inGoalSelection: true,  // Start at goal selection screen
  selectedGoal: null,     // Which goal number (0-10)
  currentTarget: null,    // Calculated from selectedGoal
  tapsCount: 0,
  highlightedIndex: 0
};

let tapTimer = null;
let tapTimerStart = null;
let tapTimerDuration = null;
let tapRaf = null;
let counterEl, msEl;
let activeSpeedSegment = 0;
let speedupAnimationTimeout = null;
let urgencyTimeouts = [];
let urgencyIntervals = [];
let isUrgencyActive = false;

// Audio context management
let audioContext = null;

function getAudioContext() {
  if (!audioContext) {
    try {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) {
      console.warn('Web Audio API not supported');
      return null;
    }
  }

  // Resume context if suspended (async operation)
  if (audioContext && audioContext.state === 'suspended') {
    audioContext.resume().catch(err => {
      console.warn('Failed to resume audio context:', err);
    });
  }

  return audioContext;
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    // Also save to IndexedDB as backup for better persistence
    saveToIndexedDB(state);
  } catch (e) {
    console.warn('Error saving to localStorage:', e);
  }
}

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  let parsedFromLocal = false;
  if (raw) {
    try {
      const loaded = JSON.parse(raw);
      Object.assign(state, loaded);
      parsedFromLocal = true;
    } catch (e) {
      console.warn('Failed to parse localStorage state:', e);
    }
  }

  if (!parsedFromLocal) {
    // Try loading from IndexedDB if localStorage fails
    loadFromIndexedDB().then(data => {
      if (!data) return;
      Object.assign(state, data);
      saveState();
    }).catch(() => { });
  }
}

function createGrid() {
  const grid = document.getElementById('grid');
  grid.innerHTML = '';
  for (let i = 0; i < TILE_COUNT; i++) {
    const tile = document.createElement('div');
    tile.className = 'tile';
    tile.dataset.index = i;
    tile.setAttribute('role', 'button');
    tile.setAttribute('tabindex', '0');
    tile.setAttribute('aria-label', `Tile ${i + 1}`);
    tile.addEventListener('click', () => onTileClick(i));
    tile.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTileClick(i); } });
    grid.appendChild(tile);
  }
  renderHighlight();
}

function renderHighlight() {
  const tiles = document.querySelectorAll('.tile');
  tiles.forEach(t => t.classList.remove('highlight'));
  const el = tiles[state.highlightedIndex];
  if (el) el.classList.add('highlight');
  updateCounter();
}

function randomDifferentIndex(exclude) {
  let idx = Math.floor(Math.random() * TILE_COUNT);
  while (idx === exclude && TILE_COUNT > 1) {
    idx = Math.floor(Math.random() * TILE_COUNT);
  }
  return idx;
}

function onTileClick(index) {
  const previousHighlight = state.highlightedIndex;
  const isCorrectTap = index === previousHighlight;

  if (isCorrectTap) {
    // Play positive sound for correct tap
    playCorrectTapSound();

    const previousSegment = getSegmentIndex(state.tapsCount, state.currentTarget);
    state.tapsCount += 1;
    const newSegment = getSegmentIndex(state.tapsCount, state.currentTarget);

    const reachedTarget = state.tapsCount >= state.currentTarget;

    // Only change highlighted tile on correct tap
    state.highlightedIndex = randomDifferentIndex(previousHighlight);
    saveState();
    renderHighlight();

    if (reachedTarget) {
      clearTapTimer();
      // Go back to goal selection instead of reward phase
      returnToGoalSelection();
      return;
    }

    if (state.tapsCount >= 1 && state.tapsCount < state.currentTarget) {
      startTapTimer();
      if (newSegment > previousSegment) {
        triggerSpeedupAnimation();
      }
    }
  } else {
    // Play negative sound for wrong tap
    playWrongTapSound();
    // Don't change highlighted tile or counter on wrong tap
  }
}

function updateCounter() {
  counterEl.textContent = `${state.tapsCount} / ${state.currentTarget}`;
}

function setProgressBar(percent) {
  const bar = document.getElementById('tapTimerBar');
  if (bar) bar.style.transform = `scaleX(${percent / 100})`;
}

function getSegmentSize(target = state.currentTarget) {
  return Math.max(1, Math.ceil(target / SPEED_SEGMENTS));
}

function getSegmentIndex(tapsCount = state.tapsCount, target = state.currentTarget) {
  const segmentSize = getSegmentSize(target);
  const idx = Math.floor(tapsCount / segmentSize);
  return Math.min(SPEED_SEGMENTS - 1, Math.max(0, idx));
}

function getTimeoutForSegment(segmentIndex) {
  const timeout = BASE_TAP_TIMEOUT_MS - (segmentIndex * TIMEOUT_STEP_MS);
  return Math.max(MIN_TAP_TIMEOUT_MS, timeout);
}

function getCurrentTimeout() {
  return getTimeoutForSegment(getSegmentIndex());
}

function updateIdleTimerDisplay() {
  if (!msEl) return;
  const nextTimeout = getTimeoutForSegment(getSegmentIndex(state.tapsCount, state.currentTarget));
  msEl.textContent = `${nextTimeout} ms`;
}

function triggerSpeedupAnimation() {
  const body = document.body;
  if (!body) return;

  playSpeedupSound();
  showSpeedupNotification();

  if (speedupAnimationTimeout) {
    clearTimeout(speedupAnimationTimeout);
    speedupAnimationTimeout = null;
  }

  body.classList.remove('speedup');
  void body.offsetWidth;
  body.classList.add('speedup');

  speedupAnimationTimeout = setTimeout(() => {
    body.classList.remove('speedup');
    speedupAnimationTimeout = null;
  }, 2000);
}

function playSpeedupSound() {
  const ctx = getAudioContext();
  if (!ctx) {
    console.log('Speed up! ⚡️');
    return;
  }

  try {
    const now = ctx.currentTime;
    const duration = 1.2; // Much longer duration

    // Reduced master gain for less loudness
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.exponentialRampToValueAtTime(0.10, now + 0.06);
    masterGain.gain.setValueAtTime(0.10, now + 0.5);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    masterGain.connect(ctx.destination);

    // WarioWare-style upward "WHOOP" sweep - MUCH LOUDER
    const mainSweep = ctx.createOscillator();
    const mainGain = ctx.createGain();
    mainSweep.type = 'square';

    // Dramatic upward pitch sweep
    mainSweep.frequency.setValueAtTime(200, now);
    mainSweep.frequency.exponentialRampToValueAtTime(800, now + 0.4);
    mainSweep.frequency.exponentialRampToValueAtTime(2000, now + duration);

    mainGain.gain.setValueAtTime(0.0001, now);
    mainGain.gain.exponentialRampToValueAtTime(0.9, now + 0.08);
    mainGain.gain.setValueAtTime(0.85, now + 0.6);
    mainGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    mainSweep.connect(mainGain);
    mainGain.connect(masterGain);
    mainSweep.start(now);
    mainSweep.stop(now + duration);

    // Harmonic layer - MUCH LOUDER
    const harmonic = ctx.createOscillator();
    const harmonicGain = ctx.createGain();
    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(400, now);
    harmonic.frequency.exponentialRampToValueAtTime(1600, now + 0.4);
    harmonic.frequency.exponentialRampToValueAtTime(4000, now + duration);

    harmonicGain.gain.setValueAtTime(0.0001, now);
    harmonicGain.gain.exponentialRampToValueAtTime(0.7, now + 0.09);
    harmonicGain.gain.setValueAtTime(0.6, now + 0.6);
    harmonicGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    harmonic.connect(harmonicGain);
    harmonicGain.connect(masterGain);
    harmonic.start(now);
    harmonic.stop(now + duration);

    // Additional bass layer for depth and power
    const bass = ctx.createOscillator();
    const bassGain = ctx.createGain();
    bass.type = 'sawtooth';
    bass.frequency.setValueAtTime(100, now);
    bass.frequency.exponentialRampToValueAtTime(400, now + 0.5);
    bass.frequency.exponentialRampToValueAtTime(800, now + duration);

    bassGain.gain.setValueAtTime(0.0001, now);
    bassGain.gain.exponentialRampToValueAtTime(0.8, now + 0.1);
    bassGain.gain.setValueAtTime(0.7, now + 0.6);
    bassGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    bass.connect(bassGain);
    bassGain.connect(masterGain);
    bass.start(now);
    bass.stop(now + duration);

    // Long punch noise for sustained impact
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
    const noiseData = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseData.length; i++) {
      noiseData[i] = (Math.random() * 2 - 1) * 0.9;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.8, now + 0.06);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
    noise.connect(noiseGain);
    noiseGain.connect(masterGain);
    noise.start(now);

    console.log('🔊🔊 SPEED UP! WHOOP! 🔊🔊');
  } catch (e) {
    console.warn('Speed up sound failed:', e);
    console.log('Speed up! ⚡️');
  }
}

function playUrgencyBlip(ctx, frequency, gainLevel) {
  try {
    const startTime = ctx.currentTime;
    const endTime = startTime + 0.2;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0, startTime);
    masterGain.gain.linearRampToValueAtTime(gainLevel * 0.12, startTime + 0.02);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, endTime);
    masterGain.connect(ctx.destination);

    const mainOsc = ctx.createOscillator();
    mainOsc.type = 'sawtooth';
    const mainFreq = frequency * (0.96 + Math.random() * 0.08);
    mainOsc.frequency.setValueAtTime(mainFreq, startTime);
    mainOsc.frequency.exponentialRampToValueAtTime(mainFreq * 1.18, startTime + 0.08);
    mainOsc.detune.setValueAtTime((Math.random() - 0.5) * 140, startTime);
    mainOsc.connect(masterGain);

    const gritOsc = ctx.createOscillator();
    gritOsc.type = 'square';
    gritOsc.frequency.setValueAtTime(mainFreq * 0.55, startTime);
    gritOsc.detune.setValueAtTime((Math.random() - 0.5) * 200, startTime);
    const gritGain = ctx.createGain();
    gritGain.gain.setValueAtTime(gainLevel * 0.45, startTime);
    gritGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.12);
    gritOsc.connect(gritGain);
    gritGain.connect(masterGain);

    const harmonicsOsc = ctx.createOscillator();
    harmonicsOsc.type = 'triangle';
    harmonicsOsc.frequency.setValueAtTime(mainFreq * 2.1, startTime);
    harmonicsOsc.frequency.exponentialRampToValueAtTime(mainFreq * 2.6, startTime + 0.06);
    const harmonicsGain = ctx.createGain();
    harmonicsGain.gain.setValueAtTime(gainLevel * 0.35, startTime);
    harmonicsGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.1);
    harmonicsOsc.connect(harmonicsGain);
    harmonicsGain.connect(masterGain);

    mainOsc.start(startTime);
    gritOsc.start(startTime);
    harmonicsOsc.start(startTime);

    mainOsc.stop(endTime);
    gritOsc.stop(startTime + 0.13);
    harmonicsOsc.stop(startTime + 0.1);
  } catch (e) {
    console.warn('Urgency blip failed:', e);
  }
}

function startUrgencyAlarm(durationMs) {
  stopUrgencyAlarm();
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  isUrgencyActive = true;
  const pattern = [
    { fraction: 0.0, freq: 500, gain: 0.18 },
    { fraction: 0.12, freq: 620, gain: 0.2 },
    { fraction: 0.22, freq: 760, gain: 0.22 },
    { fraction: 0.32, freq: 880, gain: 0.24 },
    { fraction: 0.42, freq: 1020, gain: 0.26 },
    { fraction: 0.52, freq: 1180, gain: 0.28 },
    { fraction: 0.6, freq: 1340, gain: 0.3 },
    { fraction: 0.68, freq: 1480, gain: 0.32 },
    { fraction: 0.76, freq: 1620, gain: 0.34 },
    { fraction: 0.83, freq: 1780, gain: 0.36 },
    { fraction: 0.89, freq: 1940, gain: 0.38 },
    { fraction: 0.94, freq: 2120, gain: 0.4 },
    { fraction: 0.97, freq: 2280, gain: 0.42 }
  ];
  pattern.forEach(step => {
    const delay = Math.max(0, Math.floor(durationMs * step.fraction));
    if (delay >= durationMs) {
      return;
    }
    const timeoutId = setTimeout(() => {
      if (!isUrgencyActive) {
        return;
      }
      playUrgencyBlip(ctx, step.freq, step.gain);
    }, delay);
    urgencyTimeouts.push(timeoutId);
  });

  const burstStartDelay = Math.max(0, Math.floor(durationMs * 0.9));
  const burstDuration = Math.max(120, durationMs - burstStartDelay);
  const startBurstTimeout = setTimeout(() => {
    if (!isUrgencyActive) {
      return;
    }
    const intervalMs = Math.max(30, Math.floor(burstDuration / 10));
    const burstIntervalId = setInterval(() => {
      if (!isUrgencyActive) {
        return;
      }
      const spikeFreq = 1600 + Math.random() * 900;
      const spikeGain = 0.38 + Math.random() * 0.12;
      playUrgencyBlip(ctx, spikeFreq, spikeGain);
      playUrgencyBlip(ctx, spikeFreq * (1.15 + Math.random() * 0.1), spikeGain * 0.7);
    }, intervalMs);
    urgencyIntervals.push(burstIntervalId);
    const stopBurstTimeout = setTimeout(() => {
      clearInterval(burstIntervalId);
    }, burstDuration + 40);
    urgencyTimeouts.push(stopBurstTimeout);
  }, burstStartDelay);
  urgencyTimeouts.push(startBurstTimeout);
}

function stopUrgencyAlarm() {
  if (urgencyTimeouts.length) {
    urgencyTimeouts.forEach(timeoutId => clearTimeout(timeoutId));
    urgencyTimeouts = [];
  }
  if (urgencyIntervals.length) {
    urgencyIntervals.forEach(intervalId => clearInterval(intervalId));
    urgencyIntervals = [];
  }
  isUrgencyActive = false;
}

function playCorrectTapSound() {
  const ctx = getAudioContext();
  if (!ctx) {
    console.log('Correct! ✅');
    return;
  }

  try {
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.frequency.setValueAtTime(523, ctx.currentTime);
    oscillator.frequency.setValueAtTime(659, ctx.currentTime + 0.05);

    gainNode.gain.setValueAtTime(0.2, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);

    oscillator.start(ctx.currentTime);
    oscillator.stop(ctx.currentTime + 0.15);
  } catch (e) {
    console.warn('Correct tap sound failed:', e);
    console.log('Correct! ✅');
  }
}

function playWrongTapSound() {
  const ctx = getAudioContext();
  if (!ctx) {
    console.log('Wrong! ❌');
    return;
  }

  try {
    const startTime = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.connect(ctx.destination);

    // Low buzzer tone
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(masterGain);
    oscillator.frequency.setValueAtTime(140, startTime);
    oscillator.frequency.setValueAtTime(90, startTime + 0.15);
    gainNode.gain.setValueAtTime(0.65, startTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, startTime + 0.25);

    // Add harsh upper harmonic for prominence
    const harmonic = ctx.createOscillator();
    harmonic.type = 'square';
    const harmGain = ctx.createGain();
    harmonic.connect(harmGain);
    harmGain.connect(masterGain);
    harmonic.frequency.setValueAtTime(280, startTime);
    harmonic.frequency.setValueAtTime(180, startTime + 0.15);
    harmGain.gain.setValueAtTime(0.35, startTime);
    harmGain.gain.exponentialRampToValueAtTime(0.01, startTime + 0.2);

    oscillator.start(startTime);
    harmonic.start(startTime);
    oscillator.stop(startTime + 0.25);
    harmonic.stop(startTime + 0.2);
  } catch (e) {
    console.warn('Wrong tap sound failed:', e);
    console.log('Wrong! ❌');
  }
}

function playGameOverSound() {
  const ctx = getAudioContext();
  if (!ctx) {
    console.log('Game Over! 💀');
    return;
  }

  try {
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.frequency.setValueAtTime(400, ctx.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(100, ctx.currentTime + 0.8);

    gainNode.gain.setValueAtTime(0.25, ctx.currentTime);
    gainNode.gain.setValueAtTime(0.1, ctx.currentTime + 0.4);
    gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.8);

    oscillator.start(ctx.currentTime);
    oscillator.stop(ctx.currentTime + 0.8);
  } catch (e) {
    console.warn('Game over sound failed:', e);
    console.log('Game Over! 💀');
  }
}

function showSpeedupNotification() {
  const notification = document.getElementById('speedupNotification');
  const textEl = document.getElementById('speedupText');

  if (!notification || !textEl) return;

  const currentSegment = getSegmentIndex();
  const oldTimeout = getTimeoutForSegment(Math.max(0, currentSegment - 1));
  const newTimeout = getTimeoutForSegment(currentSegment);

  textEl.textContent = `${oldTimeout}→${newTimeout}`;

  notification.style.display = 'flex';
  notification.setAttribute('aria-hidden', 'false');
  setTimeout(() => {
    notification.classList.add('show');
  }, 50);

  setTimeout(() => {
    notification.classList.remove('show');
    setTimeout(() => {
      notification.style.display = 'none';
      notification.setAttribute('aria-hidden', 'true');
    }, 300);
  }, 1500);
}

function refreshSpeedSegment() {
  activeSpeedSegment = getSegmentIndex();
  updateIdleTimerDisplay();
}

// update progress and ms display
function updateTapProgress() {
  if (!tapTimerStart || !tapTimerDuration) {
    setProgressBar(0);
    updateIdleTimerDisplay();
    return;
  }
  const elapsed = Date.now() - tapTimerStart;
  const remaining = Math.max(0, tapTimerDuration - elapsed);
  const percent = (remaining / tapTimerDuration) * 100;
  setProgressBar(percent);
  msEl.textContent = Math.ceil(remaining) + ' ms';
  if (remaining <= 0) {
    tapRaf = null;
    return;
  }
  tapRaf = requestAnimationFrame(updateTapProgress);
}

function startTapTimer() {
  clearTapTimer();
  const segmentIndex = getSegmentIndex();
  activeSpeedSegment = segmentIndex;
  const durationMs = getTimeoutForSegment(segmentIndex);
  tapTimerStart = Date.now();
  tapTimerDuration = durationMs;
  tapTimer = setTimeout(() => {
    resetRunDueToTimeout();
  }, durationMs);
  startUrgencyAlarm(durationMs);
  updateTapProgress();
}

function clearTapTimer() {
  stopUrgencyAlarm();
  if (tapTimer) { clearTimeout(tapTimer); tapTimer = null; }
  if (tapRaf) { cancelAnimationFrame(tapRaf); tapRaf = null; }
  tapTimerStart = null;
  tapTimerDuration = null;
  setProgressBar(0);
  updateIdleTimerDisplay();
}

function resetRunDueToTimeout() {
  clearTapTimer();

  // Play game over sound
  playGameOverSound();

  // Only reset taps count and highlighted tile, keep currentTarget to preserve progress
  state.tapsCount = 0;
  state.highlightedIndex = Math.floor(Math.random() * TILE_COUNT);
  saveState();
  renderHighlight();
  refreshSpeedSegment();
}

function showGoalSelection() {
  const goalScreen = document.getElementById('goalSelectionScreen');
  const timerBar = document.getElementById('tapTimerBarContainer');
  const app = document.querySelector('.app');

  if (goalScreen) {
    goalScreen.style.display = 'flex';
    goalScreen.setAttribute('aria-hidden', 'false');
  }
  if (timerBar) {
    timerBar.style.display = 'none';
  }
  if (app) {
    app.style.display = 'none';
  }

  state.inGoalSelection = true;
  saveState();
}

function hideGoalSelection() {
  const goalScreen = document.getElementById('goalSelectionScreen');
  const timerBar = document.getElementById('tapTimerBarContainer');
  const app = document.querySelector('.app');

  if (goalScreen) {
    goalScreen.style.display = 'none';
    goalScreen.setAttribute('aria-hidden', 'true');
  }
  if (timerBar) {
    timerBar.style.display = 'flex';
  }
  if (app) {
    app.style.display = 'flex';
  }

  state.inGoalSelection = false;
  saveState();
}

function startGameWithGoal() {
  const dropdown = document.getElementById('goalDropdown');
  const selectedGoalNumber = parseInt(dropdown.value, 10);

  state.selectedGoal = selectedGoalNumber;
  state.currentTarget = getTargetForGoal(selectedGoalNumber);
  state.tapsCount = 0;
  state.highlightedIndex = Math.floor(Math.random() * TILE_COUNT);

  hideGoalSelection();
  saveState();

  createGrid();
  refreshSpeedSegment();
  renderHighlight();
}

function returnToGoalSelection() {
  clearTapTimer();

  // Reset for next game
  state.tapsCount = 0;
  state.selectedGoal = null;
  state.currentTarget = null;

  showGoalSelection();
  saveState();
}

function onVisibilityChange() {
  if (document.hidden) {
    // App going to background - no persistence needed
    console.log('[Visibility] App backgrounded');
    localStorage.setItem(LAST_HIDDEN_AT_KEY, Date.now().toString());
  } else {
    // Resume audio context when app comes back to foreground
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(err => {
        console.warn('Failed to resume audio on visibility change:', err);
      });
    }

    // Don't resume game - user will need to select goal again
    // This ensures backgrounding acts like killing the app
  }
}

// Request persistent storage to reduce eviction risk (best-effort)
async function requestStoragePersistence() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      const already = await navigator.storage.persisted();
      if (!already) {
        const granted = await navigator.storage.persist();
        console.log('Storage.persist granted:', granted);
      } else {
        console.log('Storage already persisted.');
      }
      if (navigator.storage && navigator.storage.estimate) {
        const estimate = await navigator.storage.estimate();
        console.log('Storage estimate:', estimate);
        // Warn if storage is getting full
        if (estimate.usage && estimate.quota) {
          const percentUsed = (estimate.usage / estimate.quota) * 100;
          if (percentUsed > 80) {
            console.warn(`Storage ${percentUsed.toFixed(1)}% full - may affect persistence`);
          }
        }
      }
    } else {
      console.log('StorageManager.persist not available.');
    }
  } catch (e) {
    console.warn('Error requesting storage persistence', e);
  }
}

// IndexedDB backup for enhanced persistence
let dbPromise = null;
function getDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(DB_STORE)) {
          db.createObjectStore(DB_STORE);
        }
      };
    });
  }
  return dbPromise;
}

async function saveToIndexedDB(data) {
  try {
    const db = await getDB();
    const tx = db.transaction(DB_STORE, 'readwrite');
    const store = tx.objectStore(DB_STORE);
    store.put(data, DB_STATE_KEY);
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    console.warn('IndexedDB save failed:', e);
  }
}

async function loadFromIndexedDB() {
  try {
    const db = await getDB();
    const tx = db.transaction(DB_STORE, 'readonly');
    const store = tx.objectStore(DB_STORE);
    const request = store.get(DB_STATE_KEY);
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } catch (e) {
    console.warn('IndexedDB load failed:', e);
    return null;
  }
}

async function updatePersistStatus() {
  try {
    const el = document.getElementById('persistStatus');
    if (!el) return;
    if (navigator.storage && navigator.storage.persisted) {
      const p = await navigator.storage.persisted();
      el.textContent = p ? 'Offline: pinned' : 'Offline: not pinned';
      el.style.display = 'block';
      setTimeout(() => { el.style.display = 'none'; }, 3000);
    }
  } catch (e) { }
}

function init() {
  counterEl = document.getElementById('counter');
  msEl = document.getElementById('timeMsLeft');
  if (msEl) msEl.textContent = `${BASE_TAP_TIMEOUT_MS} ms`;

  // Set up goal selection button
  const startBtn = document.getElementById('startGameButton');
  if (startBtn) {
    startBtn.addEventListener('click', startGameWithGoal);
  }

  // set dynamic grid size: maintain consistent tile size, adjust rows/columns to fit screen
  function setGridSizeVar() {
    const bar = document.getElementById('tapTimerBarContainer');
    const barH = bar ? bar.offsetHeight : 48;
    const vw = window.innerWidth;
    const vh = window.innerHeight - barH; // Only subtract top timer bar, let HUD float

    const gapSize = 6; // CSS var --gap
    const fixedTileSize = 125; // Keep tile size consistent at 125px
    const minPadding = 5; // Minimal edge padding

    // Use full available space - let HUD float on top of tiles  
    const availableWidth = vw - (minPadding * 2);
    const availableHeight = vh; // Use full height from progress bar to bottom

    // Calculate maximum columns and rows that fit with fixed tile size
    const maxColumns = Math.floor((availableWidth + gapSize) / (fixedTileSize + gapSize));
    const maxRows = Math.floor((availableHeight + gapSize) / (fixedTileSize + gapSize));

    // Ensure reasonable minimum and maximum grid sizes
    const bestColumns = Math.max(5, Math.min(15, maxColumns));
    const bestRows = Math.max(3, Math.min(12, maxRows));

    // Update grid dimensions if they changed
    const oldTileCount = TILE_COUNT;
    GRID_COLUMNS = bestColumns;
    GRID_ROWS = bestRows;
    TILE_COUNT = bestColumns * bestRows;

    // If tile count changed, we need to recreate the grid
    if (oldTileCount !== TILE_COUNT && !state.inGoalSelection) {
      // Ensure highlighted index is still valid
      if (state.highlightedIndex >= TILE_COUNT) {
        state.highlightedIndex = Math.floor(Math.random() * TILE_COUNT);
      }
      createGrid();
    }

    // Calculate actual grid dimensions using the fixed tile size
    const gridWidth = fixedTileSize * bestColumns + gapSize * (bestColumns - 1);
    const gridHeight = fixedTileSize * bestRows + gapSize * (bestRows - 1);

    // Calculate margins - fill entire space from progress bar to bottom
    const horizontalMargin = (vw - gridWidth) / 2;
    const verticalMargin = 0; // Start right below the progress bar, no top margin

    document.documentElement.style.setProperty('--grid-columns', bestColumns.toString());
    document.documentElement.style.setProperty('--grid-rows', bestRows.toString());
    document.documentElement.style.setProperty('--grid-width', gridWidth + 'px');
    document.documentElement.style.setProperty('--grid-height', gridHeight + 'px');
    document.documentElement.style.setProperty('--grid-margin-x', horizontalMargin + 'px');
    document.documentElement.style.setProperty('--grid-margin-y', verticalMargin + 'px');

    console.log(`Grid: ${bestColumns}×${bestRows} (${TILE_COUNT} tiles), ${fixedTileSize}px tiles, centered with ${horizontalMargin.toFixed(0)}px / ${verticalMargin.toFixed(0)}px margins`);
  }
  setGridSizeVar();
  window.addEventListener('resize', setGridSizeVar);
  window.addEventListener('orientationchange', setGridSizeVar);

  // Don't load state - always start fresh at goal selection
  // This ensures killing the app returns to dropdown

  // Always show goal selection screen on app start
  showGoalSelection(); document.addEventListener('visibilitychange', onVisibilityChange);

  // Enhanced beforeunload for iOS - no state saving needed
  window.addEventListener('beforeunload', (e) => {
    window.removeEventListener('resize', setGridSizeVar);
    window.removeEventListener('orientationchange', setGridSizeVar);
  });

  // iOS-specific handlers - no state saving needed
  window.addEventListener('pagehide', (e) => {
    console.log('[Lifecycle] App pagehide');
  }, { capture: true });

  document.addEventListener('freeze', (e) => {
    console.log('[Lifecycle] App freeze');
  }, { capture: true });

  if ('serviceWorker' in navigator) { navigator.serviceWorker.register('./service-worker.js').catch(() => { }); }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready.then(registration => {
      try {
        if (registration.periodicSync) {
          registration.periodicSync.register('keep-alive', { minInterval: 12 * 60 * 60 * 1000 }).catch(() => { });
        }
      } catch (e) { }
    }).catch(() => { });
  }
  try { requestStoragePersistence().then(() => updatePersistStatus()).catch(() => { }); } catch (e) { }
}

document.addEventListener('DOMContentLoaded', init);
