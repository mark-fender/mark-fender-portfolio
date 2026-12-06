# Intro Loader Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a session's first load, the mountain logo with the glass `markfender` wordmark under it is lit by one diagonal light band, then hands off smoothly to the page; the wordmark leaves the footer.

**Architecture:** A self-contained boot function, serialized into a plain `<script>` in the root layout's `<head>`, decides before first paint whether the intro plays and marks `<html>` with `data-intro`. Everything visual is server-rendered markup (one inline SVG lockup) plus CSS keyframes scoped under that attribute, so no case without the attribute changes. The hero's existing CSS entrances wait on a `--intro-offset` custom property.

**Tech Stack:** Next.js 16 App Router, React 19, Tailwind CSS 4, Vitest (node), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-06-intro-loader-design.md`

## Global Constraints

- No new dependencies; no GSAP; Motion stays where it is.
- Intro animations are transform or opacity only; nothing animates `background-position`, layout, or a filter on anything bigger than the lockup.
- The intro exists only under `html[data-intro]`: no JavaScript, reduced motion, a played session and blocked storage all render today's page unchanged.
- Session flag: `sessionStorage['intro-played'] = '1'`.
- The overlay is `aria-hidden`, `pointer-events: none`, `z-index: 90` (the skip link is `z-100` and must stay above it).
- Timings (from the spec): sweep 0.1–1.0 s; word in 0.35–0.85 s; overlay fade 1.05–1.65 s (600 ms, ease-in-out); lockup scale 1 → 1.04 during the fade; `main` settles `scale(1.025)` → `scale(1)` 1.0–1.9 s; `--intro-offset` 1.15 s; header fade at 1.45 s; skip fade 200 ms; cleanup at 5 s.
- Lockup gap between logo and word: about 0.08 em of the word's size. Band: 135°, about 75 % `--glass-light` at its core.
- Read `node_modules/next/dist/docs/` before touching the layout (AGENTS.md). Unit coverage thresholds (95/90/95/95 over `src/**/*.ts`) must hold.
- Every e2e spec imports `test` from `e2e/fixtures.ts`; any console error fails it.

## Review Focus

1. **Storage blocked** (Safari private mode, storage disabled): `sessionStorage` throws → no intro, no exception. Test: Task 1, `does not play when storage throws`.
2. **Soft navigation after the intro** (the language toggle uses `router.push`): the hero must not wait or replay. Test: Task 3, `language switch after the intro has no entrance delay`.
3. **320 px wide phone:** the lockup fits inside the viewport, nothing clipped. Test: Task 2, `lockup fits at 320 px`.
4. **Keyboard user presses Tab on the first frame:** the intro skips and the skip link is focused and on top. Test: Task 2, `Tab skips the intro and focuses the skip link`.
5. **Light theme:** the glass colours switch with `data-theme='light'` (`--glass-light: #fff`, rim 55 %). Check: Task 5, light-theme frame review.

---

**Before Task 1:** the spike is uncommitted on `feat/intro-loader`. Run `git restore src/features/hero src/app/globals.css "src/app/[lang]/layout.tsx" && rm src/features/intro/IntroSpike.tsx`, so every task starts from `main`'s code and its tests fail first. The spec and this plan stay.

## File Structure

| File                                                                      | Responsibility                                                                              |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `src/features/intro/boot.ts` (create)                                     | `introBoot()` and its serialized `introBootScript`: play decision, skip, cleanup            |
| `src/features/intro/boot.test.ts` (create)                                | Unit tests for the boot function with stubbed globals                                       |
| `src/features/intro/IntroLoader.tsx` (create)                             | Server component: overlay + SVG lockup                                                      |
| `src/features/intro/intro.css` (create)                                   | All intro styles and keyframes, scoped under `html[data-intro]`                             |
| `src/features/intro/index.ts` (create)                                    | Re-exports `IntroLoader`, `introBootScript`, `INTRO_STORAGE_KEY`                            |
| `src/design-system/tokens.css` (modify)                                   | Intro timing tokens                                                                         |
| `src/app/globals.css` (modify)                                            | `@import` intro.css; remove the spike block; remove `glass-text` and `wordmark-light`       |
| `src/app/[lang]/layout.tsx` (modify)                                      | `<head>` boot script; mount `IntroLoader`; drop spike import and the footer `wordmark` prop |
| `src/features/hero/Hero.tsx`, `PortraitCard.tsx`, `Contours.tsx` (modify) | Entrances wait on `--intro-offset`                                                          |
| `src/components/layout/Footer.tsx` (modify)                               | Wordmark row removed                                                                        |
| `src/content/site.ts`, `tokens.css` comments (modify)                     | `wordmark` now feeds the intro                                                              |
| `e2e/fixtures.ts` (modify)                                                | `intro` option: marks the session as played unless a spec opts in                           |
| `e2e/intro.spec.ts` (create)                                              | Intro behaviour end to end                                                                  |

