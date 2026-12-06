# Intro loader: the glass wordmark, lit once

Status: approved (variant B, after the spike) · 2026-12-06

## Intent

A short opening moment on first load: a lit brand mark on a quiet screen, then the page settles into place. The mark is the mountain logo with the glass `markfender` wordmark stacked close under it. A band of light, the footer's glass sweep but brighter and run once, crosses the lockup diagonally from upper left to lower right. The wordmark leaves the footer: it lives in the intro now.

## Goals

- Smooth throughout: every intro animation is transform or opacity; nothing animates `background-position`, layout, or a filter on anything bigger than the lockup.
- The hero is readable at about 1.3 s and settled by about 2.1 s.
- The hand-off from loader to page is one continuous move, with no dim dip between them.
- It starts on the first paint, before hydration, like the hero entrance does today.

## Non-goals

- Any scroll-linked motion (the Off the clock photo-to-card moment is a separate, later step).
- GSAP or any new animation dependency.
- New artwork, fonts or colours: the intro uses the site's own logo, wordmark, Sora and palette.

## Anti-goals (a failure even if it works)

- Anyone waits for it: on a repeat load in the same session, or after a click, key or scroll, the content shows at once.
- It hides content when it can't run: no JavaScript and reduced motion both get the plain page.
- It costs the page its LCP or adds layout shift.

## Decisions

**Variant B, chosen from the spike** (`?intro=a` and `?intro=b` compared on the real page). Changes asked for after seeing it:

1. Smoother overall.
2. The light travels diagonally, upper left to lower right, as one band across logo and word.
3. Less space between the logo and the word.
4. A smoother hand-off from the loader to the page.

**Look.** A full-screen layer in `--background`. Centred lockup: the `Logo` mark above `markfender`, gap about 0.08 em of the word's size (the spike's was 0.28 em). Base fill is `glass-text`'s: the lit gradient over `--subtle-foreground`, the 1 px top highlight and the soft drop shadow, in both themes.

**The light.** The lockup is one inline SVG: the logo path and the word as SVG `<text>` in Sora 600. One band (a linear gradient, about 75 % `--glass-light` at its core, soft edges) runs at 135° and is moved with a CSS `transform` from fully off the lockup's upper left to fully off its lower right. It is drawn twice with the same keyframes: once clipped to the logo, once clipped to the word inside the word's fading group, so it reads as one band. SVG text is not an LCP candidate, so the overlay cannot take the page's LCP.

**Timeline.**

| Time        | What happens                                                                                                                                                           |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0           | Logo visible on first paint                                                                                                                                            |
| 0.1–1.0 s   | The band crosses the lockup diagonally (crosses the logo ~0.2–0.55 s, the word ~0.5–0.95 s)                                                                            |
| 0.35–0.85 s | The word comes in under the logo: opacity and a 0.12 em rise (no blur: in SVG it would be a filter repainted every frame)                                              |
| 1.05–1.65 s | Hand-off: the overlay fades out (600 ms, ease-in-out); the lockup scales 1 → 1.04 and fades a little ahead of it                                                       |
| 1.0–1.9 s   | Underneath, `main` settles from `scale(1.025)` to `scale(1)` with transform only (its opacity never animates, so the overlay's fade isn't multiplied by a second fade) |
| 1.15 s on   | The hero entrance, contours and portrait develop run, offset by `--intro-offset`                                                                                       |
| 1.45 s      | The header fades in, last                                                                                                                                              |

**When it plays.** A blocking inline script in the root layout's `<head>` (a plain `<script>`: `next/script`'s `beforeInteractive` runs after first paint, and a `<script>` inside `<body>` makes React log an error in development), before first paint, sets `data-intro` on `<html>` only when JavaScript runs, `prefers-reduced-motion` isn't `reduce`, and `sessionStorage` has no played flag (then it sets the flag). Everything intro-related is scoped under that attribute; every other case renders today's page unchanged.

**Skipping.** A click, key press, wheel or touch while it runs sets `data-intro-skip`: the overlay fades out in 200 ms, and `--intro-offset` becomes the time already elapsed, so the hero entrance starts at that moment from its first frame.

**Cleanup.** 5 s after boot, when every offset entrance has finished (the last contour draw ends at about 4.8 s), the script removes `data-intro`, `data-intro-skip` and `--intro-offset`, so a later soft navigation such as the language switch renders without any intro delay. The contours' breathe loop is not offset, so removing the offset never shifts its phase.

**Accessibility.** The overlay is `aria-hidden`, has no pointer events and takes no focus; the skip link sits above it.

**Footer.** The wordmark row and `lightStyle('footer-wordmark')` go; the footer keeps its info row. `glass-text` and the `wordmark-light` keyframes go with it if nothing else uses them. `site.wordmark` stays and feeds the intro.

## Approaches considered

- **Server-rendered markup plus CSS keyframes, the lockup as one SVG (chosen).** Plays before hydration, one shared coordinate space for the diagonal band, transform-only motion, and SVG text keeps the LCP on the hero.
- **HTML text with `background-clip: text` (the spike).** Rejected after the spike: animating `background-position` repaints every frame, and a diagonal band can't stay continuous across two separately clipped elements.
- **A Motion client component.** Rejected: it starts only after hydration, which adds the wait the brief rules out.
- **GSAP.** Rejected: a dependency for a one-shot sequence CSS already handles.

## Constraints

- Next.js 16 App Router: read `node_modules/next/dist/docs/` on scripts in the root layout before choosing how the blocking script is emitted.
- Intro durations become tokens in `tokens.css`, mirrored in `src/design-system/motion.ts` where JS needs them.

## Left to the builder

- The SVG's viewBox and the word's size, measured in the browser so logo and word share one centre at every width down to 320 px.
- Removing the spike (`IntroSpike.tsx`, the spike CSS, `?intro=`) once the real intro replaces it.
