// Run before the stylesheet on both pages, including the standalone printable guide.
(() => {
  const key = 'cafe34.theme'
  const media = matchMedia('(prefers-color-scheme: dark)')
  const root = document.documentElement
  const tint = document.querySelector('meta[name="theme-color"]')
  let picker, preference

  function apply(value) {
    preference = value === 'dark' || value === 'light' ? value : 'system'
    const dark = preference === 'system' ? media.matches : preference === 'dark'
    root.dataset.theme = dark ? 'dark' : 'light'
    root.dataset.preference = preference
    tint.content = dark ? '#111e1c' : '#153f36'
    if (picker) picker.value = preference
  }
  let saved
  try { saved = localStorage.getItem(key) } catch {}
  apply(saved)
  media.addEventListener('change', () => apply(preference))
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(event.newValue)
  })
  document.addEventListener('DOMContentLoaded', () => {
    picker = document.getElementById('theme')
    if (!picker) return
    picker.value = preference
    picker.addEventListener('change', () => {
      apply(picker.value)
      try { localStorage.setItem(key, preference) } catch {}
    })
  })
})()
