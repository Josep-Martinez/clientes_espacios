---
name: bookfit-i18n-audit
description: Use when reviewing a feature, auditing UI localization/formatting, or preparing BookFit changes for integration or a pull request. Audits visible screens, error handling, and locale formatting across `index.html`, `src/`, and API error boundaries, fixes gaps, and verifies with repository checks.
---

# BookFit i18n Audit

Apply this skill when reviewing a BookFit feature or preparing changes to integrate so no untranslated UI text, broken interpolation, unadapted server error, or hardcoded locale formatting slips through.

## Audit Scope in BookFit

Inspect all touched or relevant user-facing files and locale-sensitive helpers:
- Document shell: `index.html` (`<html lang>`, `<title>`, `<meta name="description">`).
- UI views and root app: `src/App.tsx`, `src/views/AgendaView.tsx`, `src/views/CredentialReviewView.tsx`, `src/views/HowItWorksView.tsx`, `src/views/ProfessionalCredentialsPanel.tsx`, and any components under `src/components/`.
- Domain helpers with locale-sensitive sorting, filtering, or formatting: `src/domain/calendar.ts`, `src/domain/search.ts`, `src/domain/pricing.ts`.
- Client API boundary and backend error contracts: `src/api/bookfit.ts`, `server/contracts.ts`, `server/app.ts`.
- Any centralized i18n modules or translation files present in the repository.

## What to Check

1. **Untranslated Strings and Single-Language Defaults**
   - Hardcoded Spanish-only or English-only UI copy in JSX, role/status label maps, tooltips, buttons, headings, or confirmation dialogs.
   - Single-language HTML defaults (`<html lang="es">` not synced with active language) or hardcoded `"es-ES"` / `"en-GB"` in `Intl.DateTimeFormat`, `toLocaleString`, `localeCompare`, or `toLocaleLowerCase`.

2. **Translation Integrity (When Dictionaries / i18n Keys Exist)**
   - Missing keys between `es` and `en` (or any enabled language).
   - Empty or whitespace-only translation strings.
   - Mismatched interpolation placeholders between languages (e.g. `{date}` in `es` vs `{day}` in `en`).
   - English (`en`) fallback behavior in automatic mode for unsupported browser languages.

3. **Loading, Empty, Validation, and Accessibility States**
   - Loading indicators, empty-state messages, inline validation messages, and `aria-label` / `aria-describedby` / `title` / `alt` / `placeholder` attributes.

4. **Server & API Errors Displayed Without Adaptation**
   - `server/app.ts` and `server/contracts.ts` return `{ success: false, data: null, error: { code, message } }`, and `src/api/bookfit.ts` also throws localized network/CSRF/parse messages.
   - Flag any flow that renders `error.message` verbatim to users when `error.code` (such as `invalid_request`, `not_found`, `internal_error`, conflict `409`, or domain `ApiError` codes) should be mapped to a localized UI message with an active-language fallback.

5. **Date, Time, Number, Percentage, and Currency Formatting**
   - Verify dates, times, hours/minutes, percentages, and `EUR` amounts (`cents / 100`) use locale-aware `Intl.DateTimeFormat` / `Intl.NumberFormat` helpers without changing numeric values or converting stored `EUR` currency.

6. **Protect User-Generated Content From Translation**
   - Verify the UI does **not** translate or alter user-authored/stored text: participant names, bios, headlines, training approaches, public zones, service/space names and descriptions, credential titles/declarations, uploaded document names, review notes, or user messages.

## Fix & Verification Workflow

1. **Fix Issues Within Existing Architecture**
   - Fix all identified i18n, formatting, error-mapping, and accessibility copy issues using the repository's existing stack and patterns.
   - Do not add new i18n libraries or rewrite the internationalization system on your own initiative.
2. **Run Existing Repository Checks**
   - Run the verification scripts defined in `package.json`:
     - `pnpm format:check`
     - `pnpm lint`
     - `pnpm typecheck`
     - `pnpm test`
     - `pnpm build`
   - If `package.json` defines an i18n validation script (for example an `i18n:check` script once added to the repo), run it as well.
   - If backend/DB contracts or integration flows were modified and local Supabase is available, run `pnpm test:integration` or `pnpm quality:check`.
3. **Report Findings Clearly**
   - Summarize every file/screen audited, issues found and fixed, and the exact commands run with their results.
   - Explicitly state any limits not verified (e.g., if `pnpm quality:check` or runtime visual inspection in a browser was not run because Supabase/Docker or the dev server was unavailable).
