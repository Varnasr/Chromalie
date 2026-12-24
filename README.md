# Chromalie

<img src="dist/wordmark.svg" width="260" alt="chromalie">

Live at https://chromalie.page

## Documentation

- [Feature status and roadmap](docs/ROADMAP.md): shipped, verification needed and planned work.
- [Contributing](CONTRIBUTING.md): development workflow, testing and pull requests.
- [User guide](docs/USER-GUIDE.md): painting tools, palettes, local saving, downloads and troubleshooting.
- [Engineering guide](docs/ENGINEERING.md): canvas architecture, region processing, storage, asset imports, tests and releases.

Documentation describes the current implementation. Painting layers are implemented; replay remains outside the current release.


A static, free colouring studio run by StoryWell Books. The art is colouring books that StoryWell Books bought: eight with private label rights (PLR), and two sets of Indian pages. StoryWell's own art will be added over time.

The catalogue contains 710 pages in eleven collections: Petal stories (flowers and plants, 100), Keepers of the night (owls, 51), The pattern atelier (geometric patterns, 70), On gossamer wings (butterflies, 51), Starlight wanderers (space, 155), Sunday drives (classic cars, 75), Here be dragons (50), Velvet paws (cats, 71), Around India (48), Festivals of India (29) and Christmas and New Year (10). Original IDs, images and IndexedDB keys are unchanged so existing artwork remains available.

Around India is pages 1 to 21 from Monkey Pen's India Colouring Book and pages 22 to 26 from Twinkl's India Colouring set, read from the PDFs in the owner's Drive ("Colouring Books/Others"). Each page carries `credit` and `creditUrl` in `catalog.json`; the studio links the credit under the page, and downloads print it in the footer. The publishers' own marks on the pages are kept. Twinkl's sixth page, a map of India, is left out because its northern boundary is not the official one. Pages 27 to 36 are ten folk-art pages (Gond, Warli, Pattachitra, Jagannath and others) drawn by the owner, Varna Sri Raman, and added on 15 October 2026; they are credited to her, linked to storywell.in. Pages 37 to 46 are ten everyday objects she drew (diya, mortar and pestle, cutting chai, saree, masala dabba, pressure cooker, matka, tiffin, jhadu, auto-rickshaw), cropped from her sheets with the neighbouring frame lines cleared and a border added, credited the same way.

Five simple pages were added on 1 December 2026, because every festival page was Detailed or Intricate and none suited a young child: Festivals of India 23 to 25 (a diya on lotus petals, a rangoli with four diyas, three kites over houses) and Around India 47 and 48 (a peacock, a decorated elephant). They have 76 to 160 shapes each, counting the dots of their borders: four are Simple and the elephant is Medium. They were made with Canva's image tool on the owner's account, from prompts written in a Claude Code session at her instruction; she approved the five on 1 December 2026, and they are credited to her like her other pages. Each was exported at 1824 by 2272, reduced to 1124 by 1400 and cleaned so that paper is white and ink is black with a smooth edge between them. Unlike the rest of the artwork, these ten files (page and thumbnail) are committed to this repository: they are StoryWell's own, and the session that made them could not write to the private storage. `.gitignore` names them one by one; `import-assets.py` finds them present and fetches nothing for them.

Seventeen more were added on 24 December 2026: the Christmas and New Year collection (a tree, Father Christmas, a snowman, a gingerbread house, a reindeer, stockings, bells, balloons for 2027, a clock at midnight, fireworks), Festivals of India 26 to 29 (Pongal, Lohri, India Gate for Republic Day, Holi) and one easy page each for the cats, owls and butterflies. They have 26 to 217 shapes; nine are Simple and eight are Medium. They were made, prepared, credited and committed the same way as the five above, from prompts written in a Claude Code session at the owner's request for more sheets. Specks left where a border met the drawing were cleared on three of them (the stockings, the clock and the bonfire). From 1 December to 6 January the library opens on this collection (`seasonalBook` in `dist/brand.js`); the rest of the year it keeps its place at the end.

The first 22 pages of Festivals of India were drawn by the owner, Varna Sri Raman, with an image generator and added on 20 October 2026: Navratri, Durga Puja, Dussehra, Diwali, Onam, Ganesh Chaturthi, Raksha Bandhan, Janmashtami, Rath Yatra, Holi, Pongal, Makar Sankranti, Lohri, Eid, Christmas, Vaisakhi and Bihu. Each page is credited to her, linked to storywell.in. The generator's output was off-white with faint grey ghost lines, so every page was reduced to pure black on white (threshold 150) and gaps of up to four pixels in an outline were closed before the pages were saved. A second kite page, a duplicate of the Makar Sankranti scene, was left out. Several pages are dense (up to about 3,000 regions), so they suit older children.

