# Dark Mode Theme System

## Goal
Add a UI-only Light / Dark theme system without changing page structure or application behavior.

## Implementation
- Keep the current light palette unchanged.
- Define a warm near-black `.dark` palette using the existing semantic color roles so all current cards, forms, lists, buttons, and gallery controls inherit correctly.
- Add a compact Light / Dark control next to Sign out in the studio header.
- Initialize from saved `localStorage` preference, otherwise the operating-system preference, and apply the class before hydration to avoid a visible theme flash.
- Persist user changes and add subtle color transitions while respecting reduced-motion preferences.
- Keep the fullscreen viewer dark and visually consistent.

## Validation
- Check existing routes for non-semantic colors and contrast issues.
- Verify representative public, admin, upload, album, and client gallery pages at desktop and mobile widths.
- Confirm refreshing preserves the chosen theme and first visits honor system preference.
