# Devpost & 3-Minute Demo Video Kit — First Five Feet

Copy-paste ready for **GenHacks Open** (due Dec 26, 2026 at 5:00 PM EST) and **ForgeHacks December 2026** (due Dec 27, 2026 at 12:00 PM ET).

**Team:** Abishek Mohan, Faiz Khan, Sarthak Bagal

---

## Why This Matters Right Here in Forsyth County / Cumming, GA
Even if you haven't seen a massive California-style wildfire in your own neighborhood:
- **Georgia averages 2,300–3,500+ wildfires every year** (Georgia Forestry Commission).
- **Over 50% of Georgia wildfires start from escaped debris burning** — mostly backyard leaf piles, brush burns, and pine straw catching a gust of wind.
- **Forsyth County is classified as high wildfire risk** nationally due to dense wooded areas meeting suburban neighborhoods (the wildland–urban interface), dry spells, and National Weather Service Fire Danger Statements.
- **Up to 90% of homes lost to wildfire are lit by flying embers — not the main wall of flames** (IBHS). When combustible material (like pine straw, mulch, or firewood) covers >25% of the **first five feet** around a house, risk rises sharply — and clearing that 5-foot border cuts ignition risk in half.
- **Plus:** First Five Feet works for **any homeowner anywhere** (Georgia Firewise USA + CAL FIRE guidance + live wind for any town via Open-Meteo).

---

## 3-Minute Demo Video Script (Exact Hackathon Structure)

> **Intro clip:** Drop **`video/intro-10s.mp4`** right at `0:00 – 0:10`, then cut straight into your live screen recording on **http://localhost:5174** (Loom / Picture-in-Picture style works great!).
> **Speed tip:** If uploading a custom photo takes ~10 seconds to analyze, speed that clip up `3×–4×` in CapCut / iMovie / DaVinci so there is zero dead air.

| Segment | Time | Visual on Screen | What to Say (Read Calmly) |
| --- | --- | --- | --- |
| **1. Hook & Problem** | `0:00 – 0:10` | **AI 10-second intro video (`video/intro-10s.mp4`)** — embers drifting onto Georgia pine straw → clear 5-foot stone border | *(Voiceover over clip)* "Up to 90% of homes lost in wildfires aren't burned by the main fire front — they're lit by wind-blown embers landing in the first five feet around the walls." |
| **1. Hook & Problem** | `0:10 – 0:30` | Quick cut to presenter / **First Five Feet** scroll story opening on `http://localhost:5174` | "And this isn't just a California problem. Here in Georgia, we average over 2,300 wildfires a year — more than half sparked by backyard leaf piles and pine straw — and Forsyth County sits in a high-risk area where woods meet neighborhoods. Homeowners are told to 'clear defensible space,' but nobody can tell what that actually means for *their* house." |
| **2. The Solution** | `0:30 – 0:45` | Scroll smoothly down the intro ember story on `http://localhost:5174`, stopping at *"What would they find at your house?"* | "So we built **First Five Feet** — an AI and 3D ember-simulation app where you photograph your home, see which things within five feet would catch fire first, and watch the exact fixes drop your risk before a fire ever happens." |
| **3. Live Product Demo** | `0:45 – 1:05` | Click **`Use the example house`**. Show the pink 5-foot line and click 1–2 flags (e.g., firewood / shrubs). | "You can upload your own photo or try our 3D Blender example house right away. The pink line marks five feet from the wall — every flag shows something embers could ignite and *why* it matters." |
| **3. Live Product Demo** | `1:05 – 1:25` | Click **`See what to fix first`**. Click 2–3 ranked fixes, then click **`Copy action plan`**. | "Instead of guessing where to start, we simulate 20,000 embers from five wind directions to rank the highest-risk jobs first. One click copies a shareable homeowner checklist you can text to a neighbor, parent, or HOA — with Georgia Firewise and CAL FIRE links." |
| **3. Live Product Demo** | `1:25 – 2:00` | Click **`Watch the embers`**. Drag around the 3D house. **Tick off 1–2 fixes** (show the live `% fewer ignitions` bar drop!). Click **`Use today's wind` → `Try Cumming, GA`**. | "Now watch it happen in 3D. As I tick off each fix, the physics simulation recomputes the real drop in ignitions — watch it go down live. We can even pull today's real wind gusts right here in **Cumming, Georgia** from Open-Meteo to test conditions on your own street." |
| **4. Tech Stack & Architecture** | `2:00 – 2:30` | Open **`How it works`** dialog (briefly flash the repo / architecture summary or stay on the 3D view). | "This isn't a thin API wrapper. First, **Qwen 3.8 27B on Groq** detects flammable items in the photo. Second, **CLIP** runs privately *inside the browser* for an independent second opinion — flagging any disagreement. **SlimSAM** outlines exact shapes, **Depth Anything V2** converts the photo into 3D measured in feet, and our **deterministic 20,000-ember physics simulation** owns the ranking — never a language model." |
| **5. Future Vision & Wrap-up** | `2:30 – 3:00` | Quick back-to-home shot or full clean 3D house with fixes checked (`100% fewer ignitions`). | "Next, we want to partner with local Firewise USA neighborhoods and Forsyth County community programs to scan whole streets, add multi-house radiant-heat spread, and generate printable HOA checklists. Free to try, privacy-first, and built to help real communities prevent fires before they start. Thanks for watching!" |

