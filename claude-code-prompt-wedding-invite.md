# Prompt for Claude Code: Aaliya & Anas · Amaan & Deeba wedding invitation website

Build a single-page wedding invitation website. It should be one seamless vertical scroll with no overlapping content, plus animation, visual and motion effects throughout. Use plain HTML, CSS and JavaScript (no framework, no build step) so it can be hosted for free on Netlify, Vercel or GitHub Pages. GSAP + ScrollTrigger from a CDN is allowed if it makes the motion smoother; anything else should be vanilla.

## Assets I'm providing (put them in `/assets`)

| File | What it is |
|---|---|
| `01-envelope.png` | Intro screen: names, envelope with a lavender wax seal, three flower bunches |
| `02-invitation.jpg` | Main invitation: ornate white frame, Bismillah, blessings, parents, couples' names |
| `03-save-the-date.jpg` | "Save the celebration date!", date, monogram, two lace bands, an empty space between them |
| `04-venue.jpg` | "The Next Chapter", ballroom medallion, date, time, venue |
| `05-closing.jpg` | Hanging lace sign: names, Arabic phrase, "awaiting your presence", families |
| `love-story-piano.mp3` | Background music, about 43 s, should loop |
| `reference-envelope.mp4` | Screen recording showing the envelope animation I want |

**Important: these are flat images.** Text and flowers are baked in. I have no layered files. Before building the page, do this asset preparation step:

1. **Write a Python script (Pillow + OpenCV, `cv2.inpaint`)** in `/tools` that makes text-free background versions of each image. Measure the bounding box of each text block, mask it and inpaint it. The text sits on plain cream or blush paper, so this should come out clean. Save them as `/assets/clean/0X-bg.jpg`. Open every result and check it. If an area looks smudged, fill it with a colour sampled from the paper plus a soft paper-grain noise instead.
2. **Cut out the decorative elements as separate transparent PNGs** so they can move independently:
   - each flower bunch (top-left and middle-left plus bottom-right on image 1, top-left and bottom-right on image 2). The paper behind them is near-uniform cream, so use colour-distance keying or GrabCut and feather the edges. Check them against the background so there's no halo.
   - the top and bottom lace bands from image 3 (to reuse in sections 3, 4 and 5 and as the scratch-card texture)
   - the ornate frame from image 2, if it separates cleanly
   - the ballroom medallion from image 4
   - the hanging sign from image 5 (the panel plus its two cords and tassels)
3. Rebuild **all text as live HTML text** on top of the clean backgrounds, so it can be animated. Match the look:
   - script names and headings: a flowing calligraphic script such as *Great Vibes*, *Pinyon Script* or *Alex Brush*. Pick the closest match to the images.
   - small caps: *Cormorant Garamond* (or *Cormorant SC*), letter-spaced
   - Arabic: *Amiri* (Bismillah and في الدنيا والآخرة)
   - colours: sample them from the images. Roughly lavender text `#8B6A9C`, taupe `#9A8775`, cream paper `#F8F3EF`, blush lilac `#EBDDE9`, wax-seal lavender `#B79BC9`.

Show me the cut-outs and clean backgrounds in a quick contact-sheet page (`/tools/preview.html`) before you move on.

## Layout rules

- Mobile-first, portrait, built around a 9:16 phone. On desktop, centre a phone-width column (max ~480 px) on a softly blurred, darkened version of the cream background.
- **One seamless scroll.** Sections stack top to bottom with `min-height: 100svh` each. No section's content overlaps another's, and nothing is clipped on short phones; content can make a section taller. Blend the backgrounds where sections meet (cream → cream, cream → blush lilac for the last section) so there are no visible seams. No scroll-snap.
- Scroll is locked on the envelope screen until the envelope is opened.
- Animate only `transform` and `opacity`. Use `IntersectionObserver` (or ScrollTrigger) to start each section's animations when it enters the viewport. Respect `prefers-reduced-motion` by using simple fades instead.
- Keep the `@BESPOKEDESIGNS._` credit small on each section, as in the designs.

## Global effects

