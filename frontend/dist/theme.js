// Runs before the first paint, so a dark-mode user never sees a white flash.
try {
  var saved = JSON.parse(localStorage.getItem('npalert-ui') || '{}')
  if (saved.state && saved.state.theme === 'dark') document.documentElement.classList.add('dark')
} catch (e) { /* storage blocked: light theme */ }
