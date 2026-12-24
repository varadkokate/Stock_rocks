// Runs before the first paint so the page never flashes the wrong theme.
// Kept as a separate file because the security policy does not allow inline scripts.
(function () {
  var saved = null
  try { saved = localStorage.getItem('q.theme') } catch (e) { /* storage may be blocked */ }
  var theme = saved === 'light' || saved === 'dark' ? saved : window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  document.documentElement.setAttribute('data-theme', theme)
})()
