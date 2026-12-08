<?php
/**
 * Send a Swing online lessons, ordered from the app's SaS tab (Sendaswing Connect 0.4.0, Dec 4 2026).
 *
 * The flow (Brendan, Dec 4 2026):
 *  1. In the app the golfer picks swings (from their Swing Database), a lesson (Quick $10 / Pro $30 /
 *     Elite $50), fills in handicap, goals and notes, chooses public or private posting.
 *     The app also sends a Scorecard snapshot (numbers only) in place of the old "type of miss" boxes.
 *  2. POST /lessons makes the order and a Stripe Checkout page; the app shows it in a small window.
 *     Paid is confirmed by asking Stripe (no webhook needed): GET /lessons checks unpaid orders.
 *  3. The app uploads the swing videos to the Sendaswing relay (Cloudflare R2), using short-lived
 *     tickets signed here (HMAC, secret shared with the Worker as LESSON_SECRET). Videos never pass
 *     through this site. POST /lessons/<id>/sent lists the files; the coach gets an email.
 *  4. The coach's own copy of the app (an admin account, or a username listed under Settings →
 *     Sendaswing Lessons) sees every order in its Coach inbox (GET /coach/lessons), downloads the
 *     swings into its Swing Database and the golfer's Google Drive private folder, and later uploads
 *     the analysis video. POST /coach/lessons/<id> with status "ready" emails the golfer.
 *  5. The golfer's app shows the lesson as Ready and plays / saves the analysis video.
 *
 * Statuses: checkout (waiting for payment) → paid (swings not sent yet) → sent (swings in, waiting
 * for the coach) → in_review → ready. cancelled = abandoned before payment.
 */

if (!defined('ABSPATH')) exit;

define('SAS_LESSONS_DB', '1');
define('SAS_LESSON_TICKET_TTL', 6 * HOUR_IN_SECONDS);
define('SAS_LESSON_MAX_IN', 1536 * 1024 * 1024);   // swings a golfer sends: 1.5 GB per lesson
define('SAS_LESSON_MAX_OUT', 3072 * 1024 * 1024);  // the coach's analysis video(s): 3 GB
define('SAS_RELAY_DEFAULT', 'https://sendaswing-relay.brendan-e43.workers.dev');

/* ── Table ──────────────────────────────────────────────────────────────── */

function sas_lessons_install() {
	global $wpdb;
	require_once ABSPATH . 'wp-admin/includes/upgrade.php';
	$c = $wpdb->get_charset_collate();
	dbDelta("CREATE TABLE " . sas_t('lessons') . " (
		id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
		user_id bigint(20) unsigned NOT NULL,
		tier varchar(12) NOT NULL DEFAULT '',
		price_cents int(10) unsigned NOT NULL DEFAULT 0,
		status varchar(16) NOT NULL DEFAULT 'checkout',
		handicap varchar(12) NOT NULL DEFAULT '',
		goals text NULL,
		notes text NULL,
		is_public tinyint(1) NOT NULL DEFAULT 0,
		swing_count tinyint(3) unsigned NOT NULL DEFAULT 0,
		swings longtext NULL,
		scorecard longtext NULL,
		stripe_session varchar(255) NOT NULL DEFAULT '',
		payment_intent varchar(255) NOT NULL DEFAULT '',
		drive_folder varchar(120) NOT NULL DEFAULT '',
		coach_note text NULL,
		result longtext NULL,
		device_name varchar(80) NOT NULL DEFAULT '',
		created datetime NOT NULL,
		paid_at datetime NULL,
		sent_at datetime NULL,
		ready_at datetime NULL,
		updated datetime NULL,
		PRIMARY KEY  (id),
		KEY user_id (user_id),
		KEY status (status)
	) $c;");
	update_option('sas_lessons_db', SAS_LESSONS_DB);
}
add_action('plugins_loaded', function () {
	if (get_option('sas_lessons_db') !== SAS_LESSONS_DB) sas_lessons_install();
}, 20);

/* ── Lessons on offer (same as the site's pricing cards) ────────────────── */

