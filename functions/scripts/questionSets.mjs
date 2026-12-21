// Administrator tool for AI-generated question sets on the LOCAL emulators.
// Run from the project root with `npm run questions:local -- <command> ...`.
//
//   status                                   Coverage of all 21 sets (no AI requests)
//   show <activityId>                        Print a set with its answers (no AI requests)
//   generate --admin <email> [--wait] [--max N] [--yes] [--gap-minutes M] [--busy-wait-minutes M] [--bank-size N]
//                                            --bank-size N: after every level is published, keep adding
//                                            5 questions at a time until each level's bank has N questions
//                                            Generate, check and publish missing sets one at a time
//   regenerate <topicId> <difficulty> --admin <email> [--yes]
//                                            Replace one set (same activity ID, new version)
//   disable|archive|restore <activityId> --reason "<text>"
//   correct <questionId> --reason "<text>" [--prompt ..] [--scenario ..] [--explanation ..]
//                                            [--option <optionId>=<text>]... [--answer <optionId>]
//   reset <activityId>                       Let the batch retry a set parked after repeated failures
//   retire <activityId> --questions <id,id,...> --reason "<text>"
//                                            Take questions out of a level's bank (for example retellings).
//                                            Short IDs such as r2-q6 are allowed. Question documents and
//                                            learner records are kept; generate --bank-size N refills the bank.
//   add <topicId> <difficulty> --file <set.json> --admin <email> [--yes]
//                                            Add questions written outside the app (labelled claude-authored).
//                                            They pass the same checks plus ONE real Gemini answer-check request.
//
// generate/regenerate call the admin-only generateQuestionSet Function, which holds
// the Gemini key on the backend and enforces the hourly limit. They make REAL AI
// requests and ask for confirmation first. Every other command uses no AI requests.
import readline from 'node:readline/promises';
import { readFile } from 'node:fs/promises';
import { stdin, stdout } from 'node:process';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { runBatch } from '../lib/questionGenerationBatch.js';
import { correctQuestion, resetGenerationJob, retireQuestions, setQuestionSetStatus, buildGenerationCoverage, QuestionSetAdminError } from '../lib/questionSetStore.js';
import { generationLimit } from '../lib/questionGenerationLimit.js';
import { MAX_BANK_SIZE, QUESTION_BANK_TARGET } from '../lib/questionBank.js';

const projectId = 'demo-shieldupbuddy';
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
const loopback = (value, port) => new RegExp(`^(127\\.0\\.0\\.1|localhost|\\[::1\\]):${port}$`).test(value);
if ((process.env.GCLOUD_PROJECT ?? projectId) !== projectId || !loopback(process.env.FIRESTORE_EMULATOR_HOST, 8080)
  || !loopback(process.env.FIREBASE_AUTH_EMULATOR_HOST, 9099)) {
  throw new Error('This tool only works with the local demo-shieldupbuddy emulators (Firestore 8080, Auth 9099).');
}
const FUNCTIONS_URL = `http://127.0.0.1:5001/${projectId}/us-central1`;
const AUTH_URL = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-api-key';

const app = initializeApp({ projectId }, 'shieldupbuddy-question-sets');
const db = getFirestore(app);
const adminAuth = getAuth(app);

function parseArgs(argv) {
  const positional = [];
  const flags = { option: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith('--')) { positional.push(arg); continue; }
    const name = arg.slice(2);
    if (['wait', 'yes'].includes(name)) { flags[name] = true; continue; }
    const value = argv[index + 1];
    if (value === undefined) throw new QuestionSetAdminError(`--${name} needs a value.`);
    index += 1;
    if (name === 'option') flags.option.push(value);
    else flags[name] = value;
  }
  return { positional, flags };
}

async function adminToken(email) {
  if (!email) throw new QuestionSetAdminError('Give the administrator account with --admin <email>.');
  const user = await adminAuth.getUserByEmail(email).catch(() => null);
  if (!user) throw new QuestionSetAdminError('No local emulator account uses that email.');
  if (user.customClaims?.admin !== true) throw new QuestionSetAdminError('That account is not an administrator. Run npm run admin:grant:local -- <email> first.');
  const customToken = await adminAuth.createCustomToken(user.uid);
  const response = await fetch(AUTH_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: customToken, returnSecureToken: true }) });
  const body = await response.json();
  if (!response.ok) throw new QuestionSetAdminError('Could not sign in to the Auth emulator as the administrator.');
  return body.idToken;
}

