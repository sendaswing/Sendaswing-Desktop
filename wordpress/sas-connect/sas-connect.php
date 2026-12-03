<?php
/**
 * Plugin Name: Sendaswing Connect
 * Description: Links Sendaswing Desktop to sendaswing.com accounts (one account for the site and the app), stores ratings, records, Sim rounds and tournament wins, and serves leaderboards. Videos never come here.
 * Version: 0.1.1
 * Author: Brendan Barry
 * License: MIT
 * Requires PHP: 7.4
 *
 * Source: github.com/sendaswing/Sendaswing-Desktop → wordpress/sas-connect (plan: docs/ONLINE-PROFILES.md, D25).
 *
 * How linking works (no passwords ever reach the app):
 *  1. The app makes a secret "verifier", sends only its SHA-256 ("challenge") to POST /sas/v1/connect/start
 *     and gets a short code + the /app-connect/ page address.
 *  2. The app opens that page in a small locked window. The golfer logs in or signs up on the site
 *     (the site's own forms), then presses "Link this PC". The code is now approved for that account.
 *  3. The page lands on ...&done=1; the app sees it, closes the window and calls POST /connect/exchange
 *     with the code + verifier. Only the app that started it knows the verifier, so only it gets the token.
 *  4. The app sends X-SAS-Token on every later call. Unlink (or a site admin) revokes it.
 */

if (!defined('ABSPATH')) exit;

define('SAS_CONNECT_VERSION', '0.1.1');
define('SAS_CONNECT_DB', '1');
define('SAS_TERMS_VERSION', '2026-12-03');
define('SAS_CODE_TTL', 15 * MINUTE_IN_SECONDS);
define('SAS_LB_CACHE', 10 * MINUTE_IN_SECONDS);

/* ── Tables ─────────────────────────────────────────────────────────────── */

function sas_t($name) { global $wpdb; return $wpdb->prefix . 'sas_' . $name; }

function sas_install() {
	global $wpdb;
	require_once ABSPATH . 'wp-admin/includes/upgrade.php';
	$c = $wpdb->get_charset_collate();
	dbDelta("CREATE TABLE " . sas_t('codes') . " (
		code varchar(12) NOT NULL,
		challenge varchar(64) NOT NULL,
		device_name varchar(80) NOT NULL DEFAULT '',
		user_id bigint(20) unsigned NULL,
		status varchar(16) NOT NULL DEFAULT 'pending',
		created datetime NOT NULL,
		expires datetime NOT NULL,
		PRIMARY KEY  (code),
		KEY expires (expires)
	) $c;");
	dbDelta("CREATE TABLE " . sas_t('devices') . " (
		id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
		user_id bigint(20) unsigned NOT NULL,
		token_hash char(64) NOT NULL,
		name varchar(80) NOT NULL DEFAULT '',
		kind varchar(12) NOT NULL DEFAULT 'home',
		created datetime NOT NULL,
		last_seen datetime NULL,
		revoked tinyint(1) NOT NULL DEFAULT 0,
		PRIMARY KEY  (id),
		UNIQUE KEY token_hash (token_hash),
		KEY user_id (user_id)
	) $c;");
	dbDelta("CREATE TABLE " . sas_t('stats') . " (
		user_id bigint(20) unsigned NOT NULL,
		handed varchar(8) NOT NULL DEFAULT '',
		rating decimal(5,1) NULL,
		provisional tinyint(1) NOT NULL DEFAULT 1,
		clubs longtext NULL,
		records longtext NULL,
		shots int(10) unsigned NOT NULL DEFAULT 0,
		hundreds int(10) unsigned NOT NULL DEFAULT 0,
		ball_speed decimal(5,1) NULL,
		carry decimal(5,1) NULL,
		wins int(10) unsigned NOT NULL DEFAULT 0,
		scoring_model varchar(40) NOT NULL DEFAULT '',
		bay_verified tinyint(1) NOT NULL DEFAULT 0,
		updated datetime NULL,
		PRIMARY KEY  (user_id)
	) $c;");
	dbDelta("CREATE TABLE " . sas_t('rounds') . " (
		id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
		user_id bigint(20) unsigned NOT NULL,
		round_uid varchar(64) NOT NULL,
		course_seed varchar(64) NOT NULL DEFAULT '',
		generator_version varchar(20) NOT NULL DEFAULT '',
		course_name varchar(120) NOT NULL DEFAULT '',
		holes tinyint(3) unsigned NOT NULL DEFAULT 0,
		par smallint(5) unsigned NOT NULL DEFAULT 0,
		strokes smallint(5) unsigned NOT NULL DEFAULT 0,
		device_kind varchar(12) NOT NULL DEFAULT 'home',
		played_at datetime NOT NULL,
		PRIMARY KEY  (id),
		UNIQUE KEY round_uid (round_uid),
		KEY user_id (user_id),
		KEY course_seed (course_seed)
	) $c;");
	update_option('sas_connect_db', SAS_CONNECT_DB);
	sas_rewrite();
	flush_rewrite_rules();
}
register_activation_hook(__FILE__, 'sas_install');
register_deactivation_hook(__FILE__, function () { flush_rewrite_rules(); });
add_action('plugins_loaded', function () {
	if (get_option('sas_connect_db') !== SAS_CONNECT_DB) sas_install();
});

