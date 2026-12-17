/* Semantix Beautics — Category Control: "just for you" row above the category grid */
(function () {
	'use strict';
	var C = window.semantixBtcatForyou;
	if (!C || !C.api || !C.cards || !window.fetch) return;

	function readCookie(name) {
		var m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
		return m ? decodeURIComponent(m[1]) : '';
	}

	// The same visitor id the Semantix search plugin uses (vis-…); without one there is no profile yet.
	function sessionId() {
		var c = [];
		try { c.push(localStorage.getItem('semantix_visitor_id'), localStorage.getItem('semantix_session_id')); } catch (e) {}
		c.push(readCookie('semantix_sid'), window.__semantixVisitorId);
		for (var i = 0; i < c.length; i++) if (/^vis-[A-Za-z0-9-]{8,180}$/.test(c[i] || '')) return c[i];
		return '';
	}

	function withTimeout(promise, ms) {
		return Promise.race([promise, new Promise(function (_, reject) { setTimeout(function () { reject(new Error('timeout')); }, ms); })]);
	}

	function push(event, data) {
		try {
			window.dataLayer = window.dataLayer || [];
			window.dataLayer.push({ semantix: null });
			window.dataLayer.push({ event: event, semantix: data });
		} catch (e) {}
	}

	// The category's product grid: the theme's known container, else the parent of the first product card.
	function grid() {
		var list = document.querySelectorAll(C.grid || '.products');
		for (var i = 0; i < list.length; i++) {
			if (list[i].closest('.semantix-foryou')) continue;
			if (list[i].children.length) return list[i];
		}
		var card = document.querySelector('.product-col, li.product, .type-product');
		return card && !card.closest('.semantix-foryou') ? card.parentElement : null;
	}

	function render(ids, cards) {
		var target = grid();
		if (!target) return;
		var section = document.createElement('section');
		section.className = 'semantix-foryou';
		section.setAttribute('aria-label', C.title);
		var title = document.createElement('h2');
		title.className = 'semantix-foryou-title';
		title.textContent = C.title;
		var track = document.createElement(target.tagName);
		track.className = target.className + ' semantix-foryou-track';
		var shown = [];
		ids.forEach(function (id, index) {
			var html = cards[String(id)];
			if (typeof html !== 'string' || !html.trim()) return;
			var holder = document.createElement('div');
			holder.innerHTML = html.trim();
			Array.prototype.forEach.call(holder.children, function (node) {
				node.setAttribute('data-semantix-foryou', String(id));
				node.setAttribute('data-semantix-position', String(index + 1));
				Array.prototype.forEach.call(node.querySelectorAll('.product-item'), function (item) { item.classList.add('viewport__active'); });
				node.classList.add('viewport__active');
				track.appendChild(node);
			});
			shown.push(String(id));
		});
		if (shown.length < 3) return;
		section.appendChild(title);
		section.appendChild(track);
		target.parentNode.insertBefore(section, target);
		section.addEventListener('click', function (e) {
			var card = e.target.closest && e.target.closest('[data-semantix-foryou]');
			if (!card || !e.target.closest('a,button')) return;
			push('semantix_foryou_click', { category: C.termName, product_id: card.getAttribute('data-semantix-foryou'), position: +card.getAttribute('data-semantix-position') });
		}, true);
		try {
			if (window.jQuery) {
				window.jQuery(document.body).trigger('semantix_store_cards_loaded', [track]);
				window.jQuery(document.body).trigger('post-load');
			}
			document.dispatchEvent(new CustomEvent('semantix:cards', { detail: { container: track } }));
		} catch (e) {}
		push('semantix_foryou_shown', { category: C.termName, product_ids: shown });
	}

	function run() {
		var sid = sessionId();
		if (!sid) return;
		withTimeout(fetch(C.api, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'X-API-Key': C.key },
			body: JSON.stringify({ session_id: sid, candidates: C.candidates, limit: C.count })
		}).then(function (r) { return r.ok ? r.json() : null; }), 3000).then(function (res) {
			if (!res || !res.personalized || !res.ids || res.ids.length < 3) return null;
			var url = C.cards + (C.cards.indexOf('?') === -1 ? '?' : '&') + 'ids=' + res.ids.join(',');
			return withTimeout(fetch(url, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }), 4000).then(function (data) {
				if (data && data.cards) render(res.ids, data.cards);
			});
		}).catch(function () {});
	}

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
	else run();
})();