function sas_lesson_tiers() {
	return apply_filters('sas_lesson_tiers', array(
		'quick' => array(
			'name' => 'Quick', 'price' => 1000, 'swings' => 2, 'popular' => false,
			'blurb' => 'A fast read on the one thing costing you the most.',
			'features' => array('2–3 minute video', 'Up to 2 swings', 'Back in under 72 hours', 'Optional private posting'),
		),
		'pro' => array(
			'name' => 'Pro', 'price' => 3000, 'swings' => 3, 'popular' => true,
			'blurb' => 'The full breakdown, with a tour player next to you.',
			'features' => array('3–5 minute video', 'Up to 3 swings', 'Back in under 48 hours', 'Tour comparison', 'Optional private posting'),
		),
		'elite' => array(
			'name' => 'Elite', 'price' => 5000, 'swings' => 3, 'popular' => false,
			'blurb' => 'Everything, plus a practice plan you can actually run.',
			'features' => array('5–10 minute video', 'Up to 3 swings', 'Back in under 48 hours', 'Tour comparison', 'Written notes and drills', 'Optional private posting'),
		),
	));
}

/* ── Settings ───────────────────────────────────────────────────────────── */

function sas_lesson_secret() {
	$s = (string) get_option('sas_lesson_secret', '');
	if (strlen($s) < 32) {
		$s = bin2hex(random_bytes(24));
		update_option('sas_lesson_secret', $s, false);
	}
	return $s;
}

function sas_relay_url() {
	$u = trim((string) get_option('sas_relay_url', ''));
	return preg_match('#^https://[^/\s]+$#', $u) ? $u : SAS_RELAY_DEFAULT;
}

function sas_coach_email() {
	$e = trim((string) get_option('sas_coach_email', ''));
	return is_email($e) ? $e : get_option('admin_email');
}

/** The coach: any site admin, plus usernames listed in Settings → Sendaswing Lessons. */
function sas_is_coach($user) {
	if (!$user || !$user->ID) return false;
	if (user_can($user, 'manage_options')) return true;
	$list = array_filter(array_map('trim', explode(',', strtolower((string) get_option('sas_coach_users', '')))));
	return in_array(strtolower($user->user_login), $list, true) || in_array(strtolower(sas_public_name($user)), $list, true);
}

/* ── Helpers ────────────────────────────────────────────────────────────── */

function sas_iso($d) { return $d ? gmdate('c', strtotime($d . ' UTC')) : null; }

function sas_text($v, $max) {
	return mb_substr(sanitize_textarea_field(wp_unslash((string) $v)), 0, $max);
}

function sas_lesson_row($id) {
	global $wpdb;
	return $wpdb->get_row($wpdb->prepare("SELECT * FROM " . sas_t('lessons') . " WHERE id = %d", (int) $id));
}

function sas_lesson_update($id, $fields) {
	global $wpdb;
	$fields['updated'] = sas_now();
	$wpdb->update(sas_t('lessons'), $fields, array('id' => (int) $id));
	return sas_lesson_row($id);
}

/** The account behind X-SAS-Token (sas_auth already passed). */
function sas_req_user(WP_REST_Request $req) {
	$dev = sas_device_from_request($req);
	return $dev ? get_userdata((int) $dev->user_id) : null;
}

function sas_json_list($j) { $v = json_decode((string) $j, true); return is_array($v) ? $v : array(); }

function sas_lesson_out($r, $coach = false) {
	$tiers = sas_lesson_tiers();
	$t = isset($tiers[$r->tier]) ? $tiers[$r->tier] : null;
	$out = array(
		'id' => (string) $r->id,
		'tier' => $r->tier,
		'tierName' => $t ? $t['name'] : ucfirst($r->tier),
		'price' => (int) $r->price_cents,
		'maxSwings' => $t ? (int) $t['swings'] : 3,
		'status' => $r->status,
		'created' => sas_iso($r->created),
		'paidAt' => sas_iso($r->paid_at),
		'sentAt' => sas_iso($r->sent_at),
		'readyAt' => sas_iso($r->ready_at),
		'handicap' => $r->handicap,
		'goals' => (string) $r->goals,
		'notes' => (string) $r->notes,
		'public' => (bool) $r->is_public,
		'swingCount' => (int) $r->swing_count,
		'swings' => sas_json_list($r->swings),
		'coachNote' => (string) $r->coach_note,
		'result' => sas_json_list($r->result),
	);
	if ($coach) {
		$u = get_userdata((int) $r->user_id);
		$out['username'] = $u ? sas_public_name($u) : '(deleted)';
		$out['email'] = $u ? $u->user_email : '';
		$out['driveFolder'] = $r->drive_folder;
		$out['scorecard'] = json_decode((string) $r->scorecard, true);
		$out['deviceName'] = $r->device_name;
	}
	return $out;
}

