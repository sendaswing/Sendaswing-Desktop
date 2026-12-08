<?php
/**
 * Plugin Name: Sendaswing Connect
 * Description: Links Sendaswing Desktop to sendaswing.com accounts (one account for the site and the app), stores ratings, records, Sim rounds and tournament wins, serves leaderboards, and takes Send a Swing lesson orders from the app (Stripe Checkout). Videos never come here.
 * Version: 0.4.0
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
 *
 * 0.2.0 (Dec 3 2026, Brendan): no more names, accounts are a USERNAME + email. One sign-up form,
 * shared by the app's pop-up (/app-connect/) and the site ([sas_account] on /login/): Create your
 * account first (username, email, password, Terms), Log in right below. Signing up or logging in
 * inside the app's pop-up links the PC straight away (no extra click).
 *
 * 0.2.1 (Dec 3 2026, Brendan): simplest possible sign-up. No Terms checkbox and no age rule:
 * creating an account (or linking) is agreeing to the Terms, said in one line under the button.
 * Admins can set any golfer's leaderboard username on their user page (Users → Edit).
 *
 * 0.3.0 (Dec 3 2026, Brendan): the member page (/user/) is the golfer's Sendaswing hub. The app
 * sends a small summary after sessions (numbers only, a few KB: per-club averages, recent sessions,
 * rating trend; never videos or raw shots) and the page shows "Your game" above the Send a Swing
 * lesson form: rating, records, club data, sessions, leaderboard rank, tournaments.
 * 0.4.0 (Dec 4 2026, Brendan): Send a Swing lessons from the app's SaS tab (lessons.php): orders,
 * Stripe Checkout, signed upload tickets for the relay, the coach inbox. Settings → Sendaswing Lessons.
 * 0.3.1 (Brendan): the big header shows the master Scorecard rating; page order = Send a Swing
 * form, private folder, then the app details ("Your game").
 */

if (!defined('ABSPATH')) exit;

define('SAS_CONNECT_VERSION', '0.4.0');
define('SAS_CONNECT_DB', '2');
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
		club_data longtext NULL,
		sessions longtext NULL,
		trend longtext NULL,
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
			return array('account' => sas_account($user), 'device' => array('kind' => $dev->kind, 'name' => $dev->name), 'stats' => sas_stats_for($user->ID), 'hub' => home_url('/user/'));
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
	$rec = sas_clean_records(isset($b['records']) ? $b['records'] : null);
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
		'club_data' => wp_json_encode(sas_clean_club_data(isset($b['clubData']) ? $b['clubData'] : null)),
		'sessions' => wp_json_encode(sas_clean_sessions(isset($b['sessions']) ? $b['sessions'] : null)),
		'trend' => wp_json_encode(sas_clean_trend(isset($b['trend']) ? $b['trend'] : null)),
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

/* ── 0.3.0: club data, sessions, trend (numbers only; sizes capped) ──────── */

function sas_club_key_ok($k) { return is_string($k) && preg_match('/^[A-Za-z0-9]{1,8}$/', $k); }

function sas_clean_club_data($in) {
	$out = array();
	if (!is_array($in)) return $out;
	$lim = array(
		'rating' => array(0, 100), 'shots' => array(0, 1e7), 'grade' => array(0, 100),
		'carry' => array(0, 450), 'carrySd' => array(0, 200), 'bestCarry' => array(0, 450), 'total' => array(0, 500),
		'ballSpeed' => array(0, 250), 'clubSpeed' => array(0, 200), 'smash' => array(0, 2),
		'launch' => array(-20, 80), 'spin' => array(0, 15000), 'offline' => array(-200, 200), 'offlineSd' => array(0, 200),
	);
	foreach (array_slice($in, 0, 60, true) as $club => $v) {
		if (!sas_club_key_ok($club) || !is_array($v)) continue;
		$row = array();
		foreach ($lim as $f => $r) {
			if (!isset($v[$f])) continue;
			$n = sas_num($v[$f], $r[0], $r[1]);
			if ($n !== null) $row[$f] = round($n, $f === 'smash' ? 2 : 1);
		}
		if ($row) $out[$club] = $row;
	}
	return $out;
}

/** Only the record fields the site knows, so a golfer's row stays small */
function sas_clean_records($in) {
	$out = array();
	if (!is_array($in)) return $out;
	$pick = array('fastestBallSpeed' => array('mph', 250), 'longestCarry' => array('yards', 450), 'highestGrade' => array('grade', 100));
	foreach ($pick as $k => $f) {
		if (!isset($in[$k]) || !is_array($in[$k])) continue;
		$v = sas_num(isset($in[$k][$f[0]]) ? $in[$k][$f[0]] : null, 0, $f[1]);
		if ($v === null) continue;
		$out[$k] = array($f[0] => $v);
		if (isset($in[$k]['club']) && sas_club_key_ok($in[$k]['club'])) $out[$k]['club'] = $in[$k]['club'];
		if (isset($in[$k]['date']) && preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $in[$k]['date'])) $out[$k]['date'] = $in[$k]['date'];
	}
	$out['hundreds'] = (int) sas_num(isset($in['hundreds']) ? $in['hundreds'] : 0, 0, 1e7);
	return $out;
}

function sas_clean_sessions($in) {
	$out = array();
	if (!is_array($in)) return $out;
	foreach (array_slice($in, 0, 120) as $v) {
		if (!is_array($v) || empty($v['date']) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $v['date'])) continue;
		$clubs = isset($v['clubs']) && is_array($v['clubs']) ? array_values(array_filter(array_slice($v['clubs'], 0, 20), 'sas_club_key_ok')) : array();
		$out[] = array(
			'date' => (string) $v['date'],
			'shots' => (int) sas_num(isset($v['shots']) ? $v['shots'] : 0, 0, 5000),
			'grade' => sas_num(isset($v['grade']) ? $v['grade'] : null, 0, 100),
			'rating' => sas_num(isset($v['rating']) ? $v['rating'] : null, 0, 100),
			'clubs' => $clubs,
		);
	}
	return $out;
}