/* ── Helpers ────────────────────────────────────────────────────────────── */

function sas_now() { return current_time('mysql', true); }

function sas_b64url($bin) { return rtrim(strtr(base64_encode($bin), '+/', '-_'), '='); }

function sas_new_code() {
	$alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
	$out = '';
	for ($i = 0; $i < 8; $i++) $out .= $alphabet[random_int(0, strlen($alphabet) - 1)];
	return $out;
}

function sas_code_row($code) {
	global $wpdb;
	$code = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string) $code));
	if ($code === '') return null;
	return $wpdb->get_row($wpdb->prepare("SELECT * FROM " . sas_t('codes') . " WHERE code = %s", $code));
}

function sas_code_live($row) {
	return $row && strtotime($row->expires . ' UTC') > time();
}

function sas_connect_url($code, $extra = array()) {
	return add_query_arg(array_merge(array('code' => $code), $extra), home_url('/app-connect/'));
}

function sas_rate_limited($bucket, $max, $window = 60) {
	$ip = isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '0';
	$key = 'sas_rl_' . $bucket . '_' . md5($ip);
	$n = (int) get_transient($key);
	if ($n >= $max) return true;
	set_transient($key, $n + 1, $window);
	return false;
}

/** The name shown on leaderboards: the sas_username user meta if set, else the WordPress username. */
function sas_public_name($user) {
	$n = (string) get_user_meta($user->ID, 'sas_username', true);
	return $n !== '' ? $n : $user->user_login;
}

function sas_account($user) {
	return array(
		'accountId' => (string) $user->ID,
		'username' => sas_public_name($user),
		'email' => $user->user_email,
		'displayName' => $user->display_name,
		'termsVersion' => (string) get_user_meta($user->ID, 'sas_terms_version', true),
	);
}

/** The device behind X-SAS-Token, or null. */
function sas_device_from_request(WP_REST_Request $req) {
	global $wpdb;
	$token = (string) $req->get_header('x-sas-token');
	if (strlen($token) < 40) return null;
	$row = $wpdb->get_row($wpdb->prepare(
		"SELECT * FROM " . sas_t('devices') . " WHERE token_hash = %s AND revoked = 0",
		hash('sha256', $token)
	));
	if (!$row) return null;
	$wpdb->update(sas_t('devices'), array('last_seen' => sas_now()), array('id' => $row->id));
	return $row;
}

function sas_auth(WP_REST_Request $req) {
	return sas_device_from_request($req) ? true : new WP_Error('sas_auth', 'Not linked', array('status' => 401));
}

