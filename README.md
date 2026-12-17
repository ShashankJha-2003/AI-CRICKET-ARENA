# AI VIRTUAL CRICKET ARENA

**Your Moves. Your Shots. Your Stadium.**

An AI-powered, 100% offline-capable 3D virtual cricket simulator built for continuous school exhibition play. Visitors bat and bowl using real-time webcam hand & arm movements (MediaPipe Tasks Vision) **or** Keyboard & On-Screen Button controls, rendered in 3D with Three.js and voiced by bilingual Hindi & English Indian commentators.

---

## Tech Stack

- **Build Tool & Local Host:** Vite 8 (Vanilla JavaScript ES6+ modules, split production chunks)
- **3D Rendering:** Three.js (`WebGLRenderer`, ACESFilmic tone mapping, PMREM lighting, instanced stadium, 12-cricketer multi-joint cast, live 3D Jumbotron)
- **AI Vision / Motion Tracking:** `@mediapipe/tasks-vision` (`HandLandmarker` single-hand optimized + `PoseLandmarker`, locally hosted WASM & `.task` models)
- **Animations:** GSAP (camera choreography, UI transitions, bat swing arcs, auto-pruned tween memory)
- **Audio & Indian Commentary:** Web Audio API procedural stadium SFX + Local Windows WinRT Studio Indian Voice Engine (`/api/tts` with 3-band Broadcast EQ/Compressor) + Browser `speechSynthesis` fallback
- **Persistence:** Browser `LocalStorage` (Leaderboard & preferences — zero personal data collected or uploaded)

---

## Exhibition Hardware & Performance Targets

- **Display Resolution:** `1280×720` (HD) or `1920×1080` in **Fullscreen Mode**
- **3D Rendering Target:** `60 FPS` (DPR capped at `1.5×` High / `1.0×` Balanced, `1024×1024` single-frustum shadow map, automatic pause when browser tab is hidden)
- **AI Vision Target:** Independent camera-driven loop (`640×480 @ 30 FPS`), single-hand tracking (`numHands: 1`), adaptive AI FPS throttling (`15–30 AI FPS`) to protect 60 FPS 3D rendering, `280ms` brief hand-occlusion grace window
- **Privacy & Security:** All webcam video stays strictly in browser RAM — never recorded, saved, or uploaded.

---

## 100% Offline Support (Zero External CDNs)

Every runtime asset is bundled or hosted locally under `public/` and copied into `dist/` during the production build:

- **MediaPipe Hand Model:** `public/models/hand_landmarker.task` (~7.8 MB)
- **MediaPipe Pose Model:** `public/models/pose_landmarker_lite.task` (~5.8 MB)
- **MediaPipe WASM Runtime:** `public/models/wasm/vision_wasm_internal.{js,wasm}` & `vision_wasm_module_internal.{js,wasm}`
- **JavaScript & CSS Bundles:** Locally compiled by Vite (`dist/assets/index-*.js`, `three-*.js`, `mediapipe-*.js`, `gsap-*.js`, `index-*.css`)
- **Typography:** Local system sports display & UI font stacks (zero external Google Fonts requests)
- **Textures, Faces, Stadium & Audio:** Procedurally generated locally in memory + local Windows OneCore voices (`Microsoft Ravi en-IN`, `Microsoft David`, `Microsoft Mark`) via Vite's local `/api/tts` middleware.

---

## Installation, Production Build & Local Exhibition Hosting

### Prerequisites

- **Node.js** `v18+` (verified on `v22.13.1`)
- **npm** `v9+`
- **Browser:** Google Chrome or Microsoft Edge (WebGL 2 + `getUserMedia` webcam API)
- **Camera:** Front-facing laptop webcam or USB webcam (`640×480` @ 30 FPS)

### Quick Start (Exhibition Production Mode)

1. **Install dependencies (requires internet once during initial setup):**

   ```bash
   npm install
   ```

2. **Build and launch the local production exhibition server in one command:**

   ```bash
   npm run exhibition
   ```

   *(Equivalently, run `npm run build` followed by `npm run preview`.)*