/* ── Stripe (Checkout, confirmed by asking Stripe) ──────────────────────── */

function sas_stripe($method, $path, $body = null) {
	$key = trim((string) get_option('sas_stripe_secret', ''));
	if ($key === '') return new WP_Error('sas_no_stripe', 'Lessons can’t take payment yet (no Stripe key on the site).', array('status' => 503));
	$args = array('method' => $method, 'timeout' => 20, 'headers' => array('Authorization' => 'Bearer ' . $key));
	if ($body !== null) $args['body'] = $body; // form-encoded, nested arrays become a[0][b]=c like Stripe wants
	$res = wp_remote_request('https://api.stripe.com/v1/' . $path, $args);
	if (is_wp_error($res)) return new WP_Error('sas_stripe', 'Couldn’t reach Stripe. Try again.', array('status' => 502));
	$json = json_decode(wp_remote_retrieve_body($res), true);
	$code = (int) wp_remote_retrieve_response_code($res);
	if ($code >= 300 || !is_array($json)) {
		$msg = is_array($json) && isset($json['error']['message']) ? $json['error']['message'] : 'Stripe said no (' . $code . ')';
		error_log('[sas lessons] Stripe ' . $path . ': ' . $msg);
		return new WP_Error('sas_stripe', 'Payment page couldn’t be made: ' . $msg, array('status' => 502));
	}
	return $json;
}

function sas_lesson_checkout($row, $user) {
	$tiers = sas_lesson_tiers();
	$t = $tiers[$row->tier];
	$s = sas_stripe('POST', 'checkout/sessions', array(
		'mode' => 'payment',
		'line_items' => array(array(
			'quantity' => 1,
			'price_data' => array(
				'currency' => 'usd',
				'unit_amount' => (int) $row->price_cents,
				'product_data' => array('name' => 'Send a Swing: ' . $t['name'] . ' lesson', 'description' => implode(' · ', $t['features'])),
			),
		)),
		'success_url' => add_query_arg(array('sas_lesson_paid' => $row->id), home_url('/')),
		'cancel_url' => add_query_arg(array('sas_lesson_cancel' => $row->id), home_url('/')),
		'client_reference_id' => (string) $row->id,
		'customer_email' => $user->user_email,
		'metadata' => array('lesson_id' => (string) $row->id, 'username' => sas_public_name($user), 'source' => 'Sendaswing Desktop'),
		'payment_intent_data' => array(
			'description' => 'Send a Swing ' . $t['name'] . ' lesson #' . $row->id . ' (' . sas_public_name($user) . ')',
			'metadata' => array('lesson_id' => (string) $row->id),
		),
	));
	if (is_wp_error($s)) return $s;
	sas_lesson_update($row->id, array('stripe_session' => (string) $s['id']));
	return (string) $s['url'];
}

/** An unpaid order: ask Stripe whether it was paid (at most every 8 s per order). */
function sas_lesson_check_paid($row) {
	if (!$row || $row->status !== 'checkout' || $row->stripe_session === '') return $row;
	$k = 'sas_lck_' . $row->id;
	if (get_transient($k)) return $row;
	set_transient($k, 1, 8);
	$s = sas_stripe('GET', 'checkout/sessions/' . rawurlencode($row->stripe_session));
	if (is_wp_error($s) || (isset($s['payment_status']) ? $s['payment_status'] : '') !== 'paid') return $row;
	global $wpdb;
	// Only the first request to see it moves it on (two PCs could ask at once)
	$n = $wpdb->update(sas_t('lessons'),
		array('status' => 'paid', 'paid_at' => sas_now(), 'payment_intent' => isset($s['payment_intent']) ? (string) $s['payment_intent'] : '', 'updated' => sas_now()),
		array('id' => $row->id, 'status' => 'checkout'));
	return sas_lesson_row($row->id);
}

