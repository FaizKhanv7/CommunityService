# Devpost Submission Kit — Threshold · Forsyth County

Copy-paste ready for **GenHacks Open** (due Dec 26, 2026 at 5:00 PM) and **ForgeHacks December 2026** (due Dec 27, 2026 at 12:00 PM ET).

---

## Project Title
**Threshold · Forsyth County**

## Short Tagline (under 140 chars)
Verified AI + 3D emergency training simulator built for Forsyth County, GA CERT volunteers, dispatchers, and community preparedness.

## Recommended Tracks
- **GenHacks Open:** `Open` (or `AI, Agentic Systems, Cybersecurity, and Dev Tools`)
- **ForgeHacks Dec 2026:** `AI for Social Good`

---

## Inspiration
Community volunteers, CERT teams, and small/local departments in **Forsyth County / Cumming, Georgia** don't have access to expensive VR emergency training simulators. Yet when a fire breaks out during a Saturday community food drive or a neighbor smells gas, the first few minutes of decision-making — *go in, hold for fire, contain, or ask the caller more* — save lives.

At the same time, raw LLM wrappers are dangerous in safety-critical settings because models hallucinate rooms, hazards, and quotes. We built **Threshold · Forsyth County** to bridge real local community preparedness with a **verified, anti-hallucination AI pipeline**.

---

