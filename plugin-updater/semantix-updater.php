<?php
/**
 * Semantix remote updater, shared by every Semantix WordPress plugin.
 *
 * Every 10 minutes (WP-Cron), or right away when the Semantix brain pings
 * POST /wp-json/semantix-updater/v1/check, each registered plugin asks
 * https://www.semantix-ai.com/api/plugins/update which version its store should run.
 * When that differs from the installed one it:
 *   1. downloads the zip with the store's own token and checks its sha256,
 *   2. copies the current plugin folder aside,
 *   3. installs the zip over the plugin (Plugin_Upgrader, overwrite; also a downgrade),
 *   4. loads the store's home page and pings itself through admin-ajax, where the
 *      NEW code must answer "semantix-ok" (so a version without this updater, or one
 *      that breaks WordPress, is never kept),
 *   5. puts the old folder back if a check fails, and reports how it ended.
 *
 * Turn it off on a site with define('SEMANTIX_UPDATES_OFF', true) in wp-config.php.
 * Included by each plugin with:
 *   require_once __DIR__ . '/semantix-updater.php';
 *   semantix_updater_register(array('file' => __FILE__, 'slug' => '…', 'store' => '…', 'token' => '…'));
 */
if (!defined('ABSPATH')) exit;

if (!class_exists('Semantix_Updater_V1')) {
	class Semantix_Updater_V1 {
		const VERSION = '1.0.0';
		const ENDPOINT = 'https://www.semantix-ai.com/api/plugins';
		const HOOK = 'semantix_updater_v1_tick';
		/** @var array<string, array{file:string, store:string, token:string}> */
		public static $plugins = array();
		private static $booted = false;

		public static function register($cfg) {
			if (empty($cfg['file']) || empty($cfg['slug']) || empty($cfg['store']) || empty($cfg['token'])) return;
			self::$plugins[$cfg['slug']] = array('file' => $cfg['file'], 'store' => $cfg['store'], 'token' => $cfg['token']);
			if (self::$booted) return;
			self::$booted = true;
			add_filter('cron_schedules', array(__CLASS__, 'schedules'));
			add_action('init', array(__CLASS__, 'schedule'));
			add_action(self::HOOK, array(__CLASS__, 'tick'), 10, 1);
			add_action('rest_api_init', array(__CLASS__, 'routes'));
			add_action('wp_ajax_nopriv_semantix_updater_ping', array(__CLASS__, 'ping'));
			add_action('wp_ajax_semantix_updater_ping', array(__CLASS__, 'ping'));
		}

		public static function schedules($s) {
			$s['semantix_10min'] = array('interval' => 600, 'display' => 'Semantix updater (10 min)');
			return $s;
		}

		public static function schedule() {
			if (!wp_next_scheduled(self::HOOK)) wp_schedule_event(time() + 60, 'semantix_10min', self::HOOK);
		}

		// The brain's nudge: check now (at most once a minute). Nothing is installed in
		// this request; it only schedules the same check WP-Cron runs.
		public static function routes() {
			register_rest_route('semantix-updater/v1', '/check', array(
				'methods' => 'POST',
				'permission_callback' => '__return_true',
				'callback' => function () {
					if (get_transient('semantix_upd_nudge')) return array('queued' => false, 'why' => 'rate limited');
					set_transient('semantix_upd_nudge', 1, 60);
					// Own args: WP refuses a single event with the same hook+args as the recurring one within 10 min.
					if (!wp_next_scheduled(self::HOOK, array('now'))) wp_schedule_single_event(time(), self::HOOK, array('now'));
					if (function_exists('spawn_cron')) spawn_cron();
					return array('queued' => true);
				},
			));
		}

		// Answered by whatever code is installed now: the post-install self check.
		public static function ping() {
			$out = array();
			foreach (self::$plugins as $slug => $p) $out[] = $slug . '=' . self::installed($p['file']);
			nocache_headers();
			echo 'semantix-ok:' . implode(',', $out);
			wp_die('', '', array('response' => 200));
		}

		public static function installed($file) {
			if (!function_exists('get_plugin_data')) require_once ABSPATH . 'wp-admin/includes/plugin.php';
			$d = get_plugin_data($file, false, false);
			return isset($d['Version']) ? $d['Version'] : '';
		}

		public static function tick($why = 'cron') {
			if (defined('SEMANTIX_UPDATES_OFF') && SEMANTIX_UPDATES_OFF) return;
			foreach (self::$plugins as $slug => $p) self::check($slug, $p);
		}

		private static function headers($p) {
			return array('X-Semantix-Update' => $p['token'], 'Accept' => 'application/json');
		}

		public static function check($slug, $p) {
			$lock = 'semantix_upd_lock_' . md5($slug);
			if (get_transient($lock)) return;
			set_transient($lock, 1, 15 * MINUTE_IN_SECONDS);
			try {
				$from = self::installed($p['file']);
				$q = array('store' => $p['store'], 'slug' => $slug, 'v' => $from, 'wp' => get_bloginfo('version'), 'php' => PHP_VERSION, 'site' => home_url('/'));
				$r = wp_remote_get(add_query_arg(array_map('rawurlencode', $q), self::ENDPOINT . '/update'), array('timeout' => 15, 'headers' => self::headers($p)));
				if (is_wp_error($r) || (int) wp_remote_retrieve_response_code($r) !== 200) return;
				$j = json_decode(wp_remote_retrieve_body($r), true);
				if (!is_array($j) || (isset($j['action']) ? $j['action'] : '') !== 'update' || empty($j['version']) || empty($j['sha256'])) return;
				if (!preg_match('/^\d+(\.\d+){1,3}$/', $j['version']) || !preg_match('/^[a-f0-9]{64}$/', $j['sha256'])) return;
				// A version that failed here already is not tried again until the channel changes.
				if (get_option('semantix_upd_failed_' . $slug) === $j['version'] . ':' . $j['sha256']) return;
				$res = self::install($slug, $p, $j);
				if (empty($res['ok'])) update_option('semantix_upd_failed_' . $slug, $j['version'] . ':' . $j['sha256'], false);
				else delete_option('semantix_upd_failed_' . $slug);
				self::report($slug, $p, array_merge($res, array('from' => $from, 'to' => $j['version'])));
			} finally {
				delete_transient($lock);
			}
		}

		private static function report($slug, $p, $report) {
			$q = array('store' => $p['store'], 'slug' => $slug);
			wp_remote_post(add_query_arg(array_map('rawurlencode', $q), self::ENDPOINT . '/update'), array(
				'timeout' => 15,
				'headers' => array_merge(self::headers($p), array('Content-Type' => 'application/json')),
				'body' => wp_json_encode(array(
					'version' => self::installed($p['file']), 'wp' => get_bloginfo('version'), 'php' => PHP_VERSION, 'site' => home_url('/'),
					'report' => array('from' => $report['from'], 'to' => $report['to'], 'ok' => !empty($report['ok']), 'restored' => !empty($report['restored']), 'error' => isset($report['error']) ? $report['error'] : null),
				)),
			));
		}

		/**
		 * The two self checks. 'bad' = a check proved the site broken; 'unknown' = the
		 * host blocks loopback requests, so nothing could be proved either way.
		 */
		public static function health($slug, $expect) {
			$home = wp_remote_get(add_query_arg('semantix_health', time(), home_url('/')), array('timeout' => 20, 'sslverify' => false, 'redirection' => 3, 'headers' => array('Cache-Control' => 'no-cache')));
			$ajax = wp_remote_post(admin_url('admin-ajax.php'), array('timeout' => 20, 'sslverify' => false, 'body' => array('action' => 'semantix_updater_ping')));
			$hc = is_wp_error($home) ? 0 : (int) wp_remote_retrieve_response_code($home);
			$ac = is_wp_error($ajax) ? 0 : (int) wp_remote_retrieve_response_code($ajax);
			if ($hc >= 500) return array('state' => 'bad', 'why' => "home page answered $hc");
			if ($ac >= 500) return array('state' => 'bad', 'why' => "admin-ajax answered $ac");
			if ($ac === 200) {
				$body = (string) wp_remote_retrieve_body($ajax);
				if (strpos($body, 'semantix-ok:') !== 0) return array('state' => 'bad', 'why' => 'the new version does not answer the updater ping (updater missing?)');
				if (strpos($body, $slug . '=' . $expect) === false) return array('state' => 'bad', 'why' => "the site still reports another version: $body");
				return array('state' => 'ok');
			}
			if ($hc === 0 && $ac === 0) return array('state' => 'unknown', 'why' => 'loopback requests fail on this host');
			// Blocked (e.g. 403 by a security plugin) but nothing crashed.
			return array('state' => 'unknown', 'why' => "home $hc, admin-ajax $ac");
		}

		private static function fs() {
			require_once ABSPATH . 'wp-admin/includes/file.php';
			if (!WP_Filesystem()) return null;
			global $wp_filesystem;
			return $wp_filesystem;
		}

		private static function restore($fs, $dir, $backup) {
			$fs->delete($dir, true);
			$fs->mkdir($dir);
			$ok = copy_dir($backup, $dir);
			if (function_exists('wp_clean_plugins_cache')) wp_clean_plugins_cache();
			return !is_wp_error($ok);
		}

		public static function install($slug, $p, $j) {
			require_once ABSPATH . 'wp-admin/includes/file.php';
			require_once ABSPATH . 'wp-admin/includes/misc.php';
			require_once ABSPATH . 'wp-admin/includes/plugin.php';
			require_once ABSPATH . 'wp-admin/includes/class-wp-upgrader.php';

			$fs = self::fs();
			if (!$fs || $fs->method !== 'direct') return array('ok' => false, 'error' => 'WordPress cannot write plugin files directly on this host');

			$tmp = wp_tempnam($slug . '.zip');
			$url = add_query_arg(array_map('rawurlencode', array('store' => $p['store'], 'slug' => $slug, 'version' => $j['version'])), self::ENDPOINT . '/package');
			$r = wp_remote_get($url, array('timeout' => 60, 'stream' => true, 'filename' => $tmp, 'headers' => self::headers($p)));
			if (is_wp_error($r) || (int) wp_remote_retrieve_response_code($r) !== 200) {
				@unlink($tmp);
				return array('ok' => false, 'error' => 'download failed: ' . (is_wp_error($r) ? $r->get_error_message() : wp_remote_retrieve_response_code($r)));
			}
			if (!hash_equals($j['sha256'], (string) hash_file('sha256', $tmp))) {
				@unlink($tmp);
				return array('ok' => false, 'error' => 'sha256 mismatch');
			}

			$dir = trailingslashit(WP_PLUGIN_DIR) . $slug;
			$backup = trailingslashit(WP_CONTENT_DIR) . 'upgrade/semantix-backup-' . $slug;
			$fs->delete($backup, true);
			wp_mkdir_p($backup);
			$copied = copy_dir($dir, $backup);
			if (is_wp_error($copied)) {
				@unlink($tmp);
				return array('ok' => false, 'error' => 'could not back up the plugin: ' . $copied->get_error_message());
			}

			$skin = new Automatic_Upgrader_Skin();
			$up = new Plugin_Upgrader($skin);
			$done = $up->install($tmp, array('overwrite_package' => true, 'clear_update_cache' => true));
			@unlink($tmp);
			if (!$done || is_wp_error($done)) {
				$msg = is_wp_error($done) ? $done->get_error_message() : implode(' ', array_map('wp_strip_all_tags', (array) $skin->get_upgrade_messages()));
				$restored = self::restore($fs, $dir, $backup);
				return array('ok' => false, 'restored' => $restored, 'error' => 'install failed: ' . substr($msg, 0, 300));
			}
			if (function_exists('wp_clean_plugins_cache')) wp_clean_plugins_cache();
			if (function_exists('opcache_reset')) @opcache_reset();

			$h = self::health($slug, $j['version']);
			if ($h['state'] === 'bad') {
				$restored = self::restore($fs, $dir, $backup);
				if (function_exists('opcache_reset')) @opcache_reset();
				return array('ok' => false, 'restored' => $restored, 'error' => 'health check: ' . $h['why']);
			}
			return array('ok' => true, 'error' => $h['state'] === 'unknown' ? 'installed, self check not possible: ' . $h['why'] : null);
		}
	}
}

if (!function_exists('semantix_updater_register')) {
	function semantix_updater_register($cfg) {
		Semantix_Updater_V1::register($cfg);
	}
}
