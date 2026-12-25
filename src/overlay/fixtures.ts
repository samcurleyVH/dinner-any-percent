import type { OverlayRow, OverlayView, SplitKind, TimeRole } from '../core/types';

/** Hand-written views for the demo page and tests. All times are typed as "m:ss" or "h:mm:ss". */

function ms(clock: string): number {
  return clock.split(':').reduce((total, part) => total * 60 + Number(part), 0) * 1000;
}

function done(name: string, time: string, deltaMs: number | null, deltaRole: TimeRole): OverlayRow {
  return { name, state: 'done', kind: 'active', timeMs: ms(time), deltaMs, deltaRole, tick: false };
}
function passedGate(name: string, time: string): OverlayRow {
  return { name, state: 'done', kind: 'gate', timeMs: ms(time), deltaMs: null, deltaRole: 'neutral', tick: true };
}
function skipped(name: string): OverlayRow {
  return { name, state: 'skipped', kind: 'active', timeMs: null, deltaMs: null, deltaRole: 'neutral', tick: false };
}
function pending(state: 'current' | 'upcoming', name: string, time: string | null, kind: SplitKind = 'active'): OverlayRow {
  return {
    name,
    state,
    kind,
    timeMs: time === null ? null : ms(time),
    deltaMs: null,
    deltaRole: 'neutral',
    tick: false,
  };
}
const current = (name: string, time: string | null, kind?: SplitKind) => pending('current', name, time, kind);
const upcoming = (name: string, time: string | null, kind?: SplitKind) => pending('upcoming', name, time, kind);

const base = {
  showName: 'Dinner Speedrun',
  category: 'Random Recipe',
  recipeTitle: 'Chicken Marsala',
  seedCode: 'RR-C1-7F3K9Q',
  seedKind: 'random',
  flashIndex: null,
  liveDeltaMs: null,
  previousSegment: null,
  sumOfBestMs: null,
  bestPossibleMs: null,
  possibleTimeSaveMs: null,
  speed: 30,
} satisfies Partial<OverlayView>;

const pbRun = { ...base, attempt: 4, comparisonLabel: 'PB', comparisonFinalMs: ms('33:12'), sumOfBestMs: ms('30:48') } satisfies Partial<OverlayView>;

const beforeStart: OverlayView = {
  ...base,
  attempt: 1,
  comparisonLabel: 'PAR',
  comparisonFinalMs: ms('34:00'),
  phase: 'before',
  timerMs: 0,
  timerRole: 'notRunning',
  speed: null,
  currentIndex: -1,
  rows: [
    upcoming('Water On', '1:00'),
    upcoming('Veg Chopped', '5:00'),
    upcoming('Cutlets Floured', '10:00'),
    upcoming('Chicken Seared', '19:00'),
    upcoming('Mushrooms Browned', '24:30'),
    upcoming('Marsala Reduced', '27:30'),
    upcoming('Sauce Simmered', '31:30', 'passive'),
    upcoming('Chicken 165F', '32:00', 'gate'),
    upcoming('Plated', '34:00'),
  ],
};

const firstRunAgainstPar: OverlayView = {
  ...base,
  attempt: 1,
  comparisonLabel: 'PAR',
  comparisonFinalMs: ms('34:00'),
  phase: 'running',
  timerMs: ms('20:14'),
  timerRole: 'behindGaining',
  currentIndex: 4,
  previousSegment: { deltaMs: -21_300, role: 'aheadGaining' },
  rows: [
    done('Water On', '0:52', -8_000, 'aheadGaining'),
    done('Veg Chopped', '5:41', 41_200, 'behindLosing'),
    done('Cutlets Floured', '11:08', 68_000, 'behindLosing'),
    done('Chicken Seared', '19:46', 46_700, 'behindGaining'),
    current('Mushrooms Browned', '24:30'),
    upcoming('Marsala Reduced', '27:30'),
    upcoming('Sauce Simmered', '31:30', 'passive'),
    upcoming('Chicken 165F', '32:00', 'gate'),
    upcoming('Plated', '34:00'),
  ],
};

const midRunAhead: OverlayView = {
  ...pbRun,
  phase: 'running',
  timerMs: ms('26:51'),
  timerRole: 'aheadLosing',
  currentIndex: 5,
  liveDeltaMs: -9_400,
  previousSegment: { deltaMs: 4_100, role: 'behindLosing' },
  bestPossibleMs: ms('31:20'),
  possibleTimeSaveMs: 14_000,
  rows: [
    done('Water On', '0:49', -3_100, 'aheadGaining'),
    done('Veg Chopped', '4:38', -12_300, 'gold'),
    skipped('Cutlets Floured'),
    done('Chicken Seared', '18:02', -26_800, 'aheadGaining'),
    done('Mushrooms Browned', '23:37', -22_700, 'aheadLosing'),
    current('Marsala Reduced', '27:01'),
    upcoming('Sauce Simmered', '31:01', 'passive'),
    upcoming('Chicken 165F', '31:28', 'gate'),
    upcoming('Plated', '33:12'),
  ],
};