/* ── Upload / download tickets for the relay ────────────────────────────── */

function sas_lesson_ticket($id, $box, $op) {
	$p = sas_b64url(wp_json_encode(array(
		'l' => (string) $id, 'b' => $box, 'o' => $op,
		'x' => time() + SAS_LESSON_TICKET_TTL,
		'm' => $box === 'in' ? SAS_LESSON_MAX_IN : SAS_LESSON_MAX_OUT,
	)));
	return $p . '.' . sas_b64url(hash_hmac('sha256', $p, sas_lesson_secret(), true));
}

/** A list of files the app says it uploaded, cleaned. Keys must sit in this lesson's box. */
function sas_clean_files($in, $id, $box, $max = 12) {
	$out = array();
	$prefix = 'l/' . (int) $id . '/' . $box . '/';
	foreach (array_slice(is_array($in) ? $in : array(), 0, $max) as $f) {
		if (!is_array($f)) continue;
		$key = isset($f['key']) ? (string) $f['key'] : '';
		if (strpos($key, $prefix) !== 0 || strlen($key) > 300 || preg_match('/[\x00-\x1f]/', $key)) continue;
		$angle = isset($f['angle']) && in_array($f['angle'], array('FO', 'DL', 'Other'), true) ? $f['angle'] : '';
		$club = isset($f['club']) && sas_club_key_ok($f['club']) ? $f['club'] : '';
		$out[] = array(
			'key' => $key,
			'name' => mb_substr(sanitize_file_name(isset($f['name']) ? (string) $f['name'] : 'video.mp4'), 0, 120),
			'size' => max(0, (int) (isset($f['size']) ? $f['size'] : 0)),
			'angle' => $angle,
			'club' => $club,
			'swing' => max(1, min(9, (int) (isset($f['swing']) ? $f['swing'] : 1))),
		);
	}
	return $out;
}

/* ── Emails ─────────────────────────────────────────────────────────────── */

function sas_lesson_mail_coach($row) {
	$u = get_userdata((int) $row->user_id);
	$tiers = sas_lesson_tiers();
	$t = isset($tiers[$row->tier]) ? $tiers[$row->tier]['name'] : $row->tier;
	$name = $u ? sas_public_name($u) : 'a golfer';
	$body = "New Send a Swing lesson from the app.\n\n"
		. "Golfer: $name" . ($u ? " ({$u->user_email})" : '') . "\n"
		. "Lesson: $t ($" . number_format($row->price_cents / 100, 0) . ")\n"
		. "Swings: " . count(sas_json_list($row->swings)) . "\n"
		. "Handicap: " . ($row->handicap !== '' ? $row->handicap : '—') . "\n"
		. "Posting: " . ($row->is_public ? 'public OK' : 'private') . "\n\n"
		. "Goals:\n" . ($row->goals ?: '—') . "\n\nNotes:\n" . ($row->notes ?: '—') . "\n\n"
		. "Open Sendaswing Desktop → SaS → Coach inbox to download the swings.";
	wp_mail(sas_coach_email(), "New lesson #{$row->id}: $name ($t)", $body);
}

function sas_lesson_mail_ready($row) {
	$u = get_userdata((int) $row->user_id);
	if (!$u) return;
	$body = "Hi " . sas_public_name($u) . ",\n\n"
		. "Your Send a Swing analysis is ready.\n\n"
		. "Watch it in Sendaswing Desktop (SaS tab → My lessons), or on your member page:\n" . home_url('/user/') . "\n\n"
		. ($row->coach_note ? "Note from your coach:\n" . $row->coach_note . "\n\n" : '')
		. "See you on the range,\nSend a Swing";
	wp_mail($u->user_email, 'Your Send a Swing analysis is ready', $body);
}

/* ── REST API ───────────────────────────────────────────────────────────── */

function sas_coach_auth(WP_REST_Request $req) {
	$u = sas_req_user($req);
	if (!$u) return new WP_Error('sas_auth', 'Not linked', array('status' => 401));
	return sas_is_coach($u) ? true : new WP_Error('sas_not_coach', 'Coach only', array('status' => 403));
}

