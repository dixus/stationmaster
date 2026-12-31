import assert from 'node:assert/strict';
import test from 'node:test';
import { free, scarce, words } from '../disk/rules.mjs';

test('less than a tenth is scarce', () => { assert.equal(scarce(free({ bavail: 9, blocks: 100 })), true); assert.equal(scarce(free({ bavail: 10, blocks: 100 })), false); assert.equal(words(0.254), '25 % is free.'); });
