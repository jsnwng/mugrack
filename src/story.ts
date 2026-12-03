// The story as a modal over the rack, so the rack you've sized is still there when you close it.
// The story's own page (/story/) stays the source: its article is fetched once and shown in a <dialog>.
// The address follows the dialog (/story/ while it's open), so back closes it, forward opens it again,
// and a reload or a shared link lands on the story page itself. Without this script the tab is a plain link.

const STORY = '/story/'

export function mountStory(): void {
  const tabs = Array.from(document.querySelectorAll<HTMLAnchorElement>('nav.subnav .tab'))
  const storyTab = tabs.find((t) => t.getAttribute('href') === STORY)
  if (!storyTab || typeof HTMLDialogElement !== 'function') return

  const dialog = document.createElement('dialog')
  dialog.className = 'story-dialog'
  dialog.setAttribute('aria-labelledby', 'storyBar')
  dialog.innerHTML =
    '<div class="dialog-bar"><span id="storyBar">story</span><button type="button" class="tool" data-close>close</button></div>' +
    '<div class="dialog-body" tabindex="-1" autofocus></div>'
  document.body.appendChild(dialog)
  const body = dialog.querySelector<HTMLElement>('.dialog-body')!

  let article: Promise<HTMLElement | null> | null = null
  const load = () =>
    (article ??= fetch(STORY)
      .then((r) => (r.ok ? r.text().then((html) => ({ html, url: r.url })) : Promise.reject()))
      .then(({ html, url }) => {
        const doc = new DOMParser().parseFromString(html, 'text/html')
        const a = doc.querySelector<HTMLElement>('article.story')
        if (!a) return null
        // the page's image paths are relative to /story/
        for (const img of Array.from(a.querySelectorAll('img'))) img.src = new URL(img.getAttribute('src')!, url).href
        return document.importNode(a, true)
      })
      .catch(() => ((article = null), null)))

  const mark = (open: boolean) => {
    for (const t of tabs) {
      const on = t === storyTab ? open : !open
      t.classList.toggle('on', on)
      if (on) t.setAttribute('aria-current', 'page')
      else t.removeAttribute('aria-current')
    }
  }

  async function open(push: boolean): Promise<void> {
    const a = await load()
    if (!a) {
      location.href = STORY // couldn't fetch it: go to the page instead
      return
    }
    if (!body.firstChild) body.appendChild(a)
    if (push) history.pushState({ story: true }, '', STORY)
    if (!dialog.open) dialog.showModal()
    body.scrollTop = 0
    mark(true)
  }

  storyTab.addEventListener('pointerenter', () => void load(), { once: true })
  storyTab.addEventListener('click', (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return // new tab and friends: the page
    e.preventDefault()
    void open(true)
  })
  // the rack tab, the close button, a click on the backdrop and the story's own link to the rack all close it
  dialog.addEventListener('click', (e) => {
    const t = e.target as HTMLElement
    const link = t.closest('a')
    if (t === dialog || t.closest('[data-close]') || (link && new URL(link.href).pathname === '/')) {
      e.preventDefault()
      dialog.close()
    }
  })
  dialog.addEventListener('close', () => {
    mark(false)
    if (history.state?.story) history.back()
  })
  window.addEventListener('popstate', () => {
    if (history.state?.story && !dialog.open) void open(false)
    else if (!history.state?.story && dialog.open) dialog.close()
  })
}
