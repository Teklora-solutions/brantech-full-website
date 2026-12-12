// ============================================================
// GitHub Manager & Repository Hub Controller
// ============================================================

let currentGithubRepos = [];
let currentGithubFilter = 'all';
let activeInspectorRepo = null;
let githubCacheTimer = null;
let githubCachePolls = 0;

/**
 * Fetch repositories from GitHub API and initialize dashboard.
 */
async function loadGithubRepos(forceRefresh = false, polling = false) {
    clearTimeout(githubCacheTimer);
    if (!polling) githubCachePolls = 0;
    const list = document.getElementById('githubList');
    const loading = document.getElementById('githubLoading');
    const errorBox = document.getElementById('githubError');
    const emptyBox = document.getElementById('githubEmpty');
    const refreshBtn = document.getElementById('githubRefreshBtn');

    if (!list) return;

    if (errorBox) errorBox.classList.add('hidden');
    if (emptyBox) emptyBox.classList.add('hidden');
    list.innerHTML = '';
    loading.classList.remove('hidden');

    if (refreshBtn && forceRefresh) {
        refreshBtn.innerHTML = `<i class="fas fa-spinner fa-spin mr-2 text-xs"></i>Loading...`;
        refreshBtn.disabled = true;
    }

    try {
        if (forceRefresh) {
            await fetchJson(`${API_BASE}/github/refresh/`, {
                method: 'POST', headers: { 'X-CSRFToken': CSRF_TOKEN, 'Content-Type': 'application/json' },
                body: JSON.stringify({ kind: 'catalogue' }),
            });
        }
        const data = await fetchJson(`${API_BASE}/github/repos/`);
        const status = document.getElementById('githubCacheStatus');
        const cacheInfo = data.cache || {};
        if (status) status.textContent = [
            cacheInfo.updated_at ? `Last updated ${new Date(cacheInfo.updated_at).toLocaleString()}` : 'Preparing saved repository data',
            cacheInfo.refreshing ? 'Updating in the background' : '', cacheInfo.error || '',
        ].filter(Boolean).join(' · ');
        if (cacheInfo.refreshing && githubCachePolls < 20) {
            githubCachePolls += 1;
            githubCacheTimer = setTimeout(() => {
                const section = document.getElementById('githubSync');
                if (section && !section.classList.contains('hidden')) loadGithubRepos(false, true);
            }, 3000);
        }
        currentGithubRepos = (data && data.results) || [];

        // Update Overview Metric Cards & Filters
        updateGithubDashboardMetrics(currentGithubRepos);
        loadGithubAccount();

        if (!currentGithubRepos.length) {
            if (emptyBox) emptyBox.classList.toggle('hidden', Boolean(cacheInfo.refreshing));
            return;
        }

        // Render repositories with active filters and sorting
        filterGithubRepos();

        if (forceRefresh) {
            toast.success('Refresh requested. Saved repositories remain available while it runs.');
        }
    } catch (e) {
        console.error('GitHub Repos Fetch Error:', e);
        if (errorBox) {
            errorBox.classList.remove('hidden');
            const msg = document.getElementById('githubErrorMessage');
            if (msg) msg.textContent = e.message || 'Could not reach GitHub API. Check your GITHUB_ACCESS_TOKEN.';
        }
        toastApiError(e, 'Could not load repositories from GitHub.');
    } finally {
        loading.classList.add('hidden');
        if (refreshBtn) {
            refreshBtn.innerHTML = `<i class="fas fa-rotate mr-2 text-xs"></i>Refresh`;
            refreshBtn.disabled = false;
        }
    }
}

/**
 * Calculate and render top overview statistics.
 */
function updateGithubDashboardMetrics(repos) {
    const totalCount = repos.length;
    const syncedRepos = repos.filter(r => r.is_synced);
    const syncedCount = syncedRepos.length;
    const unsyncedCount = totalCount - syncedCount;
    const ownedCount = repos.filter(r => r.role === 'owner').length;
    const orgCount = repos.filter(r => r.role === 'organization').length;
    const collabCount = repos.filter(r => r.role === 'collaborator').length;
    const staffCount = repos.filter(r => r.role === 'staff' || Boolean(r.staff_member)).length;

    // Calculate total commits tracked across synced projects
    const totalCommits = syncedRepos.reduce((acc, r) => {
        const count = (r.project && r.project.commit_count) ? r.project.commit_count : 0;
        return acc + count;
    }, 0);

    // Update Dashboard Cards
    const elTotal = document.getElementById('statTotalRepos');
    const elOwned = document.getElementById('statOwnedCount');
    const elOrg = document.getElementById('statOrgCount');
    const elCollab = document.getElementById('statCollabCount');
    const elStaff = document.getElementById('statStaffCount');
    const elSynced = document.getElementById('statSyncedProjects');
    const elPercentage = document.getElementById('statSyncPercentage');
    const elCommits = document.getElementById('statTotalCommits');

    if (elTotal) elTotal.textContent = totalCount;
    if (elOwned) elOwned.textContent = `${ownedCount} owned`;
    if (elOrg) elOrg.textContent = `${orgCount} org`;
    if (elCollab) elCollab.textContent = `${collabCount} collab`;
    if (elStaff) elStaff.textContent = `${staffCount} staff`;
    if (elSynced) elSynced.textContent = syncedCount;
    if (elPercentage) {
        const pct = totalCount > 0 ? Math.round((syncedCount / totalCount) * 100) : 0;
        elPercentage.textContent = `${pct}% of total (${syncedCount}/${totalCount})`;
    }
    if (elCommits) elCommits.textContent = totalCommits.toLocaleString();

    // Update Filter Tab Badges
    const bAll = document.getElementById('filterCountAll');
    const bSynced = document.getElementById('filterCountSynced');
    const bUnsynced = document.getElementById('filterCountUnsynced');
    const bOwned = document.getElementById('filterCountOwned');
    const bOrg = document.getElementById('filterCountOrg');
    const bCollab = document.getElementById('filterCountCollab');
    const bStaff = document.getElementById('filterCountStaff');

    if (bAll) bAll.textContent = `(${totalCount})`;
    if (bSynced) bSynced.textContent = `(${syncedCount})`;
    if (bUnsynced) bUnsynced.textContent = `(${unsyncedCount})`;
    if (bOwned) bOwned.textContent = `(${ownedCount})`;
    if (bOrg) bOrg.textContent = `(${orgCount})`;
    if (bCollab) bCollab.textContent = `(${collabCount})`;
    if (bStaff) bStaff.textContent = `(${staffCount})`;

    const bDocs = document.getElementById('filterCountDocs');
    if (bDocs) bDocs.textContent = `(${repos.filter(githubDocsNeedAttention).length})`;
}