- **Tap/click sparkles:** anywhere on the page, a tap makes a small burst of 4-point stars and tiny pearls at the tap point (lavender, soft gold, white). They pop out, twinkle and fade within ~800 ms. Use a single full-screen canvas with `pointer-events: none` so it never blocks taps.
- **Scroll sparkles:** while scrolling, a few stars pop near the edges of the viewport, throttled so it stays subtle and performant.
- **Ambient:** very sparse drifting sparkles and an occasional falling lavender petal. Keep this quiet; it shouldn't compete with the content.
- **Moving flowers:** every flower cut-out sways gently. Rotate around the stem end with a slow 5–8 s ease-in-out loop of about ±2–3°, with a slightly different timing per bunch. The hanging wisteria strands get a little extra sway. Add a slight parallax on scroll.
- **Text animations:** script names write in with a left-to-right `clip-path` / mask sweep, so it looks hand-written. Small-caps lines fade up with a letter-spacing settle, staggered line by line. Dividers and ornaments draw outward from the centre.

## Section 1: Envelope intro (based on `01-envelope.png` and `reference-envelope.mp4`)

- Background: clean cream paper. The top-left flower bunch sways.
- "Aaliya & Anas" then "Amaan & Deeba" write in, with the small ornamental divider drawing out between them.
- **Envelope fly-in, matching the reference video:** the envelope starts off-screen at the bottom-left, rotated about −25°. It arcs up and to the right while rotating to about 0°, then settles in the centre with a soft overshoot and bounce (~1.6 s total). After landing it floats gently up and down.
- Build the envelope in **HTML/CSS** so the flap can open in 3D: a cream textured body, a triangular flap (`transform-origin: top`, `rotateX`), a blush-lilac inner lining, and the lavender wax seal with the sprig. The two flower bunches from the image stay attached to its corners and sway.
- A pulsing "Tap to open" hint below it (fades in after the envelope lands).
- **On tap** (sequence from the reference):
  1. The wax seal pops with a small press and a sparkle burst, then fades.
  2. The flap rotates open in 3D (`rotateX` 0 → 180°, swapping z-index halfway) to show the lilac lining.
  3. A card (a miniature of the invitation page) slides up out of the envelope.
  4. **Transition to Section 2.** Build **both** of these and let me switch between them:
     - **`grow`**: the card scales and moves until it fills the screen and becomes Section 2. The envelope fades away and scrolling unlocks.
     - **`fade`**: the envelope screen fades out, Section 2 fades in, and scrolling unlocks.
     - Choose with a constant at the top of `main.js` (`const OPEN_TRANSITION = 'grow'`), overridable with a URL parameter (`?t=fade`) so I can compare both on my phone.
  5. The music starts on this tap (see Music).

## Section 2: Invitation (`02-invitation.jpg`)

- Clean background with the ornate frame. Flowers at top-left and bottom-right sway.
- Text, revealed in order as it scrolls in:
  - بسم الله الرحمن الرحيم (fade and soft glow)
  - WITH THE BLESSINGS OF / LATE ABDULLAH LATIF & MRS HAJRABAI ABDULLAH LATIF / LATE ARIF KAPADIA & MRS FARIDA ARIF KAPADIA
  - *Mrs Mehjabeen & Mr Javed Latif*
  - CORDIALLY REQUEST THE HONOUR OF YOUR GRACIOUS PRESENCE AT THE NIKAH AND WALIMA CEREMONIES OF THEIR BELOVED CHILDREN
  - *Aaliya & Anas*, with S/O MRS FARHAT & MR AYAZ SHAIKH below Anas
  - *Amaan & Deeba*, with D/O MRS SHAHEEN & MR MOIEN BATLIWALA below Deeba
  - the heart-infinity flourish draws itself as an SVG stroke
- Keep the staggered, diagonal name layout from the image, and make sure nothing overlaps on narrow phones.

## Section 3: Save the date with scratch reveal and countdown (`03-save-the-date.jpg`)