async function callFunction(name, email, data) {
  // A fresh token per call keeps long waiting runs signed in.
  const token = await adminToken(email);
  let response;
  try {
    response = await fetch(`${FUNCTIONS_URL}/${name}`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ data }),
    });
  } catch {
    throw Object.assign(new Error('The Functions emulator is not reachable. Start the app with npm run dev:local.'), { code: 'unavailable' });
  }
  const body = await response.json().catch(() => ({}));
  if (body?.error) {
    throw Object.assign(new Error(body.error.message), { code: String(body.error.status ?? 'unknown').toLowerCase().replace(/_/g, '-'), details: body.error.details });
  }
  if (body?.result === undefined) {
    // The emulator answered without a result (for example the function worker stopped mid-call). The set's lease
    // expires and it becomes "interrupted", so the batch can retry it safely.
    throw Object.assign(new Error(`The Functions emulator returned no result (HTTP ${response.status}). The set will be retried.`), { code: 'unavailable' });
  }
  return body.result;
}

function minutes(value, fallback, flag) {
  if (value === undefined) return fallback * 60_000;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 60) throw new QuestionSetAdminError(`${flag} must be between 0 and 60.`);
  return Math.round(number * 60_000);
}

function printCoverage(coverage) {
  const pad = (value, width) => String(value).padEnd(width);
  console.log(`${pad('Topic', 14)}${pad('Level', 8)}${pad('State', 17)}${pad('Bank', 6)}${pad('Per try', 9)}${pad('Version', 9)}Last error`);
  for (const entry of coverage) {
    const error = entry.lastError ? `${entry.lastError.stage}: ${entry.lastError.code}` : '';
    console.log(`${pad(entry.topicId, 14)}${pad(entry.difficulty, 8)}${pad(entry.state, 17)}${pad(entry.questionCount, 6)}${pad(entry.questionsPerAttempt ?? '-', 9)}${pad(entry.version ?? '-', 9)}${error}`);
  }
  const published = coverage.filter((entry) => entry.state === 'published');
  const bankTotal = published.reduce((total, entry) => total + entry.questionCount, 0);
  console.log(`\n${published.length} of ${coverage.length} levels published, ${bankTotal} questions in their banks (target ${QUESTION_BANK_TARGET} per level = ${coverage.length * QUESTION_BANK_TARGET}).`);
}

async function confirmRealRequests(sets, flags) {
  console.log(`\nThis will make REAL Gemini requests through the backend for up to ${sets} set(s) of 5 questions:`);
  console.log(`  - about ${sets * 2} Gemini requests (one to generate and one to check each set), more if a set has to be retried;`);
  console.log(`  - at most ${generationLimit()} sets per hour because of the hourly limit, so this takes at least ${Math.ceil(sets / generationLimit())} hour(s).`);
  if (flags.yes) return true;
  const terminal = readline.createInterface({ input: stdin, output: stdout });
  const answer = (await terminal.question('Type yes to continue; anything else cancels: ')).trim().toLowerCase();
  terminal.close();
  return answer === 'yes';
}

