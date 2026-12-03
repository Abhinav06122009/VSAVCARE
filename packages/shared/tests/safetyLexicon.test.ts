import test from 'node:test';
import assert from 'node:assert/strict';
import { scanTextForRiskyKeywords, expandParentalConcern } from '../src/safetyLexicon.js';
import { evaluateUrlAccess } from '../src/webCategories.js';

test('detects Hinglish self-harm and grooming phrases', () => {
  const selfHarm = scanTextForRiskyKeywords('bhai aaj kal mar jaunga lagta hai', ['self_harm_suicide'], []);
  assert.ok(selfHarm);
  assert.equal(selfHarm.riskCategory, 'self_harm_suicide');
  assert.equal(selfHarm.severity, 'critical');

  const groom = scanTextForRiskyKeywords('mummy papa ko mat bolna akele mil kal', ['scams_grooming'], []);
  assert.ok(groom);
  assert.equal(groom.riskCategory, 'scams_grooming');
  assert.equal(groom.severity, 'critical');
});

test('detects phishing and suspicious shortened links', () => {
  const scam = scanTextForRiskyKeywords('Claim free gift here https://bit.ly/free-robux-now', ['scams_grooming'], []);
  assert.ok(scam);
  assert.equal(scam.riskCategory, 'scams_grooming');
  assert.ok(scam.riskScore >= 90);
});

test('AI Keyword Assistant expands hinglish/scam concerns', () => {
  const expanded = expandParentalConcern('hinglish');
  assert.ok(expanded.suggestedKeywords.includes('otp bhej'));
  assert.ok(expanded.recommendedCategories.includes('scams_grooming'));
});

test('evaluateUrlAccess respects whitelist, blacklist, and 30 categories', () => {
  const blocked = evaluateUrlAccess('https://nordvpn.com', 'blacklist', ['vpn_proxy'], [], []);
  assert.equal(blocked.action, 'blocked');

  const studyAllowed = evaluateUrlAccess('https://khanacademy.org/algebra', 'whitelist', [], [], ['khanacademy.org']);
  assert.equal(studyAllowed.action, 'allowed');
});
