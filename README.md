# PWA Tap Grid

A progressive web app (PWA) tap-the-tile game. Tap the highlighted tiles quickly before time runs out. The game starts with a daily target of 250 taps, and every time you complete the target, it increases by 75. Speed accelerates in segments to increase difficulty. When you complete the goal, you see a celebration screen with a "Show Image" button—click it to view your reward image for 60 seconds, then the challenge increments. The game resets your progress (back to 250 taps) at midnight each day. Fully offline-capable and optimized for iPad.

## Game Parameters

- **Initial daily target**: 250 taps  
- **Increment per completion**: 75 taps  
- **Starting timeout**: 900 ms  
- **Fastest timeout**: 700 ms  
- **Speed step**: 50 ms per segment  
- **Reward display**: 60 seconds

## Features

### Core Gameplay
- **Progressive Difficulty**: Speed increases in 5 segments based on current target (e.g., for 250 taps: 900→850→800→750→700ms)
- **Daily Reset**: Automatically resets target to 250 at local midnight
- **Persistent Progress**: Target increments (250→325→400...) persist across failures—only taps reset on timeout
- **Two-Step Reward**: Completion shows "Show Image" button screen first, then reward image for 60 seconds
- **Graceful Exit Handling**: Exiting app during reward phase skips to next challenge with incremented target

### Audio Feedback
- **Correct Tap**: Pleasant chime (523Hz→659Hz)
- **Wrong Tap**: Loud buzzer for clear negative feedback
- **Speed-Up**: Subtle WarioWare-style sweep when difficulty increases
- **Urgency Alarm**: Anxiety-inducing countdown during timer (not distracting)
- **Game Over**: Descending tone on timeout

### Offline & Persistence
- **PWA**: Fully installable on iPad home screen (standalone mode)
- **Offline-First**: Service worker caches all assets for instant offline access
- **Dual Storage**: localStorage + IndexedDB for redundant state persistence
- **iOS Optimized**: Handles app backgrounding, force-close, and long-term eviction
- **Auto-Save**: State saved after every tap and on visibility changes
- **Target Preservation**: Current target (250, 325, 400...) persists across app restarts, failures, and even offline use
- **Reward Phase Exit Handling**: If you exit app during "Show Image" button screen OR during the 60-second image display, when you return the app will:
  - Automatically increment your target by 75
  - Show the normal game grid with the NEW higher target
  - Clear both reward overlays
  - Start fresh at 0 taps toward the new goal
  - This ensures you never lose progress even if you accidentally close the app during celebration

### Responsive Design
- **Dynamic Grid**: Auto-calculates optimal columns/rows for any screen size
- **Safe Areas**: Respects notch and home indicator on modern iOS devices
- **Orientation Support**: Adapts to landscape/portrait changes
- **Touch Optimized**: No zoom, no text selection, instant tap response

## Installation

### As a Web App (Desktop/Mobile Browser)
1. Open `https://your-deployment-url.com` in any modern browser
2. Game loads and caches for offline use automatically

### As a Progressive Web App (iPad/iPhone)
1. Open in Safari on iOS
2. Tap the Share button
3. Select "Add to Home Screen"
4. Launch from home screen icon for full-screen experience

## How to Play

1. **Start**: Open the app—a random tile will be highlighted in blue
2. **Tap**: Tap the highlighted tile before the timer runs out
3. **Progress**: Each correct tap increments counter and resets timer
4. **Wrong Tap**: Tapping incorrect tile plays error sound, no progress
5. **Timeout**: Timer expires → game over sound, taps reset to 0, target preserved
6. **Speed-Up**: Every segment completion triggers faster timeouts with visual/audio feedback
7. **Victory**: Reach target → "Show Image" button appears with completion message
8. **Reward**: Click button → reward image displays for 60 seconds
9. **Continue**: After reward timer or app exit → target increases by 75, new challenge begins
10. **Daily Reset**: At midnight local time, target resets to 250

## Technical Details

### Browser Compatibility
- Safari iOS 14+ (primary target)
- Chrome 90+
- Edge 90+
- Firefox 88+

### Technologies
- Vanilla JavaScript (ES6+)
- Web Audio API for sound synthesis
- Service Worker (cache-first strategy)
- localStorage + IndexedDB persistence
- CSS Grid with responsive variables

### File Structure
```
pwa-grid-final/
├── index.html          # Main app UI
├── app.js              # Game logic
├── manifest.json       # PWA config
├── service-worker.js   # Offline caching
├── offline.html        # Fallback page
├── assets/
│   └── final-reward.png
└── icons/
    ├── icon-180.png
    ├── icon-192.png
    └── icon-512.png
```

### Development
See `copilot-instructions.md` for detailed architecture, state management, audio system, and development guidelines.

## Troubleshooting

**Audio not playing**: Tap screen once—browsers require user interaction to enable Web Audio API

**State lost on iPad**: Ensure app is added to home screen and launched from there (not Safari tab)

**Grid doesn't fill screen**: Refresh or rotate device to trigger grid recalculation

**Timer not counting down**: Check browser console—service worker may need update

**Daily reset not working**: Verify device time zone is set correctly

## License
MIT