3. **Open the local exhibition URL in Chrome or Edge:**

   ```text
   http://localhost:4173/
   ```

   > **Important:** Always use `http://localhost:4173/` (not a raw LAN HTTP IP) on the exhibition machine, because browsers require `localhost` or `HTTPS` to grant `navigator.mediaDevices.getUserMedia()` webcam permissions.

4. **Development mode (hot reload while editing):**

   ```bash
   npm run dev
   ```
   Opens at `http://localhost:5173/`.

---

## Fullscreen & Kiosk Setup

### Option A: In-App Fullscreen Toggle (Recommended)
- Click the **`⛶ FULLSCREEN`** button in the top-right bar of the **Main Menu** or **Game HUD** (or press **`F11`**).
- Click **`EXIT FULLSCREEN`** or press **`Esc`** to return to the desktop.

### Option B: Unattended Exhibition Kiosk Launch (Windows Chrome / Edge)
After starting `npm run preview` in a terminal, launch Chrome in locked `1280×720` fullscreen kiosk mode:

```powershell
Start-Process "chrome.exe" "--kiosk --window-size=1280,720 --autoplay-policy=no-user-gesture-required http://localhost:4173/"
```

*(Press `Alt + F4` to exit Chrome kiosk mode.)*

---

## Multi-Visitor Exhibition Reset Workflow

Built for continuous back-to-back school exhibition visitors without memory leaks or camera heat buildup:

1. **Automatic Camera Power-Save:** As soon as a visitor finishes a 6-delivery Batting or Bowling Challenge and reaches the **Match Summary (Game Over)** screen — or returns to the **Main Menu** — webcam capture and MediaPipe inference stop automatically while keeping loaded AI models warm in RAM for instant restart.
2. **One-Click `NEXT VISITOR` Reset:** Clicking **`NEXT VISITOR`** on the **Match Summary** screen or **Game HUD** top bar immediately:
   - Stops any active webcam stream & releases camera hardware cleanly
   - Resets gesture recognizer state, motion trail, and practice calibration flags
   - Clears temporary GSAP animations, VFX particles, stumps, fielders, and active commentary speech
   - Resets scoring deduplication state and auto-advances the guest badge (`VISITOR 02`, `VISITOR 03`, ...) so consecutive visitors keep separate Leaderboard records
   - Returns cleanly to the Main Menu ready for the next visitor.

---

## Control Modes (Webcam Gesture + Keyboard & Buttons)

Switch seamlessly between **Webcam Gesture Mode** and **Keyboard & Buttons Mode** from the Main Menu, Mode Briefing, Settings, or live Game HUD:

### Webcam Gesture Mode
- **Batting Gestures:** Natural swings in front of the webcam (`Straight Drive`, `Cover Drive`, `Square Cut`, `Pull Shot`, `Sweep Shot`, and smart `Helicopter Shot` vs Yorkers — or lock any specific shot using the HUD Shot Selector bar).
- **Bowling Gestures:** Overarm bowling actions (`Fast Ball`, `Slow Ball`, `Yorker`, `Bouncer`, `Spin Variation`).
- **Calibration:** Select Left/Right dominant hand, check 4-point framing guide, adjust sensitivity, and test swings before stepping onto the pitch.

### Keyboard & On-Screen Button Mode (Fallback / Quick Demo)
- **Batting / Practice Keys:** `W` / `↑` / `Space` (Straight Drive), `D` / `→` (Cover Drive), `E` (Square Cut), `A` / `←` (Pull Shot), `S` / `↓` (Sweep Shot), `H` (Helicopter Shot), `Q` or hold `Shift` (Lofted Power), `P` (Pause/Resume), `R` (Restart).
- **Bowling Keys:** `1` / `W` (Fast Ball), `2` / `S` (Slow Ball), `3` / `E` (Yorker), `4` / `Q` (Bouncer), `5` / `Space` (Spin), `A` / `←` & `D` / `→` (Shift Aim Line), `R` (Restart).

---

## Bilingual Indian Commentary (Hindi & English)

