'use strict';
'require view';
'require fs';
'require ui';
'require form';

const HOSTS_PATH = '/etc/hosts';

/** IPv4 dotted decimal (0–255 per octet) */
function isIPv4(s) {
	const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
	if (!m) return false;
	return m.slice(1).every(o => +o <= 255);
}

/** IPv6 (incl. compressed) — conservative check */
function isIPv6(s) {
	if (!s || s.indexOf(':') < 0) return false;
	if (s.indexOf(':::') >= 0) return false;
	const parts = s.split('::');
	if (parts.length > 2) return false;
	const re = /^[0-9a-fA-F]{1,4}$/;
	const checkSide = (side) => {
		if (side === '') return true;
		return side.split(':').every(p => re.test(p));
	};
	if (parts.length === 2)
		return checkSide(parts[0]) && checkSide(parts[1]);
	const segs = s.split(':');
	return segs.length === 8 && segs.every(p => re.test(p));
}

function isIP(s) {
	return isIPv4(s) || isIPv6(s);
}

/** Address family for duplicate-name checks — IPv4 and IPv6 are managed separately. */
function addrFamily(s) {
	if (isIPv4(s)) return 'ipv4';
	if (isIPv6(s)) return 'ipv6';
	return 'unknown';
}

/**
 * DNS hostname / label rules (RFC 1123-ish).
 * Allows multi-label names; each label [A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?
 * Also allows a single "*" is NOT permitted. Underscore allowed for local conventions.
 */
function isHostname(name) {
	if (!name || name.length > 253) return false;
	if (name === 'localhost') return true;
	const labels = name.split('.');
	if (!labels.length) return false;
	for (const lab of labels) {
		if (!lab || lab.length > 63) return false;
		if (!/^[A-Za-z0-9_](?:[A-Za-z0-9_-]{0,61}[A-Za-z0-9_])?$/.test(lab) && !/^[A-Za-z0-9_]$/.test(lab))
			return false;
		if (lab.startsWith('-') || lab.endsWith('-')) return false;
	}
	return true;
}

function validateNameList(names) {
	const errs = [];
	if (!names.length)
		errs.push(_('At least one hostname is required'));
	const seen = new Set();
	for (const n of names) {
		if (!isHostname(n))
			errs.push(_('Invalid hostname: %s').format(n));
		const key = n.toLowerCase();
		if (seen.has(key))
			errs.push(_('Duplicate hostname: %s').format(n));
		seen.add(key);
	}
	return errs;
}

