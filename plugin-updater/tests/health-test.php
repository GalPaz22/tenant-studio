<?php
// Stubbed WordPress: checks Semantix_Updater_V1::health() decisions and register().
define('ABSPATH', __DIR__ . '/');
$GLOBALS['R'] = array(); $GLOBALS['hooks'] = array();
class WP_Error { public $m; function __construct($m = '') { $this->m = $m; } function get_error_message() { return $this->m; } }
function is_wp_error($x) { return $x instanceof WP_Error; }
function add_query_arg($a, $u) { return $u; }
function home_url($p = '') { return 'https://store.test' . $p; }
function admin_url($p = '') { return 'https://store.test/wp-admin/' . $p; }
function wp_remote_get($u, $o = array()) { return $GLOBALS['R']['home']; }
function wp_remote_post($u, $o = array()) { return $GLOBALS['R']['ajax']; }
function wp_remote_retrieve_response_code($r) { return $r['code']; }
function wp_remote_retrieve_body($r) { return isset($r['body']) ? $r['body'] : ''; }
function add_filter($h, $c) { $GLOBALS['hooks'][] = $h; }
function add_action($h, $c, $p = 10, $a = 1) { $GLOBALS['hooks'][] = $h; }
require __DIR__ . '/../semantix-updater.php';

$fail = 0;
function expect($name, $home, $ajax, $state) {
  global $fail; $GLOBALS['R'] = array('home' => $home, 'ajax' => $ajax);
  $h = Semantix_Updater_V1::health('garmin-plugin', '1.5.0');
  $ok = $h['state'] === $state; if (!$ok) $fail++;
  echo ($ok ? 'ok   ' : 'FAIL ') . "$name → {$h['state']}" . (isset($h['why']) ? " ({$h['why']})" : '') . "\n";
}
expect('all good', array('code' => 200), array('code' => 200, 'body' => 'semantix-ok:garmin-plugin=1.5.0'), 'ok');
expect('home 500', array('code' => 500), array('code' => 200, 'body' => 'semantix-ok:garmin-plugin=1.5.0'), 'bad');
expect('ajax fatal', array('code' => 200), array('code' => 500), 'bad');
expect('updater missing in new version', array('code' => 200), array('code' => 200, 'body' => '0'), 'bad');
expect('old version still answering', array('code' => 200), array('code' => 200, 'body' => 'semantix-ok:garmin-plugin=1.4.9'), 'bad');
expect('security plugin blocks loopback', array('code' => 403), array('code' => 403), 'unknown');
expect('loopback impossible', new WP_Error('cURL 28'), new WP_Error('cURL 28'), 'unknown');

semantix_updater_register(array('file' => 'x.php', 'slug' => 'a', 'store' => 's', 'token' => 't'));
semantix_updater_register(array('file' => 'y.php', 'slug' => 'b', 'store' => 's', 'token' => 't'));
semantix_updater_register(array('slug' => 'missing-fields'));
$n = count(Semantix_Updater_V1::$plugins); $hooks = count($GLOBALS['hooks']);
if ($n !== 2 || $hooks !== 6) { $fail++; echo "FAIL register: $n plugins, $hooks hooks\n"; } else echo "ok   two plugins share one set of hooks\n";
exit($fail ? 1 : 0);
