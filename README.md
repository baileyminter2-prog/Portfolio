# Bailey's site

A Minecraft-themed personal website — blocky GUI panels, dirt/stone
background, pixel font. Plain HTML, CSS and JavaScript, no build step, no
dependencies. Deploys automatically to GitHub Pages.

## Play it 🟩

The page is gamified. Progress is saved in your browser:

- **Advancements** — explore each section, switch to night mode, and more.
  Open the 🏆 badge (bottom-right) to see them all.
- **XP** — every advancement is worth points; fill the bar to 100%.
- **Playable bands** — tap a band card to hear its note. Play all five to
  unlock "Full ensemble".
- **Playable piano** 🎹 — a visible on-screen piano in the Music section.
  Click the keys, or press the matching letters (A S D F G H J K L ; for white
  notes, W E T Y U O P for sharps). Keys light up either way, notes **sustain
  while held**, and holding several at once plays a **chord**.
- **A secret** — there's a classic cheat code hidden somewhere. 🕹️

## Structure

```
index.html      # All the content (hero, about, music, interests, contact)
styles.css      # Design + light/dark themes
script.js       # Theme toggle + scroll animations
.nojekyll       # Tells Pages to serve the files as-is
.github/workflows/deploy.yml   # Auto-deploy when you push to master
```

## Make it yours

1. **Bands** — in `index.html`, replace "Band One … Band Five" with your real
   band names, genres, and what you play in each.
2. **About / interests** — edit the text to sound like you.
3. **Contact** — replace `YOUR_EMAIL_HERE` in `index.html` with your email (or
   swap the button for an Instagram/Spotify link).
4. **Colours** — tweak the values in `:root` / `[data-theme="dark"]` in `styles.css`.

## See it on your computer

Just open `index.html` in a browser, or serve it:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Put it online with GitHub Pages

1. Create a repo on GitHub and push this code to `master`.
   - Name the repo `<your-username>.github.io` for a clean
     `https://<your-username>.github.io` address.
2. On GitHub: **Settings → Pages → Source: GitHub Actions**.
3. Push to `master`. It publishes automatically — the live link shows up in the
   Actions run and under Settings → Pages.
```
