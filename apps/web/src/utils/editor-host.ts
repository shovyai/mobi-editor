/** 分栏 key 重建后，判断 CodeMirror 是否还挂在当前可见宿主上。 */

export function isLiveEditorHost(node: Node | null | undefined): node is HTMLDivElement {
  return node instanceof HTMLDivElement && node.isConnected
}

export function resolveLiveEditorHost(
  preferred: Node | null | undefined,
  fallback: Element | null | undefined,
): HTMLDivElement | null {
  if (isLiveEditorHost(preferred))
    return preferred
  if (isLiveEditorHost(fallback))
    return fallback
  return null
}

export function needsEditorHostReattach(host: HTMLDivElement, viewDom: Node | null | undefined): boolean {
  return !(viewDom instanceof Node && host.contains(viewDom) && viewDom.isConnected)
}

export function reparentEditorDom(host: HTMLDivElement, viewDom: HTMLElement) {
  if (viewDom.parentNode !== host)
    host.appendChild(viewDom)
}

export function attachOrReparentEditor(
  host: HTMLDivElement,
  viewDom: HTMLElement | null | undefined,
  create: (nextHost: HTMLDivElement) => void,
): `keep` | `reparent` | `create` {
  if (!needsEditorHostReattach(host, viewDom))
    return `keep`
  if (viewDom instanceof HTMLElement) {
    reparentEditorDom(host, viewDom)
    return `reparent`
  }
  create(host)
  return `create`
}
