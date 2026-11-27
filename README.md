# Aaliya & Anas · Amaan & Deeba — wedding invitation

A single-page invitation in plain HTML, CSS and JavaScript. It needs no build step.

## Preview locally

```powershell
python -m http.server 8743
```

Then open <http://localhost:8743>. These URL options help with testing:

| URL | What it does |
|---|---|
| `/?t=grow` | the card is drawn out of the envelope, then zooms into Section 2 (default, set by `OPEN_TRANSITION` at the top of `js/main.js`) |
| `/?t=bloom` | the card is drawn out, then a soft cream light opens from it and clears to Section 2 |
| `/?t=fade` | the envelope screen fades out and Section 2 fades in |
| `/?skip` | skips the envelope (for testing only) |
| `/?skip&align` | lays each original image over its section to check that everything lines up |

Every section is shaped like its image and all lettering is cut from the original artwork (`assets/text/`), placed at its original position, so the page looks exactly like the designs. Re-cut it with `python tools/prep_assets.py --text`; positions are written to `js/art-data.js`.

The envelope opening follows the reference render `rukhsati-invite.mp4` (same keyframes, easing curves and camera, ported from its `EnvelopeAndCard.tsx`): 3D fly-in, seal press, flap folds back, card slides straight out, then lifts off towards the camera while the envelope swings away, and settles exactly onto the invitation page.

## Hosting on Vercel

The site is a plain static folder, so Vercel needs no build settings. `vercel.json` serves the `.ics` file as `text/calendar`, and `.vercelignore` keeps the asset-prep tools and originals out of the deployment.

- Deploy from this folder with `vercel --prod`.
- Once the Vercel project is connected to the GitHub repository, every push to `main` deploys automatically.

## Deploy on Netlify (drag and drop, alternative)

1. Go to <https://app.netlify.com/drop> and sign in.
2. Drag the **whole project folder** onto the page. It must contain `index.html`, `css/`, `js/`, `assets/` and `_headers`.
3. Netlify gives you a URL like `https://something.netlify.app`. Under **Site configuration → Change site name** you can give it a nicer name.
4. To update the site later, open it in Netlify, go to **Deploys**, and drag the folder onto the drop area again.

`_headers` makes Netlify serve the `.ics` file as `text/calendar`, so iPhones open it straight in Calendar.

The upload doesn't need `tools/`, `assets/originals/`, or the original files in the project root (`01-envelope.png.PNG` and the rest). Leaving them in is harmless; remove them if you want a smaller upload.

## Files

```
index.html
css/style.css
js/main.js        sections, scroll reveals, envelope, music  (OPEN_TRANSITION constant)
js/sparkles.js    tap / scroll / ambient star + petal canvas
js/scratch.js     lace scratch card
js/countdown.js   countdown to 20 Dec 2026, 8:30 PM IST
js/art-data.js    cut-out positions (generated)
assets/web/       compressed WebP + JPEG/PNG fallbacks used by the page
assets/clean/     text-free backgrounds      assets/cutouts/  transparent PNG cut-outs
assets/originals/ your original artwork      assets/audio/    music
assets/nikah-walima.ics
tools/prep_assets.py   rebuilds clean backgrounds, cut-outs and web images
tools/preview.html     contact sheet of every generated asset
```

To regenerate the assets after changing the artwork, run `python tools/prep_assets.py`. It needs Pillow, OpenCV and NumPy.