/** The lesson, if it belongs to the account (or the account is the coach). */
function sas_lesson_for(WP_REST_Request $req, &$user, &$coach) {
	$user = sas_req_user($req);
	$row = sas_lesson_row($req->get_param('id'));
	$coach = sas_is_coach($user);
	if (!$row || !$user || ((int) $row->user_id !== (int) $user->ID && !$coach)) return new WP_Error('sas_gone', 'Lesson not found', array('status' => 404));
	return $row;
}

add_action('rest_api_init', function () {
	$ns = 'sas/v1';

	register_rest_route($ns, '/lessons/tiers', array('methods' => 'GET', 'permission_callback' => '__return_true',
		'callback' => function () {
			$out = array();
			foreach (sas_lesson_tiers() as $k => $t) $out[] = array_merge(array('id' => $k), $t);
			return array('tiers' => $out, 'payments' => trim((string) get_option('sas_stripe_secret', '')) !== '', 'howToRecord' => home_url('/how-to-record/'));
		}));

	/* The golfer's lessons (newest first). Unpaid ones are checked with Stripe. */
	register_rest_route($ns, '/lessons', array(
		array('methods' => 'GET', 'permission_callback' => 'sas_auth',
			'callback' => function (WP_REST_Request $req) {
				global $wpdb;
				$user = sas_req_user($req);
				$rows = $wpdb->get_results($wpdb->prepare(
					"SELECT * FROM " . sas_t('lessons') . " WHERE user_id = %d AND status <> 'cancelled' ORDER BY id DESC LIMIT 50", $user->ID));
				$out = array();
				foreach ((array) $rows as $r) {
					if ($r->status === 'checkout') $r = sas_lesson_check_paid($r);
					// Never-paid orders older than a day are just clutter
					if ($r->status === 'checkout' && strtotime($r->created . ' UTC') < time() - DAY_IN_SECONDS) continue;
					$out[] = sas_lesson_out($r);
				}
				return array('coach' => sas_is_coach($user), 'lessons' => $out);
			}),
		array('methods' => 'POST', 'permission_callback' => 'sas_auth',
			'callback' => function (WP_REST_Request $req) {
				global $wpdb;
				if (sas_rate_limited('lesson', 10)) return new WP_Error('sas_slow', 'Too many tries, wait a minute', array('status' => 429));
				$user = sas_req_user($req);
				$tiers = sas_lesson_tiers();
				$tier = (string) $req->get_param('tier');
				if (!isset($tiers[$tier])) return new WP_Error('sas_bad', 'Pick a lesson', array('status' => 400));
				$count = (int) $req->get_param('swingCount');
				if ($count < 1 || $count > $tiers[$tier]['swings']) return new WP_Error('sas_bad', 'This lesson takes 1–' . $tiers[$tier]['swings'] . ' swings', array('status' => 400));
				$card = $req->get_param('scorecard');
				$cardJson = is_array($card) ? wp_json_encode($card) : '';
				if (strlen($cardJson) > 120000) $cardJson = '';
				$wpdb->insert(sas_t('lessons'), array(
					'user_id' => $user->ID,
					'tier' => $tier,
					'price_cents' => (int) $tiers[$tier]['price'],
					'status' => 'checkout',
					'handicap' => mb_substr(sanitize_text_field((string) $req->get_param('handicap')), 0, 12),
					'goals' => sas_text($req->get_param('goals'), 2000),
					'notes' => sas_text($req->get_param('notes'), 2000),
					'is_public' => $req->get_param('public') ? 1 : 0,
					'swing_count' => $count,
					'scorecard' => $cardJson,
					'drive_folder' => mb_substr($user->display_name, 0, 120),
					'device_name' => mb_substr(sanitize_text_field((string) $req->get_param('deviceName')), 0, 80),
					'created' => sas_now(),
					'updated' => sas_now(),
				));
				$row = sas_lesson_row($wpdb->insert_id);
				if (!$row) return new WP_Error('sas_db', 'Couldn’t save the lesson', array('status' => 500));
				$url = sas_lesson_checkout($row, $user);
				if (is_wp_error($url)) { sas_lesson_update($row->id, array('status' => 'cancelled')); return $url; }
				return array('lesson' => sas_lesson_out(sas_lesson_row($row->id)), 'checkoutUrl' => $url);
			}),
	));

	register_rest_route($ns, '/lessons/(?P<id>\d+)', array('methods' => 'GET', 'permission_callback' => 'sas_auth',
		'callback' => function (WP_REST_Request $req) {
			$row = sas_lesson_for($req, $user, $coach);
			if (is_wp_error($row)) return $row;
			return array('lesson' => sas_lesson_out(sas_lesson_check_paid($row), $coach));
		}));

	/* Pay again (the first payment window was closed). */
	register_rest_route($ns, '/lessons/(?P<id>\d+)/checkout', array('methods' => 'POST', 'permission_callback' => 'sas_auth',
		'callback' => function (WP_REST_Request $req) {
			$row = sas_lesson_for($req, $user, $coach);
			if (is_wp_error($row)) return $row;
			$row = sas_lesson_check_paid($row);
			if ($row->status !== 'checkout') return array('lesson' => sas_lesson_out($row), 'checkoutUrl' => null);
			$url = sas_lesson_checkout($row, $user);
			if (is_wp_error($url)) return $url;
			return array('lesson' => sas_lesson_out(sas_lesson_row($row->id)), 'checkoutUrl' => $url);
		}));

	register_rest_route($ns, '/lessons/(?P<id>\d+)/cancel', array('methods' => 'POST', 'permission_callback' => 'sas_auth',
		'callback' => function (WP_REST_Request $req) {
			$row = sas_lesson_for($req, $user, $coach);
			if (is_wp_error($row)) return $row;
			$row = sas_lesson_check_paid($row);
			if ($row->status !== 'checkout') return new WP_Error('sas_paid', 'Already paid', array('status' => 409));
			sas_lesson_update($row->id, array('status' => 'cancelled'));
			return array('ok' => true);
		}));

	/* A ticket for the relay. Golfer: put swings in (paid), get the analysis (ready). Coach: anything. */
	register_rest_route($ns, '/lessons/(?P<id>\d+)/ticket', array('methods' => 'POST', 'permission_callback' => 'sas_auth',
		'callback' => function (WP_REST_Request $req) {
			$row = sas_lesson_for($req, $user, $coach);
			if (is_wp_error($row)) return $row;
			$row = sas_lesson_check_paid($row);
			$box = $req->get_param('box') === 'out' ? 'out' : 'in';
			$op = in_array($req->get_param('op'), array('put', 'get', 'del'), true) ? $req->get_param('op') : 'get';
			$own = (int) $row->user_id === (int) $user->ID;
			$ok = false;
			if ($coach && $row->status !== 'checkout' && $row->status !== 'cancelled') $ok = true;
			elseif ($own && $box === 'in' && $op === 'put' && in_array($row->status, array('paid', 'sent'), true)) $ok = true;
			elseif ($own && $box === 'out' && $op === 'get' && $row->status === 'ready') $ok = true;
			if (!$ok) return new WP_Error('sas_no', 'Not allowed for this lesson right now', array('status' => 403));
			return array('relay' => sas_relay_url(), 'ticket' => sas_lesson_ticket($row->id, $box, $op), 'prefix' => 'l/' . $row->id . '/' . $box . '/');
		}));

	/* The golfer's swings are on the relay. */
	register_rest_route($ns, '/lessons/(?P<id>\d+)/sent', array('methods' => 'POST', 'permission_callback' => 'sas_auth',
		'callback' => function (WP_REST_Request $req) {
			$row = sas_lesson_for($req, $user, $coach);
			if (is_wp_error($row)) return $row;
			if ((int) $row->user_id !== (int) $user->ID) return new WP_Error('sas_no', 'Not your lesson', array('status' => 403));
			$row = sas_lesson_check_paid($row);
			if (!in_array($row->status, array('paid', 'sent'), true)) return new WP_Error('sas_no', 'This lesson isn’t waiting for swings', array('status' => 409));
			$files = sas_clean_files($req->get_param('files'), $row->id, 'in');
			if (!$files) return new WP_Error('sas_bad', 'No swings', array('status' => 400));
			$first = $row->status === 'paid';
			$row = sas_lesson_update($row->id, array('status' => 'sent', 'swings' => wp_json_encode($files), 'sent_at' => sas_now()));
			if ($first) sas_lesson_mail_coach($row);
			return array('lesson' => sas_lesson_out($row));
		}));

	/* Coach inbox: every order that was paid (plus recent unpaid ones, re-checked). */
	register_rest_route($ns, '/coach/lessons', array('methods' => 'GET', 'permission_callback' => 'sas_coach_auth',
		'callback' => function (WP_REST_Request $req) {
			global $wpdb;
			$since = gmdate('Y-m-d H:i:s', time() - 2 * DAY_IN_SECONDS);
			foreach ((array) $wpdb->get_results($wpdb->prepare("SELECT * FROM " . sas_t('lessons') . " WHERE status = 'checkout' AND created > %s LIMIT 20", $since)) as $r) sas_lesson_check_paid($r);
			$rows = $wpdb->get_results("SELECT * FROM " . sas_t('lessons') . " WHERE status NOT IN ('checkout','cancelled') ORDER BY (status = 'ready') ASC, id DESC LIMIT 200");
			return array('lessons' => array_map(function ($r) { return sas_lesson_out($r, true); }, (array) $rows));
		}));

	register_rest_route($ns, '/coach/lessons/(?P<id>\d+)', array('methods' => 'POST', 'permission_callback' => 'sas_coach_auth',
		'callback' => function (WP_REST_Request $req) {
			$row = sas_lesson_row($req->get_param('id'));
			if (!$row || in_array($row->status, array('checkout', 'cancelled'), true)) return new WP_Error('sas_gone', 'Lesson not found', array('status' => 404));
			$f = array();
			if ($req->get_param('coachNote') !== null) $f['coach_note'] = sas_text($req->get_param('coachNote'), 4000);
			if ($req->get_param('result') !== null) $f['result'] = wp_json_encode(sas_clean_files($req->get_param('result'), $row->id, 'out', 6));
			$status = (string) $req->get_param('status');
			$becomesReady = false;
			if (in_array($status, array('sent', 'in_review', 'ready'), true)) {
				$f['status'] = $status;
				if ($status === 'ready') {
					$result = isset($f['result']) ? json_decode($f['result'], true) : sas_json_list($row->result);
					if (!$result) return new WP_Error('sas_bad', 'Add the analysis video first', array('status' => 400));
					$becomesReady = $row->status !== 'ready';
					if ($becomesReady) $f['ready_at'] = sas_now();
				}
			}
			$row = $f ? sas_lesson_update($row->id, $f) : $row;
			if ($becomesReady) sas_lesson_mail_ready($row);
			return array('lesson' => sas_lesson_out($row, true));
		}));
});