---

### Task 1: Boot script

**Files:**

- Create: `src/features/intro/boot.ts`, `src/features/intro/boot.test.ts`

**Interfaces:**

- Produces: `INTRO_STORAGE_KEY = 'intro-played'`, `INTRO_CLEANUP_MS = 5000`, `introBoot(key: string, cleanupMs: number): void`, `introBootScript: string` (`` `(${introBoot.toString()})(${JSON.stringify(INTRO_STORAGE_KEY)},${INTRO_CLEANUP_MS})` ``).

`introBoot` must be self-contained (no imports, no outer variables): it is serialized with `toString()`, the way next-themes ships its script.

- [ ] **Step 1: Write the failing tests** in `boot.test.ts`. Stub `document.documentElement` (an object with `setAttribute`/`removeAttribute`/`hasAttribute` over a `Map`, and `style.setProperty`/`removeProperty` over another), `matchMedia`, `sessionStorage`, `addEventListener`/`removeEventListener` (record handlers) with `vi.stubGlobal`; `vi.useFakeTimers({ toFake: ['setTimeout', 'performance'] })`.
  - `plays on a first visit`: no flag, motion allowed → `data-intro` set to `''`; `sessionStorage.setItem` called with `('intro-played', '1')`.
  - `does not play with reduced motion`: `matchMedia('(prefers-reduced-motion: reduce)').matches === true` → no `data-intro`, storage untouched.
  - `does not play when already played`: `getItem` returns `'1'` → no `data-intro`.
  - `does not play when storage throws`: `getItem` throws → no `data-intro`, `introBoot` does not throw.
  - `a key press skips`: after boot, advance 400 ms, call the recorded `keydown` handler → `data-intro-skip` set; `--intro-offset` set to `'0.4s'`; listeners for `pointerdown`, `keydown`, `wheel`, `touchstart` removed.
  - `cleans up after the intro`: advance 5000 ms → `data-intro`, `data-intro-skip` and `--intro-offset` removed; all four listeners removed.
  - `the serialized script runs`: `new Function(introBootScript)()` with the same stubs sets `data-intro`.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/features/intro/boot.test.ts`
Expected: FAIL, cannot resolve `./boot`.

- [ ] **Step 3: Implement `introBoot(key, cleanupMs)` in `boot.ts`.** Read the flag inside `try`; any throw means "don't play". Record `performance.now()` at boot; skip sets `--intro-offset` to the elapsed seconds (rounded to 2 decimals, written as `` `${s}s` ``) on `documentElement.style`. Listeners are added in the capture phase, passive.

- [ ] **Step 4: Run the tests and coverage**

Run: `npx vitest run src/features/intro/boot.test.ts && npm run test:coverage`
Expected: PASS; thresholds hold.

- [ ] **Step 5: Commit**

```bash
git add src/features/intro/boot.ts src/features/intro/boot.test.ts docs/superpowers
git commit -m "feat(intro): add the intro boot script"
```

---

### Task 2: Overlay, lockup and layout wiring

**Files:**

- Create: `src/features/intro/IntroLoader.tsx`, `src/features/intro/intro.css`, `src/features/intro/index.ts`, `e2e/intro.spec.ts`
- Modify: `e2e/fixtures.ts`, `src/app/[lang]/layout.tsx`, `src/app/globals.css`, `src/design-system/tokens.css`

**Interfaces:**

- Consumes: `introBootScript`, `INTRO_STORAGE_KEY` (Task 1).
- Produces: `<IntroLoader wordmark: string />`; the overlay carries `data-intro-overlay`; CSS custom property `--intro-offset` set to `var(--intro-hero-delay)` on `html[data-intro]:not([data-intro-skip])`; tokens below.

- [ ] **Step 1: Add the fixture option** in `e2e/fixtures.ts`: `intro: [false, { option: true }]`; an auto fixture that, when `intro` is false, runs `page.addInitScript((key) => sessionStorage.setItem(key, '1'), INTRO_STORAGE_KEY)` (import the key from `../src/features/intro/boot`). Existing specs then never see the intro.

- [ ] **Step 2: Write the failing e2e tests** in `e2e/intro.spec.ts` with `test.use({ intro: true })`:
  - `plays once per session`: `goto('/')` → `html` has attribute `data-intro`; `[data-intro-overlay]` is visible; `page.reload()` → `html` has no `data-intro`.
  - `reduced motion shows the page without an intro`: `emulateMedia({ reducedMotion: 'reduce' })` before `goto` → no `data-intro`; overlay hidden.
  - `ends by itself`: after `goto`, `expect(overlay).toBeHidden({ timeout: 3000 })`; `html` loses `data-intro` within 6 s.
  - `Tab skips the intro and focuses the skip link`: `keyboard.press('Tab')` at once → `html` has `data-intro-skip`; the skip link is focused, and `elementFromPoint` at its centre is the skip link.
  - `lockup fits at 320 px`: viewport 320×640 → the lockup SVG's bounding box lies within 0…320 horizontally.

- [ ] **Step 3: Run them to verify they fail**

Run: `npx playwright test e2e/intro.spec.ts --project=desktop`
Expected: FAIL, no `data-intro-overlay`.

- [ ] **Step 4: Add the tokens** to `tokens.css` under Motion, values from the spec:

| Token                                     | Value              |
| ----------------------------------------- | ------------------ |
| `--intro-sweep` / `--intro-sweep-delay`   | `900ms` / `100ms`  |
| `--intro-word` / `--intro-word-delay`     | `500ms` / `350ms`  |
| `--intro-exit` / `--intro-exit-delay`     | `600ms` / `1050ms` |
| `--intro-settle` / `--intro-settle-delay` | `900ms` / `1000ms` |
| `--intro-hero-delay`                      | `1150ms`           |
| `--intro-header-delay`                    | `1450ms`           |
| `--intro-skip`                            | `200ms`            |

- [ ] **Step 5: Implement `IntroLoader`** as a server component: `<div data-intro-overlay aria-hidden className='intro'>` holding one `<svg>` (`overflow='visible'`) with, in order: a `<defs>` (the glass base `linearGradient` at 160°, lit `color-mix(var(--glass-light) var(--glass-rim), var(--subtle-foreground))` to `--subtle-foreground` at 45 %; the band `linearGradient` at 135°; two `clipPath`s, logo and word; an `feDropShadow` filter matching `glass-text`'s two shadows); the base group (logo `<path d={LOGO_PATH}>` placed in the logo's `LOGO_VIEWBOX` space, and the `<text>` with `text-anchor='middle'`, Sora 600, `letter-spacing: -0.025em`) under the shadow filter; then two band `<rect>`s with the same animation, one clipped to the logo and one clipped to the word inside the word's fading group. Measure the word in the browser (`getComputedTextLength`) to set the viewBox so both centre on one axis and the gap is about 0.08 em.

- [ ] **Step 6: Write `intro.css`** and `@import` it from `globals.css`. Everything under `html[data-intro]`: the overlay fixed, `inset: 0`, `--background`, `z-index: 90`, `pointer-events: none`; band `translate` from fully off the lockup's upper left to fully off its lower right (`--intro-sweep`, ease-in-out); word opacity 0 → 1 with a 0.12 em rise; overlay opacity → 0 then `visibility: hidden` (`--intro-exit`, `cubic-bezier(0.65, 0, 0.35, 1)`); the SVG scales 1 → 1.04 and fades slightly ahead of the overlay; `main` `scale(1.025)` → `scale(1)` (`--intro-settle`, `--ease-out-strong`, fill `backwards`, no opacity); `header` opacity from 0 (fill `backwards`, `--intro-header-delay`). Light theme sets `--glass-light: #fff` and `--glass-rim: 55%`, dark sets `var(--foreground)` and `26%`. Under `[data-intro-skip]`: the overlay fades out over `--intro-skip` and `main` and `header` animations are `none`.

