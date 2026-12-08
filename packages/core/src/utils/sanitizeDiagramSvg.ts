import DOMPurify from 'isomorphic-dompurify'

export function sanitizeDiagramSvg(svg: string): string {
  return DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    // Mermaid renders wrapping labels as HTML inside SVG foreignObject nodes.
    ADD_TAGS: [`foreignobject`, `div`, `span`, `p`, `br`, `b`, `strong`, `em`, `i`, `code`, `a`, `img`],
    HTML_INTEGRATION_POINTS: { foreignobject: true },
  })
}
