// ==UserScript==
// @name         Themis -> Librus (liniowe wpisywanie ocen)
// @namespace    themis-librus-grades
// @version      1.5
// @description  Pobiera wyniki list z Themis i wpisuje oceny liniowo (0% -> 1, 100% -> 6) z kategorią, opisem i wykluczaniem dowolnych uczniów
// @match        https://themis.ii.uni.wroc.pl/*/ranks*
// @match        https://synergia.librus.pl/oceny/dodaj_seryjnie/*
// @grant        GM.setValue
// @grant        GM.getValue
// ==/UserScript==

(function () {
    'use strict';

    // Skala liniowa 0% -> 1, 100% -> 6 (16 równych stopni).
    // Indeks 9/15 = 60% -> dokładnie '4'.
    const GRADES = [
        '1', '1+',
        '2-', '2', '2+',
        '3-', '3', '3+',
        '4-', '4', '4+',
        '5-', '5', '5+',
        '6-', '6'
    ];

    const STORAGE_DATA_KEY = 'themis_librus_payload_v1';
    const STORAGE_MAP_KEY = 'themis_librus_mapping_v1';
    const STORAGE_EXCLUDED_KEY = 'themis_librus_excluded_v1';

    function calcLinearGrade(points, maxPoints) {
        if (!maxPoints || maxPoints <= 0) return '1';
        const ratio = Math.max(0, Math.min(1, points / maxPoints));
        const idx = Math.round(ratio * (GRADES.length - 1));
        return GRADES[idx];
    }

    function normalizeText(str) {
        return (str || '')
            .toLowerCase()
            .replace(/\u00a0/g, ' ')
            .replace(/ł/g, 'l')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9\s]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function escapeAttr(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    async function getMapping() {
        try {
            const raw = await GM.getValue(STORAGE_MAP_KEY, '{}');
            return JSON.parse(raw || '{}');
        } catch {
            return {};
        }
    }

    async function saveMapping(map) {
        await GM.setValue(STORAGE_MAP_KEY, JSON.stringify(map));
    }

    async function getExcluded() {
        try {
            const raw = await GM.getValue(STORAGE_EXCLUDED_KEY, '{}');
            return JSON.parse(raw || '{}');
        } catch {
            return {};
        }
    }

    async function saveExcluded(excl) {
        await GM.setValue(STORAGE_EXCLUDED_KEY, JSON.stringify(excl));
    }

    async function loadPayload() {
        try {
            const raw = await GM.getValue(STORAGE_DATA_KEY, '');
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }

    // =========================================================================
    // 1. CZĘŚĆ DLA THEMIS
    // =========================================================================
    if (location.hostname === 'themis.ii.uni.wroc.pl') {
        initThemis();
    }

    function parseThemisPage() {
        const select = document.querySelector('#subtitle select');
        const listName = select && select.selectedIndex >= 0
            ? select.options[select.selectedIndex].textContent.trim()
            : document.title.trim();

        const problemRows = document.querySelectorAll('#ranks-problems table tr');
        const userCells = document.querySelectorAll('#ranks-users td.ranks-username');
        const statCells = document.querySelectorAll('#ranks-users td.ranks-userstats');

        const students = [];
        const count = Math.min(userCells.length, statCells.length);

        for (let i = 0; i < count; i++) {
            const link = userCells[i].querySelector('a');
            if (!link) continue;

            const href = link.getAttribute('href') || '';
            const loginMatch = href.match(/\/status\/([^,/]+)/);
            const login = loginMatch ? decodeURIComponent(loginMatch[1]) : link.textContent.trim();
            const displayName = link.textContent.trim();

            const ptsEl = statCells[i].querySelector('.ranks-points');
            const totEl = statCells[i].querySelector('.ranks-total');

            const pointsInTime = ptsEl ? parseFloat(ptsEl.textContent.replace(/\s+/g, '')) || 0 : 0;
            const totClean = totEl ? totEl.textContent.replace(/[()\s]/g, '') : '';
            const pointsTotal = totClean !== '' ? (parseFloat(totClean) || 0) : pointsInTime;

            students.push({ login, displayName, pointsInTime, pointsTotal });
        }

        const detectedMax = problemRows.length > 0
            ? problemRows.length
            : Math.max(1, ...students.map(s => Math.max(s.pointsInTime, s.pointsTotal)));

        return { listName, detectedMax, students };
    }

    function initThemis() {
        const subtitle = document.querySelector('#subtitle');
        if (!subtitle || !document.querySelector('#ranks-users')) return;

        const parsed = parseThemisPage();
        const isQuiz = normalizeText(parsed.listName).includes('kartkowk');
        const defaultMode = isQuiz ? 'lateQuiz' : 'lateHalf';

        const panel = document.createElement('div');
        panel.style.cssText = [
            'margin: 10px 0 14px 0',
            'padding: 10px 14px',
            'background: #f4f7fb',
            'border: 1px solid #b8cce4',
            'border-radius: 6px',
            'font-family: sans-serif',
            'font-size: 13px',
            'display: flex',
            'flex-wrap: wrap',
            'align-items: center',
            'gap: 12px'
        ].join(';');

        panel.innerHTML = `
            <strong>Themis → Librus:</strong>
            <label>
                Opis:
                <input id="tl-desc" type="text" value="${escapeAttr(parsed.listName)}" style="width:150px; margin-left:4px;">
            </label>
            <label>
                Tryb punktów:
                <select id="tl-mode" style="margin-left:4px;">
                    <option value="lateHalf" ${defaultMode === 'lateHalf' ? 'selected' : ''}>W terminie + spóźnione × 0.5</option>
                    <option value="lateQuiz" ${defaultMode === 'lateQuiz' ? 'selected' : ''}>Kartkówka: spóźnione × 0.6 (maks = 4)</option>
                    <option value="inTime">Tylko w terminie</option>
                    <option value="total">Łącznie ze spóźnionymi (× 1.0)</option>
                </select>
            </label>
            <label>
                Maks. pkt:
                <input id="tl-max" type="number" min="1" step="1" value="${parsed.detectedMax}" style="width:60px; margin-left:4px;">
            </label>
            <button id="tl-copy-btn" type="button" style="padding:5px 12px; cursor:pointer; background:#2b6cb0; color:#fff; border:none; border-radius:4px; font-weight:bold;">
                Kopiuj oceny do Librusa (${parsed.students.length} osób)
            </button>
            <button id="tl-preview-btn" type="button" style="padding:5px 10px; cursor:pointer;">
                Podgląd ocen
            </button>
            <span id="tl-status" style="color:#2f855a; font-weight:bold;"></span>
            <div id="tl-preview" style="display:none; width:100%; margin-top:8px; max-height:260px; overflow:auto; background:#fff; border:1px solid #cbd5e0; padding:6px;"></div>
        `;

        subtitle.insertAdjacentElement('afterend', panel);

        const descInp = panel.querySelector('#tl-desc');
        const modeSel = panel.querySelector('#tl-mode');
        const maxInp = panel.querySelector('#tl-max');
        const statusEl = panel.querySelector('#tl-status');
        const previewEl = panel.querySelector('#tl-preview');

        function buildPayload() {
            const listName = descInp.value.trim() || parsed.listName;
            const mode = modeSel.value;
            const maxPoints = parseFloat(maxInp.value) || parsed.detectedMax;
            const items = parsed.students.map(s => {
                const latePts = Math.max(0, s.pointsTotal - s.pointsInTime);
                let pts = s.pointsInTime;
                if (mode === 'lateHalf') {
                    pts = Math.round((s.pointsInTime + latePts * 0.5) * 100) / 100;
                } else if (mode === 'lateQuiz') {
                    pts = Math.round((s.pointsInTime + latePts * 0.6) * 100) / 100;
                } else if (mode === 'total') {
                    pts = s.pointsTotal;
                }
                const pct = maxPoints > 0 ? Math.round((pts / maxPoints) * 100) : 0;
                return {
                    login: s.login,
                    displayName: s.displayName,
                    points: pts,
                    maxPoints,
                    pct,
                    grade: calcLinearGrade(pts, maxPoints)
                };
            });
            return {
                listName,
                mode,
                maxPoints,
                savedAt: new Date().toLocaleString('pl-PL'),
                items
            };
        }

        function renderPreview() {
            const payload = buildPayload();
            const rows = payload.items.map(it =>
                `<tr>
                    <td style="padding:2px 8px; border-bottom:1px solid #eee;">${it.displayName} <span style="color:#718096;">(${it.login})</span></td>
                    <td style="padding:2px 8px; border-bottom:1px solid #eee; text-align:right;">${it.points} / ${it.maxPoints} (${it.pct}%)</td>
                    <td style="padding:2px 8px; border-bottom:1px solid #eee; text-align:center; font-weight:bold;">${it.grade}</td>
                </tr>`
            ).join('');
            previewEl.innerHTML = `<table style="width:100%; border-collapse:collapse; font-size:12px;">
                <thead><tr><th style="text-align:left; padding:3px 8px;">Uczeń (login)</th><th style="text-align:right; padding:3px 8px;">Punkty</th><th style="padding:3px 8px;">Ocena</th></tr></thead>
                <tbody>${rows}</tbody>
            </table>`;
        }

        panel.querySelector('#tl-copy-btn').addEventListener('click', async () => {
            const payload = buildPayload();
            await GM.setValue(STORAGE_DATA_KEY, JSON.stringify(payload));
            statusEl.textContent = `✓ Zapisano „${payload.listName}” (${payload.items.length} osób, maks. ${payload.maxPoints} pkt) — przejdź do Librusa!`;
            if (previewEl.style.display !== 'none') renderPreview();
        });

        panel.querySelector('#tl-preview-btn').addEventListener('click', () => {
            if (previewEl.style.display === 'none') {
                renderPreview();
                previewEl.style.display = 'block';
            } else {
                previewEl.style.display = 'none';
            }
        });

        modeSel.addEventListener('change', () => { if (previewEl.style.display !== 'none') renderPreview(); });
        maxInp.addEventListener('input', () => { if (previewEl.style.display !== 'none') renderPreview(); });
    }

    // =========================================================================
    // 2. CZĘŚĆ DLA LIBRUS SYNERGIA
    // =========================================================================
    if (location.hostname === 'synergia.librus.pl') {
        initLibrus();
    }

    function getLibrusStudents() {
        const rows = document.querySelectorAll('#tabela_ocen tr[data-user_id]');
        const list = [];
        rows.forEach(tr => {
            const userId = tr.getAttribute('data-user_id');
            const nameSpan = tr.querySelector('td:nth-child(2) > div > span');
            const gradeInput = tr.querySelector('input.inputocena');
            const commentInput = tr.querySelector('textarea.komentarz_cls');
            if (!userId || !nameSpan || !gradeInput) return;

            const fullName = nameSpan.textContent.replace(/\u00a0/g, ' ').trim();
            const norm = normalizeText(fullName);
            const words = norm.split(' ').filter(Boolean);
            const surname = words[0] || '';
            const firstName = words[1] || '';

            list.push({ userId, fullName, norm, surname, firstName, gradeInput, commentInput, tr });
        });
        return list;
    }

    function autoSelectCategory(listName) {
        const sel = document.getElementById('zaco');
        if (!sel) return null;

        const normName = normalizeText(listName);
        let targetKeyword = 'zadanie';
        if (normName.includes('kartkowk')) {
            targetKeyword = 'kartkowka';
        } else if (normName.includes('sprawdzian')) {
            targetKeyword = 'sprawdzian';
        } else if (normName.includes('list')) {
            targetKeyword = 'zadanie';
        }

        const opts = Array.from(sel.options);
        const found = opts.find(o => normalizeText(o.textContent) === targetKeyword)
            || opts.find(o => normalizeText(o.textContent).includes(targetKeyword));

        if (found) {
            sel.disabled = false;
            sel.value = found.value;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            return found.textContent.trim();
        }
        return null;
    }

    function matchStudents(librusStudents, themisItems, mapping, excluded) {
        const matched = new Map();
        const usedLogins = new Set();

        const activeLibrus = librusStudents.filter(s => !excluded[s.userId]);
        const librusById = new Map(activeLibrus.map(s => [s.userId, s]));

        for (const t of themisItems) {
            const mappedUid = mapping[t.login];
            if (mappedUid && librusById.has(mappedUid) && !matched.has(mappedUid)) {
                matched.set(mappedUid, { librus: librusById.get(mappedUid), themis: t, via: 'mapowanie' });
                usedLogins.add(t.login);
            }
        }

        for (const l of activeLibrus) {
            if (matched.has(l.userId) || !l.surname || !l.firstName) continue;
            const candidates = themisItems.filter(t => {
                if (usedLogins.has(t.login)) return false;
                const tw = normalizeText(t.displayName).split(' ');
                return tw.includes(l.surname) && tw.includes(l.firstName);
            });
            if (candidates.length === 1) {
                matched.set(l.userId, { librus: l, themis: candidates[0], via: 'imię+nazwisko' });
                usedLogins.add(candidates[0].login);
            }
        }

        const surnameCounts = new Map();
        for (const l of activeLibrus) {
            if (l.surname) surnameCounts.set(l.surname, (surnameCounts.get(l.surname) || 0) + 1);
        }
        for (const l of activeLibrus) {
            if (matched.has(l.userId) || !l.surname || surnameCounts.get(l.surname) !== 1) continue;
            const candidates = themisItems.filter(t => {
                if (usedLogins.has(t.login)) return false;
                const tw = normalizeText(t.displayName).split(' ').filter(Boolean);
                return tw.includes(l.surname);
            });
            if (candidates.length === 1) {
                matched.set(l.userId, { librus: l, themis: candidates[0], via: 'nazwisko' });
                usedLogins.add(candidates[0].login);
            }
        }

        return { matched, usedLogins };
    }

    function ensureCommentsVisible(listName) {
        const cb = document.getElementById('czykomentarze');
        if (cb) {
            cb.disabled = false;
            cb.checked = true;
        }
        const wi2 = document.getElementById('wi2');
        if (wi2) wi2.style.display = '';
        document.querySelectorAll('#tabela_ocen td.komentarz').forEach(td => {
            td.style.display = '';
        });
        const globalComment = document.getElementById('komentarzGlobal');
        if (globalComment && listName) {
            globalComment.value = listName;
        }
    }

    function clearRow(librusStudent) {
        librusStudent.gradeInput.value = '';
        librusStudent.gradeInput.style.backgroundColor = '';
        librusStudent.gradeInput.style.borderColor = '';
        librusStudent.gradeInput.dispatchEvent(new Event('input', { bubbles: true }));
        librusStudent.gradeInput.dispatchEvent(new Event('change', { bubbles: true }));
        if (librusStudent.commentInput) {
            librusStudent.commentInput.value = '';
        }
    }

    function setGradeInRow(librusStudent, grade, commentText, options, isAutoOne = false) {
        const inp = librusStudent.gradeInput;
        if (!options.overwrite && inp.value.trim() !== '') {
            return false;
        }
        inp.value = grade;
        if (isAutoOne) {
            inp.style.backgroundColor = '#fff5f5';
            inp.style.borderColor = '#e53e3e';
        } else {
            inp.style.backgroundColor = '#e6fffa';
            inp.style.borderColor = '#319795';
        }
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));

        if (options.fillComments && librusStudent.commentInput) {
            librusStudent.commentInput.value = commentText;
            librusStudent.commentInput.dispatchEvent(new Event('input', { bubbles: true }));
            librusStudent.commentInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return true;
    }

    function initLibrus() {
        const table = document.querySelector('#tabela_ocen');
        if (!table) return;

        let hasFilledOnce = false;

        const panel = document.createElement('div');
        panel.style.cssText = [
            'margin: 12px 0',
            'padding: 12px 14px',
            'background: #f0f7ff',
            'border: 1px solid #90cdf4',
            'border-radius: 6px',
            'font-family: sans-serif',
            'font-size: 13px',
            'text-align: left'
        ].join(';');

        table.parentElement.insertBefore(panel, table);

        function syncRowExcludeButtons(excluded) {
            getLibrusStudents().forEach(s => {
                let btn = s.tr.querySelector('.tl-row-excl-btn');
                if (!btn) {
                    btn = document.createElement('button');
                    btn.type = 'button';
                    btn.tabIndex = -1;
                    btn.className = 'ui-button tl-row-excl-btn';
                    btn.style.cssText = 'margin-left:6px; padding:1px 6px; font-size:11px; cursor:pointer; border:1px solid #cbd5e0; border-radius:3px; background:#fff;';
                    s.gradeInput.insertAdjacentElement('afterend', btn);

                    btn.addEventListener('click', async (e) => {
                        e.preventDefault();
                        const excl = await getExcluded();
                        if (excl[s.userId]) {
                            delete excl[s.userId];
                        } else {
                            excl[s.userId] = true;
                            clearRow(s);
                        }
                        await saveExcluded(excl);
                        syncRowExcludeButtons(excl);
                        if (hasFilledOnce) {
                            await runFill();
                        }
                    });
                }

                if (excluded[s.userId]) {
                    btn.textContent = 'Przywróć';
                    btn.title = 'Uczeń wykluczony z kursu — kliknij aby przywrócić';
                    btn.style.color = '#2b6cb0';
                    btn.style.borderColor = '#90cdf4';
                    s.tr.style.opacity = '0.45';
                } else {
                    btn.textContent = '✕';
                    btn.title = 'Wyklucz ucznia z kursu (nie wpisuj ocen, nawet jeśli jest w rankingu)';
                    btn.style.color = '#c53030';
                    btn.style.borderColor = '#feb2b2';
                    s.tr.style.opacity = '';
                }
            });
        }

        async function renderPanel(reportHtml = '') {
            const payload = await loadPayload();
            const mapping = await getMapping();
            const excluded = await getExcluded();

            syncRowExcludeButtons(excluded);

            const modeLabels = {
                lateHalf: 'w terminie + spóźnione ×0.5',
                lateQuiz: 'kartkówka: spóźnione ×0.6 (maks = 4)',
                total: 'łącznie',
                inTime: 'tylko w terminie'
            };

            const infoText = payload
                ? `Załadowano z Themis: <strong>${payload.listName}</strong> (${payload.items.length} osób, maks. ${payload.maxPoints} pkt, tryb: ${modeLabels[payload.mode] || payload.mode}, zapisano: ${payload.savedAt})`
                : `<span style="color:#c53030;">Brak skopiowanych wyników. Otwórz ranking listy na Themisie i kliknij „Kopiuj oceny do Librusa”.</span>`;

            panel.innerHTML = `
                <div style="margin-bottom:8px;">${infoText}</div>
                <div style="display:flex; flex-wrap:wrap; align-items:center; gap:10px;">
                    <button id="tl-fill-btn" type="button" class="ui-button" ${payload ? '' : 'disabled'} style="padding:6px 14px; cursor:pointer; background:#2b6cb0; color:#fff; border:none; border-radius:4px; font-weight:bold;">
                        Wpisz oceny z Themisa
                    </button>
                    <button id="tl-clear-btn" type="button" class="ui-button" style="padding:6px 10px; cursor:pointer;">
                        Wyczyść pola
                    </button>
                    <button id="tl-reset-map-btn" type="button" class="ui-button" style="padding:6px 10px; cursor:pointer;">
                        Resetuj nicki (${Object.keys(mapping).length})
                    </button>
                    <label style="cursor:pointer;">
                        <input id="tl-auto-one" type="checkbox" checked> Wpisz 1 brakującym z kursu
                    </label>
                    <label style="cursor:pointer;">
                        <input id="tl-comments" type="checkbox" checked> Wpisz opis
                    </label>
                    <label style="cursor:pointer;">
                        <input id="tl-comments-pts" type="checkbox"> Dopisz pkt
                    </label>
                    <label style="cursor:pointer;">
                        <input id="tl-overwrite" type="checkbox"> Nadpisz pola
                    </label>
                </div>
                <div id="tl-report" style="margin-top:10px;">${reportHtml}</div>
            `;

            panel.querySelector('#tl-fill-btn').addEventListener('click', (e) => {
                e.preventDefault();
                runFill();
            });

            panel.querySelector('#tl-clear-btn').addEventListener('click', (e) => {
                e.preventDefault();
                hasFilledOnce = false;
                getLibrusStudents().forEach(clearRow);
                panel.querySelector('#tl-report').innerHTML = '<em>Wyczyszczono pola ocen i komentarzy.</em>';
            });

            panel.querySelector('#tl-reset-map-btn').addEventListener('click', async (e) => {
                e.preventDefault();
                if (confirm('Usunąć wszystkie zapamiętane powiązania loginów Themis z uczniami Librusa?')) {
                    await saveMapping({});
                    await renderPanel('<em>Wyczyszczono zapamiętane mapowanie nicków.</em>');
                }
            });
        }

        async function runFill() {
            const payload = await loadPayload();
            if (!payload) return;

            hasFilledOnce = true;

            const options = {
                autoOne: panel.querySelector('#tl-auto-one').checked,
                fillComments: panel.querySelector('#tl-comments').checked,
                includePoints: panel.querySelector('#tl-comments-pts').checked,
                overwrite: panel.querySelector('#tl-overwrite').checked
            };

            const chosenCategory = autoSelectCategory(payload.listName);
            if (options.fillComments) {
                ensureCommentsVisible(payload.listName);
            }

            const librusStudents = getLibrusStudents();
            const mapping = await getMapping();
            const excluded = await getExcluded();
            const mappedUserIds = new Set(Object.values(mapping));

            syncRowExcludeButtons(excluded);

            const { matched, usedLogins } = matchStudents(librusStudents, payload.items, mapping, excluded);

            let filledMatched = 0;
            let filledOnes = 0;

            matched.forEach(({ librus, themis }) => {
                const comment = options.includePoints
                    ? `${payload.listName} (${themis.points}/${themis.maxPoints} pkt, ${themis.pct}%)`
                    : payload.listName;
                if (setGradeInRow(librus, themis.grade, comment, options, false)) {
                    filledMatched++;
                }
            });

            const unmatchedActive = librusStudents.filter(l => !excluded[l.userId] && !matched.has(l.userId));
            const excludedInClass = librusStudents.filter(l => excluded[l.userId]);

            if (options.autoOne) {
                unmatchedActive.forEach(l => {
                    const comment = options.includePoints
                        ? `${payload.listName} (brak na liście)`
                        : payload.listName;
                    if (setGradeInRow(l, '1', comment, options, true)) {
                        filledOnes++;
                    }
                });
            }

            const unmatchedThemis = payload.items.filter(t => !usedLogins.has(t.login));

            let html = `<div style="color:#2f855a; font-weight:bold; margin-bottom:6px;">
                ✓ Wpisano oceny z Themisa: ${filledMatched} | Automatyczne „1” (brak na liście): ${filledOnes} | Pominięci (nie z kursu): ${excludedInClass.length}
                ${chosenCategory ? ` | Kategoria: <u>${chosenCategory}</u>` : ''}
            </div>`;

            if (unmatchedActive.length > 0) {
                const optionsHtml = ['<option value="">-- wybierz konto z Themisa --</option>']
                    .concat(unmatchedThemis.map(t =>
                        `<option value="${t.login}">${t.displayName} (${t.login}) — ${t.points}/${t.maxPoints} pkt → ${t.grade}</option>`
                    )).join('');

                const rowsHtml = unmatchedActive.map(l => {
                    const knownInCourse = mappedUserIds.has(l.userId);
                    const badge = knownInCourse
                        ? `<span style="color:#c53030; font-size:11px; margin-left:4px;">(ma przypisany nick, brak w rankingu)</span>`
                        : '';
                    return `
                        <tr data-uid="${l.userId}">
                            <td style="padding:3px 6px;">${l.fullName}${badge}</td>
                            <td style="padding:3px 6px;">
                                ${unmatchedThemis.length > 0 ? `<select class="tl-map-select" data-uid="${l.userId}" style="max-width:300px;">${optionsHtml}</select>` : '<em style="color:#718096;">brak wolnych kont</em>'}
                            </td>
                            <td style="padding:3px 6px; white-space:nowrap;">
                                ${unmatchedThemis.length > 0 ? `<button type="button" class="ui-button tl-bind-btn" data-uid="${l.userId}" style="padding:2px 8px; cursor:pointer;">Zapamiętaj i wpisz</button>` : ''}
                                <button type="button" class="ui-button tl-exclude-btn" data-uid="${l.userId}" style="padding:2px 8px; cursor:pointer; margin-left:4px; color:#c53030;">
                                    Nie z kursu (wyklucz)
                                </button>
                            </td>
                        </tr>
                    `;
                }).join('');

                html += `
                    <details open style="margin-top:6px; background:#fff; border:1px solid #ecc94b; padding:8px; border-radius:4px;">
                        <summary style="cursor:pointer; font-weight:bold; color:#975a16;">
                            Brak w rankingu / niedopasowani w tej klasie (${unmatchedActive.length}):
                        </summary>
                        <table style="margin-top:6px; border-collapse:collapse; font-size:12px;">
                            <tbody>${rowsHtml}</tbody>
                        </table>
                    </details>
                `;
            }

            if (excludedInClass.length > 0) {
                const exclRows = excludedInClass.map(l => `
                    <span style="display:inline-flex; align-items:center; gap:4px; background:#edf2f7; padding:2px 8px; border-radius:12px; margin:2px 4px 2px 0; font-size:12px;">
                        ${l.fullName}
                        <button type="button" class="ui-button tl-unexclude-btn" data-uid="${l.userId}" style="border:none; background:none; color:#2b6cb0; cursor:pointer; font-weight:bold; padding:0 2px;" title="Przywróć do kursu">✕</button>
                    </span>
                `).join('');

                html += `
                    <details style="margin-top:6px; background:#fff; border:1px solid #cbd5e0; padding:8px; border-radius:4px;">
                        <summary style="cursor:pointer; color:#4a5568;">
                            Wykluczeni uczniowie w tej klasie (${excludedInClass.length}) — kliknij ✕ aby przywrócić
                        </summary>
                        <div style="margin-top:6px;">${exclRows}</div>
                    </details>
                `;
            }

            const reportEl = panel.querySelector('#tl-report');
            reportEl.innerHTML = html;

            reportEl.querySelectorAll('.tl-bind-btn').forEach(btn => {
                btn.addEventListener('click', async (e) => {
                    e.preventDefault();
                    const uid = btn.getAttribute('data-uid');
                    const sel = reportEl.querySelector(`.tl-map-select[data-uid="${uid}"]`);
                    const login = sel ? sel.value : '';
                    if (!login) return;

                    const map = await getMapping();
                    map[login] = uid;
                    await saveMapping(map);

                    const librusStudent = librusStudents.find(s => s.userId === uid);
                    const themisItem = payload.items.find(t => t.login === login);
                    if (librusStudent && themisItem) {
                        const comment = options.includePoints
                            ? `${payload.listName} (${themisItem.points}/${themisItem.maxPoints} pkt, ${themisItem.pct}%)`
                            : payload.listName;
                        setGradeInRow(librusStudent, themisItem.grade, comment, { ...options, overwrite: true }, false);
                        await runFill();
                    }
                });
            });

            reportEl.querySelectorAll('.tl-exclude-btn').forEach(btn => {
                btn.addEventListener('click', async (e) => {
                    e.preventDefault();
                    const uid = btn.getAttribute('data-uid');
                    const excl = await getExcluded();
                    excl[uid] = true;
                    await saveExcluded(excl);

                    const librusStudent = librusStudents.find(s => s.userId === uid);
                    if (librusStudent) clearRow(librusStudent);
                    await runFill();
                });
            });

            reportEl.querySelectorAll('.tl-unexclude-btn').forEach(btn => {
                btn.addEventListener('click', async (e) => {
                    e.preventDefault();
                    const uid = btn.getAttribute('data-uid');
                    const excl = await getExcluded();
                    delete excl[uid];
                    await saveExcluded(excl);
                    await runFill();
                });
            });
        }

        renderPanel();
    }
})();
