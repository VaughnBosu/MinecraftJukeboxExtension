// setup.js must stay first: it creates the shared namespace the other
// modules read at load time and initializes analytics synchronously.
import './setup.js';
import '../shared.js';
import './library.js';
import './playback.js';
import './window.js';
import './router.js';
