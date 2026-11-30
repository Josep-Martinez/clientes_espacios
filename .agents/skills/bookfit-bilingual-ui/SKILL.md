---
name: bookfit-bilingual-ui
description: Use when adding or modifying any visible UI screen, label, button, form, status badge, validation message, error message, accessibility attribute, or formatted date/number/currency in BookFit (`index.html`, `src/App.tsx`, `src/views/`, `src/components/`, `src/domain/`, `src/api/bookfit.ts`). Ensures Spanish (`es`) and English (`en`) UI copy stay aligned without translating user-generated content.
---

# BookFit Bilingual UI

Apply this skill whenever creating or editing any user-facing UI element, interactive state, or locale-sensitive display helper in BookFit.

## Core Rules

1. **Supported UI Languages and Fallback**
   - BookFit UI targets Spanish (`es`) and English (`en`).
   - In automatic mode, any unsupported browser or user language must fall back to English (`en`), keeping `<html lang>` synchronized with the active UI language.
   - Follow the repository's existing architecture and i18n utilities (or centralized dictionary/helpers once present). Do not install new i18n dependencies or replace the internationalization setup on your own initiative.

2. **No New Hardcoded Single-Language UI Text**
   - Every new or modified UI string must have reviewed Spanish (`es`) and English (`en`) copy.
   - Use the project's translation/i18n keys if an i18n module exists in `src/`, or keep bilingual `es`/`en` definitions aligned if extending an existing dictionary—never introduce untranslated Spanish-only or English-only literals in JSX or helpers.
   - Keep interpolation placeholder names identical across `es` and `en` (for example `{count}`, `{minutes}`, `{date}`, `{amount}`).

3. **Translate UI Chrome, Never User-Generated Content**
   - **Translate** BookFit interface text: navigation items, headings, role labels (`client`, `professional`, `space_manager`, `credential_reviewer`), modality labels (`room`, `gym`, `home`, `online`), checkout breakdown labels (`X + Z + Y + W`), form labels, placeholders, helper hints, buttons, filters, pagination, toasts, and page `<title>` / meta descriptions.
   - **Preserve in original language** all content written or uploaded by users or stored as participant/catalog records:
     - Participant names (`Client`, `Professional`, `Space Manager`), headlines, bios, training approaches, and public zone/location names.
     - Service names, descriptions, class activities, required equipment, and space names, descriptions, and amenities.
     - Professional credential declarations, titles, supporting document filenames, reviewer notes, and booking/cancellation notes or messages.

4. **Check All UI States and Accessibility**
   - Verify translations for:
     - **Loading states** (spinners, skeleton labels, submit-in-progress button labels).
     - **Empty states** (no search results, empty agenda, no pending credential reviews, empty waitlist).
     - **Validation and error states**, including mapping backend `ApiError` codes (`server/contracts.ts`, `server/app.ts`) and network/CSRF failures in `src/api/bookfit.ts` (`error.code`) to localized messages instead of showing raw server prose verbatim.
     - **Accessibility attributes**: `aria-label`, `aria-labelledby` targets, `aria-describedby`, `aria-live` announcements, `title`, `alt`, and input `placeholder` values.

5. **Locale-Aware Dates, Numbers, Percentages, and Currency**
   - Format dates, times, numbers, percentages, and `EUR` amounts (stored in integer cents such as `priceCents` and `amount_cents` in `src/domain/pricing.ts` and `server/payment-provider.ts`) for the active locale using `Intl.DateTimeFormat` and `Intl.NumberFormat` (or the shared formatters used in `src/App.tsx` and `src/views/AgendaView.tsx`).
   - Keep `timeZone: "Europe/Madrid"` where BookFit appointment wall-clock formatting requires it, without hardcoding `"es-ES"` for the active display locale.
   - **Never** alter numeric values, round commissions outside `src/domain/pricing.ts`, or convert stored `EUR` amounts into another currency.

## Workflow Checklist

Before finishing any UI change:
1. Confirm every new or edited string exists in both `es` and `en` with matching placeholders.
2. Confirm no user-supplied fields or uploaded file names are passed through translation lookups.
3. Confirm dates, times, durations, percentages, and `EUR` prices format cleanly for both `es` and `en`.
4. Run the applicable repository checks from `package.json`:
   - `pnpm format:check`
   - `pnpm lint`
   - `pnpm typecheck`
   - `pnpm test`
   - `pnpm build`
   - Run any project i18n check script defined in `package.json` if one exists.