/**
 * True when a repo's README / CHANGELOG / ROADMAP / LICENSE check found problems.
 * An 'unknown' check (GitHub could not be asked) is not flagged: it is not a finding.
 */
function githubDocsNeedAttention(repo) {
    return Boolean(repo.docs) && repo.docs.status === 'problems';
}

/**
 * Filter and sort repositories based on user search, active filter tab, and sort selection.
 */
function filterGithubRepos() {
    const list = document.getElementById('githubList');
    const emptyBox = document.getElementById('githubEmpty');
    const searchInput = document.getElementById('githubSearchInput');
    const clearBtn = document.getElementById('githubSearchClear');
    const sortSelect = document.getElementById('githubSortSelect');

    if (!list) return;

    const query = (searchInput ? searchInput.value : '').trim().toLowerCase();
    if (clearBtn) clearBtn.classList.toggle('hidden', query.length === 0);

    let filtered = [...currentGithubRepos];

    // Filter by Tab
    if (currentGithubFilter === 'synced') {
        filtered = filtered.filter(r => r.is_synced);
    } else if (currentGithubFilter === 'unsynced') {
        filtered = filtered.filter(r => !r.is_synced);
    } else if (currentGithubFilter === 'owner') {
        filtered = filtered.filter(r => r.role === 'owner');
    } else if (currentGithubFilter === 'organization') {
        filtered = filtered.filter(r => r.role === 'organization');
    } else if (currentGithubFilter === 'collaborator') {
        filtered = filtered.filter(r => r.role === 'collaborator');
    } else if (currentGithubFilter === 'staff') {
        filtered = filtered.filter(r => r.role === 'staff' || Boolean(r.staff_member));
    } else if (currentGithubFilter === 'docs') {
        filtered = filtered.filter(githubDocsNeedAttention);
    }

    // Filter by Search Query
    if (query) {
        filtered = filtered.filter(r => {
            const name = (r.name || '').toLowerCase();
            const fullName = (r.full_name || '').toLowerCase();
            const desc = (r.description || '').toLowerCase();
            const lang = (r.language || '').toLowerCase();
            const projTitle = (r.project && r.project.title ? r.project.title : '').toLowerCase();
            const staffUser = (r.staff_member && r.staff_member.username ? r.staff_member.username : '').toLowerCase();
            const staffName = (r.staff_member && r.staff_member.staff_name ? r.staff_member.staff_name : '').toLowerCase();
            return name.includes(query) || fullName.includes(query) || desc.includes(query) || lang.includes(query) || projTitle.includes(query) || staffUser.includes(query) || staffName.includes(query);
        });
    }

    // Sort
    const sortVal = sortSelect ? sortSelect.value : 'synced_first';
    filtered.sort((a, b) => {
        if (sortVal === 'synced_first') {
            if (a.is_synced !== b.is_synced) return a.is_synced ? -1 : 1;
            return (a.name || '').toLowerCase().localeCompare((b.name || '').toLowerCase());
        }
        if (sortVal === 'name_asc') {
            return (a.name || '').toLowerCase().localeCompare((b.name || '').toLowerCase());
        }
        if (sortVal === 'commits_desc') {
            const aCommits = (a.project && a.project.commit_count) || 0;
            const bCommits = (b.project && b.project.commit_count) || 0;
            return bCommits - aCommits;
        }
        if (sortVal === 'updated_desc') {
            return new Date(b.updated_at || 0) - new Date(a.updated_at || 0);
        }
        return 0;
    });

    if (!filtered.length) {
        list.innerHTML = '';
        if (emptyBox) emptyBox.classList.remove('hidden');
        updateSelectedCount();
        return;
    }

    if (emptyBox) emptyBox.classList.add('hidden');
    list.innerHTML = filtered.map(repo => renderGithubRepoCard(repo)).join('');
    updateSelectedCount();
}

/**
 * Render an individual repository card HTML.
 */
