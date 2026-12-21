// The SVG filters the sheets name for the glow on xterm (styles/terminal.css).

/** The glow filters the sheets name for xterm. Each keeps the ground as
 *  it is and lays a blur of the text over it where the blur is brighter,
 *  so light text gets a soft halo. */
export function GlowFilters() {
  const filter = (id: string, spread: number, gain: number) => (
    <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
      <feGaussianBlur in="SourceGraphic" stdDeviation={spread} result="blur" />
      <feColorMatrix
        in="blur"
        type="matrix"
        values={`${gain} 0 0 0 0  0 ${gain} 0 0 0  0 0 ${gain} 0 0  0 0 0 1 0`}
        result="halo"
      />
      <feBlend in="SourceGraphic" in2="halo" mode="lighten" />
    </filter>
  );
  return (
    <svg className="glow-filters" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        {filter('vosh-glow-soft', 1.4, 1.5)}
        {filter('vosh-glow-strong', 2.2, 2.2)}
      </defs>
    </svg>
  );
}
