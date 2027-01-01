'use strict';

const config = require('./config');

let cache = null;

function load() {
  if (!cache) cache = config.read().stats;
  return cache;
}

function flush() {
  if (cache) config.write({ stats: cache });
}

function reset() {
  cache = null;
}

function isoDay(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function daysBetween(aIso, bIso) {
  const a = new Date(aIso);
  const b = new Date(bIso);
  if (isNaN(a) || isNaN(b)) return 0;
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

function bumpLaunch(now = new Date()) {
  const s = load();
  const today = isoDay(now);

  s.launches = (s.launches || 0) + 1;

  s.launchDays = Array.isArray(s.launchDays) ? s.launchDays : [];
  if (!s.launchDays.includes(today)) s.launchDays.push(today);

  let daysAway = 0;
  if (s.lastLaunchDate) {
    const gap = daysBetween(s.lastLaunchDate, today);
    if (gap === 0) {
      // same day — keep streak
    } else if (gap === 1) {
      s.consecutiveDays = (s.consecutiveDays || 0) + 1;
    } else if (gap > 1) {
      s.consecutiveDays = 1;
      daysAway = gap;
    }
  } else {
    s.consecutiveDays = 1;
  }
  s.lastLaunchDate = today;

  if (s.todayDate !== today) {
    s.todayDate = today;
    s.todayLaunches = 1;
  } else {
    s.todayLaunches = (s.todayLaunches || 0) + 1;
  }

  const dow = now.getDay();
  if (dow === 0 || dow === 6) s.weekendLaunches = (s.weekendLaunches || 0) + 1;

  flush();
  return { daysAway };
}

function recordFactSeen(lang, index) {
  const s = load();
  const key = lang === 'fr' ? 'factsSeenFr' : 'factsSeenEn';
  s[key] = Array.isArray(s[key]) ? s[key] : [];
  if (!s[key].includes(index)) s[key].push(index);
}

function recordPhraseSeen(lang, index) {
  const s = load();
  const key = lang === 'fr' ? 'phrasesSeenFr' : 'phrasesSeenEn';
  s[key] = Array.isArray(s[key]) ? s[key] : [];
  if (!s[key].includes(index)) s[key].push(index);
}

function bumpAnimation() {
  const s = load();
  s.animationsTriggered = (s.animationsTriggered || 0) + 1;
}

function bumpFortyTwo() {
  const s = load();
  s.fortyTwoEvents = (s.fortyTwoEvents || 0) + 1;
}

function bumpPatchNotes() {
  const s = load();
  s.patchNotesOpens = (s.patchNotesOpens || 0) + 1;
}

function bumpSettings() {
  const s = load();
  s.settingsOpens = (s.settingsOpens || 0) + 1;
}

function bumpAchievementsView() {
  const s = load();
  s.achievementsOpens = (s.achievementsOpens || 0) + 1;
}

function bumpLanguageSwitch() {
  const s = load();
  s.languageSwitches = (s.languageSwitches || 0) + 1;
}

function bumpNameChange() {
  const s = load();
  s.nameChanges = (s.nameChanges || 0) + 1;
}

function recordTestRun({ targets, passed }) {
  const s = load();
  s.testRuns = (s.testRuns || 0) + 1;
  if (passed) s.testsPassed = (s.testsPassed || 0) + 1;
  else s.testsFailed = (s.testsFailed || 0) + 1;

  s.testedFunctions = s.testedFunctions || {};
  s.failedFunctions = s.failedFunctions || {};
  for (const fn of targets || []) {
    s.testedFunctions[fn] = (s.testedFunctions[fn] || 0) + 1;
    if (!passed) s.failedFunctions[fn] = (s.failedFunctions[fn] || 0) + 1;
  }
}

function recordNorminetteRun({ clean }) {
  const s = load();
  s.norminetteRuns = (s.norminetteRuns || 0) + 1;
  if (clean) s.norminetteClean = (s.norminetteClean || 0) + 1;
}

function recordComplianceRun() {
  const s = load();
  s.complianceRuns = (s.complianceRuns || 0) + 1;
}

// Record a graded Exam Practice batch (one or more exercises graded together).
// Kept separate from recordTestRun so exam runs never pollute the per-libft-
// function counters that drive the libft achievements.
function recordExam({ graded, passedCount, allPassed, maxLevelPassed }) {
  const s = load();
  s.examRuns = (s.examRuns || 0) + 1;
  s.examExercisesGraded = (s.examExercisesGraded || 0) + (graded || 0);
  s.examExercisesPassed = (s.examExercisesPassed || 0) + (passedCount || 0);
  if (allPassed) s.examPerfectRuns = (s.examPerfectRuns || 0) + 1;
  if ((maxLevelPassed || 0) >= 4) s.examLevel4Passes = (s.examLevel4Passes || 0) + 1;
  flush();
}

// Days to wait before reviewing an exercise again, after its 1st, 2nd, 3rd...
// successful review (Ebbinghaus-style spacing). The last interval repeats.
const REVIEW_DAYS = [1, 2, 4, 7, 15, 30];

// Days until a passed exercise is due for review; zero or less means due.
function daysUntilReview(review, now) {
  const step = Math.min(review.passes, REVIEW_DAYS.length) - 1;
  const elapsed = daysBetween(isoDay(new Date(review.last)), isoDay(now));
  return REVIEW_DAYS[step] - elapsed;
}

// Remember a passed exam exercise, keyed `bank/id`. Passing it again before it
// is due doesn't lengthen the interval, so cramming can't fake retention.
function recordExamPass(bank, id, now = new Date()) {
  const s = load();
  const key = `${bank}/${id}`;
  const prev = (s.examReviews || {})[key];
  let passes = 1;
  if (prev) passes = prev.passes + (daysUntilReview(prev, now) <= 0 ? 1 : 0);
  s.examReviews = { ...s.examReviews, [key]: { passes, last: now.getTime() } };
  flush();
}

// Order exercises for practice: never passed first (in the given order), then
// passed ones by how soon they are due, most overdue first. Ties go to the one
// practised least recently.
function reviewOrder(exercises, now = new Date()) {
  const reviews = load().examReviews || {};
  const reviewOf = (ex) => reviews[`${ex.bank}/${ex.id}`];
  const passed = exercises.filter(reviewOf).sort((a, b) => {
    const ra = reviewOf(a);
    const rb = reviewOf(b);
    return daysUntilReview(ra, now) - daysUntilReview(rb, now) || ra.last - rb.last;
  });
  return [...exercises.filter((ex) => !reviewOf(ex)), ...passed];
}

function recordFeedback() {
  const s = load();
  s.feedbackSent = (s.feedbackSent || 0) + 1;
  flush();
}

function unlockAchievement(id) {
  const s = load();
  s.achievements = Array.isArray(s.achievements) ? s.achievements : [];
  if (!s.achievements.includes(id)) {
    s.achievements.push(id);
    flush();
    return true;
  }
  return false;
}

function snapshot() {
  return load();
}

module.exports = {
  load, flush, reset, snapshot,
  bumpLaunch,
  recordFactSeen, recordPhraseSeen,
  bumpAnimation, bumpFortyTwo,
  bumpPatchNotes, bumpSettings, bumpAchievementsView,
  bumpLanguageSwitch, bumpNameChange,
  recordTestRun, recordNorminetteRun, recordComplianceRun,
  recordExam, recordExamPass, reviewOrder, recordFeedback,
  unlockAchievement,
};