function renderGithubRepoCard(repo) {
    const isSynced = repo.is_synced;
    const project = repo.project || null;
    const isOwner = repo.role === 'owner';
    const isOrg = repo.role === 'organization';
    const isStaff = repo.role === 'staff' || Boolean(repo.staff_member);
    const roleUpper = (repo.role || (isOrg ? 'organization' : (isStaff ? 'staff' : (isOwner ? 'owner' : 'collaborator')))).toUpperCase();
    const lang = repo.language || null;
    const commitsCount = (project && project.commit_count) || 0;

    // Relative last synced time
    let syncTimeText = '';
    if (isSynced && project && project.last_synced_at) {
        syncTimeText = formatRelativeTime(new Date(project.last_synced_at));
    }

    // Language color helper
    const langColor = getLanguageColor(lang);

    return `
        <div class="bg-surface border ${isSynced ? 'border-emerald-500/30' : 'border-white/10'} hover:border-brand-blue/40 rounded-xl p-5 transition-all group flex flex-col md:flex-row items-start md:items-center justify-between gap-5 shadow-sm">
            
            <!-- Left & Details Area -->
            <div class="flex items-start gap-4 flex-1 min-w-0">
                <!-- Checkbox for batch sync -->
                <div class="pt-1">
                    <input type="checkbox" value="${Number(repo.id)}" data-synced="${isSynced ? 'true' : 'false'}"
                        class="github-repo-check w-5 h-5 bg-surface border-white/20 rounded text-brand-blue cursor-pointer focus:ring-0 focus:ring-offset-0"
                        onchange="updateSelectedCount()">
                </div>

                <div class="flex-1 min-w-0">
                    <!-- Badges Row -->
                    <div class="flex items-center gap-2 mb-2 flex-wrap text-xs">
                        ${isOwner ? `
                            <span class="font-bold px-2 py-0.5 rounded bg-brandBlue/10 text-brand-blue border border-brandBlue/20 uppercase">
                                OWNER
                            </span>
                        ` : (isOrg ? `
                            <span class="font-bold px-2 py-0.5 rounded bg-brandWarm/10 text-brandWarm border border-brandWarm/20 uppercase flex items-center gap-1" title="${escapeHtml(repo.owner_login || 'Organization')}">
                                <i class="fas fa-building text-[10px]"></i>ORGANIZATION
                            </span>
                        ` : (isStaff ? `
                            <span class="font-bold px-2 py-0.5 rounded bg-brandBlue/10 text-brandBlue border border-brandBlue/30 uppercase flex items-center gap-1">
                                <i class="fas fa-user-group text-[10px]"></i>STAFF
                            </span>
                        ` : `
                            <span class="font-bold px-2 py-0.5 rounded bg-gray-800 text-secondaryText uppercase">
                                COLLABORATOR
                            </span>
                        `)}

                        ${repo.staff_member ? `
                            <span class="font-medium px-2 py-0.5 rounded bg-brandBlue/10 text-brandBlue border border-brandBlue/20 flex items-center gap-1" title="Staff member: ${escapeHtml(repo.staff_member.staff_name || '')}">
                                <i class="fab fa-github text-[10px]"></i>@${escapeHtml(repo.staff_member.username)}
                            </span>
                        ` : ''}

                        ${repo.is_private ? `
                            <span class="font-bold px-2 py-0.5 rounded bg-yellow-900/20 text-yellow-400 border border-yellow-500/20">
                                <i class="fas fa-lock mr-1 text-[10px]"></i>Private
                            </span>
                        ` : `
                            <span class="font-bold px-2 py-0.5 rounded bg-brandBlue/10 text-brandBlue border border-brandBlue/20">
                                <i class="fas fa-globe mr-1 text-[10px]"></i>Public
                            </span>
                        `}

                        ${isSynced ? `
                            <span class="font-bold px-2.5 py-0.5 rounded-full bg-brandWarm/10 text-brandWarm border border-brandWarm/30 flex items-center gap-1.5 shadow-sm shadow-emerald-500/10">
                                <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                                Synced Project
                            </span>
                        ` : `
                            <span class="font-medium px-2 py-0.5 rounded bg-gray-800 text-secondaryText">
                                Not Synced
                            </span>
                        `}

                        ${lang ? `
                            <span class="font-medium px-2 py-0.5 rounded bg-surface text-secondaryText border border-white/5 flex items-center gap-1.5">
                                <span class="w-2 h-2 rounded-full" style="background-color: ${langColor};"></span>
                                ${escapeHtml(lang)}
                            </span>
                        ` : ''}

                        ${githubDocsNeedAttention(repo) ? `
                            <button onclick="openGithubInspector(${repo.id}, 'docs')"
                                class="font-bold px-2 py-0.5 rounded bg-amber-900/30 text-amber-300 border border-amber-500/40 flex items-center gap-1.5 hover:bg-amber-900/50 transition-colors"
                                title="${escapeHtml(repo.docs.problems.map(p => p.message).join('\n'))}">
                                <i class="fas fa-triangle-exclamation text-[10px]"></i>${repo.docs.problems.length} doc ${repo.docs.problems.length === 1 ? 'issue' : 'issues'}
                            </button>
                        ` : ''}

                        ${repo.stargazers_count > 0 ? `
                            <span class="text-secondaryText"><i class="fas fa-star text-amber-400 mr-1"></i>${repo.stargazers_count}</span>
                        ` : ''}
                    </div>

                    <!-- Repository Name & External Link -->
                    <div class="flex items-center gap-2.5 flex-wrap">
                        <h3 class="text-lg font-bold ${isSynced ? 'text-emerald-400' : 'text-primaryText'} group-hover:text-brand-blue transition-colors">
                            ${escapeHtml(repo.name)}
                        </h3>
                        <a href="${escapeHtml(safeUrl(repo.html_url))}" target="_blank" rel="noopener noreferrer"
                            class="text-xs text-gray-500 hover:text-primaryText transition-colors" title="View on GitHub">
                            <i class="fas fa-arrow-up-right-from-square"></i>
                        </a>
                    </div>

                    <!-- Description -->
                    <p class="text-sm text-secondaryText mt-1 line-clamp-2 leading-relaxed">
                        ${escapeHtml(repo.description || 'No description provided on GitHub.')}
                    </p>

                    <!-- Connected Project Info Footer (if Synced) -->
                    ${isSynced && project ? `
                        <div class="mt-3 pt-3 border-t border-white/5 flex flex-wrap items-center gap-4 text-xs text-secondaryText">
                            <span class="text-secondaryText flex items-center gap-1.5">
                                <i class="fas fa-folder text-brand-blue"></i>
                                Portfolio Title: <strong class="text-primaryText">${escapeHtml(project.title)}</strong>
                            </span>
                            <span class="flex items-center gap-1.5">
                                <i class="fas fa-code-commit text-purple-400"></i>
                                <strong>${commitsCount}</strong> commits tracked
                            </span>
                            ${syncTimeText ? `
                                <span class="text-gray-500 flex items-center gap-1">
                                    <i class="fas fa-clock text-gray-600"></i>
                                    Synced ${escapeHtml(syncTimeText)}
                                </span>
                            ` : ''}
                            ${project.project_url ? `
                                <a href="${escapeHtml(safeUrl(project.project_url))}" target="_blank" rel="noopener noreferrer"
                                    class="text-brand-blue hover:underline font-medium flex items-center gap-1">
                                    <i class="fas fa-link"></i>Live Demo
                                </a>
                            ` : ''}
                        </div>
                    ` : ''}
                </div>
            </div>

            <!-- Right Action Buttons -->
            <div class="flex items-center gap-2 self-end md:self-center shrink-0 flex-wrap">
                <!-- Inspector Drawer Button -->
                <button onclick="openGithubInspector(${repo.id})"
                    class="bg-surface hover:bg-cardSubtle text-gray-200 hover:text-primaryText border border-white/10 px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors">
                    <i class="fab fa-readme text-brand-blue"></i>
                    <span>README & Details</span>
                </button>

                <!-- Single Sync / Re-sync Button -->
                <button onclick="syncSingleRepo(${repo.id}, this)"
                    class="${isSynced ? 'bg-brandWarm/10 hover:bg-brandWarm/10 text-brandWarm border border-brandWarm/30' : 'bg-brand-blue hover:bg-blue-600 text-white'} px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all">
                    <i class="fas fa-sync-alt text-xs"></i>
                    <span>${isSynced ? 'Re-sync' : 'Sync'}</span>
                </button>

                <!-- Edit Project Button (if Synced) -->
                ${isSynced && project ? `
                    <button onclick="editProjectFromGithub(${project.id})"
                        class="p-2 text-secondaryText hover:text-brandWarm hover:bg-brandWarm/10 rounded-lg transition-colors border border-transparent hover:border-brandWarm/20"
                        title="Edit Project in Portfolio CMS">
                        <i class="fas fa-pen-to-square"></i>
                    </button>
                ` : ''}
            </div>

        </div>
    `;
}

