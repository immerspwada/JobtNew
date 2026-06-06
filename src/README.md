# JobThai Go — Source Code Structure

This document describes the modular layout of the `src/` directory.

## Directory Map

```
src/
├── main.js             Entry point — bootstraps the app, owns global state,
│                       wires event delegation and renders all screens.
├── config.js           Runtime configuration (Supabase URL, feature flags).
│
├── components/         UI component functions — return HTML strings.
│   └── index.js        Catalogue of all components (see file for details).
│
├── managers/           Business-logic classes (stateful, framework-agnostic).
│   ├── StorageManager.js   Local/Session Storage with fallback & validation.
│   ├── SearchManager.js    Search algorithm, filter state and persistence.
│   └── ApplicationManager.js  3-step application flow and submission.
│
├── services/           External integrations (network / analytics).
│   ├── backend.js      Supabase-backed auth, jobs, saved jobs, applications.
│   ├── analytics.js    Event tracking helpers (track / trackError).
│   └── supabase.js     Supabase client initialisation.
│
├── utils/              Pure helper functions (no side-effects).
│   ├── helpers.js      generateId, formatSalary, formatDate, debounce, throttle.
│   ├── validation.js   validateEmail, validatePhone, validateSalary, sanitizeInput.
│   └── dom.js          escapeHtml, icon builders, showToast, openLayer, closeLayers.
│
├── data/
│   └── jobs.js         Offline fallback job data (used only when Supabase is unavailable).
│
└── lib/
    └── safe-storage.js Thin wrapper around localStorage with try/catch guards.
```

## Dependency Rules

| Layer | May import from |
|-------|----------------|
| `main.js` | `services/*`, `managers/*`, `utils/*`, `components/*`, `config.js` |
| `components/*` | `utils/*` |
| `managers/*` | `utils/*`, `lib/*` |
| `services/*` | `config.js`, `lib/*` |
| `utils/*` | _(nothing in src/)_ |
| `lib/*` | _(nothing in src/)_ |

Circular imports are not allowed.

## Coding Conventions

- All modules use ES Module syntax (`import` / `export`).
- Component functions are **pure** — they take data and return an HTML string.
- Side-effecting logic lives in `managers/` or `services/`, never in `utils/`.
- `src/data/jobs.js` is an **offline fallback only** — never the primary data source.
