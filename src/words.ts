import type { Season } from './season';

export interface Words {
  intro: string;
  begin: string;
}

const PROMISE = 'Three messy finance files travel through bronze, silver and gold. Follow them step by step, and see what they can tell you at the end.';

export const WORDS: Readonly<Record<Season, Words>> = {
  spring: { intro: `Time for a spring clean. ${PROMISE}`, begin: 'Go outside' },
  summer: { intro: `Treasure needs polishing. ${PROMISE}`, begin: 'Set sail' },
  autumn: { intro: `Time to bring in the harvest. ${PROMISE}`, begin: 'Go outside' },
  winter: { intro: `The books close at the end of the year. ${PROMISE}`, begin: 'Go outside' },
};
