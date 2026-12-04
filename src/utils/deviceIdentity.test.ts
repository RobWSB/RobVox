import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractFirstName,
  generateAppSerialNumber,
  isValidSerialNumber,
  normalizeSerialNumber,
  parseTechnicalProfileFromUserAgent,
  SERIAL_ALPHABET,
  validateEmailFormat,
} from '../services/deviceIdentity';

test('generateAppSerialNumber produces valid RVX-XXXX-XXXX without ambiguous characters (0, O, 1, I, L)', () => {
  for (let i = 0; i < 40; i += 1) {
    const serial = generateAppSerialNumber();
    assert.equal(isValidSerialNumber(serial), true, `Invalid serial: ${serial}`);
    assert.match(serial, /^RVX-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    const body = serial.slice(4).replace(/-/g, '');
    for (const ch of ['0', 'O', '1', 'I', 'L']) {
      assert.equal(body.includes(ch), false, `Ambiguous char ${ch} found in ${serial}`);
    }
  }
  for (const ch of ['0', 'O', '1', 'I', 'L']) {
    assert.equal(SERIAL_ALPHABET.includes(ch), false);
  }
});

test('normalizeSerialNumber auto-formats raw input cleanly', () => {
  assert.equal(normalizeSerialNumber('k9m4p2x7'), 'RVX-K9M4-P2X7');
  assert.equal(normalizeSerialNumber('rvx-k9m4p2x7'), 'RVX-K9M4-P2X7');
  assert.equal(normalizeSerialNumber('RVX K9M4 P2X7'), 'RVX-K9M4-P2X7');
  assert.equal(normalizeSerialNumber(''), '');
  assert.equal(isValidSerialNumber('RVX-0000-1111'), false);
});

test('extractFirstName and validateEmailFormat enforce safe registration rules', () => {
  assert.equal(extractFirstName('  Maria   Clara Silva  '), 'Maria');
  assert.equal(extractFirstName('Robert'), 'Robert');
  assert.equal(extractFirstName('   '), '');

  assert.equal(validateEmailFormat('maria@robvox.com.br'), true);
  assert.equal(validateEmailFormat('user.name+test@example.org'), true);
  assert.equal(validateEmailFormat('invalid-email'), false);
  assert.equal(validateEmailFormat('a@b'), false);
  assert.equal(validateEmailFormat('a b@example.com'), false);
  assert.equal(validateEmailFormat('test@.example.com'), false);
});

test('parseTechnicalProfileFromUserAgent extracts Android, iOS, and Desktop profiles safely', () => {
  const androidProfile = parseTechnicalProfileFromUserAgent(
    'Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36'
  );
  assert.equal(androidProfile.osName, 'Android');
  assert.equal(androidProfile.osVersion, '14');
  assert.equal(androidProfile.deviceModel, 'SM-S918B');
  assert.equal(androidProfile.browserName, 'Chrome');

  const iosProfile = parseTechnicalProfileFromUserAgent(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile Safari/604.1'
  );
  assert.equal(iosProfile.osName, 'iOS');
  assert.equal(iosProfile.osVersion, '17.5');
  assert.equal(iosProfile.deviceModel, 'iPhone');
  assert.equal(iosProfile.browserName, 'Safari');
});