/**
 * Handle tab filtering switch.
 */
function setGithubFilter(filterType, element) {
    currentGithubFilter = filterType;
    document.querySelectorAll('.github-filter-tab').forEach(btn => {
        btn.classList.remove('text-primaryText', 'bg-white/10');
        btn.classList.add('text-secondaryText');
    });
    if (element) {
        element.classList.remove('text-secondaryText');
        element.classList.add('text-primaryText', 'bg-white/10');
    }
    filterGithubRepos();
}

/**
 * Clear search input.
 */
function clearGithubSearch() {
    const input = document.getElementById('githubSearchInput');
    if (input) {
        input.value = '';
        filterGithubRepos();
    }
}

/**
 * Select All / Deselect All Toggle.
 */
function toggleSelectAllRepos(checkbox) {
    const checked = checkbox.checked;
    document.querySelectorAll('.github-repo-check').forEach(cb => {
        cb.checked = checked;
    });
    updateSelectedCount();
}

/**
 * Update the "Sync Selected (X)" button state and counter badge.
 */
function updateSelectedCount() {
    const checkedBoxes = document.querySelectorAll('.github-repo-check:checked');
    const count = checkedBoxes.length;
    const syncBtn = document.getElementById('syncBtn');
    const badge = document.getElementById('selectedCountBadge');
    const selectAllCheckbox = document.getElementById('selectAllCheckbox');

    if (badge) {
        badge.textContent = count;
        badge.classList.toggle('hidden', count === 0);
    }

    if (syncBtn) {
        syncBtn.disabled = count === 0;
    }

    const allBoxes = document.querySelectorAll('.github-repo-check');
    if (selectAllCheckbox && allBoxes.length > 0) {
        selectAllCheckbox.checked = (count === allBoxes.length);
    }
}

/**
 * Sync a single repository.
 */
async function syncSingleRepo(repoId, btnElement = null) {
    let originalHtml = '';
    if (btnElement) {
        originalHtml = btnElement.innerHTML;
        btnElement.innerHTML = `<i class="fas fa-spinner fa-spin mr-1.5"></i>Syncing...`;
        btnElement.disabled = true;
    }

    try {
        const data = await fetchJson(`${API_BASE}/github/sync/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': CSRF_TOKEN },
            body: JSON.stringify({ repo_ids: [repoId] }),
        });

        if (data.synced_count > 0) {
            toast.success(`Repository successfully synced as a TekLora project!`);
        } else if (data.error_count > 0) {
            toast.error(`Sync failed: ${(data.errors || []).join(', ')}`);
        }

        // Refresh list
        await loadGithubRepos(false);

        // If inspector is open on this repo, refresh it too
        if (activeInspectorRepo && activeInspectorRepo.id === repoId) {
            const updated = currentGithubRepos.find(r => r.id === repoId);
            if (updated) openGithubInspector(repoId);
        }
    } catch (e) {
        console.error('Single Sync Error:', e);
        toastApiError(e, 'Could not sync the repository.');
    } finally {
        if (btnElement) {
            btnElement.innerHTML = originalHtml;
            btnElement.disabled = false;
        }
    }
}

/**
 * Batch sync selected repositories.
 */
async function syncSelectedRepos() {
    const repo_ids = Array.from(document.querySelectorAll('.github-repo-check:checked'))
        .map(cb => parseInt(cb.value, 10));

    if (!repo_ids.length) {
        toast.warning('Select at least one repository to sync.');
        return;
    }

    const btn = document.getElementById('syncBtn');
    const original = btn.innerHTML;
    btn.innerHTML = `<i class="fas fa-spinner fa-spin mr-2"></i>Syncing ${repo_ids.length}...`;
    btn.disabled = true;

    try {
        const data = await fetchJson(`${API_BASE}/github/sync/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': CSRF_TOKEN },
            body: JSON.stringify({ repo_ids }),
        });

        const n = data.synced_count;
        toast.success(`Successfully synced ${n} ${n === 1 ? 'repository' : 'repositories'}.`);

        if (data.error_count) {
            toast.warning(`${data.error_count} could not be synced.`, { detail: (data.errors || []).join('\n') });
        }

        await loadGithubRepos(false);
    } catch (e) {
        console.error('Batch Sync Error:', e);
        toastApiError(e, 'Could not sync the selected repositories.');
    } finally {
        btn.innerHTML = original;
        btn.disabled = false;
    }
}