/* ── After Stripe: the page the payment window lands on ─────────────────── */

add_action('template_redirect', function () {
	$paid = isset($_GET['sas_lesson_paid']) ? (int) $_GET['sas_lesson_paid'] : 0;
	$cancel = isset($_GET['sas_lesson_cancel']) ? (int) $_GET['sas_lesson_cancel'] : 0;
	if (!$paid && !$cancel) return;
	if (!defined('DONOTCACHEPAGE')) define('DONOTCACHEPAGE', true);
	nocache_headers();
	if ($cancel) sas_connect_page('Payment cancelled', '<p>No payment was taken. You can close this window; your lesson is waiting in the app under <b>My lessons</b> if you want to pay later.</p>');
	$row = sas_lesson_row($paid);
	if ($row) { delete_transient('sas_lck_' . $row->id); $row = sas_lesson_check_paid($row); }
	if ($row && $row->status !== 'checkout') sas_connect_page('Payment received', '<p class="ok">Thank you! Your swings are on their way.</p><p class="alt">You can close this window. Keep Sendaswing open until the upload finishes.</p>');
	sas_connect_page('Checking payment…', '<p>Stripe hasn’t confirmed the payment yet. You can close this window; the app keeps checking.</p>');
}, 2);

/* ── Admin: Settings → Sendaswing Lessons ───────────────────────────────── */

