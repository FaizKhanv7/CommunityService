# First Five Feet

**Tagline:** Photograph your home, see what goes first in six kinds of disaster, and get the fixes in order.

**Track:** AI for Social Good

## The problem

A lot of what causes trouble at home in a disaster is ordinary stuff sitting by the wall. California's Department of Insurance says embers, not the main fire front, are the leading cause of home ignitions in a wildfire, and it recommends keeping the first five feet around a house clear of anything that burns. FEMA's hurricane sheet tells people to clear drains and gutters and to secure outdoor furniture or bring it inside.

That advice is free and easy to find. It also comes as a separate checklist for every kind of disaster, and each list is the same for every house. Nobody tells you which thing on *your* house to deal with first, or that moving one trash bin helps in a flood, a windstorm and an earthquake.

## Who it's for

Homeowners and renters who don't have an inspector or much money to spend, and anyone helping a parent or neighbor get ready. Many of the fixes are a chore, not a building project. In the app, moving the bins is listed as ten minutes.

## What it does

1. Add photos of up to four sides of your home.
2. The app flags things that could burn, float, blow away or fall over, and draws a line five feet out from the wall on your own photo.
3. It simulates fire, flood, wind, an earthquake, snow and heavy rain, and puts the fixes in one list. Each fix says which dangers it helps with and about how long it takes.
4. You watch it happen in 3D, on your own photo. Slide the water up to 18 inches and the bins float off. Tick "Bins moved" and run it again.

You can print the list or copy it to send to someone. An example house works right away with no account and no key.

## How we use AI

Four models each do one job, and they check each other:

- **Finding things:** Qwen 3.8 27B, a vision model on Groq, lists what is near the wall and where. The server checks the reply and drops anything malformed.
- **A second opinion:** CLIP runs in the browser and names each item without seeing the first answer. If the two disagree, the app says so and asks you to look.
- **Tracing shapes:** SlimSAM outlines the real object, so what floats away is your bin and not a rectangle around it.
- **Measuring depth:** Depth Anything V2 estimates how far away each part of the photo is.

**No language model decides the ranking.** We didn't want a chatbot guessing about safety. The AI turns a photo into a measured scene, and a simulation does the rest, so the same photo and flags always give the same list.

## How we built it

**From photo to feet.** Depth models only give relative depth. The four corners of one wall tell us where the camera was and how big things are, and we use the flat ground as a ruler to turn depth into feet. That gives every flagged thing a size and a distance.

**When things give way.** From an object's size and a typical weight, we work out how many inches of water float it, how much wind slides or tips it, and how hard the ground has to shake to topple it. A tall narrow bin goes before a short wide one.

**Then we let it move.** We wrote our own rigid-body physics. Logs float and roll, pots tip over, a fence panel comes down, and they bump into each other and the house. Fire works differently: 20,000 embers fly in from five directions, bounce or stick on whatever the photo shows, and may start a fire that spreads.

**Showing it on a real photo.** When a bin floats away, there's a hole behind it that the camera never saw. We know where the wall and ground are, so we rebuild those surfaces and color them from what's around the gap.

The example house is a 3D model. A script builds it in Blender, in feet, one shingle and fence board at a time.

The front end is React and TypeScript with three.js and WebGL 2. A small Hono server keeps the Groq key private. Three of the four models run in the browser.

## What we added to our first version

Our first version, on December 26, covered only wildfire. We decided it should be useful to people who don't live near wildfires, so we added:

- Five more dangers: flood, wind, earthquake, snow and heavy rain
- The physics that makes things float, slide, tip and collide
- One list across all six dangers, with which ones each fix helps
- Storms in 3D on uploaded photos, not only on the example house
- Better outlines around each object, and plant pots as a new thing to look for

## Challenges we ran into

**The outlines were inside out.** On uploaded photos, the model that traces objects sometimes returned everything except the object. In a fire replay it was easy to miss. Once objects had to move, it was obvious, because the wrong part of the picture was marked. We now try several aim points for each object and score every answer against the box it came from.

**Firewood going through the fence.** In fast collisions, logs passed straight through solid boards. We changed how contacts are handled at speed, so fast logs now stop at the boards.

**Stripes on the lawn.** The fire replay had dark stripes that looked like a drawing glitch. More than half of the lawn was being treated as facing down into the earth, which was also changing how embers bounced. We added a test so it can't come back.

## What we learned

You can measure a lot from one photo if you know the size of one thing in it. We also learned to look into small visual bugs. Two of ours turned out to be measurement bugs.

The biggest surprise was how often the dangers share a fix. On our example house, swapping bark mulch for gravel helps with four of the six.

## Impact

Getting a house ready can feel expensive and endless. A short list in order, with a rough time next to each fix, is easier to act on. And seeing your own trash bin float toward your own door is harder to ignore than a pamphlet. It runs in a browser from ordinary photos, and people without a Groq key can still place flags by hand.

## What it can't do

- It ranks what to fix. It can't tell you whether a house would survive, and it doesn't replace an inspection.
- It looks at things near the house, not at the foundation, frame or roof structure.
- What things weigh, how easily they catch, and when they give way are our estimates.
- Distances assume flat ground, an eight-foot wall and a photo taken at eye level.
- On your own photo, the 3D view covers a small range of angles, and what's behind a moved object is filled in, not seen.
- We haven't measured its accuracy on a set of real homes yet.

## What's next

Compare its lists with a fire inspector's and an emergency manager's on real homes, replace our estimates with published test results, and start each list with the dangers that are most likely where you live.

## Built with

react, typescript, vite, hono, three.js, webgl, blender, groq, qwen, transformers.js, clip, segment-anything, depth-anything, open-meteo, figma

## What's ours and what isn't

We built First Five Feet during the hackathon, and AI coding tools wrote much of the code. The models, libraries, fonts and Open-Meteo weather data are other people's work, credited in the README. The example house is a 3D model, not a real home, and we placed its flags by hand.

FireflAI, an earlier project for fire crews, inspired us. We share no code with it.

**Sources:** [California Department of Insurance, September 19, 2023](https://www.insurance.ca.gov/0400-news/0100-press-releases/2023/release050-2023.cfm) · [FEMA, Be Prepared for a Hurricane](https://www.ready.gov/sites/default/files/2020-03/hurricane_information-sheet.pdf)

**Team:** Abishek Mohan, Faiz Khan, Sarthak Bagal