- [ ] **Step 7: Wire the layout:** a `<head>` with `<script dangerouslySetInnerHTML={{ __html: introBootScript }} />` (the spike showed this placement logs nothing in development, where a `<script>` in `<body>` did); `<IntroLoader wordmark={site.wordmark} />` as the first child of `<body>`.

- [ ] **Step 8: Run the tests**

Run: `npx playwright test e2e/intro.spec.ts && npm run lint && npm run typecheck`
Expected: PASS on both projects; no lint or type errors.

- [ ] **Step 9: Commit**

```bash
git add src/features/intro src/app src/design-system/tokens.css e2e/fixtures.ts e2e/intro.spec.ts
git commit -m "feat(intro): add the lit wordmark intro on first load"
```

---

### Task 3: Hero entrance waits for the intro

**Files:**

- Modify: `src/features/hero/Hero.tsx:10-11`, `src/features/hero/PortraitCard.tsx:54`, `src/features/hero/Contours.tsx:27-28`
- Test: `e2e/intro.spec.ts`

**Interfaces:**

- Consumes: `--intro-offset` (Task 2).

- [ ] **Step 1: Write the failing tests** in `e2e/intro.spec.ts`:
  - `hero entrance waits for the intro`: the `h1`'s first animation has `effect.getTiming().delay >= 1150`; the portrait `<img>`'s `develop` animation `>= 1250`; the first contour `<path>`'s draw animation `>= 1150`.
  - `language switch after the intro has no entrance delay`: wait for `html` to lose `data-intro`, click the Slovak switch, then the `h1`'s running animations all have `delay < 1000` (or none run).
  - `skip starts the entrance at once`: press `Shift` at 400 ms → within 1.5 s the `h1`'s computed color equals `--foreground`.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx playwright test e2e/intro.spec.ts -g "entrance|language" --project=desktop`
