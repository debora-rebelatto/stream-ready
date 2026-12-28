---
name: clean-architecture
description: Clean Architecture layer boundaries, minimal React component rules, Lauren Tan constraint engineering, and Jest testing/mocking standards for Stream Ready. Use when adding features, refactoring frontend/backend modules, or writing tests.
---

# Clean Architecture & Constraint Engineering

## Lauren Tan Constraint Engineering ("Pit of Success")

1. **Codebase as Strict Boundary:** Enforce architectural boundaries via TypeScript strict mode, `eslint.config.mjs` (`no-restricted-imports`, custom rules), and `tests/architecture.test.ts` — never rely on prose reminders alone.
2. **Confidence Pyramid:**
   - Level 1: Strict TypeScript types & compiler invariants
   - Level 2: ESLint architectural boundaries & static analysis
   - Level 3: Automated Jest test suite (unit & integration)
   - Level 4: Production build verification (`vite build` + `build:server`)
   - Level 5: Human review focused on business logic & architecture

## Strict Layered Architecture

Dependencies must point **inward**: `views/components` → `controllers` → `services` → `models/utils`.

1. **`src/models/` (Domain Models & Entities):** Pure TypeScript interfaces/types (`MovieModel.ts`, `UserModel.ts`, `CustomListModel.ts`, `SettingsModel.ts`). Zero UI or HTTP dependencies.
2. **`src/services/` (Business Logic & Gateways):** Encapsulates API requests and external integrations (Stremio, Cinemeta, TMDB, Torrentio). Views and components must never call `fetch` or low-level HTTP clients directly.
3. **`src/controllers/` (UI State & Interaction):** Custom React hooks (`use*Controller.ts`) managing state, `useEffect`, forms, filtering, pagination, and action handlers.
4. **`src/views/` (Presentational Views):** High-level page layouts (`LandingPageView.tsx`, `UserDashboardView.tsx`, `SettingsPageView.tsx`) consuming controllers.
5. **`src/components/` (Minimal UI Widgets):** Reusable atomic/molecular components (`< 150–200 lines`). If a component grows or accumulates state/effects, extract logic into `src/controllers/` and split sub-sections into child components. Reuse `<ModalShell />` for modals.
6. **`src/utils/` (Pure Functions & Adapters):** Stateless transformers, validators, and adapters.
7. **`server/` (Backend Layers):**
   - `server/repositories/`: Database access (Supabase & cache repositories).
   - `server/controllers/`: Express route handlers (`addon`, `auth`, `watchlist`, `customList`, `system`).
   - `server/services/`: Core backend business logic (`QualityChecker`, `StremioAddon`, `StremioAuth`, `Cinemeta`, `TMDB`).
   - Keep `server.js` minimal (`< 150 lines`) as middleware + route bootstrap.

## Testing & Mocking Standards

- Never perform real external network calls in tests; mock Torrentio, Cinemeta, and Stremio API calls with `jest.fn()`.
- Always clear `setTimeout`, `setInterval`, and `AbortController` handles in `try ... finally` blocks so Jest does not hang.
- Maintain test coverage for every new controller, service, repository, and utility.
- Leave touched code cleaner than you found it (Boy Scout Rule).
