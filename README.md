# Mainframe Prep — Daily iPhone Widget (9+ YoE · Big-4)

Daily auto-updating **iPhone Home Screen & Lock Screen widget** for senior Mainframe Developer / Tech Lead interviews (**Deloitte, KPMG, EY** level), combining **"Did You Know?"** insights and architect-level **Q&A** with follow-up probes.

## Live Auto-Updating JSON Feed
```text
https://raw.githubusercontent.com/ArUnJ1994/mainframe-interview-widget/main/mainframe_questions.json
```

## Quick Start on iPhone (Zero Mac / Zero Xcode)
1. Install the free **Scriptable** app from the iOS App Store.
2. Create a new script named **`Mainframe Prep`** and paste the contents of [`MainframePrepWidget.js`](MainframePrepWidget.js) (`REMOTE_FEED_URL` is already pre-configured!).
3. Long-press your Home Screen → **+** → **Scriptable** → pick **Small**, **Medium**, or **Large** (and optional Lock Screen widgets).
4. Optional **Widget Parameter** (lets you pin multiple widgets side by side):
   `DYK` · `QA` · `DELOITTE` · `KPMG` · `EY` · `DB2` · `CICS` · `COBOL` · `RANDOM`
5. Tap the widget anytime to read the full answer, follow-up probe, **Mark Mastered**, or tap **↻ Sync Now**.

## Turn On Daily AI Auto-Generation (8:00 AM IST)
The included GitHub Actions workflow [`.github/workflows/daily-mainframe-qa.yml`](.github/workflows/daily-mainframe-qa.yml) runs `generate_daily_qa.py` every day at **02:30 UTC (08:00 AM IST)** using the Google GenAI Interactions API (`gemini-helium`), validates JSON + deduplicates against existing cards, rotates across 28 senior z/OS topics, and commits 2 brand-new cards directly to `main`.

1. Go to **Settings → Secrets and variables → Actions → New repository secret**.
2. Add **`GEMINI_API_KEY`** with your Gemini API key.
3. Open **Actions → Daily Mainframe Q&A Generator → Run workflow** once to verify it generates and commits fresh cards.

## Native iOS 17+ WidgetKit (Xcode)
If you build natively on a Mac, add [`MainframePrepWidget.swift`](MainframePrepWidget.swift) and `mainframe_questions.json` to an Xcode Widget Extension target with an App Group enabled (`group.com.yourname.mainframeprep`). Includes interactive in-widget `AppIntent` buttons (flip Q ↔ A, Mark Mastered, Sync Feed, Next).

## Files
| File | Purpose |
| :--- | :--- |
| `mainframe_questions.json` | Live daily Q&A + *Did You Know?* feed (starts with 18 curated cards) |
| `MainframePrepWidget.js` | Ready-to-run Scriptable iPhone widget with daily ETag auto-sync & `NEW` badge |
| `MainframePrepWidget.swift` | Native iOS 17+ interactive SwiftUI WidgetKit source |
| `generate_daily_qa.py` | Daily generator script with schema validation & duplicate filtering |
| `.github/workflows/daily-mainframe-qa.yml` | Daily 8:00 AM IST GitHub Actions cron job |
