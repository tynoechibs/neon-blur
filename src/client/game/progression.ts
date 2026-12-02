export interface PlayerProgression {
  totalFans: number;
  racesCompleted: number;
  wins: number;
  totalWrecks: number;
}

const PROG_KEY = 'neonblur_progression_v1';

export interface RankTier {
  level: number;
  title: string;
  minFans: number;
  nextFans: number;
}

const RANK_TIERS: Array<{ title: string; minFans: number }> = [
  { title: 'STREET ROOKIE', minFans: 0 },
  { title: 'UNDERGROUND DRIVER', minFans: 500 },
  { title: 'APEX CONTENDER', minFans: 1500 },
  { title: 'HIGHWAY ACE', minFans: 3200 },
  { title: 'COMBAT SPECIALIST', minFans: 6000 },
  { title: 'STREET LEGEND', minFans: 10000 },
  { title: 'BLUR ICON', minFans: 16000 },
];

export function loadProgression(): PlayerProgression {
  try {
    const raw = localStorage.getItem(PROG_KEY);
    if (!raw) return { totalFans: 0, racesCompleted: 0, wins: 0, totalWrecks: 0 };
    const parsed = JSON.parse(raw) as Partial<PlayerProgression>;
    return {
      totalFans: Math.max(0, Number(parsed.totalFans) || 0),
      racesCompleted: Math.max(0, Number(parsed.racesCompleted) || 0),
      wins: Math.max(0, Number(parsed.wins) || 0),
      totalWrecks: Math.max(0, Number(parsed.totalWrecks) || 0),
    };
  } catch {
    return { totalFans: 0, racesCompleted: 0, wins: 0, totalWrecks: 0 };
  }
}

export function recordRaceProgression(fans: number, won: boolean, wrecks: number): PlayerProgression {
  const cur = loadProgression();
  const next: PlayerProgression = {
    totalFans: cur.totalFans + Math.max(0, Math.round(fans)),
    racesCompleted: cur.racesCompleted + 1,
    wins: cur.wins + (won ? 1 : 0),
    totalWrecks: cur.totalWrecks + Math.max(0, wrecks),
  };
  try {
    localStorage.setItem(PROG_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function getRankTier(totalFans: number): RankTier {
  let idx = 0;
  for (let i = 0; i < RANK_TIERS.length; i++) {
    if (totalFans >= RANK_TIERS[i].minFans) idx = i;
  }
  const cur = RANK_TIERS[idx];
  const next = RANK_TIERS[idx + 1];
  return {
    level: idx + 1,
    title: cur.title,
    minFans: cur.minFans,
    nextFans: next ? next.minFans : cur.minFans + 10000,
  };
}