/* Never let a cache keep connect/me/stats answers (WordPress.com caches anonymous GETs). Leaderboards cache themselves. */
add_filter('rest_post_dispatch', function ($res, $server, $req) {
	$route = $req->get_route();
	if (strpos($route, '/sas/v1/') === 0 && strpos($route, '/sas/v1/leaderboard') !== 0 && $res instanceof WP_REST_Response) {
		$res->header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
	}
	return $res;
}, 10, 3);

/* Everyone who signs up through the site's registration form ticked the Terms box (required field). */
add_action('user_register', function ($user_id) {
	update_user_meta($user_id, 'sas_terms_version', SAS_TERMS_VERSION);
	update_user_meta($user_id, 'sas_terms_accepted_at', gmdate('c'));
});

/* ── REST API: /wp-json/sas/v1/… ───────────────────────────────────────── */

add_action('rest_api_init', function () {
	$ns = 'sas/v1';

	register_rest_route($ns, '/ping', array('methods' => 'GET', 'permission_callback' => '__return_true',
		'callback' => function () { return array('ok' => true, 'version' => SAS_CONNECT_VERSION, 'terms' => SAS_TERMS_VERSION); }));

	register_rest_route($ns, '/connect/start', array('methods' => 'POST', 'permission_callback' => '__return_true',
		'callback' => function (WP_REST_Request $req) {
			global $wpdb;
			if (sas_rate_limited('start', 10)) return new WP_Error('sas_slow', 'Too many tries, wait a minute', array('status' => 429));
			$challenge = (string) $req->get_param('challenge');
			if (!preg_match('/^[A-Za-z0-9_-]{43}$/', $challenge)) return new WP_Error('sas_bad', 'Bad challenge', array('status' => 400));
			$name = substr(sanitize_text_field((string) $req->get_param('deviceName')), 0, 80);
			$wpdb->query($wpdb->prepare("DELETE FROM " . sas_t('codes') . " WHERE expires < %s", sas_now()));
			$code = sas_new_code();
			$wpdb->insert(sas_t('codes'), array(
				'code' => $code, 'challenge' => $challenge, 'device_name' => $name, 'status' => 'pending',
				'created' => sas_now(), 'expires' => gmdate('Y-m-d H:i:s', time() + SAS_CODE_TTL),
			));
			return array('code' => $code, 'url' => sas_connect_url($code), 'expiresIn' => SAS_CODE_TTL);
		}));

	register_rest_route($ns, '/connect/status', array('methods' => 'GET', 'permission_callback' => '__return_true',
		'callback' => function (WP_REST_Request $req) {
			$row = sas_code_row($req->get_param('code'));
			if (!$row) return array('status' => 'unknown');
			if (!sas_code_live($row) && $row->status === 'pending') return array('status' => 'expired');
			return array('status' => $row->status);
		}));

	register_rest_route($ns, '/connect/exchange', array('methods' => 'POST', 'permission_callback' => '__return_true',
		'callback' => function (WP_REST_Request $req) {
			global $wpdb;
			if (sas_rate_limited('exchange', 20)) return new WP_Error('sas_slow', 'Too many tries', array('status' => 429));
			$row = sas_code_row($req->get_param('code'));
			if (!$row || !sas_code_live($row) || $row->status !== 'approved' || !$row->user_id)
				return new WP_Error('sas_not_ready', 'Not approved', array('status' => 409));
			$verifier = (string) $req->get_param('verifier');
			if (!hash_equals($row->challenge, sas_b64url(hash('sha256', $verifier, true))))
				return new WP_Error('sas_bad', 'Verifier does not match', array('status' => 403));
			$user = get_userdata((int) $row->user_id);
			if (!$user) return new WP_Error('sas_gone', 'Account not found', array('status' => 404));
			$token = bin2hex(random_bytes(32));
			$wpdb->insert(sas_t('devices'), array(
				'user_id' => $user->ID, 'token_hash' => hash('sha256', $token), 'name' => $row->device_name,
				'kind' => 'home', 'created' => sas_now(), 'last_seen' => sas_now(),
			));
			$wpdb->update(sas_t('codes'), array('status' => 'used'), array('code' => $row->code));
			return array('token' => $token, 'account' => sas_account($user));
		}));

	register_rest_route($ns, '/me', array('methods' => 'GET', 'permission_callback' => 'sas_auth',
		'callback' => function (WP_REST_Request $req) {
			$dev = sas_device_from_request($req);
			$user = get_userdata((int) $dev->user_id);
			if (!$user) return new WP_Error('sas_gone', 'Account not found', array('status' => 404));
			return array('account' => sas_account($user), 'device' => array('kind' => $dev->kind, 'name' => $dev->name), 'stats' => sas_stats_for($user->ID));
		}));

	register_rest_route($ns, '/unlink', array('methods' => 'POST', 'permission_callback' => 'sas_auth',
		'callback' => function (WP_REST_Request $req) {
			global $wpdb;
			$dev = sas_device_from_request($req);
			$wpdb->update(sas_t('devices'), array('revoked' => 1), array('id' => $dev->id));
			return array('ok' => true);
		}));

	register_rest_route($ns, '/stats', array('methods' => 'POST', 'permission_callback' => 'sas_auth',
		'callback' => 'sas_save_stats'));

	register_rest_route($ns, '/leaderboard/(?P<kind>[a-z_]+)', array('methods' => 'GET', 'permission_callback' => '__return_true',
		'callback' => function (WP_REST_Request $req) {
			$kind = $req->get_param('kind');
			$limit = max(1, min(100, (int) ($req->get_param('limit') ?: 25)));
			$rows = sas_leaderboard($kind, $limit);
			if (is_wp_error($rows)) return $rows;
			return array('kind' => $kind, 'entries' => $rows);
		}));
});

