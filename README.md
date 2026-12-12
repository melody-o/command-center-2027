# 2027 Command Center

A mobile-first, offline-ready Progressive Web App (PWA) designed to hold a high execution standard across three custom 2027 roles.

## Features

- **First-launch goal setup**: New users define their own three 2027 roles, annual targets, Q1–Q4 milestones, and daily non-negotiable moves on first launch (or restore from a JSON backup), with no pre-filled personal defaults.
- **Today's focus**: Pinned inspiration photo banner, live Today / This week / 85% Level-up bar scoreboard, blunt data-driven coach verdict, and exactly three binary daily moves (done or missed, zero partial credit).
- **Vision board**: Upload inspiration photos from your phone Camera Roll, auto-resized to 1280px and stored offline in `IndexedDB`, filterable by your custom roles, with one-tap pinning to Today and role covers.
- **Roles & 4-week blocks**: Editable role names, 2027 targets, Q1–Q4 milestones, daily non-negotiable templates, and 13 progressive 4-week challenge blocks per role that unlock the next tier only at 85% or higher execution.
- **Weekly review & 2027 scoreboard**: Automatic What moved (85%+) and What slipped (<85%) summaries, locked Next week's focus, per-role weekly bars, and a 52-week 2027 grid.
- **Your own look**: Choose a color theme in Settings (Blush pink by default, Stone neutral, Ocean blue, Sage green, Lavender purple, or Midnight dark) and serif or sans headings. The choice applies instantly and is saved on the device.
- **Private on-device storage & JSON backups**: All goals, scores, reviews, and photos stay on your phone with phone Share-sheet and JSON download/restore backups.

## Run locally

```bash
python3 serve.py --host 127.0.0.1 --port 8027
```

To open on your phone over home Wi-Fi:

```bash
python3 serve.py --host 0.0.0.0 --port 8027
```

## Install on phone Home Screen (PWA)

Host the static contents of this directory on any HTTPS static host (such as GitHub Pages), open the URL in iOS Safari or Android Chrome, and choose **Add to Home Screen**. The Service Worker caches the app shell so it runs offline anywhere.

## Run tests

```bash
python3 -m unittest discover -s tests -v
```
