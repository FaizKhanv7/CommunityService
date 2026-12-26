# First Five Feet

![First Five Feet — Before and After](video/thumbnail-split.jpg)

Photograph your home and see what wildfire embers would light first. **First Five Feet** marks flammable items within five feet of your walls, ranks what to fix first using a 20,000-ember physics simulation, and lets you watch the embers land in 3D before and after you make fixes.

**Built by Abishek Mohan, Faiz Khan, and Sarthak Bagal** (Forsyth County / Cumming, GA).

> **Note:** First Five Feet ranks what to fix first using simplified material estimates. It cannot tell you whether a house would survive a wildfire and is not a substitute for a fire department inspection.

---

## Why It Matters
- **Up to 90% of homes lost to wildfire are ignited by wind-blown embers**, not the main wall of flames (IBHS research).
- **Over 50% of Georgia's 2,300–3,500+ annual wildfires start from escaped debris burning** — yard leaf piles, brush burns, and dry pine straw (Georgia Forestry Commission).
- **Forsyth County, GA** sits in a high-risk wildland–urban interface where dense woods meet suburban neighborhoods.
- Clearing dry fuel out of the **first five feet (Zone 0)** around exterior walls cuts ignition risk dramatically.

---

## Run It

Needs Node 22.9 or newer.

```bash
cd first-five-feet
npm install
npm run dev
```

Open **http://localhost:5174** and click **Use the example house** — no API key needed!

To analyze your own house photos, copy `first-five-feet/.env.example` to `first-five-feet/.env`, add a free [Groq API key](https://console.groq.com/keys), and restart.

```bash
cd first-five-feet
npm test       # Run 18 automated geometry, hazard & ember simulation tests
npm run build  # Typecheck + production build
```

---

## How It Works

`photo → find hazards → second opinion → outline → measure in feet → blow 20,000 embers → rank fixes`

| Step | Where | What it does |
| --- | --- | --- |
| **Find** | `first-five-feet/server/groq.ts` | **Qwen 3.8 27B on Groq** lists things that could burn with bounding boxes (photo kept in memory only; malformed outputs dropped) |
| **Second opinion** | `first-five-feet/src/vision.worker.ts` | **CLIP ViT-B/32** (in-browser) names each box independently without being told the first answer and flags disagreements |
| **Outline** | `first-five-feet/src/vision.worker.ts` | **SlimSAM** (in-browser) traces the exact shape of each hazard |
| **Measure** | `first-five-feet/shared/geometry.ts`, `scene.ts` | Four wall corners + **Depth Anything V2 Small** (in-browser) convert the photo to 3D distances in **feet** |
| **Simulate** | `first-five-feet/shared/embers.ts` | **20,000 embers** across 5 wind directions bounce or stick based on material hold/ignition estimates |
| **Rank & Replay** | `first-five-feet/src/ReplayScreen.tsx`, `model.ts` | Deterministic simulation ranks fixes and drives the live **`% fewer ignitions`** meter in 3D before/after replay |
| **Live Wind** | `first-five-feet/src/WindControl.tsx` | **Open-Meteo** pulls real-time gusts & wind direction (including a 1-click **Cumming, GA** preset) |
| **Action Plan** | `first-five-feet/src/App.tsx` | One-click **Copy action plan** generates a shareable homeowner checklist with Georgia Firewise USA & CAL FIRE links |

For full technical notes, see [first-five-feet/README.md](first-five-feet/README.md).

---

## Credits & Disclosures
- **Example 3D House:** Custom Blender model (`first-five-feet/blender/house.py`)
- **3D & Frontend:** React 19, TypeScript, Vite, Three.js (MIT), Google Draco decoder (Apache 2.0), Archivo font
- **Models:** Qwen 3.8 27B (via Groq API), Depth Anything V2 Small (Apache 2.0), SlimSAM (Apache 2.0), CLIP ViT-B/32 (MIT)
- **Weather & Backend:** Open-Meteo API, Hono, Zod, Node.js, Vitest
- *AI coding tools were used for development support.*
