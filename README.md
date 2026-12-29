# FileSure — Company Story

A clean, responsive, zero-build web application that turns raw Indian MCA company filings (`filings.json`) into a clear, minute-readable story for business owners, CAs, and legal teams.

## What It Does

1. **The story in a minute**: Executive narrative, Company Trust Score, key KPI cards (latest revenue, profit/loss, peak year, issues handled), and at-a-glance takeaways.
2. **Revenue & profit trends**: Responsive inline SVG bar chart (with loss bars below baseline, gap markers, and unit-mismatch alerts) and net profit margin line chart, plus an interactive unit switcher (`Auto` / `₹ Cr` / `₹ Lakhs` / `Exact ₹`) and CSV export.
3. **Year-by-year timeline**: Chronological cards showing headlines, events, form badges, restated notes, and explicit **Gap Year** cards when a fiscal year has no filing.
4. **Automated data-quality audit ("Problems hidden in the data")**: Detects and explains every issue in plain English with Before → After values and exactly how it was handled:
   - Exact & near-duplicate filings (same SRN/ID or identical payload)
   - Conflicting SRNs and revised/restated filings (selects latest valid version, archives earlier filing)
   - Mixed currencies & units (`₹`, `Lakhs`, `Crores`, `Thousands`, `USD`) and suspected scale jumps (≥50×)
   - Missing, `null`, `"N/A"`, `"nil"`, negative revenue, and unreadable numeric values (never silently turning missing values into `0`)
   - Accounting anomalies (profit > revenue, `Revenue − Expenses ≠ Profit`, `Assets ≠ Liabilities + Equity`)
   - Date & compliance anomalies (ambiguous `DD/MM/YYYY`, invalid dates, future dates, filed before FY end, late filings)
   - Missing fiscal years / timeline gaps & metadata inconsistencies (varying company name/CIN)
   - Precomputed summary vs cleaned totals mismatches & corrupt array entries
5. **Edge-case & large-file handling**: Friendly empty and malformed-JSON states, URL fetch with CORS fallback, drag-and-drop upload, paste JSON input, and paginated/searchable Raw Filings explorer tested with **1,500+ filings**.

## Hidden Data Problems Caught in `filings.json` (Tarangini Packaging Pvt. Ltd.)

1. **Duplicate filing with mixed date format (`S1081`, FY 2018-19)** — Appears twice (`"29/10/2019"` and `"2019-10-29"`) with identical revenue (`214.7 L`) and profit (`18.2 L`). Normalized date to ISO, kept the ISO copy, removed the duplicate.
2. **Revised / restated Accounts (`S1166` vs `S1171`, FY 2021-22)** — Original `S1166` (₹4.03 Cr rev / ₹31.5 L profit) was superseded by revised `S1171` (₹4.13 Cr rev / ₹29.8 L profit, filed `2022-12-15`). Selected the revised filing and archived the original.
3. **Likely mislabeled unit — 100× dip (`S1239`, FY 2023-24)** — Labeled `"lakhs"` (`8.91` rev / `0.77` profit = ₹8.91 L) right between `₹6.38 Cr` (FY 2022-23) and `₹11.25 Cr` (FY 2024-25). Detected algorithmically via adjacent-year scale check (`crores` vs `lakhs`), drawn with a **dashed border + `Cr?` tag**, and paired with a **toggle** above the charts to inspect literal reported values vs assumed Crores.
4. **Impossible loan chronology + ID sequence jump (`S1190` vs `S1102`)** — ₹1.20 Cr loan repayment to Sample Bank is dated **`2019-06-30`**, 204 days *before* the loan was registered (`2020-01-20`), even though filing ID `S1190` sits between `S1171` (Dec 2022) and `S1204` (Oct 2023). Flagged as Critical without fabricating a new date.
5. **Missing annual Accounts (`FY 2020-21`)** — Director-change events (`Arvind Rao` left, `Farah Khan` joined on `2020-12-02`) occurred during FY 2020-21, yet both `Accounts` and `Annual return` are missing. Shown as an explicit **Accounts Missing** gap on the timeline and broken line on the margin chart.
6. **Mixed units across years (`rupees`, `lakhs`, `crores`)** — All labeled values normalized to base INR (`₹`) with a live `Auto` / `₹ Cr` / `₹ Lakhs` / `Exact ₹` switcher.
7. **Delayed FY 2019-20 Accounts (`S1129`)** — Filed `2021-01-12` (noted neutrally; COVID-era extensions applied in India).
8. **Missing Annual Returns** — Present only for FY 2016-17, 2017-18, and 2022-23 (shareholders grew 2 → 5).

## Project Structure

```
FileSure/
├── index.html          # Semantic HTML shell matching filesure.in aesthetic
├── styles.css          # Design tokens, responsive layout (mobile + laptop), print styles
├── filings.json        # (Add your downloaded filings.json here so it auto-loads)
├── js/
│   ├── schema.js       # Flexible JSON normalizer (Indian currency, FY, date parsers)
│   ├── quality.js      # Anomaly detection engine & Data Trust Score
│   ├── narrative.js    # Plain-English story & year-by-year headline generator
│   ├── charts.js       # Zero-dependency accessible inline SVG charts + tooltips
│   ├── samples.js      # Illustrative preview & edge-case test fixtures
│   └── app.js          # State management, filters, pagination, exports & upload modal
└── ai-chats/           # Put your unedited exported AI chat .md files here
```

## Run Locally

1. **Download** `filings.json` from [careers.filesure.in/public/data/filings.json](https://careers.filesure.in/public/data/filings.json) and save it in this folder as `filings.json`.
2. Open `index.html` directly in a browser (works even over `file://` — just click **Upload filings.json**), **or** run a local static server so `./filings.json` auto-loads:
   ```bash
   npx serve .
   # or
   python -m http.server 8000
   ```

## Deploy for Free (2 Minutes)

- **GitHub Pages**: Push this repo to a **public** GitHub repository → **Settings → Pages → Deploy from branch (`main` / `/root`)**.
- **Vercel / Netlify**: Import the public GitHub repository with no build command and output directory `.` (root).

## Submission Checklist

- [ ] Save the real `filings.json` in the repo root (and verify every detected issue in the **Data Issues** tab!)
- [ ] Export every AI chat you used as **Markdown (`.md`)** into `ai-chats/`
- [ ] Push everything to a **public** GitHub repo
- [ ] Verify the **live page URL** opens without signing in (on both phone and laptop)
- [ ] Record a 5–10 minute unscripted walkthrough video (camera + screen + voice)