async function show(activityId) {
  const activity = (await db.collection('activities').doc(activityId).get()).data();
  if (!activity) throw new QuestionSetAdminError(`Activity ${activityId} does not exist.`);
  console.log(`${activityId}: ${activity.topicId} / ${activity.difficulty} / ${activity.status} / version ${activity.version ?? '-'} / source ${activity.source}`);
  for (const [index, id] of (activity.questionIds ?? []).entries()) {
    const [question, answer] = await Promise.all([db.collection('questions').doc(id).get(), db.collection('questionAnswers').doc(id).get()]);
    const q = question.data() ?? {};
    console.log(`\n${index + 1}. [${id}] ${q.prompt}\n   Scenario: ${q.scenario}`);
    for (const option of q.options ?? []) console.log(`   ${option.id === answer.data()?.correctOptionId ? '*' : ' '} ${option.id}: ${option.text}`);
    console.log(`   Explanation: ${q.explanation}`);
  }
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const { positional, flags } = parseArgs(rest);
  switch (command) {
    case 'status': {
      printCoverage(await buildGenerationCoverage(db));
      return;
    }
    case 'show': {
      if (!positional[0]) throw new QuestionSetAdminError('Usage: show <activityId>');
      await show(positional[0]);
      return;
    }
    case 'generate': {
      await adminToken(flags.admin);
      const coverage = await buildGenerationCoverage(db);
      const bankSize = flags['bank-size'] === undefined ? undefined : Number(flags['bank-size']);
      if (bankSize !== undefined && (!Number.isSafeInteger(bankSize) || bankSize < 5 || bankSize > MAX_BANK_SIZE || bankSize % 5 !== 0)) {
        throw new QuestionSetAdminError(`--bank-size must be a multiple of 5 from 5 to ${MAX_BANK_SIZE}.`);
      }
      const newSets = coverage.filter((entry) => ['missing', 'failed', 'interrupted'].includes(entry.state)).length;
      const extensions = bankSize === undefined ? 0 : coverage.reduce((total, entry) => total
        + (entry.state === 'published' && entry.jobState !== 'needs-attention' ? Math.max(0, Math.ceil((bankSize - entry.questionCount) / 5)) : 0)
        + (['missing', 'failed', 'interrupted'].includes(entry.state) ? Math.max(0, Math.ceil((bankSize - 5) / 5)) : 0), 0);
      const pending = newSets + extensions;
      if (pending === 0) { printCoverage(coverage); console.log('\nNothing to generate.'); return; }
      const maxSets = flags.max === undefined ? undefined : Number(flags.max);
      if (maxSets !== undefined && (!Number.isSafeInteger(maxSets) || maxSets < 1)) throw new QuestionSetAdminError('--max must be a whole number of at least 1.');
      if (!(await confirmRealRequests(Math.min(pending, maxSets ?? pending), flags))) { console.log('Cancelled. No requests were made.'); return; }
      const summary = await runBatch({
        getStatus: () => callFunction('getQuestionGenerationStatus', flags.admin, {}),
        generate: (target) => callFunction('generateQuestionSet', flags.admin, target.state === 'published'
          ? { topicId: target.topicId, difficulty: target.difficulty, extend: true }
          : { topicId: target.topicId, difficulty: target.difficulty }),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        now: Date.now,
        log: (message) => console.log(message),
      }, {
        wait: flags.wait === true, maxSets,
        gapMs: minutes(flags['gap-minutes'], 0, '--gap-minutes'),
        providerBackoffMs: flags['busy-wait-minutes'] === undefined ? undefined : minutes(flags['busy-wait-minutes'], 0, '--busy-wait-minutes'),
        bankSize,
      });
      console.log(`\nRun finished: ${summary.outcome}. Published ${summary.published.length}, not published ${summary.failed.length}, skipped ${summary.skipped.length}. ${summary.remainingSets} level(s) still to publish or grow.`);
      if (summary.resumeAt) console.log(`Run the same command again after ${new Date(summary.resumeAt).toLocaleTimeString()} to continue (or add --wait).`);
      return;
    }
    case 'regenerate': {
      const [topicId, difficulty] = positional;
      if (!topicId || !difficulty) throw new QuestionSetAdminError('Usage: regenerate <topicId> <difficulty> --admin <email>');
      await adminToken(flags.admin);
      if (!(await confirmRealRequests(1, flags))) { console.log('Cancelled. No requests were made.'); return; }
      const result = await callFunction('generateQuestionSet', flags.admin, { topicId, difficulty, regenerate: true });
      console.log(`Published ${result.activityId} version ${result.version}. Learners' saved scores stay linked to the same activity.`);
      return;
    }
    case 'disable': case 'archive': case 'restore': {
      if (!positional[0]) throw new QuestionSetAdminError(`Usage: ${command} <activityId> --reason "<text>"`);
      const status = { disable: 'disabled', archive: 'archived', restore: 'published' }[command];
      const result = await setQuestionSetStatus(db, positional[0], status, flags.reason ?? '');
      console.log(`${result.activityId}: ${result.previousStatus} -> ${result.status}. Topic now requires: ${result.requiredActivityIds.join(', ') || '(no published sets)'}`);
      return;
    }
    case 'correct': {
      if (!positional[0]) throw new QuestionSetAdminError('Usage: correct <questionId> --reason "<text>" [--explanation ..] [--answer <optionId>] ...');
      const correction = {};
      for (const field of ['prompt', 'scenario', 'explanation']) if (flags[field] !== undefined) correction[field] = flags[field];
      if (flags.answer !== undefined) correction.correctOptionId = flags.answer;
      if (flags.option.length) {
        const question = (await db.collection('questions').doc(positional[0]).get()).data();
        if (!question) throw new QuestionSetAdminError(`Question ${positional[0]} does not exist.`);
        const options = question.options.map((option) => ({ ...option }));
        for (const pair of flags.option) {
          const split = pair.indexOf('=');
          const option = options.find((item) => item.id === pair.slice(0, split));
          if (split < 1 || !option) throw new QuestionSetAdminError(`--option must be <existingOptionId>=<new text> (got "${pair}").`);
          option.text = pair.slice(split + 1);
        }
        correction.options = options;
      }
      const result = await correctQuestion(db, positional[0], correction, flags.reason ?? '');
      console.log(`Corrected ${result.questionId} in ${result.activityId}. The full set passed validation again.`);
      return;
    }
    case 'reset': {
      if (!positional[0]) throw new QuestionSetAdminError('Usage: reset <activityId>');
      await resetGenerationJob(db, positional[0]);
      console.log(`${positional[0]} can be retried by the next generate run.`);
      return;
    }
    case 'retire': {
      const [activityId] = positional;
      if (!activityId || !flags.questions) throw new QuestionSetAdminError('Usage: retire <activityId> --questions <id,id,...> --reason "<text>"');
      const ids = flags.questions.split(',').map((id) => id.trim()).filter(Boolean)
        .map((id) => (id.startsWith(`${activityId}-`) ? id : `${activityId}-${id}`));
      const result = await retireQuestions(db, activityId, ids, flags.reason ?? '');
      console.log(`${activityId}: retired ${result.retired.length} question(s) (${result.retired.map((id) => id.slice(activityId.length + 1)).join(', ')}); ${result.remaining} remain in the bank.`);
      return;
    }
    case 'add': {
      const [topicId, difficulty] = positional;
      if (!topicId || !difficulty || !flags.file) throw new QuestionSetAdminError('Usage: add <topicId> <difficulty> --file <set.json> --admin <email> [--yes]');
      await adminToken(flags.admin);
      const set = JSON.parse(await readFile(flags.file, 'utf8'));
      console.log(`Adding ${set.questions?.length ?? 0} authored question(s) to ${topicId} ${difficulty}. This makes ONE real Gemini request (the answer check).`);
      if (!flags.yes) {
        const terminal = readline.createInterface({ input: stdin, output: stdout });
        const answer = (await terminal.question('Type yes to continue; anything else cancels: ')).trim().toLowerCase();
        terminal.close();
        if (answer !== 'yes') { console.log('Cancelled. No requests were made.'); return; }
      }
      try {
        const result = await callFunction('addAuthoredQuestions', flags.admin, { topicId, difficulty, set });
        console.log(`Published ${result.addedQuestionCount} authored question(s) to ${result.activityId}: bank now has ${result.questionCount} (version ${result.version}).`);
      } catch (error) {
        console.error(`Not published (${error.code}): ${error.message}`);
        for (const issue of error.details?.issues ?? []) console.error(`  - ${issue}`);
        process.exitCode = 1;
      }
      return;
    }
    default:
      console.log('Commands: status, show, generate, regenerate, disable, archive, restore, correct, reset, retire, add. See the top of functions/scripts/questionSets.mjs.');
  }
}

try {
  await main();
} catch (error) {
  if (error instanceof QuestionSetAdminError) {
    console.error(error.message);
    for (const issue of error.issues ?? []) console.error(`  - ${issue}`);
    process.exitCode = 1;
  } else {
    console.error(error.message ?? error);
    process.exitCode = 1;
  }
} finally {
  await app.delete();
}
