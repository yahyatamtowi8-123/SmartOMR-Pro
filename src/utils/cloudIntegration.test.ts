import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { extractSpreadsheetId } from '../services/googleWorkspace.ts';

test('extractSpreadsheetId parses full Google Sheets URLs and raw IDs', () => {
  assert.equal(
    extractSpreadsheetId(
      'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0'
    ),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
  assert.equal(
    extractSpreadsheetId('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
  assert.equal(extractSpreadsheetId('invalid-short'), null);
  assert.equal(extractSpreadsheetId(''), null);
});

test('firebase-blueprint.json and firestore.rules stay synchronized on key limits and collections', () => {
  const blueprint = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
  ) as { entities: Record<string, unknown>; firestore: Record<string, unknown> };

  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  assert.ok(blueprint.firestore['/admins/{adminUid}']);
  assert.ok(blueprint.firestore['/schools/{schoolId}']);
  assert.ok(blueprint.firestore['/schools/{schoolId}/members/{memberEmail}']);
  assert.ok(blueprint.firestore['/schools/{schoolId}/students/{studentId}']);
  assert.ok(blueprint.firestore['/schools/{schoolId}/teachers/{teacherId}']);
  assert.ok(blueprint.firestore['/schools/{schoolId}/exams/{examId}']);
  assert.ok(blueprint.firestore['/schools/{schoolId}/scanResults/{resultId}']);
  assert.ok(blueprint.firestore['/schools/{schoolId}/sheetLinks/{linkId}']);
  assert.ok(blueprint.firestore['/workspaces/{userId}']);
  assert.ok(blueprint.firestore['/workspaces/{userId}/students/{studentId}']);
  assert.ok(blueprint.firestore['/workspaces/{userId}/teachers/{teacherId}']);
  assert.ok(blueprint.firestore['/workspaces/{userId}/exams/{examId}']);
  assert.ok(blueprint.firestore['/workspaces/{userId}/scanResults/{resultId}']);
  assert.ok(blueprint.firestore['/workspaces/{userId}/sheetLinks/{linkId}']);

  // Verify Eight Pillars helpers and default-deny exist in firestore.rules
  assert.ok(rules.includes('allow read, write: if false;'));
  assert.ok(rules.includes('function isValidId(id)'));
  assert.ok(rules.includes('function isSchoolMember(schoolId)'));
  assert.ok(rules.includes('function isValidSchoolMember(data, expectedSchoolId)'));
  assert.ok(rules.includes('function isValidAppearance(app)'));
  assert.ok(rules.includes('colorPalette'));
  assert.ok(rules.includes('request.auth.token.email_verified == true'));
  assert.ok(rules.includes('yahyatamtowi8@gmail.com'));
  assert.ok(rules.includes('function isValidStudent(data, expectedOwnerUid)'));
  assert.ok(rules.includes('function isValidExam(data, expectedOwnerUid)'));
  assert.ok(rules.includes('function isValidScanResult(data, expectedOwnerUid)'));
});