---

## Devpost Copy-Paste Text

### Project Title
**First Five Feet**

### Short Tagline (under 140 chars)
Photograph your home to see what wildfire embers would light first — 4-model AI + 3D physics replay of 20,000 blowing embers.

### Recommended Tracks
- **GenHacks Open:** `Healthcare & Environmental` (or `Open`)
- **ForgeHacks Dec 2026:** `AI for Social Good`

### Inspiration
Research from IBHS shows wind-driven embers ignite **up to 90%** of homes lost to wildfire — usually in the **first five feet (Zone 0)** around exterior walls. This matters across the Southeast too: the **Georgia Forestry Commission** reports **2,300–3,500+ wildfires per year**, with **over 50% caused by escaped debris burning** (yard leaf piles and dry pine straw), and **Forsyth County** faces high wildfire exposure where dense woods meet suburban neighborhoods. Homeowners hear *"clear your defensible space,"* but rarely see what that means for *their* specific walls.

### What It Does
1. **Scroll Story Intro:** Explains how embers travel ahead of a fire and land inside the five-foot perimeter.
2. **Dual-Check Multi-Model Vision:**
   - **Groq (`Qwen 3.8 27B`)** detects flammable objects and boxes on a homeowner's photo.
   - **In-browser `CLIP ViT-B/32`** runs an independent second opinion without seeing the first answer and flags disagreements.
   - **In-browser `SlimSAM`** traces exact shapes; **in-browser `Depth Anything V2 Small`** estimates depth to measure real distances in **feet**.
3. **20,000-Ember Physics Simulation:** Simulates 20,000 embers across 5 wind directions and ranks fixes strictly from the simulation — never from an LLM.
4. **3D Before/After Replay + Live Local Wind:** Built-in **Blender 3D house (`house.glb`)** (plus photo-to-3D for user uploads) with a live **simulated ignition-reduction meter** (`X% fewer ignitions`) and **1-click live wind via Open-Meteo** (including a **Cumming, GA** preset).
5. **Shareable Action Plan:** **Copy action plan** creates a ready-to-text homeowner checklist with ranked fixes, `% of simulated ignitions`, time estimates, and **Georgia Forestry Commission Firewise USA** & **CAL FIRE** links.

### Built With (GenHacks Disclosures)
- **Frontend & 3D:** React 19, TypeScript, Vite, Three.js (MIT), Google Draco (Apache 2.0), Blender (`blender/house.py`), Archivo font
- **AI / Vision Models:** Groq API (`Qwen 3.8 27B` — photo kept only in memory), `CLIP ViT-B/32` (MIT), `SlimSAM` (Apache 2.0), `Depth Anything V2 Small` (Apache 2.0)
- **Weather & Backend:** Open-Meteo API, Hono, Zod, Node.js, Vitest (`18/18` tests)

### Video Production Checklist
- [ ] Put `video/intro-10s.mp4` at the start (`0:00 – 0:10`)
- [ ] Keep total video **≤ 3:00** (cut at `2:55` to be safe!)
- [ ] Upload to **YouTube as "Unlisted"**
- [ ] Double-check GitHub link & team members (`Abishek Mohan`, `Faiz Khan`, `Sarthak Bagal`)
- [ ] Submit to **GenHacks** before **5:00 PM EST today (Dec 26)**
- [ ] Submit to **ForgeHacks** before **12:00 PM EST tomorrow (Dec 27)**
