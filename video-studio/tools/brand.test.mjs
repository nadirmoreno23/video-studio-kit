// Self-check of the Ink and Explore audio and caption rules (no credits, no rendering): node tools/brand.test.mjs
import assert from 'node:assert/strict';
import { voiceParts, musicCut } from './brand.mjs';
import { buildAss } from './subtitles.mjs';

assert.deepEqual(voiceParts('He runs.'), [{ who: 'narrator', text: 'He runs.' }]);
assert.deepEqual(voiceParts('He grabs it. [opponent] Rent first! [narrator] He runs.').map((p) => `${p.who}: ${p.text}`),
  ['narrator: He grabs it.', 'opponent: Rent first!', 'narrator: He runs.']);
assert.deepEqual(voiceParts('[Opponent] Mine!'), [{ who: 'opponent', text: 'Mine!' }]);
assert.deepEqual(voiceParts(''), []);

const line = (at, end) => ({ at, end });
assert.deepEqual(musicCut([line(0, 5), line(5.04, 8), line(8.75, 10)], 10.1), [8.25, 8.75]); // a long pause: cut 0.5 s
assert.equal(musicCut([line(0, 5), line(5.04, 10)], 10.1), null); // no pause, no cut
assert.equal(musicCut([line(0, 2), line(2.6, 6), line(6.04, 10)], 10.1), null); // a pause in the first half is not the payoff

const words = [{ w: 'Penguin', s: 0, e: 0.4 }, { w: 'stole', s: 0.4, e: 0.8 }, { w: '74', s: 0.8, e: 1.2, last: true }, { w: 'boats', s: 1.2, e: 1.6 }];
const brand = buildAss(words, 1080, 1920, 108, true), other = buildAss(words.map(({ last, ...x }) => x), 1080, 1920);
assert.match(brand, /Style: Default,Arial Black,100,.*,108,108,557,1/);
assert.match(brand, /,,\{\\c&H2ED5FF&\}PENGUIN\{\\c&HFFFFFF&\} STOLE\n/);
assert.match(brand, /,,\{\\c&H2ED5FF&\}74\{\\c&HFFFFFF&\}\n/); // `last` keeps 74 apart from the next line
assert.doesNotMatch(brand, /fad/);
assert.match(other, /Style: Default,Arial,84,.*,60,60,154,1/); // every other style keeps its captions
assert.match(other, /,,\{\\fad\(50,50\)\}penguin stole\n/);
assert.match(other, /,,\{\\fad\(50,50\)\}74 boats\n/);
console.log('brand rules: OK');

// captions: a word joined by a dash is split, and a pair that would not fit on one line is not made
{
  const w = [{ w: 'a', s: 0, e: 0.1 }, { w: 'misunderstanding—until', s: 0.1, e: 1.2 }, { w: 'Exhibit', s: 1.2, e: 1.5 }];
  const lines = (brand) => buildAss(w, 1080, 1920, 108, brand).split('\n').filter((l) => l.startsWith('Dialogue')).map((l) => l.split(',,').pop().replace(/\{[^}]*\}/g, ''));
  assert.deepEqual(lines(true), ['A', 'MISUNDERSTANDING', 'UNTIL EXHIBIT']);
  assert.deepEqual(lines(false), ['a misunderstanding—until', 'exhibit']);
}
