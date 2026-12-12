/* Mail client for the panel's Inbox section. Every value that came from an
 * email is untrusted: text goes through escapeHtml(), and HTML bodies only
 * ever render inside a sandboxed iframe with scripts off and a CSP that
 * blocks everything but inline styles and remote images. */
(function () {
    'use strict';

    const MAIL_API = `${API_BASE}/messaging/mail`;
    const state = {
        boxes: null,
        box: 'me',
        filter: 'inbox',
        person: '',
        q: '',
        page: 1,
        threads: [],
        openId: null,
        open: null,
        // {thread, message} while the compose modal is forwarding.
        forward: null,
    };

    const $ = (id) => document.getElementById(id);

    // Match messaging/mailbox.py; the server checks again.
    const MAX_FILES = 10;
    const MAX_BYTES = 20 * 1024 * 1024;
    const BLOCKED = /\.(ade|adp|apk|app|bat|cab|chm|cmd|com|cpl|dll|dmg|exe|hta|ins|isp|jar|js|jse|lib|lnk|mde|msc|msi|msp|mst|pif|ps1|scr|sct|shb|sys|vb|vbe|vbs|vxd|wsc|wsf|wsh)$/i;
    // Files picked per form. A file input's list cannot be edited, so the
    // picks are kept here and the input is cleared after each choice.
    const picked = new WeakMap();

    function fileSize(bytes) {
        if (bytes == null) return '';
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }

    function filesOf(form) {
        if (!picked.has(form)) picked.set(form, []);
        return picked.get(form);
    }

    function renderPicked(form) {
        const list = form.querySelector('[data-attach-list]');
        const files = filesOf(form);
        list.classList.toggle('hidden', !files.length);
        list.innerHTML = files.map((f, i) => `
            <span class="inline-flex items-center gap-2 max-w-full text-xs pl-2 pr-1 py-1 rounded-lg bg-white/5 border border-white/10 text-secondaryText">
                <i class="fas fa-paperclip text-gray-500"></i>
                <span class="truncate max-w-[12rem] sm:max-w-[16rem]" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</span>
                <span class="text-gray-500 shrink-0">${fileSize(f.size)}</span>
                <button type="button" data-attach-remove="${i}" class="w-5 h-5 rounded text-gray-500 hover:text-primaryText hover:bg-white/10" aria-label="Remove ${escapeHtml(f.name)}"><i class="fas fa-times text-[10px]"></i></button>
            </span>`).join('');
    }

    function addFiles(form, chosen) {
        const files = filesOf(form);
        for (const f of chosen) {
            if (BLOCKED.test(f.name)) {
                toast.error(`${f.name} can't be attached: mail providers block this file type. Zip it or share a link.`);
                continue;
            }
            if (files.length >= MAX_FILES) {
                toast.error(`Attach at most ${MAX_FILES} files.`);
                break;
            }
            const total = files.reduce((n, x) => n + x.size, 0) + f.size;
            if (total > MAX_BYTES) {
                toast.error(`${f.name} would take the attachments over 20 MB. Share larger files as a link.`);
                continue;
            }
            files.push(f);
        }
        renderPicked(form);
    }

    function clearFiles(form) {
        picked.set(form, []);
        renderPicked(form);
    }

    function wireAttachments(form) {
        const input = form.querySelector('[data-attach-input]');
        form.querySelector('[data-attach-btn]').addEventListener('click', () => input.click());
        input.addEventListener('change', () => {
            addFiles(form, [...input.files]);
            input.value = '';
        });
        form.querySelector('[data-attach-list]').addEventListener('click', (e) => {
            const btn = e.target.closest('[data-attach-remove]');
            if (!btn) return;
            filesOf(form).splice(Number(btn.dataset.attachRemove), 1);
            renderPicked(form);
        });
    }

    // JSON without files; multipart with them, so text-only mail is unchanged.
    function postMail(url, form, fields) {
        const files = filesOf(form);
        if (!files.length) return post(url, fields);
        const data = new FormData();
        Object.entries(fields).forEach(([k, v]) => data.append(k, v));
        files.forEach((f) => data.append('attachments', f, f.name));
        return fetchJson(url, {
            method: 'POST',
            headers: { 'X-CSRFToken': CSRF_TOKEN },
            body: data,
        });
    }

    function post(url, body) {
        return fetchJson(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': CSRF_TOKEN },
            body: JSON.stringify(body || {}),
        });
    }

    function when(iso) {
        const d = new Date(iso);
        const now = new Date();
        if (d.toDateString() === now.toDateString()) {
            return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
        const opts = { month: 'short', day: 'numeric' };
        if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
        return d.toLocaleDateString([], opts);
    }

    function fullWhen(iso) {
        const d = new Date(iso);
        const opts = { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
        if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
        return d.toLocaleString([], opts);
    }

    function initial(text) {
        return escapeHtml(((text || '?').trim().charAt(0) || '?').toUpperCase());
    }

    // --- mailboxes ------------------------------------------------------

    function boxEntries() {
        const b = state.boxes;
        const entries = [];
        if (b.me) {
            entries.push({ key: 'me', label: 'Inbox', icon: 'fa-inbox', unread: b.me.unread, group: b.me.address });
            entries.push({ key: 'sent', label: 'Sent', icon: 'fa-paper-plane', group: b.me.address });
        }
        b.shared.forEach((s) => entries.push({
            key: s.mailbox,
            label: s.mailbox === 'other' ? 'Unmatched' : `${s.mailbox}@`,
            icon: s.mailbox === 'other' ? 'fa-question' : 'fa-users',
            unread: s.unread,
            group: 'Shared',
            title: s.address,
        }));
        if (b.all_mail) {
            entries.push({ key: 'all', label: 'All mail', icon: 'fa-eye', group: 'Oversight' });
        }
        if (b.manage_limits) {
            entries.push({ key: 'limits', label: 'Sending limits', icon: 'fa-gauge', group: 'Oversight' });
        }
        return entries;
    }

    // The mailboxes live in the sidebar while Mail is open. They reuse the
    // panel nav's classes, so the collapsed sidebar shows them as icons.
    function renderBoxes() {
        const entries = boxEntries();
        let lastGroup = null;
        $('mailBoxes').innerHTML = entries.map((e) => {
            const header = e.group !== lastGroup
                ? `<div class="sidebar-header pt-4 pb-1 px-4 text-[11px] font-semibold uppercase tracking-wider text-gray-600 truncate">${escapeHtml(e.group)}</div>`
                : '';
            lastGroup = e.group;
            const active = e.key === state.box;
            return `${header}
                <button type="button" data-box="${escapeHtml(e.key)}" title="${escapeHtml(e.title || e.label)}"
                    class="nav-item w-full flex items-center px-4 py-2.5 text-sm font-medium rounded-lg text-left transition-colors ${active ? 'active' : 'text-secondaryText hover:text-primaryText hover:bg-white/5'}">
                    <i class="fas ${e.icon} w-6 text-center mr-3"></i>
                    <span class="nav-label flex-1 truncate">${escapeHtml(e.label)}</span>
                    ${e.unread ? `<span class="nav-label text-[11px] font-semibold ml-2 ${active ? '' : 'text-brand-blue'}">${e.unread}</span>` : ''}
                </button>`;
        }).join('');

        const current = entries.find((e) => e.key === state.box);
        $('mailBoxTitle').textContent = current ? current.label : 'Mail';
        const b = state.boxes;
        const shared = b.shared.find((x) => x.mailbox === state.box);
        $('mailBoxAddress').textContent = (state.box === 'me' || state.box === 'sent') && b.me ? b.me.address
            : shared && shared.mailbox !== 'other' ? shared.address
            : '';

        const person = $('mailPerson');
        const showPerson = state.box === 'all';
        person.classList.toggle('hidden', !showPerson);
        $('mailRefresh').classList.toggle('ml-auto', !showPerson);
        if (showPerson && !person.options.length) {
            person.innerHTML = '<option value="">Everyone</option>' + b.people.map((p) =>
                `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('');
        }

        renderQuota(b.quota);
        $('mailNoHandle').classList.toggle('hidden', !!b.me);
        $('mailComposeBtn').disabled = !(b.me || b.shared.some((x) => x.can_send));

        const totalUnread = (b.me ? b.me.unread : 0) + b.shared.reduce((n, x) => n + x.unread, 0);
        updateNavBadge(totalUnread);
    }

    function quotaText(q) {
        if (!q) return '';
        if (q.limit === 0) return 'Sending suspended';
        return `${q.used} of ${q.limit}`;
    }

    function renderQuota(q) {
        const box = $('mailQuota');
        box.classList.toggle('hidden', !q);
        if (!q) return;
        $('mailQuotaText').textContent = quotaText(q);
        const pct = q.limit ? Math.min(100, Math.round((q.used / q.limit) * 100)) : 100;
        const bar = $('mailQuotaBar');
        bar.style.width = `${pct}%`;
        bar.className = `h-full rounded-full ${pct >= 100 ? 'bg-red-500' : pct >= 80 ? 'bg-yellow-400' : 'bg-brand-blue'}`;
    }

    // --- sending limits (manage_mail_limits) --------------------------------

    function showLimitsView(show) {
        $('mailLimitsView').classList.toggle('hidden', !show);
        $('mailClient').classList.toggle('hidden', show);
        $('mailClient').classList.toggle('flex', !show);
    }

    function renderLimits(data) {
        $('mailDefaultLimit').value = data.default_daily_limit;
        $('mailMonthlyCap').value = data.monthly_cap;
        $('mailMonthText').textContent = `${data.month_used} of ${data.monthly_cap}`;
        const pct = data.monthly_cap ? Math.min(100, Math.round((data.month_used / data.monthly_cap) * 100)) : 100;
        const bar = $('mailMonthBar');
        bar.style.width = `${pct}%`;
        bar.className = `h-full rounded-full ${pct >= 100 ? 'bg-red-500' : pct >= 80 ? 'bg-yellow-400' : 'bg-brand-blue'}`;

        $('mailLimitRows').innerHTML = data.people.map((p) => {
            const chip = p.effective === 0
                ? '<span class="ml-2 text-[11px] px-2 py-0.5 rounded-full bg-red-500/10 text-red-400">Suspended</span>'
                : p.used_today >= p.effective
                    ? '<span class="ml-2 text-[11px] px-2 py-0.5 rounded-full bg-yellow-500/10 text-yellow-300">Limit reached</span>'
                    : '';
            return `
                <tr>
                    <td class="px-5 py-3">
                        <p class="text-primaryText">${escapeHtml(p.name)}</p>
                        <p class="text-xs text-gray-500">${escapeHtml(p.address || 'No work address yet')}</p>
                    </td>
                    <td class="px-5 py-3 text-secondaryText whitespace-nowrap">${p.used_today} of ${p.effective}${chip}</td>
                    <td class="px-5 py-3">
                        <input type="number" min="0" max="100000" data-limit-person="${p.id}"
                            value="${p.limit === null ? '' : p.limit}" placeholder="Default (${data.default_daily_limit})"
                            aria-label="Daily limit for ${escapeHtml(p.name)}"
                            class="w-36 bg-surface border border-white/10 rounded-lg px-3 py-1.5 text-sm text-primaryText placeholder-gray-600 focus:outline-none focus:border-brand-blue/60">
                    </td>
                </tr>`;
        }).join('');
    }

    async function loadLimits() {
        try {
            renderLimits(await fetchJson(`${MAIL_API}/limits/`));
        } catch (err) {
            toastApiError(err, 'Could not load the sending limits.');
        }
    }

    function patch(url, body) {
        return fetchJson(url, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': CSRF_TOKEN },
            body: JSON.stringify(body),
        });
    }

    async function savePersonLimit(input) {
        const raw = input.value.trim();
        if (raw === input.defaultValue) return;
        input.disabled = true;
        try {
            renderLimits(await patch(`${MAIL_API}/limits/people/${input.dataset.limitPerson}/`,
                { limit: raw === '' ? null : Number(raw) }));
            toast.success('Limit saved.');
            refreshBoxes();
        } catch (err) {
            toastApiError(err);
            input.disabled = false;
        }
    }

    function updateNavBadge(count) {
        const link = $('nav-inbox');
        if (!link) return;
        let badge = $('navInboxBadge');
        if (!badge) {
            badge = document.createElement('span');
            badge.id = 'navInboxBadge';
            badge.className = 'ml-auto text-[11px] font-semibold bg-brand-blue text-white rounded-full px-2 py-0.5';
            link.appendChild(badge);
        }
        badge.textContent = count > 99 ? '99+' : String(count);
        badge.classList.toggle('hidden', !count);
    }

    function closeMobileDrawer() {
        if (window.innerWidth >= 1024) return;
        $('sidebar')?.classList.add('-translate-x-full');
        $('mobileOverlay')?.classList.add('hidden');
    }

    function exitMail() {
        const section = lastPanelSection || 'dashboard';
        showSection(section);
        history.pushState(null, '', `/admin-panel/?section=${encodeURIComponent(section)}`);
    }

    function selectBox(key) {
        closeMobileDrawer();
        if (key === state.box) return;
        state.box = key;
        if (key === 'limits') {
            closeThread();
            renderBoxes();
            showLimitsView(true);
            loadLimits();
            return;
        }
        showLimitsView(false);
        state.page = 1;
        state.filter = 'inbox';
        closeThread();
        renderBoxes();
        renderFilters();
        loadThreads();
    }

    // --- conversation list ------------------------------------------------

    function renderFilters() {
        const isSent = state.box === 'sent';
        $('mailFilters').querySelectorAll('.mail-filter').forEach((btn) => {
            const active = btn.dataset.filter === state.filter;
            btn.classList.toggle('hidden', isSent);
            btn.className = `mail-filter px-3 py-1 rounded-md text-xs font-medium ${isSent ? 'hidden' : ''} ${active ? 'bg-white/10 text-primaryText' : 'text-gray-500 hover:text-primaryText'}`;
        });
    }

    function threadRow(t) {
        const active = t.id === state.openId;
        const who = t.counterpart_name || t.counterpart_email || '(unknown)';
        const mailboxChip = state.box === 'all'
            ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-secondaryText truncate max-w-[9rem]">${escapeHtml(t.owner ? t.owner : `${t.mailbox}@`)}</span>`
                + (t.deleted ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-red-500/10 text-red-400">Deleted</span>' : '')
            : '';
        return `
            <li>
                <button type="button" data-thread="${t.id}"
                    class="w-full text-left px-4 py-3 flex gap-3 transition-colors ${active ? 'bg-brand-blue/10' : 'hover:bg-white/[0.03]'}">
                    <span class="w-9 h-9 shrink-0 rounded-full bg-brand-blue/15 text-brand-blue font-semibold text-sm flex items-center justify-center">${initial(who)}</span>
                    <span class="flex-1 min-w-0">
                        <span class="flex items-baseline gap-2">
                            <span class="flex-1 truncate text-sm ${t.unread ? 'font-semibold text-primaryText' : 'text-secondaryText'}">${escapeHtml(who)}</span>
                            <span class="text-[11px] shrink-0 ${t.unread ? 'text-brand-blue font-semibold' : 'text-gray-500'}">${escapeHtml(when(t.last_message_at))}</span>
                        </span>
                        <span class="flex items-center gap-2 mt-0.5">
                            ${t.unread ? '<span class="w-1.5 h-1.5 rounded-full bg-brand-blue shrink-0"></span>' : ''}
                            <span class="flex-1 truncate text-[13px] ${t.unread ? 'text-gray-100' : 'text-secondaryText'}">${escapeHtml(t.subject || '(no subject)')}</span>
                            ${t.message_count > 1 ? `<span class="text-[11px] text-gray-500 shrink-0">${t.message_count}</span>` : ''}
                            ${t.has_sent ? '<i class="fas fa-reply text-[10px] text-gray-600 shrink-0" title="Replied"></i>' : ''}
                        </span>
                        <span class="flex items-center gap-2 mt-0.5">
                            ${mailboxChip}
                            <span class="flex-1 truncate text-xs text-gray-500">${escapeHtml(t.snippet)}</span>
                        </span>
                    </span>
                </button>
            </li>`;
    }

    function renderThreads() {
        const list = $('mailThreadList');
        if (!state.threads.length) {
            const empty = state.q ? 'Nothing matches your search.'
                : state.filter === 'archived' ? 'Nothing archived.'
                : state.filter === 'unread' ? 'You are all caught up.'
                : state.filter === 'spam' ? 'No spam.'
                : state.box === 'sent' ? 'Nothing sent yet.'
                : 'No mail here yet.';
            list.innerHTML = `<li class="px-6 py-16 text-center text-sm text-gray-600">${escapeHtml(empty)}</li>`;
            return;
        }
        list.innerHTML = state.threads.map(threadRow).join('');
    }

    async function loadThreads(append) {
        if (state.box === 'limits') return;
        if (!state.boxes || (!state.boxes.me && (state.box === 'me' || state.box === 'sent'))) {
            state.threads = [];
            renderThreads();
            return;
        }
        const params = new URLSearchParams({ box: state.box, page: state.page });
        if (state.filter === 'archived') params.set('archived', '1');
        if (state.filter === 'unread') params.set('unread', '1');
        if (state.filter === 'spam') params.set('spam', '1');
        if (state.q) params.set('q', state.q);
        if (state.box === 'all' && state.person) params.set('person', state.person);
        try {
            const data = await fetchJson(`${MAIL_API}/threads/?${params}`);
            state.threads = append ? state.threads.concat(data.results) : data.results;
            $('mailMore').classList.toggle('hidden', !data.next);
            renderThreads();
        } catch (err) {
            toastApiError(err, 'Could not load mail.');
        }
    }

    async function refreshBoxes() {
        try {
            state.boxes = await fetchJson(`${MAIL_API}/mailboxes/`);
        } catch (err) {
            toastApiError(err, 'Could not load your mailboxes.');
            return false;
        }
        const keys = boxEntries().map((e) => e.key);
        if (!keys.includes(state.box)) state.box = keys[0] || 'me';
        renderBoxes();
        return true;
    }

    // --- reader -----------------------------------------------------------

    const IFRAME_HEAD = '<!doctype html><html><head><meta charset="utf-8">'
        + '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src https: data:; style-src \'unsafe-inline\'; font-src https: data:">'
        + '<base target="_blank">'
        + '<style>html,body{margin:0}body{padding:16px;font:14px/1.55 -apple-system,Segoe UI,Roboto,sans-serif;color:#1f2937;background:#fff;overflow-wrap:anywhere}'
        + 'img{max-width:100%;height:auto}table{max-width:100%}'
        + 'body:not(.show-quoted) .gmail_quote,body:not(.show-quoted) blockquote[type=cite],body:not(.show-quoted) #appendonsend,body:not(.show-quoted) .yahoo_quoted{display:none}</style>'
        + '</head><body>';

    function fitFrame(frame) {
        try {
            // The body, not the document: a document is never shorter than
            // the iframe itself, so it would only ever grow.
            frame.style.height = `${Math.ceil(frame.contentDocument.body.getBoundingClientRect().height) + 2}px`;
        } catch (e) { /* cross-origin never happens with allow-same-origin */ }
    }

    // Plain-text replies carry the whole history under "On ... wrote:" or
    // ">" lines. Hide it behind a toggle, as mail clients do.
    function splitQuoted(text) {
        const lines = (text || '').split('\n');
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (/^On .+wrote:$/.test(line) || /^-{2,}\s*Original Message\s*-{2,}$/i.test(line)
                || (line.startsWith('>') && lines.slice(i).every((l) => !l.trim() || l.trim().startsWith('>')))) {
                return [lines.slice(0, i).join('\n').trimEnd(), lines.slice(i).join('\n')];
            }
        }
        return [text || '', ''];
    }

    function linkify(escaped) {
        return escaped.replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g,
            (url) => `<a href="${url}" target="_blank" rel="noopener noreferrer" class="text-brand-blue hover:underline break-all">${url}</a>`);
    }

    function addressLine(list) {
        return (list || []).map((a) => escapeHtml(a)).join(', ');
    }

    function messageCard(m, index, total) {
        const outgoing = m.direction === 'out';
        const who = m.from_name || m.from_email;
        const hasHtml = !outgoing && m.body_html;
        let body;
        if (hasHtml) {
            body = `<div class="rounded-lg overflow-hidden bg-white"><iframe data-body="${index}" title="Message body" class="w-full block min-h-[80px]" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer"></iframe></div>
                <button type="button" data-quoted-html="${index}" class="mt-2 text-xs text-gray-500 hover:text-primaryText"><i class="fas fa-ellipsis"></i> Show quoted text</button>`;
        } else {
            const [main, quoted] = splitQuoted(m.body_text);
            body = `<div class="text-sm text-gray-200 whitespace-pre-wrap break-words leading-relaxed">${linkify(escapeHtml(main))}</div>`
                + (quoted ? `<button type="button" data-quoted="${index}" class="mt-2 px-2 rounded bg-white/5 text-secondaryText hover:text-primaryText text-xs" title="Show quoted text">•••</button>
                    <div data-quoted-body="${index}" class="hidden mt-2 pl-3 border-l-2 border-white/10 text-sm text-gray-500 whitespace-pre-wrap break-words">${linkify(escapeHtml(quoted))}</div>` : '');
        }
        const attachments = (m.attachments || []).length
            ? `<div class="mt-3 flex flex-wrap gap-2">${m.attachments.map((a) => a.url
                ? `<a href="${escapeHtml(a.url)}" download class="inline-flex items-center gap-2 max-w-full text-xs px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10 text-gray-200 hover:bg-white/10 hover:border-brand-blue/40" title="Download ${escapeHtml(a.name)}">
                        <i class="fas fa-paperclip text-gray-500"></i><span class="truncate max-w-[14rem]">${escapeHtml(a.name)}</span>
                        <span class="text-gray-500 shrink-0">${fileSize(a.size)}</span><i class="fas fa-download text-gray-500"></i></a>`
                : `<span class="inline-flex items-center gap-2 max-w-full text-xs px-2.5 py-1.5 rounded-lg bg-white/5 text-gray-500" title="Received before attachments were kept, so the file is not available"><i class="fas fa-paperclip"></i><span class="truncate max-w-[14rem]">${escapeHtml(a.name)}</span><span class="shrink-0">not kept</span></span>`).join('')}</div>`
            : '';
        const failed = m.status === 'failed' ? '<span class="text-xs text-red-400 ml-2">Not delivered</span>' : '';
        return `
            <article class="rounded-xl border ${outgoing ? 'border-brand-blue/20 bg-brand-blue/[0.04]' : 'border-white/5 bg-surface/60'} p-4">
                <header class="flex items-start gap-3 mb-3">
                    <span class="w-9 h-9 shrink-0 rounded-full ${outgoing ? 'bg-brand-blue text-white' : 'bg-white/10 text-gray-200'} font-semibold text-sm flex items-center justify-center">${initial(who)}</span>
                    <div class="flex-1 min-w-0">
                        <p class="text-sm text-primaryText truncate"><span class="font-semibold">${escapeHtml(who)}</span>
                            ${m.from_name ? `<span class="text-gray-500 text-xs">&lt;${escapeHtml(m.from_email)}&gt;</span>` : ''}${failed}</p>
                        <p class="text-xs text-gray-500 truncate">to ${addressLine(m.to) || 'you'}${m.cc && m.cc.length ? ` · cc ${addressLine(m.cc)}` : ''}${outgoing && m.sent_by ? ` · sent by ${escapeHtml(m.sent_by)}` : ''}</p>
                    </div>
                    <time class="text-xs text-gray-500 shrink-0" title="${escapeHtml(new Date(m.created_at).toLocaleString())}" datetime="${escapeHtml(m.created_at)}">${escapeHtml(fullWhen(m.created_at))}</time>
                </header>
                ${body}
                ${attachments}
                ${canSend() ? `<div class="mt-3 flex justify-end">
                    <button type="button" data-forward="${index}" class="px-3 py-1.5 rounded-lg text-xs text-secondaryText hover:text-primaryText bg-white/5 hover:bg-white/10 flex items-center gap-2"><i class="fas fa-share"></i> Forward</button>
                </div>` : ''}
            </article>`;
    }

    function showReaderOnMobile(show) {
        // Below lg only one of list and reader is visible at a time.
        $('mailListPane').classList.toggle('hidden', show);
        $('mailListPane').classList.toggle('lg:flex', true);
        $('mailReader').classList.toggle('hidden', !show);
        $('mailReader').classList.toggle('flex', show);
    }

    function closeThread() {
        state.openId = null;
        state.open = null;
        $('mailThread').classList.add('hidden');
        $('mailThread').classList.remove('flex');
        $('mailEmpty').classList.remove('hidden');
        showReaderOnMobile(false);
        $('mailReader').classList.add('hidden', 'lg:flex');
    }

    function renderThread(t) {
        $('mailEmpty').classList.add('hidden');
        $('mailThread').classList.remove('hidden');
        $('mailThread').classList.add('flex');
        $('mailThreadSubject').textContent = t.subject || '(no subject)';
        const owner = t.owner ? `${t.owner}'s mailbox` : `shared · ${t.address}`;
        $('mailThreadMeta').textContent = `${t.messages.length} message${t.messages.length === 1 ? '' : 's'} · ${owner}`;

        $('mailThreadActions').classList.toggle('hidden', !t.can_act);
        const archiveBtn = $('mailArchiveBtn');
        archiveBtn.title = t.archived ? 'Move to inbox' : 'Archive';
        archiveBtn.setAttribute('aria-label', archiveBtn.title);
        archiveBtn.innerHTML = `<i class="fas ${t.archived ? 'fa-inbox' : 'fa-box-archive'}"></i>`;
        const spamBtn = $('mailSpamBtn');
        spamBtn.title = t.spam ? 'Not spam' : 'Mark as spam';
        spamBtn.setAttribute('aria-label', spamBtn.title);
        spamBtn.innerHTML = `<i class="fas ${t.spam ? 'fa-circle-check' : 'fa-ban'}"></i>`;
        archiveBtn.classList.toggle('hidden', t.spam);

        const container = $('mailMessages');
        container.innerHTML = t.messages.map((m, i) => messageCard(m, i, t.messages.length)).join('');
        t.messages.forEach((m, i) => {
            const frame = container.querySelector(`iframe[data-body="${i}"]`);
            if (!frame) return;
            frame.addEventListener('load', () => fitFrame(frame));
            frame.srcdoc = IFRAME_HEAD + m.body_html + '</body></html>';
        });
        container.scrollTop = container.scrollHeight;

        $('mailReplyBox').classList.toggle('hidden', !t.can_act);
        $('mailReadOnly').classList.toggle('hidden', t.can_act);
        if (t.can_act) {
            const lastIn = [...t.messages].reverse().find((m) => m.direction === 'in');
            const to = lastIn ? lastIn.from_email : t.counterpart_email;
            $('mailReplyTo').textContent = `Reply to ${to}`;
            $('mailReplyFrom').textContent = `From ${t.address}`;
        } else if (t.deleted) {
            $('mailReadOnly').textContent = 'Deleted from its mailbox. Kept here for oversight.';
        } else {
            $('mailReadOnly').textContent = t.owner
                ? `Read-only: this is ${t.owner}'s mailbox. Only they can reply or file it.`
                : 'Read-only: replying from a shared mailbox needs the handle_inquiries capability.';
        }
    }

    async function openThread(id) {
        // Files picked for a reply belong to that conversation only.
        if (id !== state.openId) clearFiles($('mailReplyForm'));
        state.openId = id;
        renderThreads();
        showReaderOnMobile(true);
        try {
            const t = await fetchJson(`${MAIL_API}/threads/${id}/`);
            if (state.openId !== id) return;
            state.open = t;
            renderThread(t);
            const row = state.threads.find((x) => x.id === id);
            if (row && row.unread && !t.unread) {
                row.unread = false;
                renderThreads();
                refreshBoxes();
            }
        } catch (err) {
            toastApiError(err, 'Could not open that conversation.');
        }
    }

    async function setState(changes) {
        const t = state.open;
        if (!t) return;
        try {
            await post(`${MAIL_API}/threads/${t.id}/state/`, changes);
            if ('archived' in changes) {
                toast.success(changes.archived ? 'Archived.' : 'Moved to inbox.');
            }
            closeThread();
            await refreshBoxes();
            loadThreads();
        } catch (err) {
            toastApiError(err);
        }
    }

    async function toggleSpam() {
        const t = state.open;
        if (!t) return;
        if (!t.spam) {
            const ok = await tkConfirm(
                `Future mail from ${t.counterpart_email || 'this sender'} will go straight to Spam, and their contact-form messages will be dropped.`,
                { title: 'Mark as spam?', confirmText: 'Mark as spam', danger: true });
            if (!ok) return;
        }
        try {
            await post(`${MAIL_API}/threads/${t.id}/state/`, { spam: !t.spam });
            toast.success(t.spam ? 'Moved back to the inbox. The sender is unblocked.' : 'Marked as spam. The sender is blocked.');
            closeThread();
            await refreshBoxes();
            loadThreads();
        } catch (err) {
            toastApiError(err);
        }
    }

    async function deleteThread() {
        const t = state.open;
        if (!t) return;
        const ok = await tkConfirm('It disappears from this mailbox. Administrators can still see it under All mail.',
            { title: 'Delete this conversation?', confirmText: 'Delete', danger: true });
        if (!ok) return;
        try {
            await fetchJson(`${MAIL_API}/threads/${t.id}/delete/`, {
                method: 'POST', headers: { 'X-CSRFToken': CSRF_TOKEN },
            });
            toast.success('Deleted.');
            closeThread();
            await refreshBoxes();
            loadThreads();
        } catch (err) {
            toastApiError(err);
        }
    }

    async function withBusy(form, work, fallback = 'The message was not sent.') {
        const button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        try {
            await work();
        } catch (err) {
            toastApiError(err, fallback);
        } finally {
            button.disabled = false;
        }
    }

    // --- compose ----------------------------------------------------------

    // Mailboxes the user may send from, as compose's From options.
    function sendableBoxes() {
        if (!state.boxes) return [];
        const boxes = [];
        if (state.boxes.me) boxes.push({ value: 'me', label: state.boxes.me.address });
        state.boxes.shared.filter((s) => s.can_send).forEach((s) =>
            boxes.push({ value: s.mailbox, label: `${s.address} (shared)` }));
        return boxes;
    }

    function canSend() {
        return sendableBoxes().length > 0;
    }

    function plainText(m) {
        if ((m.body_text || '').trim()) return m.body_text.trim();
        // DOMParser builds an inert document: nothing in it runs or loads.
        const doc = new DOMParser().parseFromString(m.body_html || '', 'text/html');
        doc.querySelectorAll('style, script, head').forEach((el) => el.remove());
        return (doc.body.innerText || doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
    }

    function setForwardMode(thread, m) {
        const form = $('mailComposeForm');
        state.forward = m ? { thread, message: m } : null;
        $('mailComposeTitle').textContent = m ? 'Forward' : 'New message';
        form.elements.body.required = !m;
        form.elements.body.rows = m ? 4 : 12;
        form.elements.body.placeholder = m ? 'Add a note (optional)' : 'Write your message';
        $('mailForwardBlock').classList.toggle('hidden', !m);
        if (!m) return;

        // Plain text, escaped where it is rendered below.
        const sender = m.from_name ? m.from_name + ' <' + m.from_email + '>' : m.from_email;
        const meta = [
            ['From', sender],
            ['Date', new Date(m.created_at).toLocaleString()],
            ['Subject', m.subject || '(no subject)'],
            ['To', (m.to || []).join(', ')],
        ];
        $('mailForwardMeta').innerHTML = '<span class="block text-secondaryText">Forwarded message</span>'
            + meta.map(([k, v]) => `<span class="block">${k}: ${escapeHtml(v)}</span>`).join('');
        $('mailForwardText').textContent = plainText(m);
        form.elements.subject.value = /^(fwd?|fw):/i.test(m.subject || '') ? m.subject : `Fwd: ${m.subject || ''}`.trim();

        const stored = (m.attachments || []).filter((a) => a.url);
        $('mailForwardFiles').classList.toggle('hidden', !stored.length);
        $('mailForwardBlock').querySelector('[data-forward-files]').innerHTML = stored.map((a) => `
            <label class="inline-flex items-center gap-2 max-w-full text-xs pl-2 pr-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-secondaryText cursor-pointer has-[:checked]:border-brand-blue/40">
                <input type="checkbox" data-keep="${a.id}" checked class="accent-[#3B82F6]">
                <span class="truncate max-w-[12rem] sm:max-w-[16rem]" title="${escapeHtml(a.name)}">${escapeHtml(a.name)}</span>
                <span class="text-gray-500 shrink-0">${fileSize(a.size)}</span>
            </label>`).join('');
    }

    function keptAttachments() {
        return [...$('mailForwardBlock').querySelectorAll('[data-keep]:checked')].map((el) => el.dataset.keep);
    }

    function openForward(index) {
        const t = state.open;
        if (!t) return;
        const form = $('mailComposeForm');
        form.reset();
        clearFiles(form);
        openCompose();
        setForwardMode(t, t.messages[index]);
        // A shared thread goes out from its own address when the user may
        // send from it; otherwise from their own.
        if (sendableBoxes().some((b) => b.value === t.mailbox)) form.elements.from.value = t.mailbox;
        form.elements.to.focus();
    }

    function openCompose() {
        const form = $('mailComposeForm');
        setForwardMode(null, null);
        form.elements.from.innerHTML = sendableBoxes().map((b) =>
            `<option value="${escapeHtml(b.value)}">${escapeHtml(b.label)}</option>`).join('');
        const q = state.boxes.quota;
        $('mailComposeQuota').textContent = q
            ? (q.limit === 0 ? 'Your sending is suspended.' : `${q.remaining} of ${q.limit} recipients left today`)
            : '';
        if (state.boxes.shared.some((s) => s.mailbox === state.box && s.can_send)) {
            form.elements.from.value = state.box;
        }
        const modal = $('mailComposeModal');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        form.elements.to.focus();
    }

    function closeCompose(reset) {
        const modal = $('mailComposeModal');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
        if (reset) {
            $('mailComposeForm').reset();
            clearFiles($('mailComposeForm'));
            setForwardMode(null, null);
        }
    }

    // --- wiring -----------------------------------------------------------

    let wired = false;
    function wire() {
        if (wired) return;
        wired = true;

        $('mailBoxes').addEventListener('click', (e) => {
            const btn = e.target.closest('[data-box]');
            if (btn) selectBox(btn.dataset.box);
        });
        $('mailExit').addEventListener('click', exitMail);
        $('mailFilters').addEventListener('click', (e) => {
            const btn = e.target.closest('.mail-filter');
            if (!btn || btn.dataset.filter === state.filter) return;
            state.filter = btn.dataset.filter;
            state.page = 1;
            renderFilters();
            loadThreads();
        });
        $('mailPerson').addEventListener('change', (e) => {
            state.person = e.target.value;
            state.page = 1;
            loadThreads();
        });
        $('mailRefresh').addEventListener('click', async () => {
            state.page = 1;
            await refreshBoxes();
            loadThreads();
        });
        let searchTimer = null;
        $('mailSearch').addEventListener('input', (e) => {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => {
                state.q = e.target.value.trim();
                state.page = 1;
                loadThreads();
            }, 300);
        });
        $('mailMore').addEventListener('click', () => {
            state.page += 1;
            loadThreads(true);
        });
        $('mailThreadList').addEventListener('click', (e) => {
            const btn = e.target.closest('[data-thread]');
            if (btn) openThread(Number(btn.dataset.thread));
        });
        $('mailBack').addEventListener('click', closeThread);
        $('mailArchiveBtn').addEventListener('click', () => setState({ archived: !state.open.archived }));
        $('mailUnreadBtn').addEventListener('click', () => setState({ unread: true }));
        $('mailSpamBtn').addEventListener('click', toggleSpam);
        $('mailDeleteBtn').addEventListener('click', deleteThread);

        $('mailMessages').addEventListener('click', (e) => {
            const forwardBtn = e.target.closest('[data-forward]');
            if (forwardBtn) {
                openForward(Number(forwardBtn.dataset.forward));
                return;
            }
            const textToggle = e.target.closest('[data-quoted]');
            if (textToggle) {
                $('mailMessages').querySelector(`[data-quoted-body="${textToggle.dataset.quoted}"]`).classList.toggle('hidden');
                return;
            }
            const htmlToggle = e.target.closest('[data-quoted-html]');
            if (htmlToggle) {
                const frame = $('mailMessages').querySelector(`iframe[data-body="${htmlToggle.dataset.quotedHtml}"]`);
                const body = frame.contentDocument.body;
                body.classList.toggle('show-quoted');
                htmlToggle.innerHTML = body.classList.contains('show-quoted')
                    ? '<i class="fas fa-ellipsis"></i> Hide quoted text'
                    : '<i class="fas fa-ellipsis"></i> Show quoted text';
                fitFrame(frame);
            }
        });

        wireAttachments($('mailReplyForm'));
        wireAttachments($('mailComposeForm'));

        $('mailReplyForm').addEventListener('submit', (e) => {
            e.preventDefault();
            const form = e.target;
            const t = state.open;
            withBusy(form, async () => {
                await postMail(`${MAIL_API}/threads/${t.id}/reply/`, form, { body: form.elements.body.value });
                form.reset();
                clearFiles(form);
                toast.success('Sent.');
                await openThread(t.id);
                loadThreads();
                refreshBoxes();
            });
        });

        $('mailLimitRows').addEventListener('change', (e) => {
            const input = e.target.closest('[data-limit-person]');
            if (input) savePersonLimit(input);
        });
        $('mailLimitRows').addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && e.target.matches('[data-limit-person]')) e.target.blur();
        });
        const saveSettings = (form, field) => form.addEventListener('submit', (e) => {
            e.preventDefault();
            withBusy(form, async () => {
                renderLimits(await patch(`${MAIL_API}/limits/`, { [field]: Number(form.elements[field].value) }));
                toast.success('Saved.');
                refreshBoxes();
            }, 'Could not save.');
        });
        saveSettings($('mailDefaultForm'), 'default_daily_limit');
        saveSettings($('mailCapForm'), 'monthly_cap');

        $('mailComposeBtn').addEventListener('click', () => {
            closeMobileDrawer();
            openCompose();
        });
        $('mailComposeModal').addEventListener('click', (e) => {
            if (e.target.id === 'mailComposeModal' || e.target.closest('[data-compose-close]')) closeCompose(false);
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !$('mailComposeModal').classList.contains('hidden')) closeCompose(false);
        });
        $('mailComposeForm').addEventListener('submit', (e) => {
            e.preventDefault();
            const form = e.target;
            withBusy(form, async () => {
                const fields = {
                    from: form.elements.from.value,
                    to: form.elements.to.value,
                    cc: form.elements.cc.value,
                    subject: form.elements.subject.value,
                    body: form.elements.body.value,
                };
                const fwd = state.forward;
                const sent = fwd
                    ? await postMail(`${MAIL_API}/threads/${fwd.thread.id}/forward/`, form,
                        { ...fields, message: fwd.message.id, keep: keptAttachments().join(',') })
                    : await postMail(`${MAIL_API}/compose/`, form, fields);
                closeCompose(true);
                toast.success(fwd ? 'Forwarded.' : 'Sent.');
                state.box = sent.owner ? 'sent' : sent.mailbox;
                state.filter = 'inbox';
                state.page = 1;
                await refreshBoxes();
                renderFilters();
                await loadThreads();
                openThread(sent.id);
            });
        });
    }

    async function loadInbox() {
        wire();
        renderFilters();
        if (!(await refreshBoxes())) return;
        showLimitsView(state.box === 'limits');
        if (state.box === 'limits') loadLimits();
        else loadThreads();
    }

    window.loadInbox = loadInbox;

    // Keep the sidebar badge current on every panel page load, not only
    // when the Inbox section is open.
    document.addEventListener('DOMContentLoaded', () => {
        if (!$('inbox')) return;
        fetchJson(`${MAIL_API}/unread/`).then((d) => updateNavBadge(d.unread)).catch(() => {});
    });
})();