const midRunBehind: OverlayView = {
  ...pbRun,
  phase: 'running',
  timerMs: ms('28:19'),
  timerRole: 'behindLosing',
  currentIndex: 5,
  liveDeltaMs: 78_200,
  previousSegment: { deltaMs: 33_600, role: 'behindLosing' },
  bestPossibleMs: ms('33:41'),
  possibleTimeSaveMs: 14_000,
  rows: [
    done('Water On', '0:58', 5_900, 'behindLosing'),
    done('Veg Chopped', '5:22', 31_700, 'behindLosing'),
    done('Cutlets Floured', '10:03', 24_800, 'behindGaining'),
    done('Chicken Seared', '18:53', 24_200, 'behindGaining'),
    done('Mushrooms Browned', '24:57', 57_800, 'behindLosing'),
    current('Marsala Reduced', '27:01'),
    upcoming('Sauce Simmered', '31:01', 'passive'),
    upcoming('Chicken 165F', '31:28', 'gate'),
    upcoming('Plated', '33:12'),
  ],
};

const justGotGold: OverlayView = {
  ...pbRun,
  phase: 'running',
  timerMs: ms('17:34'),
  timerRole: 'aheadGaining',
  currentIndex: 4,
  flashIndex: 3,
  previousSegment: { deltaMs: -47_500, role: 'gold' },
  bestPossibleMs: ms('30:22'),
  possibleTimeSaveMs: 21_000,
  speed: 1,
  rows: [
    done('Water On', '0:51', -1_200, 'aheadGaining'),
    done('Veg Chopped', '4:47', -3_300, 'aheadGaining'),
    done('Cutlets Floured', '9:32', -6_100, 'aheadGaining'),
    done('Chicken Seared', '17:33', -53_600, 'gold'),
    current('Mushrooms Browned', '24:00'),
    upcoming('Marsala Reduced', '27:01'),
    upcoming('Sauce Simmered', '31:01', 'passive'),
    upcoming('Chicken 165F', '31:28', 'gate'),
    upcoming('Plated', '33:12'),
  ],
};

const atGate: OverlayView = {
  ...pbRun,
  phase: 'running',
  timerMs: ms('30:39'),
  timerRole: 'aheadGaining',
  currentIndex: 7,
  previousSegment: { deltaMs: -2_600, role: 'aheadGaining' },
  bestPossibleMs: ms('32:10'),
  possibleTimeSaveMs: 0,
  rows: [
    done('Water On', '0:51', -1_200, 'aheadGaining'),
    done('Veg Chopped', '4:47', -3_300, 'aheadGaining'),
    done('Cutlets Floured', '9:32', -6_100, 'aheadGaining'),
    done('Chicken Seared', '17:50', -38_900, 'aheadGaining'),
    done('Mushrooms Browned', '23:27', -32_400, 'aheadLosing'),
    done('Marsala Reduced', '26:32', -28_900, 'aheadLosing'),
    done('Sauce Simmered', '30:29', -31_500, 'aheadGaining'),
    current('Chicken 165F', '31:28', 'gate'),
    upcoming('Plated', '33:12'),
  ],
};

const finishedPb: OverlayView = {
  ...pbRun,
  phase: 'finished',
  timerMs: ms('32:06') + 480,
  timerRole: 'pb',
  currentIndex: 9,
  flashIndex: 8,
  previousSegment: { deltaMs: -20_300, role: 'gold' },
  sumOfBestMs: ms('30:28'),
  bestPossibleMs: ms('32:06'),
  speed: 1,
  rows: [
    done('Water On', '0:51', -1_200, 'aheadGaining'),
    done('Veg Chopped', '4:47', -3_300, 'aheadGaining'),
    done('Cutlets Floured', '9:32', -6_100, 'aheadGaining'),
    done('Chicken Seared', '17:33', -53_600, 'gold'),
    done('Mushrooms Browned', '23:14', -45_800, 'aheadLosing'),
    done('Marsala Reduced', '26:19', -41_700, 'aheadLosing'),
    done('Sauce Simmered', '30:16', -44_300, 'aheadGaining'),
    passedGate('Chicken 165F', '30:42'),
    done('Plated', '32:06', -65_500, 'gold'),
  ],
};

const finishedNoPb: OverlayView = {
  ...pbRun,
  phase: 'finished',
  timerMs: ms('34:55') + 900,
  timerRole: 'behindLosing',
  currentIndex: 9,
  flashIndex: 8,
  previousSegment: { deltaMs: 11_300, role: 'behindLosing' },
  bestPossibleMs: ms('34:55'),
  speed: 1,
  rows: [
    done('Water On', '0:58', 5_900, 'behindLosing'),
    done('Veg Chopped', '5:22', 31_700, 'behindLosing'),
    done('Cutlets Floured', '10:03', 24_800, 'behindGaining'),
    done('Chicken Seared', '18:53', 24_200, 'behindGaining'),
    done('Mushrooms Browned', '24:57', 57_800, 'behindLosing'),
    done('Marsala Reduced', '28:26', 85_000, 'behindLosing'),
    done('Sauce Simmered', '32:27', 86_000, 'behindLosing'),
    passedGate('Chicken 165F', '33:00'),
    done('Plated', '34:55', 103_900, 'behindLosing'),
  ],
};

