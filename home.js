import { Scene, spy, watch } from './signal.js';

const hero = new Scene(document.getElementById('hero-plane'), document.getElementById('hero-line'), 'traffic', { hero: true });
watch(document.querySelector('.hero'), hero);
// Until the reader reaches a job, the bar marks the one behind the signal being drawn.
hero.onKind = spy(document.querySelector('.bar'), (links) => links.findIndex((a) => a.dataset.kind === hero.kind));
