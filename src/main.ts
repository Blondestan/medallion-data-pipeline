import '@fontsource/alegreya/400.css';
import '@fontsource/alegreya/700.css';
import '@fontsource/almendra/700.css';
import './style.css';
import { App } from './app';
import { chosenTime } from './daylight';
import { chosenSeason, isSouthernZone, pickNumber, seasonOn } from './season';
import { layoutCount } from './world/world';

const { search } = window.location;
const automatic = seasonOn(new Date(), isSouthernZone(Intl.DateTimeFormat().resolvedOptions().timeZone));
const chosen = chosenSeason(search);
const season = chosen ?? automatic;
new App({
  season,
  automatic,
  isAutomatic: chosen === null,
  layout: pickNumber(search, 'layout', layoutCount(season)),
  time: chosenTime(new URLSearchParams(search).get('time')),
}).start(search);
