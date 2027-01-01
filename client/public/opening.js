// Runs before the first paint, so the front page never flashes white before its opening scene.
if (location.pathname === '/') document.documentElement.classList.add('has-opening');