/**
 * Sync all repositories that are already tracked as projects.
 */
async function syncAllTrackedRepos() {
    const tracked = currentGithubRepos.filter(r => r.is_synced).map(r => r.id);
    if (!tracked.length) {
        toast.warning('No synced repositories are currently tracked to re-sync.');
        return;
    }

    const btn = document.getElementById('syncAllTrackedBtn');
    const original = btn.innerHTML;
    btn.innerHTML = `<i class="fas fa-spinner fa-spin mr-2 text-xs"></i>Syncing ${tracked.length}...`;
    btn.disabled = true;

    try {
        const data = await fetchJson(`${API_BASE}/github/sync/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': CSRF_TOKEN },
            body: JSON.stringify({ repo_ids: tracked }),
        });

        toast.success(`Re-synced ${data.synced_count} tracked projects.`);
        await loadGithubRepos(false);
    } catch (e) {
        console.error('Tracked Re-sync Error:', e);
        toastApiError(e, 'Could not re-sync tracked repositories.');
    } finally {
        btn.innerHTML = original;
        btn.disabled = false;
    }
}

// ============================================================
// Slide-over Modal & Inspector (README, Commits, Project Data)
// ============================================================

/**
 * Open the Slide-over Inspector for a repository.
 */
async function openGithubInspector(repoId, initialTab = 'readme') {
    const repo = currentGithubRepos.find(r => r.id === repoId);
    if (!repo) return;

    activeInspectorRepo = repo;
    const modal = document.getElementById('githubInspectorModal');
    if (!modal) return;

    // Header population
    document.getElementById('inspectorRepoName').textContent = repo.name;
    document.getElementById('inspectorRepoDescription').textContent = repo.description || 'No description provided.';
    
    const roleBadge = document.getElementById('inspectorRoleBadge');
    if (roleBadge) {
        roleBadge.textContent = (repo.role || 'owner').toUpperCase();
    }

    const visBadge = document.getElementById('inspectorVisibilityBadge');
    if (visBadge) {
        visBadge.innerHTML = repo.is_private
            ? `<i class="fas fa-lock mr-1"></i>Private`
            : `<i class="fas fa-globe mr-1"></i>Public`;
        visBadge.className = repo.is_private
            ? `text-xs font-bold px-2 py-0.5 rounded bg-yellow-900/20 text-yellow-400 border border-yellow-500/20`
            : `text-xs font-bold px-2 py-0.5 rounded bg-sky-900/20 text-sky-400 border border-sky-500/20`;
    }

    const syncBadge = document.getElementById('inspectorSyncBadge');
    if (syncBadge) {
        syncBadge.innerHTML = repo.is_synced
            ? `<i class="fas fa-check mr-1"></i>Synced to Projects`
            : `Not Synced`;
        syncBadge.className = repo.is_synced
            ? `text-xs font-bold px-2 py-0.5 rounded bg-emerald-900/20 text-emerald-400 border border-emerald-500/20`
            : `text-xs font-medium px-2 py-0.5 rounded bg-gray-800 text-secondaryText`;
    }

    const langBadge = document.getElementById('inspectorLangBadge');
    if (langBadge) {
        if (repo.language) {
            langBadge.textContent = repo.language;
            langBadge.classList.remove('hidden');
        } else {
            langBadge.classList.add('hidden');
        }
    }

    const ghLink = document.getElementById('inspectorGithubLink');
    if (ghLink) ghLink.href = safeUrl(repo.html_url);

    // Commit & Sync sub-header
    const commitCountSpan = document.getElementById('inspectorCommitCount');
    const commitCount = (repo.project && repo.project.commit_count) || 0;
    if (commitCountSpan) {
        commitCountSpan.innerHTML = `<i class="fas fa-code-commit text-brand-blue mr-1.5"></i><strong>${commitCount}</strong> commits recorded`;
    }

    const lastSyncedSpan = document.getElementById('inspectorLastSynced');
    if (lastSyncedSpan) {
        if (repo.is_synced && repo.project && repo.project.last_synced_at) {
            lastSyncedSpan.innerHTML = `<i class="fas fa-clock text-gray-500 mr-1.5"></i>Synced ${formatRelativeTime(new Date(repo.project.last_synced_at))}`;
        } else {
            lastSyncedSpan.innerHTML = `<i class="fas fa-clock text-gray-500 mr-1.5"></i>Never synced`;
        }
    }

    const editBtn = document.getElementById('inspectorEditProjectBtn');
    if (editBtn) {
        editBtn.classList.toggle('hidden', !repo.is_synced || !repo.project);
    }

    const syncBtn = document.getElementById('inspectorSyncBtn');
    if (syncBtn) {
        syncBtn.innerHTML = `<i class="fas fa-sync-alt mr-1.5"></i>${repo.is_synced ? 'Re-sync Repository' : 'Import as Project'}`;
    }

    const docsBadge = document.getElementById('inspectorDocsTabBadge');
    if (docsBadge) {
        const n = githubDocsNeedAttention(repo) ? repo.docs.problems.length : 0;
        docsBadge.textContent = n;
        docsBadge.classList.toggle('hidden', n === 0);
    }

    // Open Modal
    modal.classList.remove('hidden');

    // Switch to initial tab
    switchInspectorTab(initialTab);
}

/**
 * Close Inspector Modal.
 */
function closeGithubInspector() {
    const modal = document.getElementById('githubInspectorModal');
    if (modal) modal.classList.add('hidden');
    activeInspectorRepo = null;
}

/**
 * Switch active inspector tab ('readme', 'commits', 'project').
 */
async function switchInspectorTab(tabName, clickedBtn = null) {
    if (!activeInspectorRepo) return;

    // Update tab button styles
    document.querySelectorAll('.inspector-tab-btn').forEach(b => {
        b.classList.remove('text-brand-blue', 'border-brand-blue');
        b.classList.add('text-secondaryText', 'border-transparent');
    });

    const targetBtn = clickedBtn || document.getElementById(`tabBtn${tabName.charAt(0).toUpperCase() + tabName.slice(1)}`);
    if (targetBtn) {
        targetBtn.classList.remove('text-secondaryText', 'border-transparent');
        targetBtn.classList.add('text-brand-blue', 'border-brand-blue');
    }

    // Switch panels
    document.querySelectorAll('.inspector-tab-panel').forEach(p => p.classList.add('hidden'));

    if (tabName === 'readme') {
        const panel = document.getElementById('inspectorTabContentReadme');
        if (panel) panel.classList.remove('hidden');
        await loadInspectorReadme(activeInspectorRepo);
    } else if (tabName === 'commits') {
        const panel = document.getElementById('inspectorTabContentCommits');
        if (panel) panel.classList.remove('hidden');
        renderInspectorCommits(activeInspectorRepo);
    } else if (tabName === 'project') {
        const panel = document.getElementById('inspectorTabContentProject');
        if (panel) panel.classList.remove('hidden');
        renderInspectorProjectDetails(activeInspectorRepo);
    } else if (tabName === 'docs') {
        const panel = document.getElementById('inspectorTabContentDocs');
        if (panel) panel.classList.remove('hidden');
        renderInspectorDocs(activeInspectorRepo);
    }
}

/**
 * Load and render Markdown README.
 */
async function loadInspectorReadme(repo) {
    const container = document.getElementById('inspectorReadmeContent');
    const loading = document.getElementById('inspectorReadmeLoading');
    const empty = document.getElementById('inspectorReadmeEmpty');

    if (!container) return;

    // Check if we already have cached README
    let readmeText = (repo.project && repo.project.readme_content) ? repo.project.readme_content : null;

    if (readmeText) {
        if (loading) loading.classList.add('hidden');
        if (empty) empty.classList.add('hidden');
        container.innerHTML = renderMarkdown(readmeText);
        return;
    }

    // Otherwise fetch live from API
    if (loading) loading.classList.remove('hidden');
    if (empty) empty.classList.add('hidden');
    container.innerHTML = '';

    try {
        const data = await fetchJson(`${API_BASE}/github/repos/${repo.id}/readme/`);
        if (data && data.pending) {
            container.innerHTML = '<p class="text-sm text-secondaryText">The README is being prepared in the background. Saved data will appear shortly.</p>';
            repo._readmePolls = (repo._readmePolls || 0) + 1;
            if (repo._readmePolls < 15) setTimeout(() => {
                if (activeInspectorRepo && activeInspectorRepo.id === repo.id) loadInspectorReadme(repo);
            }, 2000);
        } else if (data && data.readme) {
            // Save to repo object cache in memory
            if (!repo.project) repo.project = {};
            repo.project.readme_content = data.readme;

            if (empty) empty.classList.add('hidden');
            container.innerHTML = renderMarkdown(data.readme);
        } else {
            if (empty) empty.classList.remove('hidden');
        }
    } catch (e) {
        console.warn('Could not load live README:', e);
        if (empty) empty.classList.remove('hidden');
    } finally {
        if (loading) loading.classList.add('hidden');
    }
}

/**
 * Helper to render Markdown using marked.js with fallback.
 */
function renderMarkdown(rawText) {
    if (!rawText) return '<p class="text-gray-500 italic">No content available.</p>';
    if (typeof marked !== 'undefined' && typeof marked.parse === 'function') {
        return marked.parse(rawText);
    }
    return `<pre class="whitespace-pre-wrap font-mono text-xs text-secondaryText">${escapeHtml(rawText)}</pre>`;
}

/**
 * Render last 10 cached commits inside inspector.
 */
function renderInspectorCommits(repo) {
    const container = document.getElementById('inspectorCommitsList');
    const empty = document.getElementById('inspectorCommitsEmpty');
    const refreshBtn = document.getElementById('inspectorRefreshCommitsBtn');

    if (!container) return;

    const commits = (repo.project && repo.project.cached_commits) || [];

    if (refreshBtn) {
        refreshBtn.classList.toggle('hidden', !repo.is_synced || !repo.project);
    }

    if (!commits.length) {
        container.innerHTML = '';
        if (empty) empty.classList.remove('hidden');
        return;
    }

    if (empty) empty.classList.add('hidden');

    container.innerHTML = commits.map(c => `
        <div class="bg-surface border border-white/5 rounded-lg p-3.5 hover:border-brand-blue/30 transition-colors">
            <div class="flex items-start justify-between gap-3">
                <div class="flex-1 min-w-0">
                    <p class="text-sm font-medium text-primaryText break-words">
                        ${escapeHtml(c.message || 'No commit message')}
                    </p>
                    <div class="flex items-center gap-3 mt-2 text-xs text-secondaryText flex-wrap">
                        <span class="text-secondaryText font-medium flex items-center gap-1">
                            <i class="fas fa-user-circle text-brand-blue"></i>
                            ${escapeHtml(c.author || 'Unknown')}
                        </span>
                        ${c.date ? `
                            <span>&middot;</span>
                            <span class="text-gray-500">${formatRelativeTime(new Date(c.date))}</span>
                        ` : ''}
                        ${(c.additions || c.deletions) ? `
                            <span>&middot;</span>
                            <span class="text-emerald-400 font-mono">+${c.additions || 0}</span>
                            <span class="text-red-400 font-mono">-${c.deletions || 0}</span>
                        ` : ''}
                    </div>
                </div>
                <a href="${escapeHtml(safeUrl(`${repo.html_url}/commit/${c.sha}`))}" target="_blank" rel="noopener noreferrer"
                    class="font-mono text-xs text-brand-blue hover:underline px-2 py-1 bg-brandBlue/10 border border-brandBlue/20 rounded shrink-0"
                    title="View commit on GitHub">
                    ${escapeHtml((c.sha || '').substring(0, 7))}
                </a>
            </div>
        </div>
    `).join('');
}

/**
 * Fetch fresh live commits from GitHub for this project.
 */
async function refreshInspectorCommitsLive() {
    if (!activeInspectorRepo || !activeInspectorRepo.project) return;
    const projectId = activeInspectorRepo.project.id;
    const btn = document.getElementById('inspectorRefreshCommitsBtn');
    const original = btn ? btn.innerHTML : '';

    if (btn) {
        btn.innerHTML = `<i class="fas fa-spinner fa-spin mr-1"></i>Fetching...`;
        btn.disabled = true;
    }

    try {
        await fetchJson(`${API_BASE}/github/refresh/`, {
            method: 'POST', headers: { 'X-CSRFToken': CSRF_TOKEN, 'Content-Type': 'application/json' },
            body: JSON.stringify({ kind: 'repository', repo_id: activeInspectorRepo.id }),
        });
        const data = await fetchJson(`${API_BASE}/projects/${projectId}/commits/`);
        if (data && data.commits) {
            activeInspectorRepo.project.cached_commits = data.commits;
            renderInspectorCommits(activeInspectorRepo);
            toast.success('Refresh requested. Showing saved commits until the update finishes.');
        }
    } catch (e) {
        console.error('Failed to refresh commits:', e);
        toastApiError(e, 'Could not fetch live commits from GitHub.');
    } finally {
        if (btn) {
            btn.innerHTML = original;
            btn.disabled = false;
        }
    }
}

/**
 * Render Project CMS metadata inside inspector.
 */
function renderInspectorProjectDetails(repo) {
    const detailsBox = document.getElementById('inspectorProjectDetailsBox');
    const unsyncedBox = document.getElementById('inspectorProjectUnsyncedBox');

    if (!detailsBox || !unsyncedBox) return;

    if (!repo.is_synced || !repo.project) {
        detailsBox.classList.add('hidden');
        unsyncedBox.classList.remove('hidden');
        return;
    }

    unsyncedBox.classList.add('hidden');
    detailsBox.classList.remove('hidden');

    const p = repo.project;

    detailsBox.innerHTML = `
        <div class="bg-surface border border-white/10 rounded-xl p-5 space-y-4">
            <div class="flex justify-between items-start">
                <div>
                    <span class="text-xs font-bold text-brand-blue uppercase">Portfolio Project #${p.id}</span>
                    <h4 class="text-lg font-bold text-primaryText mt-1">${escapeHtml(p.title)}</h4>
                </div>
                <button onclick="editProjectFromGithub(${p.id})"
                    class="bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors">
                    <i class="fas fa-pen-to-square"></i>Edit in CMS
                </button>
            </div>

            <div>
                <label class="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Short Description</label>
                <p class="text-sm text-secondaryText bg-surface p-3 rounded-lg border border-white/5 leading-relaxed">
                    ${escapeHtml(p.short_description || 'None set.')}
                </p>
            </div>

            <div>
                <label class="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Full Description</label>
                <div class="text-sm text-secondaryText bg-surface p-3 rounded-lg border border-white/5 max-h-48 overflow-y-auto leading-relaxed whitespace-pre-wrap">
                    ${escapeHtml(p.description || 'None set.')}
                </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2">
                <div class="bg-surface p-3 rounded-lg border border-white/5">
                    <span class="text-gray-500 block mb-1">Live Demo URL</span>
                    ${p.project_url ? `
                        <a href="${escapeHtml(safeUrl(p.project_url))}" target="_blank" rel="noopener noreferrer" class="text-brand-blue hover:underline font-medium break-all">
                            ${escapeHtml(p.project_url)}
                        </a>
                    ` : '<span class="text-gray-600">Not configured</span>'}
                </div>
            </div>
        </div>
    `;
}

/**
 * Sync the currently inspected repo.
 */
async function syncCurrentInspectorRepo() {
    if (!activeInspectorRepo) return;
    const btn = document.getElementById('inspectorSyncBtn');
    await syncSingleRepo(activeInspectorRepo.id, btn);
}

/**
 * Jump directly from GitHub Manager into the Project editor in Projects section.
 */
function openLinkedProjectEditor() {
    if (!activeInspectorRepo || !activeInspectorRepo.project) return;
    const projectId = activeInspectorRepo.project.id;
    editProjectFromGithub(projectId);
}

function editProjectFromGithub(projectId) {
    closeGithubInspector();
    showSection('projects');
    if (typeof editProject === 'function') {
        editProject(projectId);
    }
}

// ============================================================
// Utility Helpers
// ============================================================

function formatRelativeTime(date) {
    if (!(date instanceof Date) || isNaN(date.getTime())) return '';
    const now = new Date();
    const diffSecs = Math.floor((now - date) / 1000);

    if (diffSecs < 60) return 'just now';
    const diffMins = Math.floor(diffSecs / 60);
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 30) return `${diffDays}d ago`;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function getLanguageColor(lang) {
    const colors = {
        'TypeScript': '#3178C6',
        'JavaScript': '#F7DF1E',
        'Python': '#3572A5',
        'HTML': '#E34C26',
        'CSS': '#563D7C',
        'Dart': '#00B4AB',
        'Go': '#00ADD8',
        'Rust': '#DEA584',
        'PHP': '#4F5D95',
        'Ruby': '#701516',
        'Java': '#B07219',
        'C++': '#F34B7D',
        'C#': '#178600',
        'Shell': '#89E051',
    };
    return colors[lang] || '#38BDF8';
}


// ============================================================
// Required documents (README / CHANGELOG / ROADMAP / LICENSE)
// ============================================================

const GITHUB_REQUIRED_DOCS = ['README.md', 'CHANGELOG.md', 'ROADMAP.md', 'LICENSE'];

/**
 * Render the Documents tab: what is present, and exactly what is wrong.
 */
function renderInspectorDocs(repo) {
    const box = document.getElementById('inspectorDocsBox');
    if (!box) return;
    const docs = repo.docs;

    if (!docs || docs.status === 'unknown') {
        box.innerHTML = `
            <div class="rounded-xl border border-white/10 bg-surface p-5 text-sm text-secondaryText">
                <i class="fas fa-circle-question text-gray-500 mr-2"></i>
                ${escapeHtml((docs && docs.error) || 'The documents of this repository have not been checked.')}
                Use Reload to try again.
            </div>`;
        return;
    }

    const present = docs.present || {};
    const problemsByFile = {};
    docs.problems.forEach(p => { (problemsByFile[p.file] = problemsByFile[p.file] || []).push(p); });

    const rows = GITHUB_REQUIRED_DOCS.map(name => {
        const path = present[name];
        const issues = problemsByFile[name] || [];
        const state = !path ? 'missing' : (issues.length ? 'flawed' : 'ok');
        const icon = state === 'ok'
            ? '<i class="fas fa-circle-check text-emerald-400"></i>'
            : (state === 'flawed'
                ? '<i class="fas fa-triangle-exclamation text-amber-400"></i>'
                : '<i class="fas fa-circle-xmark text-red-400"></i>');
        const label = state === 'ok' ? 'OK' : (state === 'flawed' ? 'Needs fixing' : 'Missing');
        return `
            <div class="rounded-xl border ${state === 'ok' ? 'border-emerald-500/20' : (state === 'flawed' ? 'border-amber-500/30' : 'border-red-500/30')} bg-surface p-4">
                <div class="flex items-center justify-between gap-3">
                    <div class="flex items-center gap-2.5 min-w-0">
                        ${icon}
                        <span class="font-semibold text-primaryText">${escapeHtml(name)}</span>
                        ${path && path !== name ? `<span class="text-xs text-gray-500 truncate">found as ${escapeHtml(path)}</span>` : ''}
                    </div>
                    <span class="text-xs font-semibold ${state === 'ok' ? 'text-emerald-400' : (state === 'flawed' ? 'text-amber-300' : 'text-red-400')}">${label}</span>
                </div>
                ${issues.map(p => `
                    <div class="mt-3 pl-6 border-l border-white/10 text-sm">
                        <p class="text-gray-200">${escapeHtml(p.message)}</p>
                        <p class="text-gray-500 text-xs mt-1"><span class="text-secondaryText font-medium">Fix:</span> ${escapeHtml(p.fix)}</p>
                    </div>`).join('')}
            </div>`;
    }).join('');

    const roadmap = docs.roadmap;
    const summary = roadmap
        ? `<p class="text-xs text-gray-500">Roadmap: ${roadmap.milestones} milestone(s), <strong class="text-secondaryText">${roadmap.open_tasks}</strong> open task(s) ready to assign, ${roadmap.done_tasks} done.</p>`
        : '';
    const head = docs.ok
        ? `<div class="rounded-xl border border-brandWarm/20 bg-brandWarm/10 p-4 text-sm text-brandWarm"><i class="fas fa-circle-check mr-2"></i>All four documents are present and follow the standard.</div>`
        : `<div class="rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 text-sm text-amber-200"><i class="fas fa-triangle-exclamation mr-2"></i>${docs.empty_repo ? 'This repository is empty. ' : ''}${docs.problems.length} ${docs.problems.length === 1 ? 'problem' : 'problems'} found. The format is defined in docs/specs/2026-10-20-repo-docs-standard-spec.md.</div>`;

    box.innerHTML = head + rows + summary;
}

/**
 * Show whose GitHub token this is: a personal account or an organisation.
 */
async function loadGithubAccount() {
    const banner = document.getElementById('githubAccountBanner');
    if (!banner) return;
    try {
        const a = await fetchJson(`${API_BASE}/github/account/`);
        if (a.pending) {
            banner.textContent = a.cache && a.cache.error ? a.cache.error : 'Account details are updating in the background.';
            banner.classList.remove('hidden');
            return;
        }
        const kind = a.is_organization ? 'an organisation' : 'a personal account';
        const orgs = (a.organizations || []).length
            ? `Member of ${a.organizations.map(o => `<strong class="text-gray-200">${escapeHtml(o)}</strong>`).join(', ')}.`
            : 'Not a member of any organisation.';
        const mismatch = a.username_matches ? '' : `
            <p class="mt-2 text-amber-300 text-xs"><i class="fas fa-triangle-exclamation mr-1.5"></i>GITHUB_USERNAME is set to ${escapeHtml(a.configured_username)}, but the token belongs to ${escapeHtml(a.login)}.</p>`;
        banner.innerHTML = `
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-secondaryText">
                <i class="fab fa-github text-secondaryText"></i>
                <span>The key is a ${escapeHtml(a.token_kind)} for ${kind}:
                    <strong class="text-primaryText">${escapeHtml(a.login)}</strong>.</span>
                <span>${orgs}</span>
            </div>
            <p class="mt-1 text-xs text-gray-500">A personal access token always belongs to a person's account, even when it reaches an organisation's repositories. For an organisation-owned key use a fine-grained token with the organisation as resource owner, or a GitHub App.</p>
            ${mismatch}`;
        banner.classList.remove('hidden');
    } catch (e) {
        console.warn('GitHub account lookup failed:', e);
        banner.classList.add('hidden');
    }
}