/** Also covers a run over an hour, a delta over ten minutes and a list that scrolls. */
const twelveSplits: OverlayView = {
  ...pbRun,
  recipeTitle: 'Sunday Beef Ragu',
  seedCode: 'SET-SUNDAY-RAGU',
  seedKind: 'set',
  category: 'Set Seed',
  attempt: 27,
  comparisonFinalMs: ms('2:05:40'),
  phase: 'running',
  timerMs: ms('1:02:07'),
  timerRole: 'behindLosing',
  currentIndex: 8,
  liveDeltaMs: 727_000,
  previousSegment: { deltaMs: 304_000, role: 'behindLosing' },
  sumOfBestMs: ms('1:58:02'),
  bestPossibleMs: ms('2:11:15'),
  possibleTimeSaveMs: 95_000,
  rows: [
    done('Pot On', '0:44', -2_000, 'aheadGaining'),
    done('Veg Diced', '7:12', 14_500, 'behindLosing'),
    done('Beef Browned', '19:40', 65_000, 'behindLosing'),
    done('Soffritto Soft', '29:55', 188_000, 'behindLosing'),
    done('Wine Reduced', '34:10', 181_000, 'behindGaining'),
    done('Tomatoes In', '37:26', 176_000, 'behindGaining'),
    done('Ragu Simmering', '42:00', 210_000, 'behindLosing'),
    done('Dishes Washed', '58:47', 514_000, 'behindLosing'),
    current('Pasta Water On', '50:00'),
    upcoming('Pasta Drained', '1:55:10'),
    upcoming('Sauce Tossed', '2:01:30', 'passive'),
    upcoming('Plated', '2:05:40'),
  ],
};

/** The widest final time: hours and tenths beside a delta over ten minutes. */
const finishedOverAnHour: OverlayView = {
  ...twelveSplits,
  phase: 'finished',
  timerMs: ms('2:16:23') + 700,
  timerRole: 'behindLosing',
  currentIndex: 12,
  flashIndex: 11,
  liveDeltaMs: null,
  previousSegment: { deltaMs: -6_000, role: 'aheadGaining' },
  bestPossibleMs: ms('2:16:23') + 700,
  possibleTimeSaveMs: null,
  speed: 1,
  rows: [
    ...twelveSplits.rows.slice(0, 8),
    done('Pasta Water On', '1:02:31', 751_000, 'behindLosing'),
    done('Pasta Drained', '2:05:52', 642_000, 'behindGaining'),
    done('Sauce Tossed', '2:12:19', 649_000, 'behindLosing'),
    done('Plated', '2:16:23', 643_700, 'behindGaining'),
  ],
};

const longNames: OverlayView = {
  ...pbRun,
  showName: 'The Extremely Late Weeknight Dinner Speedrun Show',
  category: 'Random Recipe, Glitchless, No Microwave, One Pan',
  recipeTitle: 'Grandmother’s Slow-Braised Crème Fraîche Chicken Thighs with Wild Mushrooms and Tagliatelle',
  attempt: 1284,
  phase: 'running',
  timerMs: ms('12:07'),
  timerRole: 'aheadGaining',
  currentIndex: 2,
  previousSegment: { deltaMs: -3_300, role: 'aheadGaining' },
  bestPossibleMs: ms('31:02'),
  possibleTimeSaveMs: 41_900,
  rows: [
    done('Mushrooms Trimmed', '4:58', -12_300, 'aheadGaining'),
    done('WWWWWWWWWWWWWWWWWW', '9:31', -15_600, 'aheadGaining'),
    current('Tagliatelle Dropped into the Boiling Water', '14:20'),
    upcoming('Crème Fraîche Warm', '21:00'),
    upcoming('Chicken Thighs 165F', '29:20', 'gate'),
    upcoming('Plated', '33:12'),
  ],
};

export const FIXTURES = {
  'before-start': beforeStart,
  'first-run-par': firstRunAgainstPar,
  'mid-run-ahead': midRunAhead,
  'mid-run-behind': midRunBehind,
  'just-got-gold': justGotGold,
  'at-gate': atGate,
  'finished-pb': finishedPb,
  'finished-no-pb': finishedNoPb,
  'twelve-splits': twelveSplits,
  'finished-over-hour': finishedOverAnHour,
  'long-names': longNames,
} satisfies Record<string, OverlayView>;

export type FixtureId = keyof typeof FIXTURES;