## Release quality gate

A commit is **not** a finished feature or a verified public release. Every development batch must meet these conditions before it is marked complete:

1. The colouring-engine tests, browser interaction tests, responsive checks and accessibility audit pass in GitHub Actions (`Publish Chromalie` on pushes to `main` and on pull requests).
2. Netlify site `chromalie` finishes publishing that commit from `main`. The public site does not serve `/version.json`; do not treat a missing version file as a failed release.
3. The Netlify-hosted public homepage and core painting assets (`app.js`, `engine.js`, `mobile.js`, `journal.js`, `style.css`) return valid content from `chromalie.page`.
4. For visible UI changes, inspect the phone and desktop screenshots uploaded as the `chromalie-responsive-screenshots` workflow artifact. Browser screenshots are regression evidence, not a substitute for checking on a real touch device.
5. Record unverified device-specific behaviours (stylus pressure, palm rejection, printing, sharing and storage recovery) explicitly rather than describing them as finished.

`Publish Chromalie` fails when the build or the tests fail. It does not deploy to GitHub Pages. `Report Chromalie deployment failures` opens an issue only for those test failures on `main`. Netlify publishes independently. The release remains unverified until the Netlify deploy and the public site have been checked.

## Studio

Solid and gradient fill; pencil, marker, paint, watercolour, pastel, airbrush and glitter brushes; freehand painting; per-stroke area clipping; multi-area selection; eraser; eyedropper; brush size and opacity; shade slider; six built-in palettes, a palette chosen for each page and a saved custom palette, colour harmony suggestions and recent colours; pinch zoom, pan, per-layer undo and redo, up to five editable layers with visibility, opacity, rename, reorder and delete controls; PNG download, editable project export and print.

The brushes approximate traditional media using canvas stamps. They do not simulate physical pigment mixing or reproduce Pigment's native brush engine. Pressure input uses the browser's Pointer Events when the stylus reports it.

Paint remains separate from original artwork. Final images multiply the original page over the paint so grey shading and black outlines stay visible. Region detection runs in a worker, recognises faint scanned outlines and closes gaps using a selectable 1, 2 or 4 pixel radius. White rims are reclaimed without painting ink. All brushes start in automatic mode, including shaded collections. Selection masks are used for every brush. Freehand requires an explicit choice, including if area detection fails. Areas touching the edge or covering over 35% of the page require enabling Paint background. Large openings can still join visually separate shapes; stronger gap protection can eliminate tiny regions.

Progress and palettes use IndexedDB on the visitor's device. No account, server upload, community gallery, or payment service is present; the only thing sent anywhere is the anonymous daily counts described below. Device saving can be disabled and saved work cleared through the storage settings. Editable project files can be downloaded and reopened locally. Clearing browser data can remove work. Undo history is limited to ten changes while a page is open; it is not stored between sessions.

Layer undo history is kept separately for each layer during the open session; renaming, moving and deleting layers are not themselves undoable.

The catalogue is a prepared snapshot. Changes in Drive require a new extraction and deployment. Source PDFs are not shipped to visitors. The production build restores approved artwork from the checksum manifest; new assets require a deliberate manifest update and rights review.

A protected Chromalie footer appears under every studio sheet and library thumbnail. PNG exports and printouts append a canvas-rendered wordmark and the collection/page title. Source artwork and saved paint layers retain their original dimensions.

## Guidance

Every page in `dist/catalog.json` carries a `name` (what the picture shows), `tags` (search words), `shapes` and `level`. The names and tags were written on 17 November 2026 by reading each picture, mostly at contact-sheet size, and are a first draft for the owner to correct: a wrong name is fixed by editing `catalog.json`. `scripts/count-shapes.mjs` writes `shapes` and `level` with the studio's own engine: a shape counts when it is not background and covers at least 40 pixels, and the levels are Simple (under 150), Medium (150 to 399), Detailed (400 to 899) and Intricate (900 or more). The studio uses the same rule for the count over the page ("12 of 474"), marks the empty shapes in pink on a tap, and opens a finish dialog when the last one is coloured. 

Added on 1 December 2026:

