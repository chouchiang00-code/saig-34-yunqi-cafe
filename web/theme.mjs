// Run before the stylesheet on both pages, including the standalone printable guide.
(() => {
  const key = 'cafe34.theme', sizeKey = 'cafe34.large'
  const media = matchMedia('(prefers-color-scheme: dark)')
  const root = document.documentElement
  const tint = document.querySelector('meta[name="theme-color"]')
  let picker, preference
  function stored(name) {
    try { return localStorage.getItem(name) } catch { return null }
  }

  function apply(value) {
    preference = value === 'dark' || value === 'light' ? value : 'system'
    const dark = preference === 'system' ? media.matches : preference === 'dark'
    root.dataset.theme = dark ? 'dark' : 'light'
    root.dataset.preference = preference
    tint.content = dark ? '#111e1c' : '#153f36'
    if (picker) picker.value = preference
  }
  // Reflect saved changes from other tabs without writing them back.
  function syncSize() {
    const large = stored(sizeKey) === '1'
    root.classList.toggle('large', large)
    const button = document.getElementById('large')
    if (!button) return
    button.setAttribute('aria-pressed', String(large))
    button.title = large ? '恢复标准字号' : '放大文字与控件'
  }

  apply(stored(key))
  syncSize()
  media.addEventListener('change', () => {
    if (preference === 'system') apply(preference)
  })
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(stored(key))
    if (event.key === sizeKey || event.key === null) syncSize()
  })
  // Bind controls as soon as markup is parsed, before the voice module is ready.
  document.addEventListener('readystatechange', () => {
    picker = document.getElementById('theme')
    if (!picker) return
    picker.value = preference
    syncSize()
    picker.addEventListener('change', () => {
      apply(picker.value)
      try { localStorage.setItem(key, preference) } catch {}
    })
  }, {once: true})
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      apply(stored(key))
      syncSize()
    }
  })
})()