- Toggle language live between **English (`EN`)** and **Hindi (`हिन्दी`)** and cycle between **4 distinct Indian commentator tones** (`AAKASH-VANI`, `TRACER BULLET`, `VOICE OF CRICKET`, `DESI SWAG`, plus `ALL-STAR PANEL` rotation) right from the HUD or Settings.
- Running via `npm run preview` or `npm run dev` automatically enables the local Windows WinRT Studio Voice server (`/api/tts`) for authentic Indian voices (`Microsoft Ravi en-IN`) offline; non-Windows hosts automatically fall back to browser Web Speech voices.

---

## Exhibition Pre-Flight Live Webcam Sign-Off Checklist

Before opening your exhibition booth to students, verify both modes physically in front of the actual webcam at `http://localhost:4173/`:

1. **Camera Calibration:** Open **Batting Mode → Camera Calibration → Start Camera**. Confirm `CAMERA CONNECTED`, `HAND DETECTED`, and `PLAYER READY` turn green with your upper body and hand visible under booth lighting.
2. **Live Virtual Batting Test:** Enter Batting HUD and play a full 6-delivery over using hand swings only (verify straight/pull/cover swings trigger once per ball, hit physics respond, scoreboard updates, and Match Summary stops the camera).
3. **Live Virtual Bowling Test:** Click **`NEXT VISITOR`**, enter **Bowling Mode**, start camera, and bowl a full 6-delivery spell with arm bowling motions (verify ball release, bounce, batsman reaction, stumps animation on wickets, and Match Summary).
4. **Performance Check:** Verify HUD displays steady FPS (switch **Settings → Graphics Quality → Balanced** on low-power integrated-GPU laptops if needed).

---

## Troubleshooting

| Issue | Solution |
| --- | --- |
| **Webcam permission denied** | Click the camera icon in Chrome/Edge's address bar → **Allow**, then click **Retry Camera**. Ensure the URL is `http://localhost:4173/`. |
| **Hand flickers or drops out** | Face a light source (avoid bright windows directly behind the visitor), stand ~1.2–1.8m from the webcam, and ensure upper body + hand are inside the framing guide. |
| **Low FPS on older laptop** | Open **Settings → Graphics Quality → Balanced** (disables real-time shadows and caps DPR to `1.0×`). AI inference automatically throttles down to keep 3D smooth. |
| **No sound or commentary** | Click anywhere on the page once (browser autoplay policy), confirm **SOUND: ON** on the Main Menu, and test voices via **Settings → Test Voice**. |
| **Leaderboard crowded during exhibition** | Open **Leaderboard → Reset Leaderboard** to clear `LocalStorage` cleanly between exhibition sessions. |

---

## Project Architecture

```text
.
├── index.html
├── package.json
├── vite.config.js
├── scripts/
│   └── localTtsPlugin.js          # Local Windows WinRT Indian Studio Voice middleware (dev & preview)
├── public/
│   └── models/
│       ├── hand_landmarker.task   # Local offline MediaPipe Hand model
│       ├── pose_landmarker_lite.task # Local offline MediaPipe Pose model
│       └── wasm/                  # Local offline MediaPipe WASM binaries
└── src/
    ├── ai/                        # Camera, HandTracker (1-hand), PoseTracker, GestureRecognizer, AIProcessor
    ├── audio/                     # Web Audio SFX/ambience + Bilingual Indian Commentary Engine
    ├── game/                      # GameEngine, GameState, Batting, Bowling, BallPhysics, Scoring, KeyboardControls
    ├── scene/                     # SceneManager, Stadium, 12-player Cast, Faces, Bat, Ball, Animations
    ├── ui/                        # Menu, ModeIntro, CameraSetup, Scoreboard HUD, GameOver, Leaderboard, Settings, Feedback
    ├── utils/                     # Constants, Fullscreen/Storage/Math helpers
    ├── main.js                    # Application bootstrap & exhibition kiosk lifecycle wiring
    └── style.css                  # Broadcast sports glassmorphism UI + 1280×720 responsive polish
```
