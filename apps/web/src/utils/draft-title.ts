export function firstDraftHeading(content: string) {
  let fence: string | null = null
  for (const line of content.split(/\r?\n/u)) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/u)?.[1]
    if (marker) {
      if (!fence)
        fence = marker
      else if (marker[0] === fence[0] && marker.length >= fence.length)
        fence = null
      continue
    }
    if (fence)
      continue
    const title = line.match(/^ {0,3}#[ \t]+(\S.*)$/u)?.[1]?.replace(/[ \t]+#+[ \t]*$/u, ``).trim()
    if (title)
      return title
  }
  return null
}

export function followsDraftHeading(post: { title: string, content: string, titleManuallySet?: boolean }) {
  return post.titleManuallySet === undefined
    ? post.title === `未命名` || post.title === firstDraftHeading(post.content)
    : !post.titleManuallySet
}