Expected: FAIL on the delay assertions.

- [ ] **Step 3: Implement.** `Hero.tsx`'s `at(s)` returns `animationDelay: calc(var(--intro-offset, 0s) + ${s}s)`; the portrait image's `[animation-delay:…]` becomes `calc(var(--intro-offset,0s)+0.1s)`; in `Contours.tsx` only the path draw delay takes the offset. The breathe group keeps its plain delay, so removing the offset at cleanup never shifts its phase. Leave `PortraitCard`'s Motion `y` entrance as it is: under the overlay its 14 px rise is not seen, and the image's `develop` carries the visible entrance.

- [ ] **Step 4: Run the tests**

Run: `npx playwright test e2e/intro.spec.ts`
Expected: PASS on both projects.

- [ ] **Step 5: Commit**

```bash
git add src/features/hero e2e/intro.spec.ts
git commit -m "feat(hero): hold the entrance until the intro hands off"
```

---

### Task 4: Wordmark leaves the footer

**Files:**

- Modify: `src/components/layout/Footer.tsx`, `src/app/[lang]/layout.tsx`, `src/app/globals.css`, `src/content/site.ts:11`, `src/design-system/tokens.css:23`
- Test: `e2e/intro.spec.ts`

- [ ] **Step 1: Write the failing test** `footer has no wordmark`: `expect(page.locator('footer')).not.toContainText('markfender')`.

- [ ] **Step 2: Run it to verify it fails**

Run: `npx playwright test e2e/intro.spec.ts -g footer --project=desktop`
Expected: FAIL.

- [ ] **Step 3: Implement.** Delete the footer's wordmark `<div>` and the `wordmark` prop, plus the `lightStyle` import if nothing else in the file uses it. Drop `wordmark={site.wordmark}` from the layout's `<Footer>`. Delete `@utility glass-text` and `@keyframes wordmark-light` from `globals.css` once `rg "glass-text|wordmark-light" src` finds no other user. Update the comments: `site.ts` says the wordmark is the intro's; the `--subtle-foreground` comment says "intro wordmark".

- [ ] **Step 4: Run the checks**

Run: `npx playwright test e2e/intro.spec.ts && npm run lint && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src e2e/intro.spec.ts
git commit -m "refactor(footer): move the wordmark to the intro"
```

---

### Task 5: Verify, measure, review

**Files:** none unless a check fails.

- [ ] **Step 1: Frame review.** With `npm run dev`, open `/en` in a fresh session, pause all animations with `document.getAnimations()` and step `currentTime` through 0, 300, 600, 900, 1100, 1350, 1600, 2000 ms at 1440×900, 390×844 and 320×640, in dark and light themes. Expected: the band reads as one diagonal from upper left to lower right across logo then word; the gap is tight; no dip in brightness during the hand-off; the light theme's glass is visible.

- [ ] **Step 2: LCP and CLS.** In a production build (`npm run build && npm run start`), record a Performance trace of a first-session load and of a played-session load. Expected: the LCP element is the hero `h1` or the portrait, never the overlay; CLS 0.00 in both; LCP within about 100 ms between the two.

- [ ] **Step 3: Full check**

Run: `npm run check`
Expected: lint, format, typecheck, unit coverage and e2e all pass.

- [ ] **Step 4: Codex review** (CLAUDE.md). Run `node "$CODEX" review --wait` on the branch (`--base main --scope branch`). Verify each finding against the code, fix the ones that hold, and list fixed or rejected with a reason in the hand-off.

- [ ] **Step 5: Commit any fixes**

```bash
git add -A src e2e docs
git commit -m "fix(intro): address review findings"
```
