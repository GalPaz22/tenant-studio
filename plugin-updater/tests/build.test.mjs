import test from 'node:test';
import assert from 'node:assert/strict';
import { patchMain } from '../../scripts/build-updater-plugin.mjs';

const SRC = "<?php\n/**\n * Plugin Name: X\n * Version:     1.4.9\n */\nif ( ! defined( 'ABSPATH' ) ) exit;\ndefine( 'X_VERSION', '1.4.9' );\n// 1.4.9: comment stays\n";

test('updater goes after the ABSPATH guard, versions move, comments stay', () => {
  const out = patchMain(SRC, { slug: 'x', store: 's', token: 't', version: '1.5.0' });
  assert.match(out, /Version:\s+1\.5\.0/);
  assert.match(out, /define\( 'X_VERSION', '1\.5\.0' \)/);
  assert.match(out, /\/\/ 1\.4\.9: comment stays/);
  assert.ok(out.indexOf('semantix_updater_register') > out.indexOf('ABSPATH'));
  assert.ok(out.indexOf('semantix_updater_register') < out.indexOf('X_VERSION'));
});

test('building again replaces the block instead of adding a second one', () => {
  const once = patchMain(SRC, { slug: 'x', store: 's', token: 't', version: '1.5.0' });
  const twice = patchMain(once, { slug: 'x', store: 's', token: 't', version: '1.5.1' });
  assert.equal(twice.match(/semantix_updater_register/g).length, 1);
  assert.match(twice, /Version:\s+1\.5\.1/);
});

test('no ABSPATH guard: the block goes after the header comment', () => {
  const out = patchMain("<?php\n/**\n * Plugin Name: Y\n * Version: 0.1.2\n */\nfunction y() {}\n", { slug: 'y', store: 's', token: 't', version: '0.2.0' });
  assert.ok(out.indexOf('semantix_updater_register') > out.indexOf('*/') && out.indexOf('semantix_updater_register') < out.indexOf('function y'));
});