function parseHosts(text) {
	const rows = [];
	const lines = (text || '').split(/\r?\n/);
	lines.forEach((line, idx) => {
		const raw = line;
		const trimmed = line.trim();
		if (!trimmed) {
			rows.push({ type: 'blank', raw, lineNo: idx + 1 });
			return;
		}
		if (trimmed.startsWith('#')) {
			rows.push({ type: 'comment', raw, text: trimmed.replace(/^#\s?/, ''), lineNo: idx + 1 });
			return;
		}
		/* strip inline comment */
		let code = trimmed;
		let inline = '';
		const hash = trimmed.indexOf('#');
		if (hash >= 0) {
			code = trimmed.slice(0, hash).trim();
			inline = trimmed.slice(hash + 1).trim();
		}
		const toks = code.split(/\s+/).filter(Boolean);
		if (!toks.length) {
			rows.push({ type: 'blank', raw, lineNo: idx + 1 });
			return;
		}
		rows.push({
			type: 'entry',
			raw,
			lineNo: idx + 1,
			address: toks[0],
			names: toks.slice(1),
			comment: inline
		});
	});
	return rows;
}

function serializeHosts(rows) {
	return rows.map(r => {
		if (r.type === 'blank') return '';
		if (r.type === 'comment') return r.text ? '# ' + r.text : '#';
		const names = (r.names || []).join(' ');
		let line = r.address + (names ? ' ' + names : '');
		if (r.comment) line += '  # ' + r.comment;
		return line;
	}).join('\n').replace(/\n+$/, '') + '\n';
}

return view.extend({
	load() {
		return fs.read_direct(HOSTS_PATH).catch(() => '');
	},

	render(body) {
		const rows = parseHosts(body);
		const entries = rows.filter(r => r.type === 'entry');

		const map = L.dom.create('div', { class: 'cbi-map', id: 'cbi-hosts' });
		map.appendChild(E('h2', {}, _('Hosts')));
		map.appendChild(E('div', { class: 'cbi-map-descr' },
			_('Edit <code>/etc/hosts</code>. One address may map to multiple names on the same line. IPv4 and IPv6 are checked separately (e.g. <code>127.0.0.1 localhost</code> and <code>::1 localhost</code> are both allowed).')));

		const table = E('div', { class: 'table', id: 'hosts-table' }, [
			E('div', { class: 'tr table-titles' }, [
				E('div', { class: 'th' }, _('Address (IPv4 / IPv6)')),
				E('div', { class: 'th' }, _('Names (space-separated)')),
				E('div', { class: 'th' }, _('Comment')),
				E('div', { class: 'th cbi-section-actions' }, '')
			])
		]);

		const state = { entries: entries.map(e => ({
			address: e.address,
			names: (e.names || []).join(' '),
			comment: e.comment || '',
			error: null
		})) };
		/* keep non-entry lines (comments/blanks) from original file head/tail: merge strategy —
		   preserve leading system block comments, replace entry lines with editor rows */
		const leading = [];
		for (const r of rows) {
			if (r.type === 'entry') break;
			leading.push(r);
		}

		const errBox = E('div', { class: 'alert-message warning', style: 'display:none;margin:0.5em 0' });

		function validateRow(row) {
			const errs = [];
			if (!isIP(row.address))
				errs.push(_('Invalid IP address: %s').format(row.address || '(empty)'));
			const names = row.names.trim().split(/\s+/).filter(Boolean);
			errs.push.apply(errs, validateNameList(names));
			row.error = errs.length ? errs.join('; ') : null;
			return !errs.length;
		}

		function validateAll() {
			let ok = true;
			/* key = family + '\\0' + hostname — same name OK on IPv4 and IPv6 */
			const allNames = new Map();
			state.entries.forEach((row, i) => {
				if (!validateRow(row)) ok = false;
				const fam = addrFamily(row.address.trim());
				if (fam === 'unknown') return;
				row.names.trim().split(/\s+/).filter(Boolean).forEach(n => {
					const k = fam + '\0' + n.toLowerCase();
					if (allNames.has(k) && allNames.get(k) !== i) {
						row.error = (row.error ? row.error + '; ' : '') +
							_('Hostname "%s" already used on another %s row').format(n, fam.toUpperCase());
						ok = false;
					} else {
						allNames.set(k, i);
					}
				});
			});
			return ok;
		}

		function paintErrors() {
			table.querySelectorAll('.hosts-err').forEach(el => {
				const i = +el.getAttribute('data-i');
				const row = state.entries[i];
				if (row && row.error) {
					el.textContent = row.error;
					el.style.display = '';
					el.parentNode.classList.add('cbi-value-error');
				} else {
					el.textContent = '';
					el.style.display = 'none';
					el.parentNode.classList.remove('cbi-value-error');
				}
			});
			const bad = state.entries.some(r => r.error);
			errBox.style.display = bad ? '' : 'none';
			errBox.textContent = bad
				? _('Some rows are invalid. Fix highlighted fields before saving.')
				: '';
		}

		function bindRow(tr, i) {
			const addr = tr.querySelector('.hosts-addr');
			const names = tr.querySelector('.hosts-names');
			const cmt = tr.querySelector('.hosts-cmt');
			const onchg = () => {
				state.entries[i].address = addr.value.trim();
				state.entries[i].names = names.value.trim();
				state.entries[i].comment = cmt.value.trim();
				validateAll();
				paintErrors();
			};
			addr.addEventListener('input', onchg);
			names.addEventListener('input', onchg);
			cmt.addEventListener('input', onchg);
			addr.addEventListener('blur', onchg);
			names.addEventListener('blur', onchg);
		}

		function addRow(data) {
			const i = state.entries.length;
			state.entries.push({
				address: (data && data.address) || '',
				names: (data && data.names) || '',
				comment: (data && data.comment) || '',
				error: null
			});
			const tr = E('div', { class: 'tr', 'data-i': i }, [
				E('div', { class: 'td' }, [
					E('input', { class: 'hosts-addr', type: 'text', value: state.entries[i].address, placeholder: '192.168.1.1' }),
					E('div', { class: 'hosts-err', 'data-i': i, style: 'display:none;color:#c00;font-size:90%' })
				]),
				E('div', { class: 'td' }, [
					E('input', { class: 'hosts-names', type: 'text', value: state.entries[i].names, placeholder: 'name1 name2 name3', style: 'width:100%' })
				]),
				E('div', { class: 'td' }, [
					E('input', { class: 'hosts-cmt', type: 'text', value: state.entries[i].comment, placeholder: '#' })
				]),
				E('div', { class: 'td cbi-section-actions' }, [
					E('button', {
						class: 'btn cbi-button cbi-button-remove',
						click: ev => {
							ev.preventDefault();
							const idx = +tr.getAttribute('data-i');
							state.entries.splice(idx, 1);
							rebuild();
						}
					}, _('Delete'))
				])
			]);
			table.appendChild(tr);
			bindRow(tr, i);
		}

		function rebuild() {
			table.querySelectorAll('.tr:not(.table-titles)').forEach(n => n.remove());
			const copy = state.entries.slice();
			state.entries.length = 0;
			copy.forEach(e => addRow(e));
			validateAll();
			paintErrors();
		}

		/* initial rows */
		if (!state.entries.length)
			addRow({ address: '', names: '', comment: '' });
		else {
			const copy = state.entries.slice();
			state.entries.length = 0;
			copy.forEach(e => addRow(e));
		}
		validateAll();
		paintErrors();

		const toolbar = E('div', { class: 'cbi-page-actions' }, [
			E('button', {
				class: 'btn cbi-button cbi-button-add',
				click: ev => { ev.preventDefault(); addRow({}); validateAll(); paintErrors(); }
			}, _('Add entry')),
			' ',
			E('button', {
				class: 'btn cbi-button cbi-button-save important',
				click: ev => {
					ev.preventDefault();
					if (!validateAll()) {
						paintErrors();
						ui.addNotification(null, E('p', _('Validation failed — nothing was written.')), 'danger');
						return;
					}
					const outRows = leading.slice();
					state.entries.forEach(e => {
						outRows.push({
							type: 'entry',
							address: e.address.trim(),
							names: e.names.trim().split(/\s+/).filter(Boolean),
							comment: e.comment.trim()
						});
					});
					const text = serializeHosts(outRows);
					return fs.write(HOSTS_PATH, text).then(() => {
						ui.addNotification(null, E('p', _('Saved %s').format(HOSTS_PATH)), 'info');
					}).catch(err => {
						ui.addNotification(null, E('p', _('Save failed: %s').format(err.message || err)), 'danger');
					});
				}
			}, _('Save'))
		]);

		map.appendChild(errBox);
		map.appendChild(table);
		map.appendChild(toolbar);

		/* live preview of serialized line */
		const preview = E('pre', { class: 'cbi-value', style: 'margin-top:1em;white-space:pre-wrap' });
		const syncPreview = () => {
			const outRows = state.entries.map(e => ({
				type: 'entry',
				address: e.address.trim(),
				names: e.names.trim().split(/\s+/).filter(Boolean),
				comment: e.comment.trim()
			}));
			preview.textContent = serializeHosts(outRows);
		};
		table.addEventListener('input', syncPreview);
		syncPreview();
		map.appendChild(E('h3', {}, _('Preview (hosts syntax)')));
		map.appendChild(preview);

		return map;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