/* ── Stats from the app ─────────────────────────────────────────────────── */

function sas_num($v, $min, $max) {
	if ($v === null || $v === '' || !is_numeric($v)) return null;
	$v = (float) $v;
	return ($v < $min || $v > $max) ? null : $v;
}

function sas_save_stats(WP_REST_Request $req) {
	global $wpdb;
	$dev = sas_device_from_request($req);
	$uid = (int) $dev->user_id;
	$b = $req->get_json_params();
	if (!is_array($b)) return new WP_Error('sas_bad', 'JSON body required', array('status' => 400));

	$old = sas_stats_for($uid);
	$rating = sas_num(isset($b['rating']['overall']) ? $b['rating']['overall'] : null, 0, 100);
	$clubs = isset($b['rating']['clubs']) && is_array($b['rating']['clubs']) ? $b['rating']['clubs'] : array();
	$clubs = array_slice(array_filter(array_map(function ($v) { return sas_num($v, 0, 100); }, $clubs), function ($v) { return $v !== null; }), 0, 80, true);
	$rec = isset($b['records']) && is_array($b['records']) ? $b['records'] : array();
	$ball = sas_num(isset($rec['fastestBallSpeed']['mph']) ? $rec['fastestBallSpeed']['mph'] : null, 0, 250);
	$carry = sas_num(isset($rec['longestCarry']['yards']) ? $rec['longestCarry']['yards'] : null, 0, 450);
	$hundreds = (int) sas_num(isset($rec['hundreds']) ? $rec['hundreds'] : 0, 0, 1e7);
	$shots = (int) sas_num(isset($b['shots']) ? $b['shots'] : 0, 0, 1e8);
	$handed = in_array(isset($b['handed']) ? $b['handed'] : '', array('Right', 'Left'), true) ? $b['handed'] : '';

	$row = array(
		'user_id' => $uid,
		'handed' => $handed ?: ($old ? $old['handed'] : ''),
		'rating' => $rating,
		'provisional' => !empty($b['rating']['provisional']) ? 1 : 0,
		'clubs' => wp_json_encode($clubs),
		'records' => wp_json_encode($rec),
		// Counts and bests never go backwards (several PCs push for one golfer)
		'shots' => max($shots, $old ? (int) $old['shots'] : 0),
		'hundreds' => max($hundreds, $old ? (int) $old['hundreds'] : 0),
		'ball_speed' => max((float) $ball, $old ? (float) $old['ballSpeed'] : 0) ?: null,
		'carry' => max((float) $carry, $old ? (float) $old['carry'] : 0) ?: null,
		'scoring_model' => substr(sanitize_text_field(isset($b['scoringModel']) ? $b['scoringModel'] : ''), 0, 40),
		'bay_verified' => ($dev->kind === 'bay' || ($old && $old['bayVerified'])) ? 1 : 0,
		'updated' => sas_now(),
	);
	$wpdb->replace(sas_t('stats'), $row);

	$added = 0;
	if (!empty($b['rounds']) && is_array($b['rounds'])) {
		foreach (array_slice($b['rounds'], 0, 50) as $r) {
			if (!is_array($r) || empty($r['id'])) continue;
			$holes = isset($r['holes']) && is_array($r['holes']) ? $r['holes'] : array();
			$ok = $wpdb->query($wpdb->prepare(
				"INSERT IGNORE INTO " . sas_t('rounds') . " (user_id, round_uid, course_seed, generator_version, course_name, holes, par, strokes, device_kind, played_at) VALUES (%d,%s,%s,%s,%s,%d,%d,%d,%s,%s)",
				$uid,
				substr(sanitize_text_field($r['id']), 0, 64),
				substr(sanitize_text_field(isset($r['course']['seed']) ? $r['course']['seed'] : ''), 0, 64),
				substr(sanitize_text_field(isset($r['course']['generatorVersion']) ? $r['course']['generatorVersion'] : ''), 0, 20),
				substr(sanitize_text_field(isset($r['course']['name']) ? $r['course']['name'] : ''), 0, 120),
				min(36, count($holes)),
				(int) sas_num(isset($r['course']['par']) ? $r['course']['par'] : 0, 0, 1000),
				(int) sas_num(isset($r['totalStrokes']) ? $r['totalStrokes'] : 0, 0, 2000),
				$dev->kind,
				gmdate('Y-m-d H:i:s', isset($r['finishedAt']) ? (int) ($r['finishedAt'] / 1000) : time())
			));
			if ($ok) $added++;
		}
	}
	delete_transient('sas_lb_index'); // leaderboards refresh on their next read after the cache window
	return array('ok' => true, 'roundsAdded' => $added, 'stats' => sas_stats_for($uid));
}

