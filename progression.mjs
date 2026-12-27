import { addDays } from './planner.mjs';
import { datePattern } from './state.mjs';

export const LECTURE_XP = 30;
export const QUEST_XP = 60;
export const RANKS = [
  { grade: 'E', level: 1, title: 'Newly Awakened' },
  { grade: 'D', level: 3, title: 'Gate Initiate' },
  { grade: 'C', level: 6, title: 'Dungeon Raider' },
  { grade: 'B', level: 10, title: 'Elite Hunter' },
  { grade: 'A', level: 15, title: 'National Hunter' },
  { grade: 'S', level: 22, title: 'Shadow Monarch' },
];

export const ATTRIBUTES = [
  { key: 'str', name: 'Strength', icon: 'swords' },
  { key: 'agi', name: 'Agility', icon: 'bolt' },
  { key: 'vit', name: 'Vitality', icon: 'shield' },
  { key: 'int', name: 'Intelligence', icon: 'deployed_code' },
  { key: 'per', name: 'Perception', icon: 'target' },
];

const completedKeys = lec => Object.keys(lec.done).filter(key => {
  const [id, number] = key.split(':');
  return lec.done[key] && Object.hasOwn(lec.subs, id) && Number(number) > 0 && Number(number) <= lec.subs[id].n;
});

export function hunterStats(profile, lec, today) {
  const completed = completedKeys(lec);
  const dates = new Set(completed.map(key => lec.done[key]).filter(stamp => datePattern.test(stamp) && stamp <= today));
  const claims = Object.entries(profile.hunter?.claims ?? {}).filter(([date, keys]) =>
    datePattern.test(date) && date <= today && Array.isArray(keys) && keys.length
    && keys.every(key => lec.done[key] === date));
  const experience = completed.length * LECTURE_XP + claims.length * QUEST_XP;
  let streak = 0;
  for (let date = dates.has(today) ? today : addDays(today, -1); dates.has(date); date = addDays(date, -1)) streak++;

  let xp = experience;
  let level = 1;
  let threshold = 120;
  while (xp >= threshold) {
    xp -= threshold;
    level++;
    threshold += 30;
  }

  const rank = RANKS.findLast(entry => level >= entry.level);
  const next = RANKS.find(entry => level < entry.level);
  const earned = (level - 1) * 3;
  const allocations = Array.isArray(profile.hunter?.allocations) ? profile.hunter.allocations : [];
  const applied = allocations.filter(key => ATTRIBUTES.some(attribute => attribute.key === key)).slice(0, earned);
  const stats = Object.fromEntries(ATTRIBUTES.map(({ key }) => [key, 10 + applied.filter(point => point === key).length]));

  return {
    completed: completed.length, claims: claims.length, experience, streak, xp, level, threshold, rank, next,
    points: earned - applied.length, stats, allocations: applied,
  };
}