add_action('admin_menu', function () {
	add_options_page('Sendaswing Lessons', 'Sendaswing Lessons', 'manage_options', 'sas-lessons', 'sas_lessons_admin');
});

function sas_lessons_admin() {
	global $wpdb;
	if (!current_user_can('manage_options')) return;
	if (isset($_POST['sas_lessons_save']) && check_admin_referer('sas_lessons')) {
		$key = trim(wp_unslash((string) $_POST['sas_stripe_secret']));
		if ($key !== '' && strpos($key, '•') === false) update_option('sas_stripe_secret', $key, false);
		if (!empty($_POST['sas_stripe_clear'])) delete_option('sas_stripe_secret');
		update_option('sas_relay_url', esc_url_raw(trim(wp_unslash((string) $_POST['sas_relay_url']))));
		update_option('sas_coach_email', sanitize_email(wp_unslash((string) $_POST['sas_coach_email'])));
		update_option('sas_coach_users', sanitize_text_field(wp_unslash((string) $_POST['sas_coach_users'])));
		if (!empty($_POST['sas_new_secret'])) delete_option('sas_lesson_secret');
		echo '<div class="updated"><p>Saved.</p></div>';
	}
	$key = (string) get_option('sas_stripe_secret', '');
	$masked = $key ? substr($key, 0, 8) . str_repeat('•', 12) . substr($key, -4) : '';
	echo '<div class="wrap"><h1>Sendaswing Lessons</h1>'
		. '<p>Lessons ordered from the app’s SaS tab. Payment is Stripe Checkout; videos go through the Sendaswing relay, never this site.</p>'
		. '<form method="post">';
	wp_nonce_field('sas_lessons');
	echo '<table class="form-table">'
		. '<tr><th>Stripe secret key</th><td><input type="password" name="sas_stripe_secret" class="regular-text" placeholder="' . esc_attr($masked ?: 'rk_live_… or sk_live_…') . '" autocomplete="off">'
		. '<p class="description">A <b>restricted key</b> is best: Stripe → Developers → API keys → Create restricted key, with <i>Checkout Sessions: Write</i> (nothing else needed). '
		. ($key ? 'Saved: ' . esc_html($masked) . ' <label><input type="checkbox" name="sas_stripe_clear" value="1"> remove</label>' : '<b>Not set: the app can’t take payment yet.</b>') . '</p></td></tr>'
		. '<tr><th>Relay address</th><td><input type="url" name="sas_relay_url" class="regular-text" value="' . esc_attr(sas_relay_url()) . '"></td></tr>'
		. '<tr><th>Relay lesson secret</th><td><code style="user-select:all">' . esc_html(sas_lesson_secret()) . '</code>'
		. '<p class="description">Paste this into the Cloudflare Worker as the secret <b>LESSON_SECRET</b>. <label><input type="checkbox" name="sas_new_secret" value="1"> make a new one</label> (then update the Worker too).</p></td></tr>'
		. '<tr><th>Email new lessons to</th><td><input type="email" name="sas_coach_email" class="regular-text" value="' . esc_attr(sas_coach_email()) . '"></td></tr>'
		. '<tr><th>Coach usernames</th><td><input type="text" name="sas_coach_users" class="regular-text" value="' . esc_attr((string) get_option('sas_coach_users', '')) . '" placeholder="sendaswing">'
		. '<p class="description">Besides site admins, these Sendaswing usernames (comma separated) see the Coach inbox in the app.</p></td></tr>'
		. '</table><p><button class="button button-primary" name="sas_lessons_save" value="1">Save</button></p></form>';

	$rows = $wpdb->get_results("SELECT * FROM " . sas_t('lessons') . " WHERE status <> 'cancelled' ORDER BY id DESC LIMIT 50");
	echo '<h2>Recent lessons</h2><table class="widefat striped"><thead><tr><th>#</th><th>Golfer</th><th>Lesson</th><th>Status</th><th>Swings</th><th>Ordered (UTC)</th></tr></thead><tbody>';
	foreach ((array) $rows as $r) {
		$u = get_userdata((int) $r->user_id);
		echo '<tr><td>' . (int) $r->id . '</td><td>' . esc_html($u ? sas_public_name($u) : '?') . '</td><td>' . esc_html(ucfirst($r->tier)) . ' $' . number_format($r->price_cents / 100) . '</td><td>' . esc_html($r->status) . '</td><td>' . count(sas_json_list($r->swings)) . '</td><td>' . esc_html($r->created) . '</td></tr>';
	}
	echo '</tbody></table></div>';
}