- **Off-white paper.** `paperWhite()` and `whitenPaper()` in `dist/engine.js` find the paper's brightness and stretch it to white when a page opens. Thirteen butterfly pages have pale grey paper (commonest light value 231 to 247), and on `butterflies-042` nothing could be filled. The same correction runs in `scripts/count-shapes.mjs`.
- **Fill is the starting tool**, and the starting palette is **This page**: `dist/palettes.js` picks sixteen colours by collection, or by the page's words for India and Festivals of India.
- **Favourites** are page ids in the IndexedDB `settings` store under `favourites`. **Print** under a card prints the blank page at twice its pixels. **Surprise me** opens a random page from the pages in view.
- **Shapes left**: with twelve or fewer left, the page zooms to them; a second tap on the count restores the whole page.
- **Offline**: `dist/sw.js` fetches the studio from the network every time and falls back to its kept copy; artwork is served from the copy once fetched. Nothing is fetched ahead of time, so what works offline is the studio and the pages a device has opened. Do not stamp `sw.js`: its address must stay the same for a browser to update it.
- **Link previews**: `scripts/build-share-pages.py` runs in the Netlify build and writes `dist/page/<id>.html` and a 1200 by 630 picture `dist/share/<id>.jpg` for every page. Both are build output and gitignored. The Share button gives out `https://chromalie.page/page/<id>`, which previews with the page's picture and sends a browser on to `#page/<id>`. Without Pillow the pages point at the thumbnail.

An open page has the address `#page/<id>`. Opening from the library adds one history entry and moving between pages inside the studio replaces it, so Back is always one step to the library; a reload or a shared address opens the page directly.

Downloads and prints are drawn at twice the page's pixels (`brandedArtwork(2)` in `dist/app.js`): the outlines are enlarged, averaged with their neighbours and put through a steeper curve on line drawings, and the paint is slid one pixel under the outline so no pale fringe shows beside a colour. That is about 260 dots per inch on A4 where the original gives 130. It adds no detail; larger originals are the only thing that would. Shared pictures stay at the page's own size.

`dist/guide.js` shows one hint over the page the first time someone opens the studio, which goes when the page is touched. The six-step tour no longer opens by itself: it is behind "Show me around" in the hint and in Help (a step is skipped when its control is not on screen; on a phone one step explains the Tools button that opens the brushes, size and colours). It also gives a tip on every control when a mouse or pen rests on it or the keyboard reaches it. Touch gets no tips, because a press on a phone should act at once. The Help panel can replay the tour. Whether the tour has been seen is kept in `localStorage` under `chromalie-tour`. A new control gets its tip as a line in `TIPS`.

The studio puts the page first at every screen size (`dist/mobile.js`, styles at the end of `dist/style.css`). A short sheet at the bottom holds one row of colours, Fill / Brush / Eraser, and a row of five round buttons: the current brush, size, shade, in the lines or freehand, and More. Each round button folds out one short strip above the sheet; tapping the page or pressing Escape folds it away. The strips hold the real controls, moved there from the old tool panel, so their handlers in `app.js` keep working; the old panel is never shown. Undo, redo and full screen float over the page. `dist/tabs.js` still marks the panel's groups but its tabs no longer appear.

## My journal

`dist/journal.js` adds "My journal" beside My work: a flipbook of every page coloured on this device, oldest first like a diary, opening on a cover with the count and dates. Each leaf is the page as it would download (drawing, paint and the Chromalie footer with any art credit), with the date it was last coloured and a Keep colouring button that reopens it in the studio. Swipe, the arrows or the arrow keys turn the page; Print or save as PDF prints every page, one to a sheet. It reads the studio's own saves (IndexedDB `colour-room`, store `artwork`), so nothing is stored twice and nothing leaves the device; with device saving off the journal is empty and says why. It reaches the catalogue and the studio through `window.chromalieCatalog` and `window.chromalieOpen` in `app.js`.

## Sharing

`dist/share.js` puts a Share button beside Download in the studio and on every journal page. It hands the page, as it would download, to the device's own share menu (`navigator.share` with a file), so WhatsApp and the rest appear there, with the words "I coloured ... on Chromalie, a free colouring studio by StoryWell Books" and the link https://chromalie.page/. Where a browser cannot share a picture it shares the words and link; where it cannot share at all it opens WhatsApp with the words written in, and says to download the page to send the picture. A browser lets a page share only straight after a tap, so if preparing a large page takes too long and the browser refuses, a small "Your picture is ready" bar offers a second tap. The studio hands the picture over through `window.chromalieArtwork` in `app.js`.

## Keeping saves on an iPhone

Safari on iPhone and iPad deletes a site's storage after seven days without a visit unless the site is on the Home Screen. `dist/keep.js` asks the browser to keep storage (`navigator.storage.persist()`, which a browser may refuse) the first time a page is opened, and on an iPhone or iPad that has saved work and is not running from the Home Screen shows one note on the home page, and a line on the journal cover, saying to add Chromalie to the Home Screen or save the journal as a PDF. The note's dismissal is kept in `localStorage` under `chromalie-keep-note`. `dist/manifest.json` and the icons in `dist/app/` (drawn from `icon.svg`) make the site installable. The manifest is a `.json` file because Netlify serves `.webmanifest` as `application/octet-stream` and ignores a `Content-Type` header rule for it (checked on 19 October 2026). There is no service worker, so nothing can serve a stale copy.

