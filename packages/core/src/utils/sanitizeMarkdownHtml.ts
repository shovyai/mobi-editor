import DOMPurify from 'isomorphic-dompurify'

export function sanitizeMarkdownHtml(html: string, diagrams: ReadonlyMap<string, string>): string {
  const options = { ADD_TAGS: [`mp-common-profile`] }
  if (diagrams.size === 0) {
    return DOMPurify.sanitize(html, options)
  }

  // Only the diagram extensions populate this map, with SVG sanitized at ingestion.
  // Restore only actual placeholder elements in the sanitized tree.
  const body = DOMPurify.sanitize(html, { ...options, RETURN_DOM: true }) as HTMLElement
  for (const placeholder of body.querySelectorAll(`span[data-md-diagram]`)) {
    const diagram = diagrams.get(placeholder.getAttribute(`data-md-diagram`)!)
    if (diagram !== undefined && placeholder.namespaceURI === `http://www.w3.org/1999/xhtml`) {
      placeholder.outerHTML = diagram
    }
  }
  return body.innerHTML
}
