// LaunchScope v5 — Token Launch Radar (radar-3 value + runtime launch-odds layer).
// Offline static dashboard over window.RADAR (../data.js) computed by main.ts from snapshot.json.
// Value-if-launched (radar-3 winsorised p5/p95 OLS) stays strictly separate from peer launch odds.
// Non-watchlist verdicts are deterministic from printed numbers; watchlist rows show dual markers when differing.
(() => {
	'use strict';

	const DATA = window.RADAR;
	if (!DATA) return;
	const app = document.getElementById('board');
	const A = DATA.assumptions;
	const LO = DATA.launch_odds;

	// formatting helpers
	const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	const tdr = v => '<td class="r num">' + v + '</td>';
	const fmtUsd = n => {
		if (n == null || !isFinite(n)) return 'n/a';
		const a = Math.abs(n);
		if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
		if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
		if (a >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
		return '$' + Math.round(n);
	};
	const fmtFull = n => (n == null || !isFinite(n)) ? 'n/a' : '$' + Math.round(n).toLocaleString('en-US');
	const fmtMoney2 = n => {
		if (n == null || !isFinite(n)) return 'n/a';
		const sign = n < 0 ? '-$' : (n > 0 ? '+$' : '$');
		return sign + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	};
	const fmtMoneyAbs = n => (n == null || !isFinite(n)) ? 'n/a' : '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	const fmtMoneyCls = n => (n == null || !isFinite(n)) ? 'n/a' : '<span class="' + (n > 0 ? 'pos' : n < 0 ? 'neg' : '') + '">' + fmtMoney2(n) + '</span>';
	const fmtPct = (n, d) => (n == null || !isFinite(n)) ? 'n/a' : n.toFixed(d === undefined ? 1 : d) + '%';
	const fmtChange = n => (n == null || !isFinite(n)) ? '<span class="sub">n/a</span>' : '<span class="' + (n > 0 ? 'pos' : n < 0 ? 'neg' : '') + '">' + (n > 0 ? '+' : '') + n.toFixed(1) + '%</span>';
	const fmtAge = days => days == null ? 'n/a' : days >= 730 ? (days / 365).toFixed(1) + 'y' : days >= 60 ? Math.round(days / 30.4) + 'mo' : days + 'd';
	const fmtMult = n => (n == null || !isFinite(n)) ? 'n/a' : 'x' + n.toFixed(2);
	const fmtSigned4 = n => (n >= 0 ? '+' : '') + n.toFixed(4);

	// core model accessors (named for source audit clarity)
	function calibratedMultiple(row) { return row.eff_multiple; }
	function launchOddsFor(row) { return row.launch_odds_pct; }
	function expectedNetFor(row) { return row.econ.expected_net_usd; }
	function verdictFromNumbers(row) { return row.arith_verdict; }

	// state
	const params = new URLSearchParams(location.search);
	const state = {
		q: params.get('q') || '',
		cat: params.get('cat') || '',
		verdict: params.get('verdict') || '',
		wl: params.get('wl') === '1',
		sort: params.get('sort') || 'rank',
		detail: params.get('detail') || '',
		view: params.get('view') || '',
	};
	const rowsBySlug = {};
	DATA.rows.forEach(r => { rowsBySlug[r.slug] = r; });

	function syncUrl() {
		const p = new URLSearchParams();
		if (state.q) p.set('q', state.q);
		if (state.cat) p.set('cat', state.cat);
		if (state.verdict) p.set('verdict', state.verdict);
		if (state.wl) p.set('wl', '1');
		if (state.sort !== 'rank') p.set('sort', state.sort);
		const s = p.toString();
		history.replaceState(null, '', s ? '?' + s : location.pathname);
	}

	// shared blocks
	function renderHeader(slim) {
		return '<header class="top' + (slim ? ' slim' : '') + '"><div>' +
			'<div class="kicker">LaunchScope v5 &middot; ' + esc(DATA.model_version) + ' value + fitted peer launch odds</div>' +
			'<h1>Token launch radar</h1>' +
			'<p>Stand-alone pre-token protocols ranked by value-if-launched, paired with a separate double-validated launch-odds layer and coherent $1,000 farm economics. Watchlist coverage: <b>' + DATA.coverage + '/' + DATA.watchlist_size + '</b>.</p>' +
			'</div><div class="top-meta">' +
			'<span>Snapshot <b>' + esc(DATA.as_of) + '</b> &middot; <b>' + DATA.scanned_size + '</b> scanned</span>' +
			'<span><b>' + DATA.board_size + '</b> ranked &middot; <b>' + DATA.comps_size + '</b> live comps &middot; <b>' + DATA.coverage + '/' + DATA.watchlist_size + '</b> WL</span>' +
			'<span>Verdicts: <b>' + DATA.verdict_counts.FARM + ' FARM</b> &middot; <b>' + DATA.verdict_counts.THIN + ' THIN</b> &middot; ' + DATA.verdict_counts.SKIP + ' SKIP</span>' +
			'</div></header>';
	}

	function renderIntegrityStrip() {
		const p = DATA.partition;
		const setAside = p.staking_products + p.bridge_products + p.named_products + p.zero_cap + p.sentinel_cap + p.unranked_small;
		const sum = p.ranked + p.trading + p.sub_products + p.exchanges + p.versioned + setAside;
		const ok = sum === p.total && DATA.board_size === p.ranked && DATA.coverage === DATA.watchlist_size;
		const seg = (label, n, hot) => '<span class="seg' + (hot ? ' hot' : '') + '"><b>' + n + '</b> ' + label + '</span>';
		return '<div class="strip">' +
			'<span class="seg"><b>' + p.total + ' accounted:</b></span>' +
			seg('ranked', p.ranked, true) + seg('trading comps', p.trading) + seg('sub-products', p.sub_products) +
			seg('exchanges', p.exchanges) + seg('versioned', p.versioned) + seg('set aside', setAside) +
			'<span class="seg seal">' + sum + '/' + p.total + ' &middot; ' + DATA.board_size + ' rows = board.json ' + (ok ? '&#10003;' : '!') + '</span></div>';
	}

	function renderFooter() {
		return '<footer><p>Data: sealed snapshot ' + esc(DATA.as_of) + ' (' + esc(DATA.source) + '). Every number is computed at runtime by shipped stdlib code; works fully offline.</p>' +
			'<p>Implied value is calibrated against traded peers (never multiplied by odds); launch odds are peer-record probabilities; no farm plan promises a token or return.</p></footer>';
	}

	function verdictChip(v) { return '<span class="chip ' + v + '">' + v + '</span>'; }

	function verdictCell(r) {
		let h = verdictChip(r.verdict);
		if (r.verdict_source === 'research' && r.verdict !== r.arith_verdict) {
			h += '<div class="vsub">arith ' + esc(r.arith_verdict) + ' &middot; program</div>';
		}
		return '<td>' + h + '</td>';
	}

	function setAppendix(show) {
		const el = document.getElementById('appendix');
		if (el) el.hidden = !show;
	}

	function beCell(r) {
		const b = r.econ.breakeven_pct;
		return tdr(b == null ? 'n/a' : b > 100 ? '&gt;100%' : fmtPct(b));
	}

	function quantileOf(xs, q) {
		const s = xs.slice().sort((a, b) => a - b);
		if (s.length === 1) return s[0];
		const at = (s.length - 1) * q, lo = Math.floor(at), hi = Math.ceil(at);
		return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (at - lo);
	}

	// scatter & exhibits
	function renderScatterSvg(W, H) {
		W = W || 480; H = H || 168;
		const L = 46, R = 10, T = 8, B = 24;
		const xMin = Math.log(4e6), xMax = Math.log(4e10), yMin = Math.log(8e5), yMax = Math.log(4e10);
		const X = v => L + (Math.log(v) - xMin) / (xMax - xMin) * (W - L - R);
		const Y = v => T + (yMax - Math.log(v)) / (yMax - yMin) * (H - T - B);
		const a = DATA.ols.intercept, b = DATA.ols.slope;
		const resid = DATA.live.map(c => Math.log(c.mcap_usd / (Math.exp(a) * Math.pow(c.tvl_usd, b))));
		const p25 = quantileOf(resid, 0.25), p75 = quantileOf(resid, 0.75);
		let out = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Value against TVL scatter">';
		[1e7, 1e8, 1e9, 1e10].forEach(g => {
			out += '<line x1="' + X(g).toFixed(1) + '" y1="' + T + '" x2="' + X(g).toFixed(1) + '" y2="' + (H - B) + '" stroke="#EFE8D4"/>' +
				'<text x="' + X(g).toFixed(1) + '" y="' + (H - B + 12) + '" font-size="9" fill="#5E6E64" text-anchor="middle">' + fmtUsd(g) + '</text>' +
				'<line x1="' + L + '" y1="' + Y(g).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(g).toFixed(1) + '" stroke="#EFE8D4"/>' +
				'<text x="' + (L - 4) + '" y="' + (Y(g) + 3).toFixed(1) + '" font-size="9" fill="#5E6E64" text-anchor="end">' + fmtUsd(g) + '</text>';
		});
		let top = '', bot = '', line = '';
		for (let i = 0; i <= 32; i++) {
			const tvl = Math.exp(xMin + (xMax - xMin) * i / 32);
			const base = Math.exp(a) * Math.pow(tvl, b);
			top += (i === 0 ? 'M' : 'L') + X(tvl).toFixed(1) + ',' + Y(base * Math.exp(p75)).toFixed(1) + ' ';
			bot = 'L' + X(tvl).toFixed(1) + ',' + Y(base * Math.exp(p25)).toFixed(1) + ' ' + bot;
			line += (i === 0 ? 'M' : 'L') + X(tvl).toFixed(1) + ',' + Y(base).toFixed(1) + ' ';
		}
		out += '<path d="' + top + bot + 'Z" fill="#0C2B23" opacity="0.09"/><path d="' + line + '" fill="none" stroke="#0C2B23" stroke-width="1.5"/>';
		DATA.rows.forEach(r => { out += '<circle cx="' + X(r.tvl_usd).toFixed(1) + '" cy="' + Y(r.implied_value_usd).toFixed(1) + '" r="2.1" fill="#E8A33D" opacity="0.85"/>'; });
		DATA.live.forEach(c => { out += '<circle cx="' + X(c.tvl_usd).toFixed(1) + '" cy="' + Y(c.mcap_usd).toFixed(1) + '" r="2.1" fill="#0C2B23" opacity="0.72"/>'; });
		return out + '<text x="' + (W - R) + '" y="' + (H - 2) + '" font-size="9" fill="#5E6E64" text-anchor="end">TVL (log)</text></svg>';
	}

	function renderOddsExhibit() {
		const kf = LO.kfold, ts = LO.time_split, md = LO.max_decile_dev;
		const calTxt = md ? ' Max decile dev D' + md.decile + ' (' + (md.diff_pp >= 0 ? '+' : '') + md.diff_pp.toFixed(1) + 'pp): shrunk estimates for ranking &amp; EV sign, not exact probabilities.' : '';
		return '<h2>Launch-odds layer (double holdout)</h2>' +
			'<div class="formula"><div class="eq">P(token) = &sigma;(w<sub>0</sub> + w<sub>cat</sub>&middot;cat + w<sub>age</sub>&middot;ln(1+age) + w<sub>g</sub>&middot;g<sub>7d</sub>)</div>' +
			'<p>L2 logistic (n=' + LO.universe_n + ': ' + LO.universe_pos + ' trading, ' + fmtPct(LO.base_rate_pct) + ' base). <b>log TVL not shipped</b> (time-split near-tie; simpler set kept). Never multiplies board value.</p></div>' +
			'<table class="mini-tbl"><thead><tr><th>Holdout split</th><th class="r">AUC</th><th class="r">Brier</th><th class="r">Base Br</th><th class="r">Acc</th></tr></thead><tbody>' +
			'<tr class="win"><td>5-fold CV (n=' + kf.n + ')</td>' + tdr('<b>' + kf.auc.toFixed(4) + '</b>') + tdr('<b>' + kf.brier.toFixed(4) + '</b>') + tdr(kf.base_brier.toFixed(4)) + tdr(fmtPct(kf.accuracy_pct)) + '</tr>' +
			'<tr class="win"><td>Time &gt;' + esc(ts.cutoff) + ' (' + ts.n_train + '/' + ts.n_test + ')</td>' + tdr('<b>' + ts.auc.toFixed(4) + '</b>') + tdr('<b>' + ts.brier.toFixed(4) + '</b>') + tdr(ts.base_brier.toFixed(4)) + tdr(fmtPct(ts.accuracy_pct)) + '</tr>' +
			'</tbody></table>' +
			'<p class="note" style="margin-top:4px">Time-split uses ' + (ts.n_train + ts.n_test) + ' dated rows (' + ts.n_train + ' train/' + ts.n_test + ' test; ' + ts.n_undated + ' of ' + LO.universe_n + ' lack listed_at).' + calTxt + '</p>';
	}

	function shootoutSummaryText(compact) {
		const vs = DATA.value_shootout, ci = vs.vs_huber_winsor;
		const vsWin = vs.rows.find(r => r.winner);
		const vsHub = vs.rows.find(r => r.id === 'HB');
		const vsHW = vs.rows.find(r => r.id === 'HW');
		const verb = ci.ci_excludes_zero ? 'beats' : 'edges';
		const tail = ci.n_pairs > 0
			? ' (&Delta;' + fmtSigned4(ci.mean_diff) + '; n=' + ci.n_pairs + ' paired CI [' + fmtSigned4(ci.ci_lo) + ', ' + fmtSigned4(ci.ci_hi) + '], ' + ci.n_protocols + '-proto clustered [' + fmtSigned4(ci.cluster_ci_lo) + ', ' + fmtSigned4(ci.cluster_ci_hi) + ']' + (ci.ci_excludes_zero ? '' : ', includes 0') + ')'
			: '';
		if (compact) {
			return 'winsor <b>' + vsWin.pooled_mean_log10.toFixed(4) + ' (&times;' + vsWin.pooled_median_fold.toFixed(2) + ')</b> ' + verb + ' Huber+W ' + vsHW.pooled_mean_log10.toFixed(4) + ' &amp; Huber ' + vsHub.pooled_mean_log10.toFixed(4) + tail;
		}
		return 'Winsorised OLS (radar-3) ' + verb + ' Huber+winsor and Huber across 4 ROOT-CAUSE cutoffs (pooled n=' + vs.n_pooled + ', ' + ci.resamples + ' resamples)' + tail + '.';
	}

	function renderEvidenceBand() {
		const s = DATA.validation.find(v => v.id === 'S');
		const flat = DATA.validation.find(v => v.id === 'A');
		const po = DATA.pooled_holdout, ex = DATA.extras;
		const scatterCard = '<section class="panel"><h2>Value vs TVL (' + DATA.comps_size + ' comps + ' + DATA.board_size + ' board)</h2>' +
			'<div class="scatter-box">' + renderScatterSvg(480, 156) + '</div>' +
			'<p class="legend">Fitted winsorised power law (slope <b>' + DATA.ols.slope + '</b>) + p25–p75 band.<span class="dot" style="background:#0C2B23"></span>comps<span class="dot" style="background:#E8A33D"></span>board</p></section>';
		const valCard = '<section class="panel"><h2>Value model validation (' + esc(DATA.model_version) + ')</h2>' +
			'<div class="formula"><div class="eq">implied = exp(' + DATA.ols.intercept + ') &times; TVL<sup>' + DATA.ols.slope + '</sup> &times; cat &times; growth &times; mat</div>' +
			'<p>OLS on ln(cap) winsorised p5/p95 inside each fit; value-if-launched only.</p></div>' +
			'<div class="vsum">' +
			'<p><b>LOO (n=' + ex.n + '):</b> mean <b>' + s.mean_log10.toFixed(4) + '</b>, med fold <b>&times;' + s.median_fold.toFixed(2) + '</b> (best of 10; flat ' + flat.mean_log10.toFixed(4) + ' / &times;' + flat.median_fold.toFixed(2) + ')</p>' +
			'<p><b>Walk-forward (n=' + po.n + '):</b> med fold <b>&times;' + po.model_median_fold.toFixed(2) + '</b> (' + po.model_mean_log10.toFixed(4) + ') vs plain &times;' + po.plain_median_fold.toFixed(2) + ' vs flat &times;' + po.flat_median_fold.toFixed(2) + '</p>' +
			'<p><b>4-cut shoot-out (n=' + DATA.value_shootout.n_pooled + '):</b> ' + shootoutSummaryText(true) + '</p>' +
			'<p><b>Hits &amp; bands:</b> ' + fmtPct(ex.within_3x_pct) + ' &le;3x, ' + fmtPct(ex.within_10x_pct) + ' &le;10x; p25–p75 held ' + fmtPct(ex.band_p25_p75_pct) + ' (under-covers); ' + DATA.bootstrap.refits + ' bootstrap refits.</p>' +
			'</div></section>';
		return '<div class="evband">' + scatterCard + valCard + '<section class="panel">' + renderOddsExhibit() + '</section></div>';
	}

	function renderWalkForward() {
		const po = DATA.pooled_holdout;
		const rows = DATA.walk_forward.map(r =>
			'<tr><td class="num">' + esc(r.cutoff) + '</td>' + tdr(r.n_train + '/' + r.n_test) +
			tdr('<b>' + r.model_mean_log10.toFixed(4) + '</b>') + tdr('<b>&times;' + r.model_median_fold.toFixed(2) + '</b>') +
			tdr(r.plain_mean_log10.toFixed(4) + ' (&times;' + r.plain_median_fold.toFixed(2) + ')') + tdr(r.flat_mean_log10.toFixed(4)) + '</tr>'
		).join('') +
			'<tr class="win"><td>Pooled (both cutoffs)</td>' + tdr(po.n) + tdr(po.model_mean_log10.toFixed(4)) + tdr('&times;' + po.model_median_fold.toFixed(2)) +
			tdr(po.plain_mean_log10.toFixed(4) + ' (&times;' + po.plain_median_fold.toFixed(2) + ')') + tdr(po.flat_mean_log10.toFixed(4)) + '</tr>';
		return '<table><thead><tr><th>Cutoff</th><th class="r">Tr/Te</th><th class="r">radar-3</th><th class="r">Med fold</th><th class="r">Plain r2</th><th class="r">Flat .25</th></tr></thead><tbody>' + rows + '</tbody></table>';
	}

	function renderValueShootout() {
		const vs = DATA.value_shootout;
		const cuts = vs.rows.length ? vs.rows[0].cutoffs.map(c => c.cutoff.slice(2, 7)) : [];
		const head = '<tr><th>Candidate (4 ROOT-CAUSE cutoffs)</th>' + cuts.map(c => '<th class="r">' + esc(c) + '</th>').join('') + '<th class="r">Pooled err</th><th class="r">Med fold</th></tr>';
		const body = vs.rows.map(r =>
			'<tr' + (r.winner ? ' class="win"' : '') + '><td>' + esc(r.label) + '</td>' +
			r.cutoffs.map(c => tdr(c.mean_log10.toFixed(3))).join('') +
			tdr(r.pooled_mean_log10.toFixed(4)) + tdr('&times;' + r.pooled_median_fold.toFixed(2)) + '</tr>'
		).join('');
		return '<table class="mini-tbl"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
	}

	function renderOddsAblation() {
		const rows = LO.ablation.map(a => {
			const cls = a.status === 'shipped' ? ' class="win"' : (a.status === 'dropped' ? ' class="drop"' : '');
			return '<tr' + cls + '><td>' + esc(a.label) + '</td>' + tdr(a.kfold_auc.toFixed(4)) + tdr(a.kfold_brier.toFixed(4)) + tdr(a.time_auc.toFixed(4)) + tdr(a.time_brier.toFixed(4)) + '</tr>';
		}).join('');
		return '<table class="mini-tbl"><thead><tr><th>Odds feature set</th><th class="r">5F AUC</th><th class="r">5F Br</th><th class="r">TS AUC</th><th class="r">TS Br</th></tr></thead><tbody>' + rows + '</tbody></table>';
	}

	function renderCalibrationDeciles() {
		const rows = LO.deciles.map(d =>
			'<tr><td class="num">D' + d.decile + '</td>' + tdr(d.n) + tdr(fmtPct(d.pred_pct)) + tdr('<b>' + fmtPct(d.actual_pct) + '</b>') + tdr((d.diff_pp >= 0 ? '+' : '') + d.diff_pp.toFixed(1) + 'pp') + '</tr>'
		).join('');
		return '<table class="mini-tbl"><thead><tr><th>Decile</th><th class="r">n</th><th class="r">Mean pred</th><th class="r">Actual rate</th><th class="r">Diff</th></tr></thead><tbody>' + rows + '</tbody></table>';
	}

	function renderSensitivityGrid(slugFilter) {
		const S = DATA.sensitivity;
		const list = slugFilter ? S.examples.filter(ex => ex.slug === slugFilter) : S.examples;
		if (!list.length) return '';
		const grid = kind => {
			let body = '';
			list.forEach(ex => {
				S.shares.forEach((sh, i) => {
					body += '<tr>' + (i === 0 && !slugFilter ? '<td rowspan="' + S.shares.length + '"><b>' + esc(ex.name) + '</b></td>' : '') +
						tdr(Math.round(sh * 100) + '%') +
						S.deposits.map((_, j) => {
							const c = ex.cells[i * S.deposits.length + j];
							return tdr(kind === 'net' ? fmtMoneyCls(c.net_usd) : kind === 'enet' ? fmtMoneyCls(c.expected_net_usd) : (c.breakeven_pct == null ? 'n/a' : Math.round(c.breakeven_pct) + '%'));
						}).join('') + '</tr>';
				});
			});
			return '<table><thead><tr>' + (slugFilter ? '' : '<th>Protocol</th>') + '<th class="r">Drop</th>' +
				S.deposits.map(dep => '<th class="r">' + (dep >= 1000 ? '$' + (dep / 1000) + 'K' : '$' + dep) + '</th>').join('') +
				'</tr></thead><tbody>' + body + '</tbody></table>';
		};
		if (slugFilter) {
			return '<div class="sens"><div><h4>If-launched net ($)</h4>' + grid('net') + '</div><div><h4>Break-even odds</h4>' + grid('be') + '</div></div>' +
				'<div class="sens" style="margin-top:6px"><div><h4>Odds-adjusted E[net] at ' + fmtPct(rowsBySlug[slugFilter].launch_odds_pct) + ' peer odds ($)</h4>' + grid('enet') + '</div></div>';
		}
		return '<div class="sens"><div><h4>If-launched net ($)</h4>' + grid('net') + '</div><div><h4>Break-even odds</h4>' + grid('be') + '</div></div>' +
			'<p class="note" style="margin-top:4px">' + esc(S.conclusion) + '</p>';
	}

	// board filtering & rendering
	function categoriesPresent() {
		const seen = {};
		DATA.rows.forEach(r => { if (r.category) seen[r.category] = true; });
		return Object.keys(seen).sort();
	}

	function rowMatches(r) {
		if (state.wl && !r.watchlist) return false;
		if (state.cat && r.category !== state.cat) return false;
		if (state.verdict && r.verdict !== state.verdict) return false;
		if (state.q) {
			const hay = (r.name + ' ' + r.slug + ' ' + (r.category || '') + ' ' + r.chains.join(' ')).toLowerCase();
			if (hay.indexOf(state.q.toLowerCase()) === -1) return false;
		}
		return true;
	}

	function sortedRows(list) {
		const out = list.slice();
		const byNum = (fn, desc) => out.sort((a, b) => {
			const x = fn(a), y = fn(b);
			if (x == null) return 1;
			if (y == null) return -1;
			return desc ? y - x : x - y;
		});
		if (state.sort === 'implied') byNum(r => r.implied_value_usd, true);
		else if (state.sort === 'enet') byNum(expectedNetFor, true);
		else if (state.sort === 'ehour') byNum(r => r.econ.expected_per_hour_usd, true);
		else if (state.sort === 'odds') byNum(launchOddsFor, true);
		else if (state.sort === 'net') byNum(r => r.econ.net_usd, true);
		else if (state.sort === 'tvl') byNum(r => r.tvl_usd, true);
		else if (state.sort === 'growth') byNum(r => r.change_7d, true);
		else if (state.sort === 'young') byNum(r => r.age_days, false);
		else out.sort((a, b) => a.rank - b.rank);
		return out;
	}

	function renderBoardRows() {
		const list = sortedRows(DATA.rows.filter(rowMatches));
		const farm = state.verdict === 'FARM';
		document.getElementById('boardHead').innerHTML = farm
			? '<tr><th class="r">#</th><th>Protocol</th><th>Category</th><th class="r">TVL</th><th class="r">Implied</th><th class="r">Odds</th><th class="r">Slice</th><th class="r">Fees</th><th class="r">Forgone</th><th class="r">E[net]</th><th class="r">E[$/h]</th><th class="r">If-launch</th><th class="r">Break-even</th><th>Verdict</th></tr>'
			: '<tr><th class="r">#</th><th>Protocol</th><th>Category</th><th class="r">TVL</th><th class="r">7d</th><th class="r">Implied</th><th class="r">xTVL</th><th class="r">Rank rng</th><th class="r">Odds</th><th class="r">E[net]</th><th class="r">Break-even</th><th>Verdict</th></tr>';
		const html = list.map(r => {
			const e = r.econ;
			const nameCell = '<td class="pcell"><span class="pname">' + esc(r.name) + '</span>' + (r.watchlist ? '<span class="tag">WL</span>' : '') + '<br><span class="slug">' + esc(r.slug) + '</span></td>';
			const headCells = '<tr data-slug="' + esc(r.slug) + '">' + tdr(r.rank) + nameCell + '<td class="cat">' + esc(r.category || 'Uncategorised') + '</td>' + tdr(fmtUsd(r.tvl_usd));
			if (farm) {
				return headCells + tdr('<b>' + fmtUsd(r.implied_value_usd) + '</b>') + tdr('<b>' + fmtPct(launchOddsFor(r)) + '</b>') +
					tdr(fmtMoneyAbs(e.slice_usd)) + tdr(fmtMoneyAbs(e.fees_usd)) + tdr(fmtMoneyAbs(e.forgone_usd)) +
					tdr('<b>' + fmtMoneyCls(expectedNetFor(r)) + '</b>') + tdr(fmtMoneyCls(e.expected_per_hour_usd)) + tdr(fmtMoneyCls(e.net_usd)) +
					beCell(r) + verdictCell(r) + '</tr>';
			}
			return headCells + tdr(fmtChange(r.change_7d)) + tdr('<b>' + fmtUsd(r.implied_value_usd) + '</b>') +
				tdr(fmtMult(calibratedMultiple(r))) + tdr(r.rank_lo + '–' + r.rank_hi) + tdr('<b>' + fmtPct(launchOddsFor(r)) + '</b>') +
				tdr(fmtMoneyCls(expectedNetFor(r))) + beCell(r) + verdictCell(r) + '</tr>';
		}).join('');
		document.getElementById('boardBody').innerHTML = html || '<tr><td colspan="14" class="sub">No protocol matches the current filters.</td></tr>';
		document.getElementById('countLine').textContent = list.length + ' of ' + DATA.board_size + ' protocols';
	}

	function renderBoard() {
		const cats = categoriesPresent();
		const farm = state.verdict === 'FARM';
		const below = DATA.rows.filter(r => r.tvl_usd < DATA.floor_usd).length;
		const arithFarm = DATA.rows.filter(r => r.verdict === 'FARM' && r.verdict_source === 'arithmetic').length;
		const resFarm = DATA.rows.filter(r => r.verdict === 'FARM' && r.verdict_source === 'research').length;
		const resDiff = DATA.rows.filter(r => r.verdict_source === 'research' && r.verdict !== r.arith_verdict).length;
		const farmDiff = DATA.rows.filter(r => r.verdict === 'FARM' && r.verdict_source === 'research' && r.verdict !== r.arith_verdict).length;
		const note = farm
			? 'FARM-filtered economics ($' + A.deposit_usd.toLocaleString('en-US') + ' / ' + A.horizon_days + 'd / ' + Math.round(A.drop_share * 100) + '% drop): ' + arithFarm + ' non-watchlist rows qualify deterministically (E[net] > 0 &amp; odds &ge; break-even) plus ' + resFarm + ' researched watchlist programs (WL badge). Click any row for reconciliation.'
			: 'Early radar: ' + below + ' of ' + DATA.board_size + ' rows sit below the ' + fmtUsd(DATA.floor_usd) + ' watchlist floor. Implied = value-if-launched (never multiplied by odds). E[net] = odds &times; gross slice &minus; fees &minus; forgone (' + fmtMoneyAbs(A.forgone_usd) + '). Click a row for detail.';
		const boardFoot = '<p class="note board-foot"><b>arith &lt;V&gt; &middot; program</b> marks ' + (farm ? farmDiff + ' FARM' : resDiff + ' watchlist') + ' rows with a verified dated program verdict (2026-11-18) differing from $1,000 arithmetic; full standard-scenario figures remain printed and numerical reconciliation is on each detail page.</p>';
		app.innerHTML = '<div class="shell">' + renderHeader(farm) + renderIntegrityStrip() + (farm ? '' : renderEvidenceBand()) +
			'<section class="controls">' +
			'<input id="q" type="search" placeholder="Search protocol, category, chain or slug" autocomplete="off">' +
			'<select id="catSel" aria-label="Category"><option value="">All categories</option>' +
			cats.map(c => '<option' + (state.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select>' +
			'<select id="verdictSel" aria-label="Verdict"><option value="">All verdicts</option>' +
			['FARM', 'THIN', 'SKIP'].map(v => '<option value="' + v + '"' + (state.verdict === v ? ' selected' : '') + '>' + v + '</option>').join('') + '</select>' +
			'<label class="chk"><input id="wlOnly" type="checkbox"' + (state.wl ? ' checked' : '') + '> Watchlist</label>' +
			'<select id="sortSel" aria-label="Sort">' +
			[['rank', 'Sort: radar rank'], ['enet', 'Sort: E[net] (odds-adj)'], ['ehour', 'Sort: E[$/hour]'], ['odds', 'Sort: launch odds %'], ['implied', 'Sort: implied value'], ['net', 'Sort: if-launch net'], ['tvl', 'Sort: TVL'], ['growth', 'Sort: 7d growth'], ['young', 'Sort: youngest']]
				.map(kv => '<option value="' + kv[0] + '"' + (state.sort === kv[0] ? ' selected' : '') + '>' + kv[1] + '</option>').join('') + '</select>' +
			'<a class="navlink" href="./index.html?view=method">Method &amp; calibration &rarr;</a>' +
			'<span class="count" id="countLine"></span></section>' +
			'<section class="panel board"><div style="display:flex;justify-content:space-between;gap:10px;align-items:baseline;flex-wrap:wrap"><h2>' +
			(farm ? 'FARM economics board (all ' + DATA.verdict_counts.FARM + ' FARM rows)' : 'Pre-token board — ranked by implied value-if-launched') +
			'</h2><span class="note">' + note + '</span></div>' +
			'<div class="table-wrap" style="margin-top:6px"><table><thead id="boardHead"></thead><tbody id="boardBody"></tbody></table></div>' + boardFoot + '</section>' +
			renderFooter() + '</div>';
		app.removeAttribute('aria-busy');
		setAppendix(false);
		const q = document.getElementById('q');
		q.value = state.q;
		q.addEventListener('input', () => { state.q = q.value; syncUrl(); renderBoardRows(); });
		document.getElementById('catSel').addEventListener('change', ev => { state.cat = ev.target.value; syncUrl(); renderBoardRows(); });
		document.getElementById('verdictSel').addEventListener('change', ev => { state.verdict = ev.target.value; syncUrl(); renderBoard(); });
		document.getElementById('wlOnly').addEventListener('change', ev => { state.wl = ev.target.checked; syncUrl(); renderBoardRows(); });
		document.getElementById('sortSel').addEventListener('change', ev => { state.sort = ev.target.value; syncUrl(); renderBoardRows(); });
		document.getElementById('boardBody').addEventListener('click', ev => {
			const tr = ev.target.closest('tr[data-slug]');
			if (tr) location.href = './index.html?detail=' + encodeURIComponent(tr.getAttribute('data-slug'));
		});
		renderBoardRows();
	}

	// detail page
	function peersFor(row) {
		const near = list => list.map(c => ({ c, d: Math.abs(Math.log(c.tvl_usd / row.tvl_usd)) })).sort((a, b) => a.d - b.d).slice(0, 3).map(x => x.c);
		const same = near(DATA.live.filter(c => (c.category || '') === (row.category || '')));
		return same.length ? { list: same, fallback: false } : { list: near(DATA.live), fallback: true };
	}

	const kvCell = (k, v) => '<div class="cell"><div class="k">' + k + '</div><div class="v">' + v + '</div></div>';

	function renderDetail() {
		const row = rowsBySlug[state.detail];
		if (!row) { renderBoard(); return; }
		const e = row.econ;
		const researched = row.verdict_source === 'research';
		const base = row.tvl_usd * row.base_multiple;
		const peers = peersFor(row);
		const peerRows = peers.list.map(c => '<tr><td><b>' + esc(c.name) + '</b></td>' + tdr(fmtUsd(c.tvl_usd)) + tdr(fmtUsd(c.mcap_usd)) + tdr(fmtMult(c.mcap_usd / c.tvl_usd)) + '</tr>').join('');
		const bannerText = researched
			? 'Program: <b>' + esc(row.farm_program) + '</b>. Researched watchlist verdict (2026-11-18); the standardised $1,000 scenario and peer launch-odds arithmetic (' + verdictFromNumbers(row) + ') are printed beside it.'
			: 'Deterministic verdict from printed numbers: fitted peer launch odds ' + fmtPct(launchOddsFor(row)) + ' vs break-even ' + (e.breakeven_pct == null ? 'n/a' : fmtPct(e.breakeven_pct)) + ' -> E[net] ' + fmtMoney2(expectedNetFor(row)) + '.';
		const breakevenCell = e.breakeven_pct == null ? tdr('n/a') : e.breakeven_pct > 100 ? '<td class="r">&gt;100% (costs exceed gross slice)</td>' : tdr(fmtPct(e.breakeven_pct));
		let recon = '';
		if (researched && (row.verdict !== row.arith_verdict || e.expected_net_usd < 0 || e.net_usd < 0)) {
			const t = DATA.sensitivity.turn[row.slug];
			const beTxt = e.breakeven_pct == null ? 'n/a' : fmtPct(e.breakeven_pct);
			const sizeTxt = !t ? '' : t.at10 != null ? ' If-launched net turns positive from ' + fmtFull(t.at10) + ' at 10% drop.' : t.at20 != null ? ' Needs 20% drop to turn positive (from ' + fmtFull(t.at20) + ').' : ' Costs/forgone exceed slice even at 20% drop.';
			recon = '<p class="note" style="margin-top:5px"><b>Reconciliation, in numbers:</b> arithmetic alone rates this row <b>' + row.arith_verdict + '</b> (fitted peer odds ' + fmtPct(e.launch_odds_pct) + ' vs break-even ' + beTxt + ' &rarr; E[net] ' + fmtMoney2(e.expected_net_usd) + ', if-launched net ' + fmtMoney2(e.net_usd) + '). The <b>' + row.verdict + '</b> badge reflects the verified live program above; both numbers stay visible.' + sizeTxt + '</p>';
		}
		const sensBlock = renderSensitivityGrid(row.slug);
		app.innerHTML = '<div class="shell detail">' + renderHeader(true) +
			'<p><a class="back" href="./index.html">&larr; Back to board</a> &middot; <a class="back" href="./index.html?view=method">Method &amp; calibration</a></p>' +
			'<section class="panel">' +
			'<div class="detail-head"><div><h2 style="font-size:17px">' + esc(row.name) + (row.watchlist ? '<span class="tag">WATCHLIST</span>' : '') + '</h2>' +
			'<span class="slug">' + esc(row.slug) + ' &middot; ' + esc(row.category || 'Uncategorised') + ' &middot; ' + esc(row.chains.join(', ') || 'no chains listed') + '</span></div>' +
			'<div style="text-align:right"><div class="sub">Radar rank</div><div style="font-size:17px;font-weight:800">#' + row.rank + ' <small class="sub">of ' + DATA.board_size + ' (p10–p90 #' + row.rank_lo + '–#' + row.rank_hi + ')</small></div></div></div>' +
			'<div class="banner ' + row.verdict + '"><div class="big">' + row.verdict + '</div><p>' + bannerText + '</p></div>' +
			'<div class="kv">' +
			kvCell('Implied value (if launched)', fmtFull(row.implied_value_usd)) +
			kvCell('Peer launch odds', fmtPct(launchOddsFor(row)) + ' <small>(base ' + fmtPct(LO.base_rate_pct) + ')</small>') +
			kvCell('Odds-adjusted EV', fmtFull(row.odds_ev_usd) + ' <small>(display only)</small>') +
			kvCell('TVL &middot; Eff. multiple', fmtUsd(row.tvl_usd) + ' &middot; ' + fmtMult(calibratedMultiple(row))) +
			kvCell('Range (p25–p75)', fmtUsd(row.range_lo) + ' – ' + fmtUsd(row.range_hi)) +
			kvCell('Age without token', fmtAge(row.age_days) + (row.listed_at ? ' <small>since ' + esc(row.listed_at) + '</small>' : '')) +
			kvCell('Expected net E[net]', fmtMoneyCls(expectedNetFor(row)) + ' <small>(' + fmtMoney2(e.expected_per_hour_usd) + '/h)</small>') +
			kvCell('If-launched net &middot; BE', fmtMoneyCls(e.net_usd) + ' &middot; ' + (e.breakeven_pct == null ? 'n/a' : e.breakeven_pct > 100 ? '&gt;100%' : fmtPct(e.breakeven_pct))) +
			'</div>' +
			'<div class="dgrid">' +
			'<div><h3>Value model &amp; nearest traded peers</h3><div class="eqbox">' +
			'power law &times; cat offset (&times;' + row.cat_offset.toFixed(2) + ') = ' + fmtFull(base) + '<br>' +
			'&times; growth ' + row.growth_multiplier.toFixed(2) + ' (7d ' + (row.change_7d == null ? 'n/a' : row.change_7d.toFixed(1) + '%') + ') &times; maturity ' + row.maturity_multiplier.toFixed(2) + ' = <b>' + fmtFull(row.implied_value_usd) + '</b></div>' +
			'<p class="note">Category: ' + esc(row.category || 'none') + ' (' + row.cat_n + ' live comps). Nearest peers (' + (peers.fallback ? 'nearest by TVL — 0 comps in category' : 'same category') + '):</p>' +
			'<table><thead><tr><th>Peer</th><th class="r">TVL</th><th class="r">Market cap</th><th class="r">Actual x</th></tr></thead><tbody>' + peerRows + '</tbody></table>' +
			(sensBlock ? '<h3 style="margin-top:6px">Sensitivity — ' + esc(row.name) + ' across deposit &amp; drop share</h3>' + sensBlock : '') +
			'</div>' +
			'<div><h3>Farm economics — stated $1,000 / 90d / 10% scenario</h3>' +
			'<table><tbody>' +
			'<tr><td>Gross slice (10% of implied, pro-rata across TVL)</td>' + tdr(fmtMoneyAbs(e.slice_usd)) + '</tr>' +
			'<tr><td>Fitted peer launch odds (cat + age + 7d growth)</td>' + tdr('<b>' + fmtPct(e.launch_odds_pct) + '</b>') + '</tr>' +
			'<tr><td>Odds-adjusted expected slice (odds &times; gross slice)</td>' + tdr(fmtMoneyAbs(e.expected_slice_usd)) + '</tr>' +
			'<tr><td>Fees (' + e.txs + ' txs on ' + esc(e.chain) + ' at $' + e.chain_cost_usd.toFixed(2) + ') + forgone yield (4%/90d)</td>' + tdr('−' + fmtMoneyAbs(e.fees_usd + e.forgone_usd)) + '</tr>' +
			'<tr><td><b>Odds-adjusted expected net E[net] (' + e.hours.toFixed(1) + ' h)</b></td>' + tdr('<b>' + fmtMoneyCls(e.expected_net_usd) + '</b> (' + fmtMoney2(e.expected_per_hour_usd) + '/h)') + '</tr>' +
			'<tr><td>Conditional if-launched net (at 100% launch)</td>' + tdr(fmtMoneyCls(e.net_usd) + ' (' + fmtMoney2(e.per_hour_usd) + '/h)') + '</tr>' +
			'<tr><td>Break-even launch odds (costs / gross slice)</td>' + breakevenCell + '</tr>' +
			'</tbody></table>' + recon +
			'<h3 style="margin-top:6px">Farm plan</h3>' +
			'<ol class="steps">' + row.farm_steps.map(s => '<li>' + esc(s) + '</li>').join('') + '</ol>' +
			(researched ? '<p class="src">Program: ' + esc(row.farm_program) + ' &middot; Source: ' + esc(row.farm_source) + ' (verified 2026-11-18).</p>' : '') +
			'</div></div></section>' + renderFooter() + '</div>';
		app.removeAttribute('aria-busy');
		setAppendix(false);
		window.scrollTo(0, 0);
	}

	// method & calibration page (?view=method)
	function renderMethodPage() {
		const looRows = DATA.validation.map(v => '<tr' + (v.winner ? ' class="win"' : '') + '><td>' + esc(v.id) + ' — ' + esc(v.label) + '</td>' + tdr(v.mean_log10.toFixed(4)) + tdr('&times;' + v.median_fold.toFixed(2)) + '</tr>').join('');
		const catHold = DATA.category_holdout.map(c => '<tr><td>' + esc(c.category) + '</td>' + tdr(c.n) + tdr(c.mean_log10.toFixed(4)) + tdr('&times;' + c.median_fold.toFixed(2)) + '</tr>').join('');
		const auditRows = DATA.classification_audit.map(a => '<tr><td><b>' + esc(a.name) + '</b> (' + esc(a.slug) + ')</td><td>' + esc(a.category || 'none') + '</td><td>' + esc(a.reason) + '</td></tr>').join('');
		const abShip = LO.ablation.find(a => a.status === 'shipped');
		const abDropAge = LO.ablation.find(a => !a.features.includes('age') && a.features.includes('cat') && a.features.includes('growth'));
		const abPlusTvl = LO.ablation.find(a => a.features.includes('log_tvl') && a.features.length > 1);
		const selNote = abShip && abDropAge
			? '<p class="note" style="margin-top:4px"><b>Selection rule:</b> chosen on time-split (out-of-time) holdout' + (abPlusTvl ? ' — shipped leads +log TVL on time-split Brier (' + abShip.time_brier.toFixed(4) + ' vs ' + abPlusTvl.time_brier.toFixed(4) + ', margin ' + Math.abs(abPlusTvl.time_brier - abShip.time_brier).toFixed(4) + ') and time-split AUC (' + abShip.time_auc.toFixed(4) + ' vs ' + abPlusTvl.time_auc.toFixed(4) + ', margin ' + Math.abs(abShip.time_auc - abPlusTvl.time_auc).toFixed(4) + '); on 5-fold CV +log TVL is slightly better (Brier ' + abPlusTvl.kfold_brier.toFixed(4) + ' vs ' + abShip.kfold_brier.toFixed(4) + '), a near-tie overall, so the simpler 3-feature set without log TVL is shipped' : '') + '. Drop-age leads time-split AUC (' + abDropAge.time_auc.toFixed(4) + ') but loses Brier on both holdouts (' + abDropAge.kfold_brier.toFixed(4) + '/' + abDropAge.time_brier.toFixed(4) + '), so it is not selected.</p>'
			: '';
		const calNote = LO.max_decile_dev
			? '<p class="note" style="margin-top:4px"><b>Calibration honesty:</b> max decile deviation D' + LO.max_decile_dev.decile + ' (' + (LO.max_decile_dev.diff_pp >= 0 ? '+' : '') + LO.max_decile_dev.diff_pp.toFixed(1) + 'pp). Odds are shrunk estimates for ranking and EV sign, not exact probabilities.</p>'
			: '';
		app.innerHTML = '<div class="shell">' + renderHeader(true) + renderIntegrityStrip() +
			'<p><a class="back" href="./index.html">&larr; Back to board</a> &middot; <a class="back" href="./index.html?verdict=FARM&amp;sort=enet">FARM economics board</a></p>' +
			'<div class="method-grid">' +
			'<section class="panel"><h2>Value model: 4-cutoff shoot-out &amp; validation</h2>' +
			'<p class="note" style="margin-bottom:5px">' + shootoutSummaryText(false) + '</p>' +
			renderValueShootout() +
			'<h3 style="margin-top:8px">Runtime walk-forward (2 cutoffs, n=' + DATA.pooled_holdout.n + ')</h3>' + renderWalkForward() +
			'<h3 style="margin-top:8px">Leave-one-out, all 10 candidates (n=' + DATA.comps_size + ')</h3>' +
			'<table class="mini-tbl"><thead><tr><th>Candidate</th><th class="r">Mean err</th><th class="r">Med fold</th></tr></thead><tbody>' + looRows + '</tbody></table>' +
			'</section>' +
			'<section class="panel">' + renderOddsExhibit() +
			'<h3 style="margin-top:7px">Launch-odds feature ablation (both holdouts)</h3>' + renderOddsAblation() + selNote +
			'<h3 style="margin-top:7px">Launch-odds calibration deciles (5-fold held-out, n=' + LO.kfold.n + ')</h3>' + renderCalibrationDeciles() + calNote +
			'</section></div>' +
			'<div class="wide-grid">' +
			'<section class="panel"><h2>Sensitivity — deposit size &times; drop share</h2>' + renderSensitivityGrid(null) + '</section>' +
			'<section class="panel"><h2>Holdout by category &amp; classification audit</h2>' +
			'<table class="mini-tbl"><thead><tr><th>Category (n&ge;3)</th><th class="r">Test</th><th class="r">Mean err</th><th class="r">Med fold</th></tr></thead><tbody>' + catHold + '</tbody></table>' +
			'<h3 style="margin-top:8px">Classification audit (3 named corrections)</h3>' +
			'<table class="mini-tbl"><thead><tr><th>Protocol</th><th>Category</th><th>Reason</th></tr></thead><tbody>' + auditRows + '</tbody></table>' +
			'</section></div>' + renderFooter() + '</div>';
		app.removeAttribute('aria-busy');
		setAppendix(true);
		window.scrollTo(0, 0);
	}

	if (state.detail) renderDetail();
	else if (state.view === 'method') renderMethodPage();
	else renderBoard();
})();