function sas_clean_trend($in) {
	$out = array();
	if (!is_array($in)) return $out;
	foreach (array_slice($in, -200) as $v) {
		if (!is_array($v) || empty($v['date']) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $v['date'])) continue;
		$r = sas_num(isset($v['rating']) ? $v['rating'] : null, 0, 100);
		if ($r !== null) $out[] = array('date' => (string) $v['date'], 'rating' => round($r, 1));
	}
	return $out;
}

/** Everything the hub shows for one golfer (decoded), or null when the app has never sent anything. */
function sas_hub_data($uid) {
	global $wpdb;
	$s = $wpdb->get_row($wpdb->prepare("SELECT * FROM " . sas_t('stats') . " WHERE user_id = %d", $uid));
	if (!$s) return null;
	$dec = function ($j) { $v = json_decode((string) $j, true); return is_array($v) ? $v : array(); };
	$rank = null; $of = 0;
	if ($s->rating !== null && !(int) $s->provisional) {
		$of = (int) $wpdb->get_var("SELECT COUNT(*) FROM " . sas_t('stats') . " WHERE rating IS NOT NULL AND provisional = 0");
		$rank = 1 + (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM " . sas_t('stats') . " WHERE rating IS NOT NULL AND provisional = 0 AND rating > %f", (float) $s->rating));
	}
	return array(
		'rating' => $s->rating === null ? null : (float) $s->rating,
		'provisional' => (bool) $s->provisional,
		'shots' => (int) $s->shots, 'hundreds' => (int) $s->hundreds,
		'ballSpeed' => $s->ball_speed === null ? null : (float) $s->ball_speed,
		'carry' => $s->carry === null ? null : (float) $s->carry,
		'handed' => $s->handed, 'bayVerified' => (bool) $s->bay_verified, 'updated' => $s->updated,
		'clubs' => $dec($s->club_data), 'sessions' => $dec($s->sessions), 'trend' => $dec($s->trend),
		'records' => $dec($s->records), 'rank' => $rank, 'of' => $of,
	);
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


/* ── The member hub (/user/): "Your game" above the Send a Swing lesson form ── */

/** Same tiers as the app's rating badge */
function sas_tier($r) {
	if ($r === null) return 'No score yet';
	if ($r >= 90) return 'Tour';
	if ($r >= 80) return 'Scratch';
	if ($r >= 70) return 'Single digit';
	if ($r >= 60) return 'Club';
	return 'Developing';
}

function sas_fmt($v, $dp = 0) { return $v === null || $v === '' ? '—' : number_format((float) $v, $dp); }

function sas_club_label($k) {
	if (preg_match('/^(\d+)deg$/', $k, $m)) return $m[1] . '°';
	return $k;
}

/** Club order: woods, hybrids, irons, wedges by loft, putter last */
function sas_club_sort($a, $b) {
	$rank = function ($k) {
		if ($k === 'DR') return 0;
		if (preg_match('/^(\d)W$/', $k, $m)) return 10 + (int) $m[1];
		if (preg_match('/^(\d)H$/', $k, $m)) return 20 + (int) $m[1];
		if (preg_match('/^(\d)i$/', $k, $m)) return 30 + (int) $m[1];
		$w = array('PW' => 46, 'GW' => 50, 'AW' => 50, 'UW' => 50, 'SW' => 56, 'LW' => 60, 'XW' => 64);
		if (isset($w[$k])) return 40 + $w[$k] / 100;
		if (preg_match('/^(\d+)deg$/', $k, $m)) return 40 + (int) $m[1] / 100;
		return 90;
	};
	return $rank($a) <=> $rank($b);
}

function sas_sparkline($trend, $w = 260, $h = 56) {
	if (count($trend) < 2) return '';
	$vals = array_map(function ($t) { return (float) $t['rating']; }, $trend);
	$min = min($vals) - 2; $max = max($vals) + 2; $span = max(1, $max - $min);
	$pts = array(); $n = count($vals);
	foreach ($vals as $i => $v) $pts[] = round($i * ($w - 8) / ($n - 1) + 4, 1) . ',' . round($h - 4 - ($v - $min) * ($h - 8) / $span, 1);
	$last = explode(',', end($pts));
	return '<svg class="sas-spark" viewBox="0 0 ' . $w . ' ' . $h . '" width="100%" height="' . $h . '" preserveAspectRatio="none" aria-hidden="true">'
		. '<polyline fill="none" stroke="#C9A15A" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="' . esc_attr(implode(' ', $pts)) . '"/>'
		. '<circle cx="' . $last[0] . '" cy="' . $last[1] . '" r="3.6" fill="#E2C68B"/></svg>';
}

function sas_medallion($r, $provisional) {
	$v = $r === null ? 0 : max(0, min(100, (float) $r));
	$c = 2 * M_PI * 52;
	$off = $c * (1 - $v / 100);
	return '<div class="sas-medal"><svg viewBox="0 0 120 120" width="132" height="132" aria-hidden="true">'
		. '<circle cx="60" cy="60" r="52" fill="none" stroke="#2E3B34" stroke-width="9"/>'
		. '<circle cx="60" cy="60" r="52" fill="none" stroke="#C9A15A" stroke-width="9" stroke-linecap="round" stroke-dasharray="' . round($c, 1) . '" stroke-dashoffset="' . round($off, 1) . '" transform="rotate(-90 60 60)"/>'
		. '</svg><div class="sas-medal-num">' . ($r === null ? '—' : esc_html(number_format($v, 0))) . '</div>'
		. ($provisional && $r !== null ? '<div class="sas-medal-tag">Provisional</div>' : '') . '</div>';
}

function sas_hub_css() {
	return '<style>
.sas-hub{background:#1C2521;color:#F2EFE6;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;padding:56px 20px 64px;border-bottom:1px solid #36443D}
.sas-hub *{box-sizing:border-box}
.sas-hub .in{max-width:1180px;margin:0 auto}
.sas-hub .nav{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 30px}
.sas-hub .nav a{padding:8px 16px;border-radius:999px;border:1px solid #36443D;color:#F2EFE6;text-decoration:none;font-size:13px;font-weight:600;letter-spacing:.02em;transition:all .15s}
.sas-hub .nav a:hover,.sas-hub .nav a.on{background:#C9A15A;border-color:#C9A15A;color:#1C2521}
.sas-hub .kick{color:#C9A15A;font-size:12px;font-weight:600;letter-spacing:2.6px;text-transform:uppercase;margin:0 0 10px}
.sas-hub h2{font:700 32px/1.15 inherit;letter-spacing:-.5px;color:#F2EFE6;margin:0 0 24px}
.sas-hub h3{font:700 18px/1.2 inherit;color:#F2EFE6;margin:0}
.sas-hub .card{background:#232E29;border:1px solid #36443D;border-radius:14px;padding:24px}
.sas-hub .card.gold{background:#26332D;border:2px solid #C9A15A}
.sas-hub .top{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:18px;margin-bottom:18px}
.sas-hub .rate{display:flex;gap:26px;align-items:center}
.sas-hub .sas-medal{position:relative;width:132px;height:132px;flex:none}
.sas-hub .sas-medal-num{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:700 44px/1 Georgia,"Times New Roman",serif;color:#E2C68B}
.sas-hub .sas-medal-tag{position:absolute;left:50%;bottom:-6px;transform:translateX(-50%);background:#1C2521;border:1px solid #C9A15A;color:#C9A15A;font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;padding:2px 8px;border-radius:999px;white-space:nowrap}
.sas-hub .tier{font:700 26px/1.1 Georgia,"Times New Roman",serif;color:#F2EFE6;margin:2px 0 4px}
.sas-hub .muted{color:#A9B3AC;font-size:14px}
.sas-hub .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.sas-hub .chip{font-size:12px;padding:3px 10px;border-radius:999px;background:#1C2521;border:1px solid #36443D;color:#CFD3CC}
.sas-hub .chip.g{border-color:#C9A15A;color:#E2C68B}
.sas-hub .sas-spark{display:block;margin-top:14px}
.sas-hub .tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:18px}
.sas-hub .tile{background:#1C2521;border:1px solid #36443D;border-radius:12px;padding:16px}
.sas-hub .tile b{display:block;font:700 28px/1.1 Georgia,"Times New Roman",serif;color:#F2EFE6}
.sas-hub .tile span{display:block;font-size:11px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:#C9A15A;margin-bottom:6px}
.sas-hub .tile i{display:block;font-style:normal;font-size:12px;color:#A9B3AC;margin-top:4px}
.sas-hub .tbl{width:100%;border-collapse:collapse;font-size:14px}
.sas-hub .tbl th{text-align:right;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#C9A15A;padding:0 10px 10px;border-bottom:1px solid #36443D;white-space:nowrap}
.sas-hub .tbl td{text-align:right;padding:10px;border-bottom:1px solid rgba(54,68,61,.6);color:#E6E3DA;white-space:nowrap}
.sas-hub .tbl th:first-child,.sas-hub .tbl td:first-child{text-align:left}
.sas-hub .tbl tr:last-child td{border-bottom:0}
.sas-hub .badge{display:inline-flex;align-items:center;justify-content:center;min-width:38px;height:38px;padding:0 6px;border-radius:999px;border:2px solid #C9A15A;color:#E2C68B;font:700 13px/1 inherit}
.sas-hub .bar{position:relative;display:inline-block;width:110px;height:8px;border-radius:99px;background:#1C2521;vertical-align:middle;margin-left:8px;overflow:hidden}
.sas-hub .bar em{position:absolute;inset:0 auto 0 0;background:#C9A15A;border-radius:99px}
.sas-hub .wrap{overflow-x:auto}
.sas-hub .two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px;margin-top:18px}
.sas-hub .sess{display:flex;flex-direction:column;gap:10px}
.sas-hub .srow{display:grid;grid-template-columns:110px 70px 1fr 48px;gap:12px;align-items:center;font-size:14px}
.sas-hub .srow .d{color:#F2EFE6}
.sas-hub .srow .n{color:#A9B3AC}
.sas-hub .srow .g{text-align:right;font-weight:700;color:#E2C68B}
.sas-hub .sbar{height:8px;border-radius:99px;background:#1C2521;overflow:hidden}
.sas-hub .sbar em{display:block;height:100%;background:linear-gradient(90deg,#8E7440,#C9A15A)}
.sas-hub .lb{display:flex;flex-direction:column;gap:6px;margin-top:12px}
.sas-hub .lb div{display:flex;gap:10px;font-size:14px;padding:6px 10px;border-radius:8px;background:#1C2521}
.sas-hub .lb div.me{border:1px solid #C9A15A}
.sas-hub .lb b{width:28px;color:#C9A15A}
.sas-hub .lb span{flex:1}
.sas-hub .btn{display:inline-block;margin-top:16px;padding:12px 18px;border-radius:8px;background:#C9A15A;color:#1C2521!important;font-weight:700;font-size:14px;text-decoration:none}
.sas-hub .btn.o{background:transparent;border:1px solid #36443D;color:#F2EFE6!important}
.sas-hub .btn:hover{filter:brightness(1.08)}
.sas-hub .soon{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#1C2521;background:#C9A15A;border-radius:999px;padding:2px 9px;margin-left:8px;vertical-align:middle}
.sas-hub .steps{margin:14px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px;color:#CFD3CC}
.sas-hub .steps li:before{content:"›";color:#C9A15A;font-weight:700;margin-right:8px}
@media(max-width:900px){.sas-hub .tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.sas-hub .top,.sas-hub .two{grid-template-columns:1fr}.sas-hub .rate{flex-direction:column;align-items:flex-start}}
</style>';
}

/** The master Scorecard rating for the member page's big header (replaces "Member Home") */
function sas_hub_header($user) {
	$d = sas_hub_data($user->ID);
	$r = $d ? $d['rating'] : null;
	$name = sas_public_name($user);
	$h = '<style>
.sas-head{display:flex;align-items:center;gap:30px;margin:0 0 8px}
.sas-head .sas-medal{position:relative;width:150px;height:150px;flex:none}
.sas-head .sas-medal svg{width:150px;height:150px}
.sas-head .sas-medal-num{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:700 52px/1 Georgia,"Times New Roman",serif;color:#E2C68B}
.sas-head .sas-medal-tag{position:absolute;left:50%;bottom:-6px;transform:translateX(-50%);background:#1C2521;border:1px solid #C9A15A;color:#C9A15A;font:700 10px/1.6 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;padding:1px 8px;border-radius:999px;white-space:nowrap}
.sas-head .k{color:#C9A15A;font:600 12px/1 system-ui,sans-serif;letter-spacing:2.6px;text-transform:uppercase;margin:0 0 10px}
.sas-head .t{font:700 42px/1.05 Georgia,"Times New Roman",serif;color:#F2EFE6;letter-spacing:-.5px;margin:0}
.sas-head .s{color:#A9B3AC;font:500 15px/1.5 system-ui,sans-serif;margin:8px 0 0}
.sas-head .sas-spark{display:block;margin-top:12px;max-width:300px}
.sas-pills{display:flex;flex-wrap:wrap;gap:8px;margin:22px 0 4px}
.sas-pills a{text-decoration:none!important;padding:8px 16px;border-radius:999px;border:1px solid #36443D;background:rgba(28,37,33,.6);color:#F2EFE6!important;text-decoration:none;font:600 13px/1.2 system-ui,sans-serif;transition:all .15s}
.sas-pills a:hover{background:#C9A15A;border-color:#C9A15A;color:#1C2521!important}
@media(max-width:700px){.sas-head{gap:18px}.sas-head .sas-medal,.sas-head .sas-medal svg{width:110px;height:110px}.sas-head .sas-medal-num{font-size:38px}.sas-head .t{font-size:30px}}
</style><div class="sas-head">' . sas_medallion($r, $d ? $d['provisional'] : false) . '<div style="min-width:0">'
		. '<p class="k">Scorecard rating</p>'
		. '<h1 class="t">' . ($r === null ? 'No score yet' : esc_html(sas_tier($r))) . '</h1>'
		. '<p class="s">' . esc_html($name) . ($d && $d['rank'] ? ' · #' . (int) $d['rank'] . ' of ' . (int) $d['of'] . ' on the leaderboard' : '') . ($r === null ? ' · hit with the Sendaswing app to get your rating' : ' · ' . sas_fmt($d['shots']) . ' shots graded') . '</p>'
		. ($d ? sas_sparkline($d['trend'], 300, 44) : '') . '</div></div>'
		. '<nav class="sas-pills"><a href="#sas-lessons">Online lessons</a><a href="#sas-folder">Private folder</a><a href="#sas-game">Your game</a><a href="#sas-tournaments">Tournaments</a></nav>';
	return $h;
}

function sas_hub_html($user) {
	$d = sas_hub_data($user->ID);
	$name = sas_public_name($user);
	$h = sas_hub_css() . '<section class="sas-hub" id="sas-game"><div class="in">';
	$h .= '<p class="kick">From the Sendaswing app</p><h2>Your game</h2>';

	if (!$d) {
		$h .= '<div class="card gold"><h3>See your numbers here</h3><p class="muted" style="margin-top:8px">Hit with the free Sendaswing app and your rating, club data and sessions show up on this page.</p>'
			. '<ul class="steps"><li>Install Sendaswing on your simulator PC</li><li>Sign up or log in with <b>' . esc_html($name) . '</b></li><li>Hit balls: your numbers come here after each session</li></ul>'
			. '<a class="btn" href="https://github.com/sendaswing/Sendaswing-Desktop/releases" target="_blank" rel="noopener">Get the app</a></div>';
	} else {
		$r = $d['rating'];
		$sessions = $d['sessions'];
		$last = $sessions ? $sessions[0]['date'] : null;
		// Top: records (the rating itself is in the page header)
		$h .= '<div class="chips" style="margin:-10px 0 18px">' . ($d['handed'] ? '<span class="chip">' . esc_html($d['handed']) . '-handed</span>' : '') . ($d['bayVerified'] ? '<span class="chip g">✓ Bay-verified</span>' : '') . ($last ? '<span class="chip">Last session ' . esc_html(mysql2date('M j', $last)) . '</span>' : '') . '</div>';
		$best = isset($d['records']['highestGrade']['grade']) ? $d['records']['highestGrade']['grade'] : null;
		$ballClub = isset($d['records']['fastestBallSpeed']['club']) ? $d['records']['fastestBallSpeed']['club'] : '';
		$carryClub = isset($d['records']['longestCarry']['club']) ? $d['records']['longestCarry']['club'] : '';
		$h .= '<div class="tiles">'
			. '<div class="tile"><span>Sessions</span><b>' . sas_fmt(count($sessions)) . '</b><i>' . sas_fmt($d['shots']) . ' shots graded</i></div>'
			. '<div class="tile"><span>Perfect 100s</span><b>' . sas_fmt($d['hundreds']) . '</b><i>Best grade ' . sas_fmt($best) . '</i></div>'
			. '<div class="tile"><span>Fastest ball</span><b>' . sas_fmt($d['ballSpeed'], 1) . '</b><i>mph' . ($ballClub ? ' · ' . esc_html(sas_club_label($ballClub)) : '') . '</i></div>'
			. '<div class="tile"><span>Longest carry</span><b>' . sas_fmt($d['carry'], 0) . '</b><i>yards' . ($carryClub ? ' · ' . esc_html(sas_club_label($carryClub)) : '') . '</i></div>'
			. '</div>';

		// Club data
		$clubs = $d['clubs'];
		if ($clubs) {
			uksort($clubs, 'sas_club_sort');
			$maxCarry = 1;
			foreach ($clubs as $c) if (!empty($c['carry'])) $maxCarry = max($maxCarry, (float) $c['carry']);
			$h .= '<div class="card"><h3 style="margin-bottom:16px">Club data</h3><div class="wrap"><table class="tbl"><thead><tr><th>Club</th><th>Rating</th><th>Shots</th><th>Carry</th><th>Ball speed</th><th>Smash</th><th>Launch</th><th>Spin</th><th>Miss L/R</th></tr></thead><tbody>';
			foreach ($clubs as $k => $c) {
				$carry = isset($c['carry']) ? (float) $c['carry'] : null;
				$off = isset($c['offline']) ? (float) $c['offline'] : null;
				$miss = $off === null ? '—' : (abs($off) < 1 ? 'Online' : number_format(abs($off), 0) . ' ' . ($off > 0 ? 'R' : 'L'));
				$h .= '<tr><td><span class="badge">' . esc_html(sas_club_label($k)) . '</span></td>'
					. '<td>' . sas_fmt(isset($c['rating']) ? $c['rating'] : null) . '</td>'
					. '<td>' . sas_fmt(isset($c['shots']) ? $c['shots'] : null) . '</td>'
					. '<td>' . sas_fmt($carry) . ($carry !== null ? '<span class="bar"><em style="width:' . round(100 * $carry / $maxCarry) . '%"></em></span>' : '') . '</td>'
					. '<td>' . sas_fmt(isset($c['ballSpeed']) ? $c['ballSpeed'] : null, 1) . '</td>'
					. '<td>' . sas_fmt(isset($c['smash']) ? $c['smash'] : null, 2) . '</td>'
					. '<td>' . (isset($c['launch']) ? sas_fmt($c['launch'], 1) . '°' : '—') . '</td>'
					. '<td>' . sas_fmt(isset($c['spin']) ? $c['spin'] : null) . '</td>'
					. '<td>' . esc_html($miss) . '</td></tr>';
			}
			$h .= '</tbody></table></div><p class="muted" style="margin:12px 0 0;font-size:12px">Averages from every graded shot in the app. Ratings out of 100.</p></div>';
		}

		// Sessions + leaderboard
		$h .= '<div class="two"><div class="card"><h3 style="margin-bottom:16px">Recent sessions</h3>';
		if ($sessions) {
			$h .= '<div class="sess">';
			foreach (array_slice($sessions, 0, 8) as $se) {
				$g = $se['grade'];
				$h .= '<div class="srow"><span class="d">' . esc_html(mysql2date('D, M j', $se['date'])) . '</span><span class="n">' . (int) $se['shots'] . ' shots</span>'
					. '<span class="sbar"><em style="width:' . ($g === null ? 0 : round($g)) . '%"></em></span><span class="g">' . sas_fmt($g) . '</span></div>';
			}
			$h .= '</div>';
		} else {
			$h .= '<p class="muted">No sessions yet.</p>';
		}
		$h .= '</div><div class="card"><h3>Leaderboard</h3><p class="muted" style="margin:6px 0 0">Top all-time ratings</p><div class="lb">';
		$top = sas_leaderboard('rating', 5);
		if (is_array($top) && $top) {
			foreach ($top as $t) $h .= '<div' . ($t['username'] === $name ? ' class="me"' : '') . '><b>#' . (int) $t['rank'] . '</b><span>' . esc_html($t['username']) . '</span><strong>' . esc_html(number_format($t['value'], 0)) . '</strong></div>';
		} else {
			$h .= '<div><span>Ratings show here once golfers have 20 graded shots.</span></div>';
		}
		$h .= '</div></div></div>';
	}

	// Tournaments + lessons
	$h .= '<div class="card" id="sas-tournaments" style="margin-top:18px"><h3>Tournaments<span class="soon">Coming soon</span></h3><p class="muted" style="margin-top:8px">Sign up for Sendaswing tournaments right here: play the same course in the app’s simulator and see where you finish.</p></div>';
	$h .= '</div></section>';
	return $h;
}

/**
 * Private folder (Integrate Google Drive browser) in the page's colours: it came white with the
 * site's light text on top, so file names only showed when highlighted (Brendan, Dec 3).
 */
add_action('wp_head', function () {
	if (!is_page('user')) return;
	$w = '.elementor-element-f57299b .igd';
	echo '<style id="sas-folder-css">'
		. "$w,$w .igd-file-browser,$w .igd-file-browser-header,$w .igd-file-browser-body,$w .igd-body,$w .igd-toolbar,$w .file-list,$w .igd-breadcrumb{background:#1C2521!important;color:#F2EFE6!important;border-color:#36443D!important}"
		. "$w .igd-file-browser{border:1px solid #36443D!important;border-radius:12px!important;overflow:hidden}"
		. "$w .igd-file-browser-header,$w .igd-toolbar{background:#232E29!important;border-bottom:1px solid #36443D!important}"
		. "$w h2,$w .igd-folder-title,$w .file-item-name,$w .action-item-label,$w .igd-breadcrumb *{color:#F2EFE6!important}"
		. "$w .file-item-size,$w .igd-toolbar-count,$w .col-name,$w .col-size,$w .col-modified,$w .file-item-date,$w .list-view-header *{color:#A9B3AC!important}"
		. "$w svg{color:#C9A15A!important}"
		. "$w .igd-view-switch,$w .file-icon-wrap,$w .igd-search-bar,$w input{background:#2E3B34!important;color:#F2EFE6!important;border-color:#36443D!important}"
		. "$w .file-item,$w .list-view-header{border-color:#36443D!important;background:transparent!important}"
		. "$w .file-item:hover{background:#26332D!important}"
		. "$w .file-item.active,$w .file-item.selected,$w .file-item.is-active{background:#3D5A4C!important}"
		. "$w .igd-empty,$w .igd-empty *,$w .no-files,$w .no-files *{color:#A9B3AC!important}"
		. "$w button,$w .igd-btn{color:#F2EFE6!important}$w .body-action-item{background:#2E3B34!important;border-color:#36443D!important}$w .body-action-item:hover{border-color:#C9A15A!important}"
		. '</style>';
}, 99);

/** [sas_hub] — the hub for the logged-in golfer (anywhere) */
add_shortcode('sas_hub', function () {
	if (!is_user_logged_in()) return '';
	return sas_hub_html(wp_get_current_user());
});

/**
 * The member page (slug "user", built in Elementor): slot the hub in between the header and the
 * Send a Swing form, add anchors for the hub's buttons, and greet the golfer by username.
 * Matching Elementor's section ids keeps the page fully editable in Elementor; if a section was
 * removed, the hub goes at the top instead.
 */
add_filter('the_content', function ($html) {
	if (is_admin() || !is_page('user') || !in_the_loop() || !is_main_query() || !is_user_logged_in()) return $html;
	if (strpos($html, 'id="sas-game"') !== false) return $html;
	$user = wp_get_current_user();
	$hub = sas_hub_html($user);
	// The big header: the master Scorecard rating in place of the "Member Home" heading
	$html = preg_replace('#<h1[^>]*>\s*Member Home\s*</h1>#', sas_hub_header($user), $html, 1);
	$anchor = function ($html, $dataId, $id, $before = '') {
		$p = strpos($html, 'data-id="' . $dataId . '"');
		if ($p === false) return array($html, false);
		$start = strrpos(substr($html, 0, $p), '<');
		return array(substr($html, 0, $start) . $before . '<div id="' . $id . '" style="position:relative;top:-80px"></div>' . substr($html, $start), true);
	};
	// Order: Send a Swing form, private folder, then the app details (before "More for members")
	list($html) = $anchor($html, 'd7ff6d3', 'sas-lessons');
	list($html) = $anchor($html, 'f57299b', 'sas-folder');
	list($html, $ok) = $anchor($html, '99c5ab2', 'sas-more', $hub);
	if (!$ok) $html .= $hub;
	return $html;
}, 999);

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
		$err = sas_account_post(sas_connect_url($row->code), $row);
		sas_connect_page('Welcome to Sendaswing', sas_account_forms(sas_connect_url($row->code), $err));
	}

	$user = wp_get_current_user();
	$needs_terms = get_user_meta($user->ID, 'sas_terms_version', true) === '';

	if ($_SERVER['REQUEST_METHOD'] === 'POST') {
		if (!isset($_POST['sas_nonce']) || !wp_verify_nonce($_POST['sas_nonce'], 'sas_connect_' . $row->code)) {
			$msg = '<p class="err">That didn\'t work, please try again.</p>';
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
	$body .= '<button type="submit">Link this PC</button></form>';
	if ($needs_terms) $body .= '<p class="alt">By linking you agree to the <a href="' . esc_url(home_url('/terms-and-conditions/')) . '" target="_blank" rel="noopener">Terms &amp; Conditions</a>.</p>';
	$body .= '<p class="alt">Your username shows on leaderboards. Your videos stay on your PC.</p>';
	$body .= '<p class="alt">Not you? <a href="' . esc_url(wp_logout_url(sas_connect_url($row->code))) . '">Log out</a></p>';
	sas_connect_page('Link this PC', $body);
});

/* ── One sign-up / log-in form for the app pop-up and the site (0.2.0) ──── */

define('SAS_USERNAME_RE', '/^[A-Za-z0-9._]{3,20}$/');

/** Why this username can't be used, or '' when it's fine. */
function sas_username_problem($u) {
	if (!preg_match(SAS_USERNAME_RE, $u)) return 'Usernames are 3–20 letters, numbers, dots or underscores (no spaces).';
	if (in_array(strtolower($u), array('guest', 'admin', 'administrator', 'sendaswing', 'support'), true)) return 'That username is reserved. Pick another.';
	if (username_exists($u)) return 'That username is taken. Pick another.';
	global $wpdb;
	if ($wpdb->get_var($wpdb->prepare("SELECT user_id FROM {$wpdb->usermeta} WHERE meta_key = 'sas_username' AND meta_value = %s LIMIT 1", $u))) return 'That username is taken. Pick another.';
	return '';
}

/**
 * Handle a POST from sas_account_forms(). Returns an error message to show, or '' when there was
 * nothing to do. On success it logs the golfer in and redirects (and exits): with a connect code
 * the code is approved first, so the app links straight away.
 */
function sas_account_post($back, $code_row = null) {
	if ($_SERVER['REQUEST_METHOD'] !== 'POST' || empty($_POST['sas_action'])) return '';
	$action = $_POST['sas_action'] === 'register' ? 'register' : 'login';
	if (!isset($_POST['sas_acct_nonce']) || !wp_verify_nonce($_POST['sas_acct_nonce'], 'sas_account')) return 'That didn’t work (the page was open too long). Please try again.';
	if (!empty($_POST['sas_website'])) return 'Please try again.'; // honeypot

	if ($action === 'register') {
		if (sas_rate_limited('register', 5, 300)) return 'Too many sign-ups from here. Wait a few minutes and try again.';
		$u = trim(wp_unslash((string) ($_POST['sas_username'] ?? '')));
		$e = trim(wp_unslash((string) ($_POST['sas_email'] ?? '')));
		$pw = (string) wp_unslash($_POST['sas_password'] ?? '');
		if (($p = sas_username_problem($u)) !== '') return $p;
		if (!is_email($e)) return 'Enter a real email address.';
		if (email_exists($e)) return 'That email already has an account. Log in below instead.';
		if (strlen($pw) < 8) return 'Use a password of at least 8 characters.';
		$id = wp_insert_user(array(
			'user_login' => $u, 'user_email' => $e, 'user_pass' => $pw,
			'display_name' => $u, 'nickname' => $u, 'first_name' => '', 'last_name' => '', 'role' => get_option('default_role', 'subscriber'),
		));
		if (is_wp_error($id)) return $id->get_error_message();
		update_user_meta($id, 'sas_username', $u);
		update_user_meta($id, 'sas_terms_version', SAS_TERMS_VERSION);
		update_user_meta($id, 'sas_terms_accepted_at', gmdate('c'));
		update_user_meta($id, 'account_status', 'approved'); // Ultimate Member lets them log in
		if (function_exists('wp_new_user_notification')) wp_new_user_notification($id, null, 'admin');
		wp_set_current_user($id);
		wp_set_auth_cookie($id, true, is_ssl());
		$user = get_userdata($id);
	} else {
		if (sas_rate_limited('login', 10, 300)) return 'Too many tries. Wait a few minutes and try again.';
		$login = trim(wp_unslash((string) ($_POST['sas_login'] ?? '')));
		if (is_email($login)) { $by = get_user_by('email', $login); if ($by) $login = $by->user_login; }
		$user = wp_signon(array('user_login' => $login, 'user_password' => (string) wp_unslash($_POST['sas_password'] ?? ''), 'remember' => true), is_ssl());
		if (is_wp_error($user)) return 'That username/email and password don’t match.';
		wp_set_current_user($user->ID);
	}

	if ($code_row && sas_code_live($code_row) && $code_row->status === 'pending') {
		global $wpdb;
		if (get_user_meta($user->ID, 'sas_terms_version', true) === '') {
			// Older site accounts: logging in from the app counts as agreeing (the form says so)
			update_user_meta($user->ID, 'sas_terms_version', SAS_TERMS_VERSION);
			update_user_meta($user->ID, 'sas_terms_accepted_at', gmdate('c'));
		}
		$wpdb->update(sas_t('codes'), array('status' => 'approved', 'user_id' => $user->ID), array('code' => $code_row->code, 'status' => 'pending'));
		setcookie('sas_connect_code', '', time() - 3600, COOKIEPATH ?: '/', COOKIE_DOMAIN, is_ssl(), true);
		wp_safe_redirect(sas_connect_url($code_row->code, array('done' => '1')));
		exit;
	}
	wp_safe_redirect($back);
	exit;
}

/** Create your account (first) + Log in (right below). Plain HTML, styled by sas_account_css(). */
function sas_account_forms($action_url, $err = '', $in_app = true) {
	$v = function ($k) { return isset($_POST[$k]) ? esc_attr(wp_unslash((string) $_POST[$k])) : ''; };
	$was = isset($_POST['sas_action']) ? (string) $_POST['sas_action'] : '';
	$nonce = wp_nonce_field('sas_account', 'sas_acct_nonce', true, false);
	$hp = '<input type="text" name="sas_website" value="" tabindex="-1" autocomplete="off" class="sas-hp" aria-hidden="true">';
	$terms = esc_url(home_url('/terms-and-conditions/'));
	$h = '<div class="sas-acct">';
	$h .= '<section class="sas-card sas-reg"><h2>Create your account</h2>';
	if ($err !== '' && $was !== 'login') $h .= '<p class="sas-err">' . esc_html($err) . '</p>';
	$h .= '<form method="post" action="' . esc_url($action_url) . '" novalidate>' . $nonce . $hp . '<input type="hidden" name="sas_action" value="register">';
	$h .= '<label for="sas_u">Username</label><input id="sas_u" type="text" name="sas_username" value="' . ($was === 'register' ? $v('sas_username') : '') . '" autocomplete="username" maxlength="20" required pattern="[A-Za-z0-9._]{3,20}">';
	$h .= '<p class="sas-hint">Shown on leaderboards.</p>';
	$h .= '<label for="sas_e">Email</label><input id="sas_e" type="email" name="sas_email" value="' . ($was === 'register' ? $v('sas_email') : '') . '" autocomplete="email" required>';
	$h .= '<label for="sas_p">Password</label><input id="sas_p" type="password" name="sas_password" autocomplete="new-password" minlength="8" required>';
	$h .= '<button type="submit">Create account' . ($in_app ? ' &amp; link this PC' : '') . '</button>';
	$h .= '<p class="sas-small sas-agree">By creating an account you agree to the <a href="' . $terms . '" target="_blank" rel="noopener">Terms &amp; Conditions</a>.</p></form></section>';
	$h .= '<div class="sas-or"><span>Already have an account?</span></div>';
	$h .= '<section class="sas-card sas-login"><h2>Log in</h2>';
	if ($err !== '' && $was === 'login') $h .= '<p class="sas-err">' . esc_html($err) . '</p>';
	$h .= '<form method="post" action="' . esc_url($action_url) . '">' . $nonce . $hp . '<input type="hidden" name="sas_action" value="login">';
	$h .= '<label for="sas_l">Username or email</label><input id="sas_l" type="text" name="sas_login" value="' . ($was === 'login' ? $v('sas_login') : '') . '" autocomplete="username" required>';
	$h .= '<label for="sas_lp">Password</label><input id="sas_lp" type="password" name="sas_password" autocomplete="current-password" required>';
	$h .= '<button type="submit" class="sas-secondary">Log in' . ($in_app ? ' &amp; link this PC' : '') . '</button></form>';
	$h .= '<p class="sas-small"><a href="' . esc_url(wp_lostpassword_url($action_url)) . '">Forgot your password?</a>' . ($in_app ? ' · Logging in agrees to the <a href="' . $terms . '" target="_blank" rel="noopener">Terms</a>.' : '') . '</p></section>';
	$h .= '</div>';
	return $h;
}

/** Forest green + gold, scoped to .sas-acct so the site's theme isn't touched. */
function sas_account_css() {
	return '<style>
.sas-acct{max-width:440px;margin:0 auto;display:flex;flex-direction:column;gap:14px;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#F2EFE6}
.sas-acct .sas-card{background:#22302A;border:1px solid rgba(201,161,90,.28);border-radius:16px;padding:22px 22px 18px;box-shadow:0 10px 30px rgba(0,0,0,.25)}
.sas-acct .sas-reg{border-color:rgba(201,161,90,.55)}
.sas-acct h2{margin:0 0 12px;font:600 22px/1.2 Georgia,"Times New Roman",serif;color:#E2C68B;letter-spacing:.2px}
.sas-acct label{display:block;margin:12px 0 5px;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#C9A15A}
.sas-acct input[type=text],.sas-acct input[type=email],.sas-acct input[type=password]{width:100%;box-sizing:border-box;padding:11px 12px;border-radius:10px;border:1px solid #3B4D44;background:#17201C;color:#F2EFE6;font-size:15px;outline:none;transition:border-color .15s}
.sas-acct input:focus{border-color:#C9A15A}
.sas-acct .sas-hint{margin:6px 0 0;font-size:12px;color:#9FA89F}
.sas-acct .sas-terms{display:flex;gap:9px;align-items:flex-start;margin:16px 0 0;text-transform:none;letter-spacing:0;font-weight:400;font-size:13px;color:#CFD3CC}
.sas-acct .sas-terms input{margin-top:3px;accent-color:#C9A15A}
.sas-acct a{color:#E2C68B}
.sas-acct button{width:100%;margin-top:18px;padding:12px;border:0;border-radius:10px;background:#C9A15A;color:#17201C;font-weight:700;font-size:15px;cursor:pointer;transition:background .15s}
.sas-acct button:hover{background:#D8B36C}
.sas-acct button.sas-secondary{background:transparent;color:#E2C68B;border:1px solid rgba(201,161,90,.6)}
.sas-acct button.sas-secondary:hover{background:rgba(201,161,90,.12)}
.sas-acct .sas-or{display:flex;align-items:center;gap:10px;color:#9FA89F;font-size:13px}
.sas-acct .sas-or:before,.sas-acct .sas-or:after{content:"";flex:1;height:1px;background:rgba(255,255,255,.12)}
.sas-acct .sas-err{margin:0 0 6px;padding:9px 12px;border-radius:10px;background:rgba(255,120,100,.12);color:#FFB3A6;font-size:13px}
.sas-acct .sas-small{margin:12px 0 0;font-size:12px;color:#9FA89F}
.sas-acct .sas-agree{text-align:center;margin-top:10px}
.sas-acct .sas-hp{position:absolute!important;left:-9999px!important;width:1px;height:1px;opacity:0}
.sas-acct .sas-done{text-align:center}
.sas-acct .sas-done p{color:#CFD3CC}
</style>';
}

/* The site's own page: [sas_account] (on /login/). Same forms; after sign-up / log-in → the member page (/user/, 0.3.3). */
add_shortcode('sas_account', function () {
	$here = get_permalink();
	if (is_user_logged_in()) {
		$u = wp_get_current_user();
		return sas_account_css() . '<div class="sas-acct"><section class="sas-card sas-done"><h2>You’re logged in</h2><p>as <b>' . esc_html(sas_public_name($u)) . '</b></p>'
			. '<a href="' . esc_url(home_url('/user/')) . '"><button type="button">Member home</button></a>'
			. '<a href="' . esc_url(home_url('/account/')) . '"><button type="button" class="sas-secondary">My account</button></a>'
			. '<a href="' . esc_url(wp_logout_url(home_url('/'))) . '"><button type="button" class="sas-secondary">Log out</button></a></section></div>';
	}
	$err = isset($GLOBALS['sas_account_err']) ? (string) $GLOBALS['sas_account_err'] : '';
	return sas_account_css() . sas_account_forms($here, $err, false);
});

/* Handle the [sas_account] forms before the page is drawn, and never cache those pages (the form has a nonce). */
add_action('template_redirect', function () {
	if (get_query_var('sas_connect') || !is_singular()) return;
	$post = get_post();
	if (!$post) return;
	$has = has_shortcode($post->post_content, 'sas_account') || strpos((string) get_post_meta($post->ID, '_elementor_data', true), '[sas_account') !== false;
	if (!$has) return;
	if (!defined('DONOTCACHEPAGE')) define('DONOTCACHEPAGE', true);
	nocache_headers();
	$GLOBALS['sas_account_err'] = sas_account_post(home_url('/user/'));
}, 5);

function sas_connect_page($title, $body) {
	status_header(200);
	header('Content-Type: text/html; charset=utf-8'); ?>
<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title><?php echo esc_html($title); ?> · Sendaswing</title>
<?php echo sas_account_css(); ?>
<style>
body{margin:0;background:#1C2521;color:#F2EFE6;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center}
.box{width:100%;max-width:460px;padding:24px}
.sas-lead{margin:-6px 0 14px;color:#CFD3CC;font-size:14px}
.brand{color:#C9A15A;letter-spacing:3px;text-transform:uppercase;font-size:12px;margin:0 0 6px}
h1{font-size:22px;margin:0 0 16px}
a{color:#C9A15A}.alt{font-size:13px;color:#b9bfb7}.err{color:#ff9b8a}.ok{color:#9be2a8;font-size:16px}
.who span{color:#b9bfb7;font-size:13px}
input[type=text],input[type=password],input[type=email]{width:100%;box-sizing:border-box;padding:10px;border-radius:6px;border:1px solid #3a4a42;background:#26332D;color:#F2EFE6;font-size:15px}
label{display:block;margin:10px 0 4px;font-size:13px;color:#cfd3cc}
.terms{display:flex;gap:8px;align-items:flex-start;margin:14px 0}
form>button,input[type=submit]{width:100%;margin-top:14px;padding:11px;border:0;border-radius:6px;background:#C9A15A;color:#1C2521;font-weight:600;font-size:15px;cursor:pointer}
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

/* ── Admin: set a golfer's leaderboard username (Users → Edit user) ─────── */

function sas_username_field($user) {
	if (!current_user_can('edit_users')) return;
	echo '<h2>Sendaswing</h2><table class="form-table"><tr><th><label for="sas_username">Sendaswing username</label></th><td>'
		. '<input type="text" name="sas_username" id="sas_username" class="regular-text" maxlength="20" value="' . esc_attr(sas_public_name($user)) . '">'
		. '<p class="description">Shown in the app and on leaderboards. 3–20 letters, numbers, dots or underscores. Admins may use reserved names.</p></td></tr></table>';
}
add_action('show_user_profile', 'sas_username_field');
add_action('edit_user_profile', 'sas_username_field');

function sas_username_save($user_id) {
	if (!current_user_can('edit_users') || !isset($_POST['sas_username'])) return;
	$u = trim(wp_unslash((string) $_POST['sas_username']));
	if (!preg_match(SAS_USERNAME_RE, $u)) return;
	global $wpdb;
	$taken = $wpdb->get_var($wpdb->prepare("SELECT user_id FROM {$wpdb->usermeta} WHERE meta_key = 'sas_username' AND meta_value = %s AND user_id <> %d LIMIT 1", $u, $user_id));
	$login = username_exists($u);
	if ($taken || ($login && (int) $login !== (int) $user_id)) return;
	update_user_meta($user_id, 'sas_username', $u);
}
add_action('personal_options_update', 'sas_username_save');
add_action('edit_user_profile_update', 'sas_username_save');

/* ── Send a Swing lessons from the app (0.4.0) ──────────────────────────── */

require_once __DIR__ . '/lessons.php';
