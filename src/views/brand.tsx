export const PIXEL_PIN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 15 15" shape-rendering="crispEdges"><rect width="15" height="15" fill="#101114"/><rect x="4" y="2" width="7" height="2" fill="#ffc359"/><rect x="5" y="4" width="5" height="2" fill="#ffc359"/><rect x="3" y="6" width="9" height="2" fill="#ffc359"/><rect x="7" y="8" width="1" height="5" fill="#f2f4f7"/></svg>`;

export function PixelPinIcon({ size = 24 }: { size?: number }) {
  return (
    <span class="site-mark" aria-hidden="true">
      <svg
        viewBox="0 0 15 15"
        width={size}
        height={size}
        shape-rendering="crispEdges"
      >
        <rect width="15" height="15" fill="#101114" />
        <rect x="4" y="2" width="7" height="2" fill="#ffc359" />
        <rect x="5" y="4" width="5" height="2" fill="#ffc359" />
        <rect x="3" y="6" width="9" height="2" fill="#ffc359" />
        <rect x="7" y="8" width="1" height="5" fill="#f2f4f7" />
      </svg>
    </span>
  );
}
