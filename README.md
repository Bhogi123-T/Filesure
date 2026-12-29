# FileSure — A Company's Story

**Turn complex company filings into a story that anyone can understand.**

A responsive, zero-build web application that transforms raw Indian MCA company filings into meaningful business insights. It helps business owners, Chartered Accountants (CAs), and legal professionals understand a company's financial journey, important events, and hidden data-quality issues — all in one place.

---

## Overview

Company filings contain valuable information, but understanding years of financial statements, annual returns, and corporate events can be difficult.

**FileSure — A Company's Story** solves this problem by converting raw filing data into a clear, interactive dashboard.

The application processes company filings, identifies inconsistencies, normalizes financial values, and presents the results through financial charts, a company timeline, and an automated data-quality report.

The goal is simple: help users understand a company's financial and compliance history in about a minute.

## Key Features

### 1. Company Story at a Glance
- AI-friendly, automatically generated executive summary.
- Company Trust Score based on detected data-quality issues.
- Key financial indicators, including latest revenue, profit/loss, and peak financial year.
- Important business takeaways and data-quality highlights.

### 2. Financial Performance Dashboard
- Interactive revenue and profit visualizations.
- Net profit margin trend chart.
- Support for profit and loss values.
- Automatic financial unit detection.
- Unit switcher:
  - Auto
  - ₹ Crores
  - ₹ Lakhs
  - Exact ₹
- CSV export for financial data.
- Visual indicators for missing years and suspected unit mismatches.

### 3. Year-by-Year Company Timeline
- Chronological company filing history.
- Important corporate events and filing details.
- Filing form badges and restatement indicators.
- Explicit gap-year cards when annual filings are missing.
- Easy-to-understand descriptions of company changes.

### 4. Automated Data Quality Audit

One of the core features is an automated audit engine that identifies hidden problems in company filings.

It detects:

- Duplicate and near-duplicate filings.
- Conflicting filing identifiers and revised financial statements.
- Mixed currencies and financial units.
- Missing, null, N/A, and unreadable financial values.
- Negative revenue and unusual financial figures.
- Accounting inconsistencies.
- Invalid, ambiguous, and future filing dates.
- Missing financial years and annual returns.
- Company metadata inconsistencies.
- Differences between precomputed summaries and cleaned financial totals.
- Corrupt or unexpected JSON entries.

Every detected issue is presented with a plain-English explanation, original values, the handling decision, and the resulting cleaned values wherever applicable.

**Important:** Missing or invalid financial values are not silently converted to zero.

### 5. Flexible Data Input and Edge-Case Handling
- Automatic loading of `filings.json`.
- Drag-and-drop JSON file upload.
- Paste JSON directly into the application.
- URL-based data loading with CORS fallback handling.
- Friendly messages for empty or malformed JSON.
- Searchable and paginated raw filings explorer.
- Designed to handle large datasets, including 1,500+ filing records.

### 6. Responsive Design
- Works on desktop, laptop, tablet, and mobile.
- Clean financial dashboard interface.
- Accessible inline SVG charts.
- Responsive layouts and readable typography.
- User-friendly empty and error states.

---

## Data Quality Findings

The application was tested against the supplied `filings.json` dataset for **Tarangini Packaging Pvt. Ltd.**

The following data-quality problems were identified:

| Issue | Finding | Handling |
|---|---|---|
| Duplicate filing | S1081 appears twice with different date formats | Normalize dates and retain one filing |
| Revised accounts | S1166 was superseded by S1171 | Use the revised filing and archive the original |
| Unit mismatch | S1239 reports Lakhs between Crores-scale years | Flag suspected mismatch and allow comparison |
| Loan chronology | Loan repayment date precedes registration date | Flag as a critical anomaly without changing the original date |
| Missing accounts | FY 2020-21 accounts are missing | Show an explicit timeline gap |
| Mixed units | Rupees, Lakhs and Crores appear across filings | Normalize financial values to INR |
| Delayed filing | FY 2019-20 accounts filed on 12 January 2021 | Highlight the filing date for review |
| Missing annual returns | Annual returns are absent in several financial years | Highlight missing compliance records |

The application preserves original filing information while making cleaning and interpretation decisions transparent.

---

## Technology Stack

