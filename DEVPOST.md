# Devpost Submission Kit — First Five Feet

Copy-paste ready for **GenHacks Open** (due Dec 26, 2026 at 5:00 PM EST) and **ForgeHacks December 2026** (due Dec 27, 2026 at 12:00 PM ET).

**Team:** Abishek Mohan, Faiz Khan, Sarthak Bagal

---

## Project Title
**First Five Feet**

## Short Tagline (under 140 chars)
Photograph your home to see what wildfire embers would light first — multi-model AI + 3D simulation of 20,000 blowing embers.

## Recommended Tracks
- **GenHacks Open:** `Healthcare & Environmental` or `Open`
- **ForgeHacks Dec 2026:** `AI for Social Good`

---

## Inspiration
Most homes lost to wildfire aren't destroyed by the main wall of flames — they're ignited by wind-blown **embers** landing on dry leaves, mulch, firewood, or shrubs in the **first five feet** around the house. Homeowners and communities (including wooded neighborhoods across Forsyth County / Cumming, Georgia and the Southeast) hear *"clear your defensible space,"* but rarely see what that actually means for *their* specific walls.

We built **First Five Feet** so anyone can snap a phone photo of their home, see which items inside five feet would catch first, and watch a live 3D before-and-after replay of 20,000 simulated embers.

---

## What It Does
1. **Scroll Story Introduction:** Immediately demonstrates how wind carries embers into the five-foot zone around a 3D Blender house.
2. **Multi-Model Hazard Detection (Zero Blind Trust):**
   - **Find:** Qwen 3.8 27B via **Groq** scans the photo and proposes flammable items within the five-foot zone with bounding boxes.
   - **Independent Second Opinion:** **CLIP ViT-B/32**, running privately inside the browser, checks each box *without being told the first answer* and flags disagreements.
   - **Exact Outlines:** **SlimSAM** (in-browser) traces the real shape of each hazard.
3. **Photo-to-3D & Real-World Measurement:**
   - **Depth Anything V2** (in-browser) estimates depth from a single photo, and four wall corners calibrate real distances in **feet**.
   - Also includes a custom **3D Blender house model** (`house.glb`) so anyone can test immediately without uploading a photo.
4. **20,000-Ember Physics Simulation & Ranked Fix List:**
   - Simulates **20,000 embers** from five wind directions, bouncing or sticking based on material properties.
   - Ranks the exact fixes to tackle first purely from the simulation (never from an LLM).
5. **Interactive 3D Before/After Replay, Quantified Risk Drop & Shareable Plan:**
   - Drag around the 3D house, tick off fixes (like moving firewood or clearing shrubs), and watch embers land again in real time alongside a live **simulated ignition-reduction meter** (computed directly from the physics tally, e.g. *0% → 64% → 100% fewer ignitions*).
   - Click **`Copy action plan`** to copy a clean homeowner checklist (ranked fixes, % of simulated ignitions, time estimates, and Georgia Firewise / CAL FIRE links) ready to text or share with neighbors and HOAs.
   - Click **`Use today's wind`** → **`Try Cumming, GA`** (or type any town) to pull live local wind gusts and direction via **Open-Meteo**.

---

## How We Built It (Required Disclosures)
- **3D & Frontend:** React 19, TypeScript, Vite, Three.js (MIT), Google Draco decoder (Apache 2.0), Archivo and Libre Caslon Text fonts
- **Blender Example Model:** `blender/house.py` generates `house.glb`, depth map, hazard masks, and rendered preview
- **AI / Vision Models:**
  - **Groq API:** `Qwen 3.8 27B` for photo hazard detection (photo is kept only in memory, never saved; malformed outputs dropped)
  - **In-Browser Transformers (Web Worker):** `CLIP ViT-B/32` (MIT) independent second opinion, `SlimSAM` (Apache 2.0) segmentation outlines, `Depth Anything V2 Small` (Apache 2.0) monocular depth
- **Live Weather:** Open-Meteo geocoding & wind forecast API (only town name sent)
- **Backend & Tests:** Hono, Zod, Node.js, Vitest (`18/18` passing tests)
- **Safety / Disclaimers:** Ranks what to fix first; does *not* certify whether a house would survive a wildfire. Includes links to **Georgia Forestry Commission: Firewise USA** and **CAL FIRE** defensible space guidance.

---

## 2-Minute Demo Video Script
> Open **http://localhost:5174** (full screen, 100% zoom). Read slowly and calmly!

1. **0:00 – 0:25 | Opening Scroll Story**
   - *"Most homes lost to wildfire are lit by blowing embers landing in the first five feet around the walls. First Five Feet lets you photograph your home and see what would catch first."*
   - Slowly scroll down the opening ember story to the bottom, then click **`Use the example house`**.
2. **0:25 – 0:55 | Hazards & 5-Foot Line**
   - Show the pink five-foot line and click 1–2 flags on the house so judges see why each item matters.
   - *"This example is a real 3D Blender model. For your own photo, Groq Qwen 3.8 27B finds hazards, CLIP in the browser gives an independent second opinion, SlimSAM outlines the shapes, and Depth Anything V2 turns the photo into 3D."*
3. **0:55 – 1:15 | Ranked Fix List**
   - Click **`See what to fix first`**. Click through 2–3 ranked fixes.
   - *"The ranking comes strictly from simulating 20,000 embers from five wind directions — never from a language model."*
4. **1:15 – 1:50 | 3D Ember Replay & Live Local Wind**
   - Click **`Watch the embers`**. Drag around the 3D house while embers land.
   - Tick off **1–2 fixes** (or **`Fix everything`**) so judges literally watch the fire disappear!
   - Click **`Use today's wind`** → **`Try Cumming, GA`** to show live local wind gusts powering the simulation.
5. **1:50 – 2:00 | Wrap**
   - Open **`How it works`** for 2 seconds to show the honest safety disclaimer & Firewise / CAL FIRE links.
   - *"Simple to use, privacy-first, built for community preparedness. Thank you!"*

---

## Submission Checklist
- [x] The app runs cleanly at `http://localhost:5174` with Groq photo reader enabled
- [x] Zero API keys committed (`.env` files are gitignored)
- [x] All libraries, APIs, and AI models explicitly disclosed
- [ ] Record 2-minute demo video and upload (YouTube/Loom)
- [ ] Submit to **GenHacks** before **5:00 PM EST today (Dec 26)**
- [ ] Submit to **ForgeHacks** before **12:00 PM EST tomorrow (Dec 27)**