## What It Does
1. **Interactive Forsyth County Staging Map** (Leaflet + OpenStreetMap):
   - Displays **real public Forsyth County emergency & civic hubs** (Fire Dept HQ, Sheriff's Office HQ, CERT / North Precinct, Northside Hospital Forsyth, Cumming City Hall, Central Park Rec Center, Fowler Park) with public addresses and non-emergency lines.
   - Maps **fictional training drill zones** across Cumming & Forsyth County with straight-line distance to the closest hubs. Clicking **Load drill in 3D** jumps straight into the building simulator.
   - **Privacy & safety by design:** Zero real private residences are mapped or looked up, so the tool cannot be misused to case real homes.
2. **Real-Time 3D Building & Hazard Routing** (React Three Fiber / Three.js):
   - Renders multi-storey fictional buildings, active hazards (fire, smoke, gas, electrical, collapse), people inside, and locked/blocked doors.
   - Computes weighted optimal entry and exit routes from every door and window — plus a first-person **Walk the route** mode with smoke visibility loss.
3. **Practice vs. Plan Mode + Live Caller Updates**:
   - Trainees read the 911 transcript, inspect the 3D model, choose an action and entry door, and get an immediate debrief (`Exact match`, `Right call`, or `Compare reasoning`).
   - Pressing **Caller has an update** streams new facts into the call and re-routes the plan live.
   - Includes a community-service scenario: **Food drive kitchen fire, seniors in reading room**.
4. **Verified Dual-Model AI Pipeline (Not a Thin Wrapper)**:
   - **Speech-to-text:** Speak a custom 911 call directly into the mic using **Groq `whisper-large-v3-turbo`**.
   - **Structured call parsing & briefing:** **Groq `openai/gpt-oss-120b`** (with Anthropic Claude fallback) parses messy calls into structured facts and writes concise radio briefings.
   - **Quote Guard (anti-hallucination layer):** Every AI-extracted fact must match an exact caller quote in the transcript, and every briefing line must cite real fact IDs or the floor plan. Ungrounded claims are **automatically dropped and counted** in the live **Verified / Rejected** strip.
   - **Deterministic safety core:** Four fixed viewpoints + graph routing always own the final decision and routes. If the AI is offline or fails, built-in keyword rules take over seamlessly.
5. **Spoken Radio Briefing**:
   - One-click **Read briefing aloud** uses the browser's Web Speech API (`speechSynthesis`) so teams can hear radio-style callouts immediately.
6. **Built-in Judge Guide & Demo Script**:
   - Click **Guide & demo** in the top header for the architecture diagram, interactive 2-minute presenter script, and Forsyth County non-emergency contacts.

---

## How We Built It
- **Frontend:** React 19, Vite, TypeScript, Three.js, `@react-three/fiber`, `@react-three/drei`, Leaflet + OpenStreetMap tiles, `@fontsource/barlow`, Web Speech API (`speechSynthesis`), `MediaRecorder`
- **Backend:** Hono, `@hono/node-server`, Zod, `tsx` (streaming NDJSON stage updates)
- **Testing:** Vitest (`27` automated tests verifying floor plan geometry, quote grounding, route blocking, community scenarios, and hallucination rejection)
- **AI Providers:**
  - **Groq API:** `openai/gpt-oss-120b` (structured JSON call parsing & briefings) + `whisper-large-v3-turbo` (voice 911 transcription)
  - **Anthropic SDK:** Optional Claude support (`@anthropic-ai/sdk`) for call parsing and floor-plan image tracing

---

## Challenges We Ran Into
- **Preventing AI hallucinations in emergency routing:** We solved this by separating AI *language extraction* from deterministic *graph routing and rule decisions*, adding exact substring verification (`verifyFacts` & `groundedLine`) and a live UI counter showing dropped AI statements.
- **Balancing local realism with safety:** To serve Forsyth County / Cumming, GA authentically without exposing private homes, we mapped only **public civic/emergency landmarks** on OpenStreetMap and kept every drill floor plan fictional.
- **Dual-path reliability:** When we tested our new community food-drive scenario, Groq caught "six seniors with walkers" immediately while the offline regex parser missed "seniors" and "volunteer." We expanded the fallback rules and locked it down with a regression test.

---

## 2-Minute Demo Video Script
> Tip: Record at 1280×720 or 1920×1080. Keep the browser zoomed to 100%, close unused tabs, and keep **AI on · Groq** visible in the top bar.

1. **0:00–0:20 — Hook (Forsyth County Community Need)**
   - Open `http://localhost:5173`. Show **Threshold · Forsyth County** and mention **Guide & demo**.
   - *"Volunteer CERT teams and community centers in Forsyth County can't afford expensive VR simulators. Threshold lets anyone train on 911 triage, local staging, and 3D routing right in the browser."*
2. **0:20–0:50 — Interactive Forsyth County Map**
   - Click **Forsyth map**. Point at real public hubs (Fire HQ, Sheriff HQ, CERT North Precinct, Northside Hospital Forsyth) and dashed distance lines.
   - Click the **Food drive kitchen fire drill** marker → click **Load drill in 3D**.
   - *"Public hubs are real for local context, while every drill building is fictional so no real private homes are exposed."*
3. **0:50–1:25 — Community Service Drill + 3D Walk + Radio Briefing**
   - Choose a decision & door in Practice mode → click **Compare with the plan** (show the `Exact match` / `Right call` badge).
   - Click **Walk the route** to move through the 3D community center in smoke.
   - Exit walk mode → click **Caller has an update** → watch the blocked delivery door reroute live.
   - Open **Briefing** tab → click **Read briefing aloud**.
4. **1:25–1:55 — Live Voice AI + Anti-Hallucination Proof**
   - Switch incident to **Your own call**.
   - Click **Speak call** and say: *"There is smoke in the garage, my dad is stuck in the living room, and the front door is locked."* (Or click **Load sample call** as a backup.)
   - Click **Build the plan** → point at the green **`Verified · N quote-checked / 0 rejected`** strip.
   - *"Groq Whisper transcribes the voice call, Groq gpt-oss-120b extracts quotes, and our verifier throws out any claim not verbatim in the call—deterministic rules always own the decision."*
5. **1:55–2:00 — Close**
   - Show the **Guide & demo** modal briefly for 2 seconds and wrap up: *"Built for Forsyth County, ready for any community. Thank you!"*

---

## GenHacks Disclosure Checklist
- [x] Open-source libraries listed in README & Devpost (`React`, `Vite`, `Three.js`, `Leaflet`, `OpenStreetMap`, `Hono`, `Zod`, `Vitest`)
- [x] AI tools/APIs listed (`Groq openai/gpt-oss-120b`, `Groq whisper-large-v3-turbo`, optional `Anthropic SDK`)
- [x] **No API keys committed** (`.env` is gitignored — verify with `git status` before pushing!)
- [ ] **Demo video uploaded** (YouTube/Loom public or unlisted)
- [ ] **Public GitHub repo link** updated with latest push
- [ ] **Submitted on GenHacks Devpost before 5:00 PM EST today (Dec 26)**
- [ ] **Submitted on ForgeHacks Devpost before 12:00 PM EST tomorrow (Dec 27)** — document specifically what was added during the Dec 20–27 hackathon window.
