/* Semantix Beautics — Category Control: admin screen */
(function ($) {
	'use strict';
	var cfg = window.semantixBtcat || {};
	var $app = $('#semantix-btcat-app');
	if (!$app.length) return;
	if (!cfg.data) {
		$app.html('<p class="semantix-btcat-empty">בחרי קטגוריה כדי לראות את המוצרים שלה בסדר שבו הלקוחות רואות אותם.</p>');
		return;
	}

	var state;
	var dirty = false;

	function load(data) {
		state = {
			term: data.term,
			pinned: data.pinned.slice(),
			rest: data.rest.slice(),
			hidden: data.hidden.slice(),
			add: {},
			soldout_last: !!data.rules.soldout_last,
			rest_mode: data.rules.rest || 'default',
			foryou: data.rules.foryou || 'inherit',
			updated: data.rules.updated,
			updated_by: data.rules.updated_by,
			truncated: data.truncated
		};
		dirty = false;
		render();
	}

	function esc(s) {
		return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
			return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
		});
	}

	function take(list, id) {
		for (var i = 0; i < list.length; i++) {
			if (list[i].id === id) return list.splice(i, 1)[0];
		}
		return null;
	}

	function find(id) {
		return take(state.pinned, id) || take(state.rest, id) || take(state.hidden, id);
	}

	function card(p, where, index) {
		var tags = [];
		if (p.stock === 'outofstock') tags.push('<span class="sx-tag sx-out">אזל</span>');
		if (p.onsale) tags.push('<span class="sx-tag sx-sale">מבצע</span>');
		if (where === 'pinned' && !p.inCat) tags.push('<span class="sx-tag sx-new">' + (state.add[p.id] ? 'יתווסף לקטגוריה' : 'לא בקטגוריה') + '</span>');
		var buttons = [];
		if (where === 'pinned') {
			buttons.push('<button type="button" class="button-link sx-act" data-act="unpin">בטל הצמדה</button>');
			buttons.push('<button type="button" class="button-link sx-act sx-danger" data-act="hide">הסתר</button>');
		} else if (where === 'rest') {
			buttons.push('<button type="button" class="button sx-act" data-act="pin">📌 הצמד לראש</button>');
			buttons.push('<button type="button" class="button-link sx-act sx-danger" data-act="hide">הסתר</button>');
		} else if (where === 'hidden') {
			buttons.push('<button type="button" class="button sx-act" data-act="unhide">החזר לקטגוריה</button>');
		}
		return (
			'<li class="sx-card' + (p.stock === 'outofstock' ? ' is-out' : '') + '" data-id="' + p.id + '">' +
			(where === 'pinned' ? '<span class="sx-handle" title="גררי כדי לשנות סדר">⋮⋮</span>' : '') +
			'<span class="sx-pos">' + (index + 1) + '</span>' +
			'<img src="' + esc(p.img) + '" alt="" loading="lazy" />' +
			'<span class="sx-info"><a class="sx-title" href="' + esc(p.url) + '" target="_blank" rel="noopener">' + esc(p.title) + '</a>' +
			'<span class="sx-meta">' + esc(p.price) + (p.sku ? ' · מק״ט ' + esc(p.sku) : '') + ' · נמכרו ' + p.sales + '</span>' +
			'<span class="sx-tags">' + tags.join('') + '</span></span>' +
			'<span class="sx-actions">' + buttons.join('') + '</span>' +
			'</li>'
		);
	}

	function render() {
		var modes = cfg.modes || {};
		var options = Object.keys(modes).map(function (k) {
			return '<option value="' + k + '"' + (k === state.rest_mode ? ' selected' : '') + '>' + esc(modes[k]) + '</option>';
		}).join('');
		var pinStart = 0;
		var restStart = state.pinned.length;
		var html =
			'<div class="sx-bar">' +
			'<div><h2>' + esc(state.term.name) + '</h2>' +
			'<a href="' + esc(state.term.url) + '" target="_blank" rel="noopener">צפייה בדף הקטגוריה באתר ↗</a>' +
			(state.updated ? '<span class="sx-updated">עודכן ' + esc(state.updated) + (state.updated_by ? ' ע״י ' + esc(state.updated_by) : '') + '</span>' : '') +
			'</div>' +
			'<div class="sx-save"><span class="sx-dirty"' + (dirty ? '' : ' hidden') + '>יש שינויים שלא נשמרו</span>' +
			'<button type="button" class="button button-primary button-hero sx-do-save">שמירה</button></div>' +
			'</div>' +
			'<div class="sx-settings">' +
			'<label>שאר המוצרים (שלא הוצמדו) מסודרים לפי: <select class="sx-rest">' + options + '</select></label>' +
			'<label><input type="checkbox" class="sx-soldout"' + (state.soldout_last ? ' checked' : '') + ' /> מוצרים שאזלו מהמלאי בסוף הדף</label>' +
			'<label>שורת "' + esc(opts.foryou_title) + '": <select class="sx-foryou">' +
			'<option value="inherit"' + (state.foryou === 'inherit' ? ' selected' : '') + '>לפי ההגדרה הכללית (' + (opts.foryou_default === 'on' ? 'מוצגת' : 'לא מוצגת') + ')</option>' +
			'<option value="on"' + (state.foryou === 'on' ? ' selected' : '') + '>מוצגת בקטגוריה הזו</option>' +
			'<option value="off"' + (state.foryou === 'off' ? ' selected' : '') + '>לא מוצגת בקטגוריה הזו</option></select></label>' +
			'</div>' +
			previewBox() +
			'<div class="sx-add"><label>הצמדת מוצר מקטגוריה אחרת: <input type="search" class="sx-search" placeholder="שם מוצר או מק״ט" autocomplete="off" /></label>' +
			'<ul class="sx-results"></ul></div>' +
			'<h3>מוצמדים לראש הדף <small>(' + state.pinned.length + ') — גררי כדי לקבוע סדר</small></h3>' +
			(state.pinned.length
				? '<ol class="sx-list sx-pinned">' + state.pinned.map(function (p, i) { return card(p, 'pinned', pinStart + i); }).join('') + '</ol>'
				: '<p class="sx-none">עוד לא הוצמדו מוצרים. לחצי "📌 הצמד לראש" על מוצר מהרשימה למטה.</p>') +
			'<h3>שאר המוצרים <small>(' + state.rest.length + ') — בסדר שהלקוחות רואות' + (dirty ? ', יתעדכן אחרי שמירה' : '') + '</small></h3>' +
			(state.truncated ? '<p class="sx-note">מוצגים ' + state.rest.length + ' המוצרים הראשונים בלבד.</p>' : '') +
			'<ol class="sx-list sx-rest-list">' + state.rest.map(function (p, i) { return card(p, 'rest', restStart + i); }).join('') + '</ol>' +
			'<h3>מוסתרים מהקטגוריה <small>(' + state.hidden.length + ') — לא יופיעו בדף הזה, אבל נשארים באתר ובחיפוש</small></h3>' +
			(state.hidden.length
				? '<ol class="sx-list sx-hidden">' + state.hidden.map(function (p, i) { return card(p, 'hidden', i); }).join('') + '</ol>'
				: '<p class="sx-none">אין מוצרים מוסתרים.</p>') +
			settingsBox();
		var wasOpen = $app.find('.sx-settings-global').prop('open');
		$app.html(html);
		if (wasOpen) $app.find('.sx-settings-global').prop('open', true);

		$app.find('.sx-pinned').sortable({
			handle: '.sx-handle',
			axis: 'y',
			update: function () {
				var order = $(this).children().map(function () { return +$(this).data('id'); }).get();
				var byId = {};
				state.pinned.forEach(function (p) { byId[p.id] = p; });
				state.pinned = order.map(function (id) { return byId[id]; });
				changed();
			}
		});
	}

	function changed() {
		dirty = true;
		render();
	}

	$app.on('click', '.sx-act', function () {
		var id = +$(this).closest('.sx-card').data('id');
		var act = $(this).data('act');
		var p = find(id);
		if (!p) return;
		if (act === 'pin') state.pinned.push(p);
		else if (act === 'unpin') {
			if (p.inCat) state.rest.unshift(p);
			delete state.add[p.id];
		} else if (act === 'hide') state.hidden.unshift(p);
		else if (act === 'unhide') state.rest.unshift(p);
		changed();
	});

	$app.on('change', '.sx-rest', function () {
		state.rest_mode = this.value;
		changed();
	});
	$app.on('change', '.sx-foryou', function () {
		state.foryou = this.value;
		changed();
	});
	$app.on('change', '.sx-soldout', function () {
		state.soldout_last = this.checked;
		changed();
	});

	var opts = cfg.opts || {};
	var preview = { customer: null, result: null, error: '', loading: false };

	function previewBox() {
		var body;
		if (!opts.store_secret) {
			body = '<p class="sx-note">כדי לראות את השורה של לקוחה מסוימת צריך להזין את מפתח החנות בהגדרות הכלליות למטה.</p>';
		} else if (preview.loading) {
			body = '<p class="sx-note">טוען…</p>';
		} else if (preview.error) {
			body = '<p class="sx-error">' + esc(preview.error) + '</p>';
		} else if (preview.result) {
			var r = preview.result;
			body = '<p class="sx-who"><strong>' + esc(preview.customer.name || preview.customer.email) + '</strong> · ' + esc(preview.customer.email) +
				' · ' + r.sessions + ' ' + (r.sessions === 1 ? 'גלישה מקושרת' : 'גלישות מקושרות') + ' · ' + r.carted + ' מוצרים שהוכנסו לסל' +
				(r.interests.length ? '<br>מתעניינת ב: ' + r.interests.map(esc).join(', ') : '') + '</p>' +
				(r.personalized && r.products.length
					? '<ol class="sx-list sx-preview">' + r.products.map(function (p, i) {
						var c = card(p, 'preview', i);
						return c.replace('<span class="sx-tags">', '<span class="sx-tags">' + (p.reason === 'again' ? '<span class="sx-tag sx-again">קנתה / הכניסה לסל בעבר</span>' : '<span class="sx-tag">לפי תחומי העניין</span>'));
					}).join('') + '</ol>'
					: '<p class="sx-note">ללקוחה הזו אין עדיין מספיק היסטוריה בקטגוריה הזו, ולכן השורה לא תוצג לה.</p>');
		} else {
			body = '';
		}
		return '<div class="sx-add sx-preview-box"><label>תצוגה כלקוחה: <input type="search" class="sx-customer" placeholder="שם, אימייל או טלפון" autocomplete="off" /></label>' +
			'<ul class="sx-results sx-customers"></ul>' + body + '</div>';
	}

	function settingsBox() {
		return '<details class="sx-settings-global"><summary>הגדרות כלליות של שורת "במיוחד בשבילך"</summary>' +
			(!cfg.ready.key ? '<p class="sx-error">חסר מפתח API של Semantix (בהגדרות התוסף Semantix Beautics). בלעדיו השורה לא תוצג.</p>' : '') +
			(!cfg.ready.cards ? '<p class="sx-error">התוסף Semantix Beautics — Store Cards לא פעיל. השורה משתמשת בכרטיסי המוצר של האתר דרכו.</p>' : '') +
			'<p><label><input type="checkbox" class="sx-g-default"' + (opts.foryou_default === 'on' ? ' checked' : '') + ' /> להציג את השורה בכל הקטגוריות (אפשר לכבות בקטגוריה מסוימת)</label></p>' +
			'<p><label>כותרת: <input type="text" class="sx-g-title regular-text" value="' + esc(opts.foryou_title) + '" /></label></p>' +
			'<p><label>מספר מוצרים בשורה: <input type="number" min="4" max="12" class="sx-g-count small-text" value="' + esc(opts.foryou_count) + '" /></label></p>' +
			'<p><label>מפתח חנות (store secret) לתצוגה כלקוחה: <input type="password" class="sx-g-secret regular-text" autocomplete="new-password" placeholder="' + (opts.store_secret ? 'שמור — השאירי ריק כדי לא לשנות' : 'מתקבל מ-Semantix') + '" /></label></p>' +
			'<p><button type="button" class="button sx-g-save">שמירת הגדרות כלליות</button></p></details>';
	}

	var ctimer;
	$app.on('input', '.sx-customer', function () {
		var q = $.trim(this.value);
		clearTimeout(ctimer);
		var $list = $app.find('.sx-customers');
		if (q.length < 2) { $list.empty(); return; }
		ctimer = setTimeout(function () {
			$.get(cfg.ajax, { action: 'semantix_btcat_customers', nonce: cfg.nonce, q: q }).done(function (res) {
				var rows = (res && res.success && res.data) || [];
				$list.data('rows', rows).html(rows.length ? rows.map(function (c, i) {
					return '<li data-i="' + i + '"><span><strong>' + esc(c.name || '—') + '</strong> · ' + esc(c.email) +
						(c.orders ? ' · ' + c.orders + ' הזמנות' : '') + (c.account ? ' · רשומה' : '') + '</span><button type="button" class="button sx-pick-customer">הצג</button></li>';
				}).join('') : '<li class="sx-none">לא נמצאו לקוחות</li>');
			});
		}, 300);
	});

	$app.on('click', '.sx-pick-customer', function () {
		var rows = $app.find('.sx-customers').data('rows') || [];
		var c = rows[+$(this).closest('li').data('i')];
		if (!c) return;
		preview = { customer: c, result: null, error: '', loading: true };
		render();
		$.post(cfg.ajax, { action: 'semantix_btcat_preview', nonce: cfg.nonce, term: state.term.id, email: c.email }).done(function (res) {
			preview.loading = false;
			if (res && res.success) preview.result = res.data;
			else preview.error = (res && res.data && res.data.message) || 'התצוגה נכשלה';
			render();
		}).fail(function (xhr) {
			preview.loading = false;
			preview.error = (xhr.responseJSON && xhr.responseJSON.data && xhr.responseJSON.data.message) || 'התצוגה נכשלה';
			render();
		});
	});

	$app.on('click', '.sx-g-save', function () {
		var $btn = $(this).prop('disabled', true).text('שומר…');
		$.post(cfg.ajax, {
			action: 'semantix_btcat_settings', nonce: cfg.nonce,
			foryou_default: $app.find('.sx-g-default').is(':checked') ? 'on' : 'off',
			foryou_title: $app.find('.sx-g-title').val(),
			foryou_count: $app.find('.sx-g-count').val(),
			store_secret: $app.find('.sx-g-secret').val()
		}).done(function (res) {
			if (res && res.success) { opts = res.data; render(); $app.find('.sx-settings-global').attr('open', true).append('<span class="sx-ok">נשמר ✓</span>'); }
			else { alert('השמירה נכשלה'); $btn.prop('disabled', false).text('שמירת הגדרות כלליות'); }
		}).fail(function () { alert('השמירה נכשלה'); $btn.prop('disabled', false).text('שמירת הגדרות כלליות'); });
	});

	var timer;
	var lastQ = '';
	$app.on('input', '.sx-search', function () {
		var q = $.trim(this.value);
		clearTimeout(timer);
		if (q.length < 2) {
			$app.find('.sx-results').empty();
			return;
		}
		timer = setTimeout(function () {
			lastQ = q;
			$.get(cfg.ajax, { action: 'semantix_btcat_search', nonce: cfg.nonce, q: q, term: state.term.id }).done(function (res) {
				if (q !== lastQ || !res || !res.success) return;
				var pinned = {};
				state.pinned.forEach(function (p) { pinned[p.id] = 1; });
				var rows = res.data.filter(function (p) { return !pinned[p.id]; });
				$app.find('.sx-results').html(rows.length ? rows.map(function (p) {
					return '<li data-id="' + p.id + '"><img src="' + esc(p.img) + '" alt="" /><span>' + esc(p.title) +
						(p.inCat ? '' : ' <em>(יתווסף לקטגוריה)</em>') + '</span><button type="button" class="button sx-pick">📌 הצמד</button></li>';
				}).join('') : '<li class="sx-none">לא נמצאו מוצרים</li>');
				$app.find('.sx-results').data('rows', rows);
			});
		}, 250);
	});

	$app.on('click', '.sx-pick', function () {
		var id = +$(this).closest('li').data('id');
		var rows = $app.find('.sx-results').data('rows') || [];
		var p = null;
		rows.forEach(function (r) { if (r.id === id) p = r; });
		if (!p) return;
		var existing = find(id);
		p = existing || p;
		if (!p.inCat) state.add[p.id] = 1;
		state.pinned.push(p);
		changed();
	});

	$app.on('click', '.sx-do-save', function () {
		var $btn = $(this).prop('disabled', true).text('שומר…');
		$.post(cfg.ajax, {
			action: 'semantix_btcat_save',
			nonce: cfg.nonce,
			term: state.term.id,
			pinned: state.pinned.map(function (p) { return p.id; }).join(','),
			hidden: state.hidden.map(function (p) { return p.id; }).join(','),
			add: Object.keys(state.add).join(','),
			rest: state.rest_mode,
			foryou: state.foryou,
			soldout_last: state.soldout_last ? 1 : 0
		}).done(function (res) {
			if (res && res.success) {
				load(res.data);
				$app.find('.sx-save').append('<span class="sx-ok">נשמר ✓</span>');
				setTimeout(function () { $app.find('.sx-ok').fadeOut(); }, 2500);
			} else {
				alert((res && res.data && res.data.message) || 'השמירה נכשלה');
				$btn.prop('disabled', false).text('שמירה');
			}
		}).fail(function () {
			alert('השמירה נכשלה, נסי שוב');
			$btn.prop('disabled', false).text('שמירה');
		});
	});

	window.addEventListener('beforeunload', function (e) {
		if (dirty) {
			e.preventDefault();
			e.returnValue = '';
		}
	});

	load(cfg.data);
})(jQuery);
