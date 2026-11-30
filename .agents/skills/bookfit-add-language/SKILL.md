---
name: bookfit-add-language
description: Use when asked to add a new UI language to BookFit (web React + Vite application) beyond the Spanish (`es`) and English (`en`) baseline. Guides end-to-end language onboarding, locale formatting, error-code mapping, validation, and documentation without enabling incomplete translations.
---

# BookFit Add Language

Apply this skill when adding a new supported interface language to BookFit. BookFit is a React + Vite web application (`index.html`, `src/`) backed by a Fastify API (`server/`); there is no Expo or native mobile target in this repository.

## Non-Negotiable Guardrails

- **English fallback**: In automatic language mode, any unsupported locale must continue falling back to English (`en`).
- **Gate before enabling**: Never expose or enable the new language in the language selector or supported-language detection list until **100% of UI keys** are translated, reviewed, and verified.
- **Do not translate user content**: Participant names, bios, headlines, training approaches, service/space names and descriptions, credential declarations, uploaded filenames, review notes, and user messages must remain in their original language.
- **Do not alter stored data or currency**: Keep database values, numeric calculations (`src/domain/pricing.ts`), and stored `EUR` cents unchanged; only adapt display formatting.
- **Respect repository architecture**: Follow the existing BookFit i18n utilities/dictionaries and `package.json` scripts without introducing unrequested libraries or replacing the i18n system.

## Step-by-Step Implementation Checklist

1. **Complete and Review Translations**
   - Add reviewed translations for every UI key across all BookFit screens (`src/App.tsx`, `src/views/AgendaView.tsx`, `src/views/CredentialReviewView.tsx`, `src/views/HowItWorksView.tsx`, `src/views/ProfessionalCredentialsPanel.tsx`, `src/components/`), `<title>` / meta strings, loading/empty/validation states, and `aria-*` accessibility labels.
   - Verify every interpolation variable name matches the Spanish (`es`) and English (`en`) source keys exactly, and no translation is empty.

2. **Server Error Code Coverage**
   - Ensure every backend `ApiError` `code` (`server/contracts.ts`, `server/app.ts`, `server/booking-service.ts`, `server/professional-credential-service.ts`, `server/participant-service.ts`) and client transport/CSRF error in `src/api/bookfit.ts` has a reviewed translation and generic fallback in the new language.

3. **Locale Detection, Fallback, and Selector**
   - Update the supported-language registry/type, automatic browser language detection (`navigator.languages` / `navigator.language`), `<html lang>` update logic, and the UI language selector only after translations are complete.
   - Confirm unsupported locales still resolve to English (`en`).

4. **Regional Formatting (Dates, Numbers, Percentages, Currency)**
   - Map the new language to the appropriate BCP 47 locale tag for:
     - `Intl.DateTimeFormat` (appointment dates, weekday/month labels, wall-clock times in `src/App.tsx` and `src/views/AgendaView.tsx`).
     - `Intl.NumberFormat` / `toLocaleString` (hours, counts, percentages, and `EUR` currency formatted from `cents / 100` without currency conversion).
     - Locale-aware collation/casing in `src/domain/calendar.ts` (`localeCompare`) and `src/domain/search.ts` (`toLocaleLowerCase`).

5. **Validation, Documentation, and Verification**
   - Update any translation extraction/validation scripts or parity tests in `tests/` (and any `i18n` script in `package.json` if present) so the new language is checked automatically.
   - Update repository documentation (`README.md` or relevant `docs/` files) to list the newly supported language.
   - Run all relevant checks defined in `package.json`:
     - `pnpm format:check`
     - `pnpm lint`
     - `pnpm typecheck`
     - `pnpm test`
     - `pnpm build`
     - Run any i18n validation script in `package.json` if configured, and `pnpm quality:check` when full stack/DB verification applies.