## Anonymous counts

`dist/count.js` adds one to a daily tally for: the site opened (`visit`), a page opened (`open`, by collection id), `download`, `print`, `share`, the journal opened (`journal`), the journal printed or saved as PDF (`pdf`), and `install`. It sends the kind and, where there is one, the collection id, and nothing else: no cookie, no identifier, no title, no picture. It sends nothing from localhost, from an automated browser (so CI does not count), or when the browser sends Do Not Track or Global Privacy Control. Other modules report through `chromalie:open`, `chromalie:download` and `chromalie:print` events from `app.js`, or by importing `count()`.

The tallies go to `public.chromalie_track(kind, item)` in the Democracy by Design Supabase project (Mumbai), the same arrangement as offtheroll.in's: the table `chromalie_metrics (day, kind, item, count)` is closed to the public key, and the function accepts only the eight kinds and an item of lower-case letters, digits and hyphens up to 40 characters, and stops counting after 1,000 rows or 200,000 counts in a day. To read them, run in the Supabase SQL editor:

```sql
select day, kind, item, count from chromalie_metrics order by day desc, count desc;
```

The privacy, cookies and terms pages describe exactly this (`scripts/build-legal.py`). If anything else is ever counted, those pages change in the same commit.

## Checks

Run `node --test tests/engine.test.js` to verify segmentation boundaries, gap closure, pixel blending and shade calculation.

`tests/ui.test.mjs` is the browser test, and `Publish Chromalie` runs it on the stamped build: at 390x844 and 1280x900 it opens the library and a page, checks the first-visit hint appears and the tour opens from it, fills a shape and checks Undo comes alive, opens all four fold-out strips, picks a brush, checks the Share button, then opens the journal and turns to the coloured page. It runs axe (WCAG 2.1 A and AA) over the home page, the tour, the studio with a strip shut and open, and the journal, and fails on any serious or critical finding, any script error or failed request, and any page wider than the screen. It also covers the error paths: sharing with and without a share menu or file support and when the reader cancels, project files that are not JSON, have the wrong shape or the wrong page size (each refused with the page untouched), and opening and closing a strip by keyboard. Its first run found three things, now fixed: the Download button had no name on a phone (its label is hidden there), the step numbers on the home page were 2.3:1, and a dimmed sheet button was faded below 4.5:1 with opacity. To run it locally, install `playwright-core@1.56.1` and `axe-core@4.10.3` with `npm i --no-save` and then `node tests/ui.test.mjs`; set `CHROME` to use an installed Chromium.

Source pages and thumbnails were visually sampled. All catalogue assets, page IDs, counts, HTML control references and icon references were checked. Region detection was exercised on actual flower, owl, geometric, space and cat pages. The browser test covers a desktop and a phone-sized Chromium; Safari on a real iPhone, pinch gestures and storage that survives days still need a person with a device.

## Hosting

Buildless HTML, CSS and ES modules. Netlify site `chromalie` publishes `dist/` from `main` with the build command `python3 scripts/import-assets.py && python3 scripts/stamp-assets.py dist`. `.github/workflows/deploy.yml` runs that build and the tests on pushes to `main` and on pull requests. It does not publish the site. `scripts/import-assets.py` verifies artwork against `assets-manifest.json` and restores any missing approved files. CI must not commit those files. No application runtime secrets are required.

`scripts/stamp-assets.py` adds `?v=<content hash>` to each script, stylesheet and `catalog.json` address on the build copy, so a new page is not paired with an old script. Nothing stamped is committed. A new file that a page loads needs adding to the lists in that script.

The earlier public chatgpt.site deployment remains a separate origin. Browser artwork does not automatically transfer between website addresses. Editable project files provide a local way to move drawings once downloaded from a version supporting them.

## Policies and operator

StoryWell Books operates Chromalie. The contact is sales@storywell.in. Footer links cover terms, privacy, cookies and device storage, accessibility, and contact/rights requests. `scripts/build-legal.py` generates these pages. The notices describe the actual local storage and hosting behaviour. They do not claim a WCAG conformance level, and the terms give visitors personal, home and classroom use of what they colour, with no right to resell or repackage the uncoloured pages.

## Tool improvements

Stroke opacity is applied to the whole stroke after its brush texture is drawn. A chisel marker, smoothing control, live brush preview and focus view improve the drawing controls. Menu and homepage text is larger, with responsive layouts and larger touch controls.