| Technology | Purpose |
|---|---|
| HTML5 | Semantic page structure |
| CSS3 | Responsive styling and layout |
| JavaScript (ES6+) | Application logic and data processing |
| JSON | Company filing data |
| SVG | Financial charts and visualizations |
| Git & GitHub | Version control and source code hosting |
| GitHub Pages / Vercel / Netlify | Static website deployment |

**Architecture:** Zero-build, dependency-free frontend application. No backend server or framework compilation is required.

---

## Project Structure

```text
FileSure/
│
├── index.html
├── styles.css
├── filings.json
│
├── js/
│   ├── schema.js
│   ├── quality.js
│   ├── narrative.js
│   ├── charts.js
│   ├── samples.js
│   └── app.js
│
├── ai-chats/
│   └── README.md
│
└── README.md
```

### Module Responsibilities

| File | Responsibility |
|---|---|
| `index.html` | Main application structure |
| `styles.css` | Design system and responsive styling |
| `schema.js` | JSON parsing, date and financial normalization |
| `quality.js` | Data validation, anomaly detection and trust scoring |
| `narrative.js` | Company story and yearly event generation |
| `charts.js` | SVG financial charts and tooltips |
| `samples.js` | Sample data and edge-case fixtures |
| `app.js` | Application state, user interactions, filters and exports |
| `filings.json` | Original company filing dataset |
| `ai-chats/` | Unedited AI conversation exports |

---

## Getting Started

### Prerequisites

- A modern web browser.
- Git (optional, for cloning the repository).
- Python or Node.js (optional, for running a local server).

### 1. Clone the Repository

```bash
git clone https://github.com/YOUR_USERNAME/YOUR_REPOSITORY.git
```

### 2. Open the Project

```bash
cd FileSure
```

### 3. Download the Company Filings

Download the original dataset:

[Download filings.json](https://careers.filesure.in/public/data/filings.json)

Place the downloaded file in the project root directory.

### 4. Run the Application

You can open `index.html` directly in your browser and upload the JSON file.

Alternatively, start a local development server:

**Using Python:**

```bash
python -m http.server 8000
```

Open:

```text
http://localhost:8000
```

**Using Node.js:**

```bash
npx serve .
```

No package installation, build process, or framework compilation is required.

---

## Deployment

The application can be deployed using any static website hosting platform.

### GitHub Pages

1. Push the project to a public GitHub repository.
2. Open repository Settings.
3. Navigate to Pages.
4. Select Deploy from a branch.
5. Choose the `main` branch and root folder.
6. Save the settings.
7. Open the generated public website URL.

### Other Hosting Options

- [Vercel](https://vercel.com/)
- [Netlify](https://www.netlify.com/)
- [GitHub Pages](https://pages.github.com/)

No build command is required. The project can be deployed directly from the repository root.

---

## Testing and Validation

The application is designed to handle different data conditions.

| Test Case | Expected Behaviour |
|---|---|
| Valid JSON | Parse and display company information |
| Empty input | Show a friendly empty state |
| Invalid JSON | Display a readable error message |
| Missing financial values | Preserve missing-value status |
| Duplicate filings | Identify and report duplicates |
| Revised filings | Select the appropriate valid version |
| Mixed financial units | Normalize and flag suspicious values |
| Missing financial years | Display timeline gaps |
| Large datasets | Support searchable and paginated records |
| Mobile screen | Maintain readable and usable layouts |

---

## Design Principles

The application follows a few important principles:

- **Clarity first:** Complex financial information should be understandable without technical knowledge.
- **Transparency:** Every data-cleaning decision should be visible to the user.
- **Accuracy:** Original filing values should remain distinguishable from normalized or interpreted values.
- **Responsive experience:** The dashboard should work smoothly across screen sizes.
- **Reliability:** Invalid or incomplete inputs should not silently produce misleading results.

---

## Future Improvements

- Support for multiple company datasets.
- Advanced financial comparison across companies.
- Downloadable PDF company reports.
- More detailed compliance and filing analytics.
- Advanced filtering by financial year and filing type.
- Improved data validation and anomaly explanations.

---

## Project Information

**Project:** A Company's Story  
**Organization:** FileSure  
**Category:** Financial Data Analytics / Web Development  
**Application Type:** Responsive Static Web Application  
**Primary Dataset:** Indian MCA Company Filings (JSON)

**Live Demo:** [Add your deployed website URL]

**GitHub Repository:** [Add your public repository URL]

---

*Built with a focus on making complex company records easier to understand, verify, and explore.*