function sas_stats_for($uid) {
	global $wpdb;
	$s = $wpdb->get_row($wpdb->prepare("SELECT * FROM " . sas_t('stats') . " WHERE user_id = %d", $uid));
	$rounds = (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM " . sas_t('rounds') . " WHERE user_id = %d", $uid));
	if (!$s) return array('rating' => null, 'shots' => 0, 'hundreds' => 0, 'ballSpeed' => null, 'carry' => null, 'wins' => 0, 'rounds' => $rounds, 'handed' => '', 'bayVerified' => false);
	return array(
		'rating' => $s->rating === null ? null : (float) $s->rating,
		'provisional' => (bool) $s->provisional,
		'shots' => (int) $s->shots, 'hundreds' => (int) $s->hundreds,
		'ballSpeed' => $s->ball_speed === null ? null : (float) $s->ball_speed,
		'carry' => $s->carry === null ? null : (float) $s->carry,
		'wins' => (int) $s->wins, 'rounds' => $rounds, 'handed' => $s->handed,
		'bayVerified' => (bool) $s->bay_verified, 'updated' => $s->updated,
	);
}

/* ── Leaderboards (cached, never recomputed per visitor) ───────────────── */

function sas_leaderboard_kinds() {
	return array(
		'rating' => array('Highest Scorecard rating', 's.rating', 's.rating IS NOT NULL AND s.provisional = 0', 'All-time rating'),
		'rounds' => array('Most rounds played', 'r.n', 'r.n > 0', 'Rounds'),
		'shots' => array('Most shots hit', 's.shots', 's.shots > 0', 'Shots'),
		'wins' => array('Most tournament wins', 's.wins', 's.wins > 0', 'Wins'),
		'ball_speed' => array('Fastest ball speed', 's.ball_speed', 's.ball_speed IS NOT NULL', 'mph'),
		'carry' => array('Longest carry', 's.carry', 's.carry IS NOT NULL', 'Yards'),
		'hundreds' => array('Most perfect 100s', 's.hundreds', 's.hundreds > 0', '100s'),
	);
}

function sas_leaderboard($kind, $limit = 25) {
	global $wpdb;
	$kinds = sas_leaderboard_kinds();
	if (!isset($kinds[$kind])) return new WP_Error('sas_kind', 'Unknown leaderboard', array('status' => 404));
	$key = 'sas_lb_' . $kind . '_' . $limit;
	$cached = get_transient($key);
	if (is_array($cached)) return $cached;
	list(, $col, $where) = $kinds[$kind];
	$sql = "SELECT u.user_login AS login, um.meta_value AS public_name, $col AS value, s.bay_verified AS bay
		FROM {$wpdb->users} u
		LEFT JOIN {$wpdb->usermeta} um ON um.user_id = u.ID AND um.meta_key = 'sas_username'
		LEFT JOIN " . sas_t('stats') . " s ON s.user_id = u.ID
		LEFT JOIN (SELECT user_id, COUNT(*) AS n FROM " . sas_t('rounds') . " GROUP BY user_id) r ON r.user_id = u.ID
		WHERE $where ORDER BY value DESC, u.user_login ASC LIMIT %d";
	$rows = $wpdb->get_results($wpdb->prepare($sql, $limit));
	$out = array();
	foreach ((array) $rows as $i => $r) {
		$out[] = array('rank' => $i + 1, 'username' => ($r->public_name !== null && $r->public_name !== '') ? $r->public_name : $r->login, 'value' => (float) $r->value, 'bayVerified' => (bool) $r->bay);
	}
	set_transient($key, $out, SAS_LB_CACHE);
	return $out;
}

/** [sas_leaderboard kind="rating" limit="10"] — drop onto the Leaderboards page. */
add_shortcode('sas_leaderboard', function ($atts) {
	$a = shortcode_atts(array('kind' => 'rating', 'limit' => 10, 'title' => ''), $atts);
	$kinds = sas_leaderboard_kinds();
	if (!isset($kinds[$a['kind']])) return '';
	$rows = sas_leaderboard($a['kind'], max(1, min(100, (int) $a['limit'])));
	$unit = $kinds[$a['kind']][3];
	ob_start(); ?>
	<div class="sas-leaderboard">
		<?php if ($a['title'] !== '') : ?><h2><?php echo esc_html($a['title']); ?></h2><?php endif; ?>
		<table><thead><tr><th>Rank</th><th>Username</th><th><?php echo esc_html($unit); ?></th></tr></thead><tbody>
		<?php if (empty($rows)) : ?>
			<tr><td>—</td><td>No scores yet</td><td>—</td></tr>
		<?php else : foreach ($rows as $r) : ?>
			<tr><td><?php echo (int) $r['rank']; ?></td><td><?php echo esc_html($r['username']); ?><?php if ($r['bayVerified']) echo ' <span title="Bay-verified">✓</span>'; ?></td><td><?php echo esc_html(rtrim(rtrim(number_format($r['value'], 1), '0'), '.')); ?></td></tr>
		<?php endforeach; endif; ?>
		</tbody></table>
	</div>
	<?php return ob_get_clean();
});

/* ── The /app-connect/ page the app opens in its small locked window ───── */

function sas_rewrite() { add_rewrite_rule('^app-connect/?$', 'index.php?sas_connect=1', 'top'); }
add_action('init', 'sas_rewrite');
add_filter('query_vars', function ($v) { $v[] = 'sas_connect'; return $v; });

/* After logging in or signing up elsewhere on the site, send the golfer back to finish linking. */
add_action('template_redirect', function () {
	if (get_query_var('sas_connect')) return;
	if (!is_user_logged_in() || empty($_COOKIE['sas_connect_code'])) return;
	$row = sas_code_row($_COOKIE['sas_connect_code']);
	if ($row && sas_code_live($row) && $row->status === 'pending') {
		wp_safe_redirect(sas_connect_url($row->code));
		exit;
	}
}, 1);

add_action('template_redirect', function () {
	if (!get_query_var('sas_connect')) return;
	nocache_headers();
	header('X-Frame-Options: DENY');
	header('Referrer-Policy: no-referrer');

	$code = isset($_GET['code']) ? (string) $_GET['code'] : '';
	$row = sas_code_row($code);
	$done = !empty($_GET['done']);
	$msg = '';

	if ($done && $row && $row->status !== 'pending') {
		sas_connect_page('Linked', '<p class="ok">This PC is linked. You can close this window.</p>');
	}
	if (!$row || !sas_code_live($row) || $row->status !== 'pending') {
		sas_connect_page('Link expired', '<p>This link has expired or was already used. Close this window and press <b>Log in with sendaswing.com</b> again in the app.</p>');
	}

	if (!is_user_logged_in()) {
		setcookie('sas_connect_code', $row->code, time() + SAS_CODE_TTL, COOKIEPATH ?: '/', COOKIE_DOMAIN, is_ssl(), true);
		$form = wp_login_form(array('echo' => false, 'redirect' => sas_connect_url($row->code), 'remember' => true, 'label_username' => 'Username or email'));
		sas_connect_page('Log in', '<p>Log in to your Sendaswing account to link the app on this PC.</p>' . $form .
			'<p class="alt">New here? <a href="' . esc_url(home_url('/login/')) . '">Create your account</a> — you\'ll come straight back here.</p>' .
			'<p class="alt"><a href="' . esc_url(wp_lostpassword_url(sas_connect_url($row->code))) . '">Forgot your password?</a></p>');
	}

	$user = wp_get_current_user();
	$needs_terms = get_user_meta($user->ID, 'sas_terms_version', true) === '';

	if ($_SERVER['REQUEST_METHOD'] === 'POST') {
		if (!isset($_POST['sas_nonce']) || !wp_verify_nonce($_POST['sas_nonce'], 'sas_connect_' . $row->code)) {
			$msg = '<p class="err">That didn\'t work, please try again.</p>';
		} elseif ($needs_terms && empty($_POST['sas_terms'])) {
			$msg = '<p class="err">Please agree to the Terms &amp; Conditions.</p>';
		} else {
			global $wpdb;
			if ($needs_terms) {
				update_user_meta($user->ID, 'sas_terms_version', SAS_TERMS_VERSION);
				update_user_meta($user->ID, 'sas_terms_accepted_at', gmdate('c'));
			}
			$wpdb->update(sas_t('codes'), array('status' => 'approved', 'user_id' => $user->ID), array('code' => $row->code, 'status' => 'pending'));
			setcookie('sas_connect_code', '', time() - 3600, COOKIEPATH ?: '/', COOKIE_DOMAIN, is_ssl(), true);
			wp_safe_redirect(sas_connect_url($row->code, array('done' => '1')));
			exit;
		}
	}

	$body = $msg . '<p>Signed in as</p><p class="who"><b>' . esc_html(sas_public_name($user)) . '</b><br><span>' . esc_html($user->user_email) . '</span></p>';
	if ($row->device_name) $body .= '<p class="alt">PC: ' . esc_html($row->device_name) . '</p>';
	$body .= '<form method="post">' . wp_nonce_field('sas_connect_' . $row->code, 'sas_nonce', true, false);
	if ($needs_terms) {
		$body .= '<label class="terms"><input type="checkbox" name="sas_terms" value="1" required> I agree to the <a href="' . esc_url(home_url('/terms-and-conditions/')) . '" target="_blank" rel="noopener">Terms &amp; Conditions</a>, including that Sendaswing is for users 18 and older.</label>';
	}
	$body .= '<button type="submit">Link this PC</button></form>';
	$body .= '<p class="alt">Your username shows on leaderboards. Your videos stay on your PC.</p>';
	$body .= '<p class="alt">Not you? <a href="' . esc_url(wp_logout_url(sas_connect_url($row->code))) . '">Log out</a></p>';
	sas_connect_page('Link this PC', $body);
});

function sas_connect_page($title, $body) {
	status_header(200);
	header('Content-Type: text/html; charset=utf-8'); ?>
<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title><?php echo esc_html($title); ?> · Sendaswing</title>
<style>
body{margin:0;background:#1C2521;color:#F2EFE6;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center}
.box{width:100%;max-width:380px;padding:28px}
.brand{color:#C9A15A;letter-spacing:3px;text-transform:uppercase;font-size:12px;margin:0 0 6px}
h1{font-size:22px;margin:0 0 16px}
a{color:#C9A15A}.alt{font-size:13px;color:#b9bfb7}.err{color:#ff9b8a}.ok{color:#9be2a8;font-size:16px}
.who span{color:#b9bfb7;font-size:13px}
input[type=text],input[type=password],input[type=email]{width:100%;box-sizing:border-box;padding:10px;border-radius:6px;border:1px solid #3a4a42;background:#26332D;color:#F2EFE6;font-size:15px}
label{display:block;margin:10px 0 4px;font-size:13px;color:#cfd3cc}
.terms{display:flex;gap:8px;align-items:flex-start;margin:14px 0}
button,input[type=submit]{width:100%;margin-top:14px;padding:11px;border:0;border-radius:6px;background:#C9A15A;color:#1C2521;font-weight:600;font-size:15px;cursor:pointer}
.login-remember label{display:flex;gap:6px;align-items:center}
</style></head><body><div class="box"><p class="brand">Sendaswing</p><h1><?php echo esc_html($title); ?></h1><?php echo $body; // built from escaped parts above ?></div></body></html>
<?php exit;
}

/* ── Admin: mark a linked PC as a bay (bay-verified scores) ─────────────── */

add_action('admin_menu', function () {
	add_users_page('Sendaswing PCs', 'Sendaswing PCs', 'manage_options', 'sas-devices', 'sas_devices_admin');
});

function sas_devices_admin() {
	global $wpdb;
	if (!current_user_can('manage_options')) return;
	if (isset($_POST['sas_dev'], $_POST['sas_kind']) && check_admin_referer('sas_devices')) {
		$kind = $_POST['sas_kind'] === 'bay' ? 'bay' : ($_POST['sas_kind'] === 'revoke' ? 'revoke' : 'home');
		if ($kind === 'revoke') $wpdb->update(sas_t('devices'), array('revoked' => 1), array('id' => (int) $_POST['sas_dev']));
		else $wpdb->update(sas_t('devices'), array('kind' => $kind), array('id' => (int) $_POST['sas_dev']));
		echo '<div class="updated"><p>Saved.</p></div>';
	}
	$rows = $wpdb->get_results("SELECT d.*, u.user_login FROM " . sas_t('devices') . " d LEFT JOIN {$wpdb->users} u ON u.ID = d.user_id WHERE d.revoked = 0 ORDER BY d.last_seen DESC LIMIT 200");
	echo '<div class="wrap"><h1>Sendaswing PCs</h1><p>Every PC where someone linked the app. Mark Granite Links bay PCs as <b>Bay</b> so their scores show as bay-verified.</p><table class="widefat striped"><thead><tr><th>User</th><th>PC</th><th>Kind</th><th>Last seen (UTC)</th><th></th></tr></thead><tbody>';
	foreach ((array) $rows as $r) {
		echo '<tr><td>' . esc_html($r->user_login) . '</td><td>' . esc_html($r->name) . '</td><td>' . esc_html($r->kind) . '</td><td>' . esc_html($r->last_seen) . '</td><td><form method="post" style="display:flex;gap:6px">';
		wp_nonce_field('sas_devices');
		echo '<input type="hidden" name="sas_dev" value="' . (int) $r->id . '"><select name="sas_kind"><option value="home">Home</option><option value="bay"' . selected($r->kind, 'bay', false) . '>Bay</option><option value="revoke">Unlink</option></select><button class="button">Save</button></form></td></tr>';
	}
	echo '</tbody></table></div>';
}
