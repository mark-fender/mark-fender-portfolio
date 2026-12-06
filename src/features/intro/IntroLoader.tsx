import { LOGO_PATH } from '@/components/Logo';

// The lockup is one SVG so a single diagonal light band can cross the logo and the word in the
// same coordinate space. Geometry is in user units at a 100-unit word (Sora 600, -0.025em):
// its ink spans x 7.9-573.4 and rises 73.8 above the baseline; the logo is 731 x 369.
const VIEW_W = 600;
const VIEW_H = 166;
const LOGO_W = 150;
const LOGO_SCALE = LOGO_W / 731;
const LOGO_X = (VIEW_W - LOGO_W) / 2;
const GAP = 8; // 0.08em of the word
const BASELINE = (369 * LOGO_SCALE + GAP + 73.8).toFixed(1);
const WORD_X = (VIEW_W / 2 - (7.9 + 573.4) / 2).toFixed(2);
// The band's rect is a square centred on the origin; intro.css moves it along the diagonal.
const BAND = 1000;

const Word = ({ text }: { text: string }) => (
  <text x={WORD_X} y={BASELINE} className='intro-word-text'>
    {text}
  </text>
);
const LogoShape = () => (
  <path d={LOGO_PATH} transform={`translate(${LOGO_X} 0) scale(${LOGO_SCALE})`} />
);
const Band = ({ clip }: { clip: string }) => (
  <g clipPath={`url(#${clip})`}>
    <rect
      className='intro-band'
      x={-BAND / 2}
      y={-BAND / 2}
      width={BAND}
      height={BAND}
      fill='url(#intro-band)'
    />
  </g>
);

const IntroLoader = ({ wordmark }: { wordmark: string }) => (
  // Two layers: .intro only fades on a skip; .intro-stage runs the timed sequence, so a skip
  // during the hand-off fades from where it is instead of snapping back to opaque.
  <div data-intro-overlay aria-hidden className='intro'>
    <div className='intro-stage'>
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        overflow='visible'
        focusable='false'
        className='intro-lockup'>
        <defs>
          {/* glass-text's lit surface, shared by logo and word so it reads as one object. */}
          <linearGradient
            id='intro-glass'
            gradientUnits='userSpaceOnUse'
            x1='250'
            y1='0'
            x2='310'
            y2={VIEW_H}>
            <stop offset='0' className='intro-stop-lit' />
            <stop offset='0.45' className='intro-stop-base' />
          </linearGradient>
          {/* A square rect, so 0,0 → 1,1 is exactly 45°: the band runs upper left to lower right. */}
          <linearGradient id='intro-band' x1='0' y1='0' x2='1' y2='1'>
            <stop offset='0.44' className='intro-stop-band' stopOpacity='0' />
            <stop offset='0.5' className='intro-stop-band' />
            <stop offset='0.56' className='intro-stop-band' stopOpacity='0' />
          </linearGradient>
          <clipPath id='intro-logo-clip'>
            <LogoShape />
          </clipPath>
          <clipPath id='intro-word-clip'>
            <Word text={wordmark} />
          </clipPath>
          <filter id='intro-shadow' x='-5%' y='-10%' width='110%' height='130%'>
            <feDropShadow dx='0' dy='1' stdDeviation='0' className='intro-rim' />
            <feDropShadow dx='0' dy='3.5' stdDeviation='3' className='intro-drop' />
          </filter>
        </defs>
        <g fill='url(#intro-glass)'>
          <g filter='url(#intro-shadow)'>
            <LogoShape />
          </g>
          <Band clip='intro-logo-clip' />
          <g className='intro-word'>
            <g filter='url(#intro-shadow)'>
              <Word text={wordmark} />
            </g>
            <Band clip='intro-word-clip' />
          </g>
        </g>
      </svg>
    </div>
  </div>
);

export default IntroLoader;
