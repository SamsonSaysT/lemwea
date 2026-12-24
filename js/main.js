/* LEMONS. — a fresh-squeezed multi-source weather blend. Boot. */
import { state } from './state.js';
import { initShell, setLocation, renderLocationScreen } from './ui/app.js';
import { runIntro } from './lemon/intro.js';
import { wireEggs } from './eggs/doors.js';

initShell();
wireEggs();
runIntro();
if(state.loc) setLocation(state.loc); else renderLocationScreen();

if('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')){
  addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js').catch(() => {}));
}