- "Save the celebration date !" writes in.
- **Scratch-to-reveal date:** "20TH DECEMBER 2026" is hidden under a scratch card the same size as the date line. Draw the card on a `<canvas>` using the **lace band texture** cut from this image, with a row of small **pearls** along its edges, plus the hint "Scratch to reveal ✦".
  - Scratch with finger or mouse using a soft round brush (`globalCompositeOperation = 'destination-out'`). Use `touch-action: none` on the canvas only, so the rest of the page still scrolls.
  - Sample the cleared percentage. At about 50%, fade the rest of the card away, burst stars and pearls around the date, and give the date a gentle shimmer.
  - Below it, the A|A / D|A monogram fades in after the reveal.
- **Countdown** in the empty space between the two lace bands: Days · Hours · Minutes · Seconds in elegant boxes or arches, counting down to **20 December 2026, 8:30 PM IST**. Hard-code the timezone: `new Date('2026-12-20T20:30:00+05:30')`. Digits flip or roll softly when they change. After the time has passed, show "The celebration has begun ✦".
- Both lace bands slide in from the sides and settle. "Days away from forever, InshaAllah." writes in at the bottom.

## Section 4: Venue (`04-venue.jpg`)

- Lace bands at the top and bottom. "The Next Chapter" writes in (The in taupe, Next Chapter in lavender).
- The ballroom medallion scales up softly from 0.92 to 1 and fades in. The chandelier gets a subtle twinkle (a few sparkle points), and there's a slow light sweep across the medallion.
- *20th december 2026* and *8:30 pm onwards* reveal with the same composed layout as the image.
- KOHINOOR MARRIAGE LAWN, / VEERA DESAI ROAD, ANDHERI WEST.
- Two buttons, styled to match (lavender outline, cream fill, small icon):
  - **Open in Maps**: `https://www.google.com/maps/search/?api=1&query=Kohinoor+Marriage+Lawn+Veera+Desai+Road+Andheri+West+Mumbai`
  - **Add to Calendar**: offer a Google Calendar link and a downloadable `.ics` file (works on iPhone). Event: "Nikah & Walima, Aaliya & Anas · Amaan & Deeba", 20 Dec 2026, 20:30 IST, at that location, lasting 4 hours.

## Section 5: Closing (`05-closing.jpg`)

- Blush-lilac background with lace bands top and bottom.
- The hanging sign drops in from above on its cords and swings to rest like a pendulum (damped swing, ~2 s). The tassels sway slightly afterwards.
- On the sign: *Aaliya & Anas*, *Deeba & Amaan*, في الدنيا والآخرة, *"in this world and the next"*, a divider, AWAITING YOUR PRESENCE, *Latif's & Kapadia's*. Each line reveals in turn. Rebuilt as live text, this also fixes the faded "a" in "Deeba" in the original image.
- End with a final soft sparkle shower.

## Music

- `love-story-piano.mp3` starts on the envelope tap (browsers block autoplay before a user gesture). Fade the volume in over 2 s and loop.
- A small floating round mute/unmute button (bottom-right, lavender, music-note icon with a gentle spin or pulse while playing). It appears after the envelope opens.
- Pause when the tab is hidden, and resume when it comes back if the user hadn't muted it.

## File structure

```
/index.html
/css/style.css
/js/main.js        (sections, scroll reveals, envelope, music)
/js/sparkles.js    (tap / scroll / ambient star canvas)
/js/scratch.js     (scratch card)
/js/countdown.js
/assets/...        (originals, /clean backgrounds, /cutouts)
/tools/...         (asset prep scripts and preview.html)
```

Preload the images and fonts with a minimal loading state (a small pulsing wax seal), so the envelope animation doesn't start before the assets are ready. Compress the images (WebP with JPEG fallback) and keep the total page light.

## Testing before you hand it over

- Run it locally and check it at 390×844 (iPhone), 360×800 (Android) and desktop. Take screenshots of each section and fix any overlap, clipping or seams.
- Verify both `?t=grow` and `?t=fade` transitions, the scratch card with touch and mouse, the countdown maths, the `.ics` download, the maps link, and music start/mute.
- Check iOS Safari specifics: `100svh`, audio only after a gesture, the scratch canvas not scrolling the page, and smooth performance at 60 fps.
- Give me deploy steps for Netlify drag-and-drop.
