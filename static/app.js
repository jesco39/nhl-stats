// State
let seasonStatus = { playoffsActive: false, bracketAvailable: false, currentRound: 0 };
let standingsCache = [];
let leagueCapCache = null;
let leagueCapSort = { key: 'rosterCapHit', dir: 'desc' };
let currentTeam = null;      // { abbrev, teamName, teamLogo }
let currentTeamData = null;  // { roster, lines, cap, linesLoading, capLoading, rosterById, contractById, ltirById }
let currentTeamTab = 'lines';
let currentSeries = null;    // { letter, topTeam, botTeam }
let currentGame = null;      // { gameId, gameNumber, away, home }
let navToken = 0;

function nextNavToken() {
    return ++navToken;
}

document.addEventListener('DOMContentLoaded', async () => {
    const startToken = navToken;
    try {
        seasonStatus = await apiFetch('/api/season-status');
        if (seasonStatus.bracketAvailable) {
            document.getElementById('bracket-nav-link').hidden = false;
        }
        if (navToken !== startToken) return;
        if (seasonStatus.playoffsActive) {
            loadBracket();
        } else {
            loadStandings();
        }
    } catch (e) {
        if (navToken !== startToken) return;
        loadStandings();
    }
});

// --- Data Fetching ---

async function apiFetch(path) {
    const resp = await fetch(path);
    if (!resp.ok) {
        const err = new Error(`API error: ${resp.status}`);
        err.status = resp.status;
        throw err;
    }
    return resp.json();
}

async function apiFetchOptional(path) {
    try {
        return await apiFetch(path);
    } catch (e) {
        if (e.status === 404) return null;
        throw e;
    }
}

// --- Team Color Palettes ---

const TEAM_THEMES = {
    ANA: { primary: '#F47A38', secondary: '#B9975B', accent: '#F7935B' },
    BOS: { primary: '#FFB81C', secondary: '#8A795D', accent: '#FFC94D' },
    BUF: { primary: '#1C5EB8', secondary: '#FFB81C', accent: '#6CA8F0' },
    CAR: { primary: '#CE1126', secondary: '#9EA7AD', accent: '#EA6370' },
    CBJ: { primary: '#2C5AA0', secondary: '#CE1126', accent: '#6E9EE0' },
    CGY: { primary: '#D2001C', secondary: '#F1BE48', accent: '#F2646D' },
    CHI: { primary: '#CF0A2C', secondary: '#D4A843', accent: '#EB6072' },
    COL: { primary: '#8A243C', secondary: '#4A8FC7', accent: '#75B4E8' },
    DAL: { primary: '#00843D', secondary: '#A2AAAD', accent: '#4CD188' },
    DET: { primary: '#CE1126', secondary: '#C8D2DC', accent: '#EC6370' },
    EDM: { primary: '#FF4C00', secondary: '#2E66B8', accent: '#FF8547' },
    FLA: { primary: '#C8102E', secondary: '#C89F5C', accent: '#E86677' },
    LAK: { primary: '#9EA7AD', secondary: '#6D7680', accent: '#CFD6DC' },
    MIN: { primary: '#1D6B44', secondary: '#C83E37', accent: '#56BD87' },
    MTL: { primary: '#AF1E2D', secondary: '#3A6FB0', accent: '#E46A76' },
    NJD: { primary: '#CE1126', secondary: '#B0BAC4', accent: '#EA6370' },
    NSH: { primary: '#FFB81C', secondary: '#355A8A', accent: '#FFCA4D' },
    NYI: { primary: '#00539B', secondary: '#F47D30', accent: '#5EA3EC' },
    NYR: { primary: '#1C5EB8', secondary: '#CE1126', accent: '#66A3F0' },
    OTT: { primary: '#C52032', secondary: '#C89F5C', accent: '#E66875' },
    PHI: { primary: '#F74902', secondary: '#B8C2CC', accent: '#FF8049' },
    PIT: { primary: '#FCB514', secondary: '#96A0AA', accent: '#FFC947' },
    SEA: { primary: '#68B8B8', secondary: '#356B7A', accent: '#99D9D9' },
    SJS: { primary: '#007C89', secondary: '#EA7200', accent: '#45BDCB' },
    STL: { primary: '#1A60B0', secondary: '#FCB514', accent: '#63A3EB' },
    TBL: { primary: '#0055A4', secondary: '#B8C8DC', accent: '#5EA2EB' },
    TOR: { primary: '#0052A5', secondary: '#B8C8DC', accent: '#5EA0EB' },
    UTA: { primary: '#6CACE4', secondary: '#9BB0C4', accent: '#8CC4F2' },
    VAN: { primary: '#1C5EA8', secondary: '#28A05B', accent: '#60A2EB' },
    VGK: { primary: '#B4975A', secondary: '#6D7A84', accent: '#D8BE84' },
    WPG: { primary: '#3E78B2', secondary: '#C83E4D', accent: '#76B0E8' },
    WSH: { primary: '#C8102E', secondary: '#3B6EB0', accent: '#EA6476' },
};

const TEAM_THEME_PROPS = [
    '--accent',
    '--accent-hover',
    '--accent-soft',
    '--accent-border',
    '--team-primary',
    '--team-secondary',
    '--team-primary-soft',
    '--team-secondary-soft',
    '--bg-glow-1',
    '--bg-glow-2',
    '--stripe-left',
    '--stripe-center',
    '--stripe-right',
];

function hexToRgba(hex, alpha) {
    if (!hex || typeof hex !== 'string') return `rgba(130, 169, 207, ${alpha})`;
    const clean = hex.replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
        return `rgba(130, 169, 207, ${alpha})`;
    }
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function applyTeamTheme(abbrev) {
    const key = (abbrev || '').toUpperCase();
    const theme = TEAM_THEMES[key];
    if (!theme) {
        clearTeamTheme();
        return;
    }
    const root = document.documentElement.style;
    root.setProperty('--accent', theme.accent);
    root.setProperty('--accent-hover', theme.accent);
    root.setProperty('--accent-soft', hexToRgba(theme.primary, 0.16));
    root.setProperty('--accent-border', hexToRgba(theme.accent, 0.45));
    root.setProperty('--team-primary', theme.primary);
    root.setProperty('--team-secondary', theme.secondary);
    root.setProperty('--team-primary-soft', hexToRgba(theme.primary, 0.16));
    root.setProperty('--team-secondary-soft', hexToRgba(theme.secondary, 0.13));
    root.setProperty('--bg-glow-1', hexToRgba(theme.primary, 0.14));
    root.setProperty('--bg-glow-2', hexToRgba(theme.secondary, 0.09));
    root.setProperty('--stripe-left', theme.primary);
    root.setProperty('--stripe-center', theme.secondary);
    root.setProperty('--stripe-right', theme.primary);
    document.body.classList.add('team-themed');
}

function clearTeamTheme() {
    const root = document.documentElement.style;
    TEAM_THEME_PROPS.forEach(prop => root.removeProperty(prop));
    document.body.classList.remove('team-themed');
}

// --- View Management ---

function showView(view) {
    document.getElementById('standings-view').hidden = view !== 'standings';
    document.getElementById('cap-view').hidden = view !== 'cap';
    document.getElementById('team-view').hidden = view !== 'team';
    document.getElementById('player-view').hidden = view !== 'player';
    document.getElementById('bracket-view').hidden = view !== 'bracket';
    document.getElementById('series-view').hidden = view !== 'series';
    document.getElementById('game-view').hidden = view !== 'game';
    if (view !== 'team' && view !== 'player') {
        clearTeamTheme();
    }
    setActiveNav(view);
}

function setActiveNav(view) {
    let active = '';
    if (view === 'standings') active = 'standings';
    else if (view === 'cap') active = 'cap';
    else if (view === 'bracket' || view === 'series' || view === 'game') active = 'bracket';

    document.querySelectorAll('#site-nav .nav-link').forEach(link => {
        link.classList.toggle('active', link.dataset.view === active);
    });
}

function navigateHome() {
    if (seasonStatus.playoffsActive) {
        loadBracket();
    } else {
        loadStandings();
    }
}

function showLoading(show) {
    document.getElementById('loading').hidden = !show;
}

function setBreadcrumb(parts) {
    const bc = document.getElementById('breadcrumb');
    bc.innerHTML = '';
    parts.forEach((p, i) => {
        if (i > 0) {
            const sep = document.createElement('span');
            sep.className = 'separator';
            sep.textContent = '/';
            bc.appendChild(sep);
        }
        if (p.onClick) {
            const a = document.createElement('a');
            a.href = '#';
            a.textContent = p.label;
            a.onclick = (e) => { e.preventDefault(); p.onClick(); };
            bc.appendChild(a);
        } else {
            const span = document.createElement('span');
            span.className = 'current';
            span.textContent = p.label;
            bc.appendChild(span);
        }
    });
}

// --- Formatting & Safety Helpers ---

function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatCapShort(n) {
    if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
    const num = Number(n);
    const sign = num < 0 ? '-' : '';
    const abs = Math.abs(num);
    if (abs >= 1_000_000) {
        return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
    }
    if (abs >= 1_000) {
        return `${sign}$${Math.round(abs / 1_000)}K`;
    }
    return `${sign}$${abs.toLocaleString('en-US')}`;
}

function formatCapFull(n) {
    if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
    const num = Number(n);
    const sign = num < 0 ? '-' : '';
    return `${sign}$${Math.abs(Math.round(num)).toLocaleString('en-US')}`;
}

function formatCapPct(capHit, ceiling) {
    if (capHit === null || capHit === undefined || !ceiling) return '—';
    return `${((Number(capHit) / Number(ceiling)) * 100).toFixed(1)}%`;
}

function formatHeight(inches) {
    if (!inches) return '';
    const ft = Math.floor(inches / 12);
    const remaining = inches % 12;
    return `${ft}'${remaining}"`;
}

function formatSeason(seasonId) {
    if (!seasonId) return '—';
    const s = String(seasonId);
    if (s.length !== 8) return s;
    return `${s.substring(0, 4)}-${s.substring(6, 8)}`;
}

function formatSeasonEndYear(seasonId) {
    if (!seasonId) return '';
    const s = String(seasonId);
    if (s.length === 8) return s.substring(4, 8);
    return s;
}

function formatDate(dateStr) {
    if (!dateStr) return '—';
    const parsed = dateStr.includes('T') ? new Date(dateStr) : new Date(`${dateStr}T12:00:00`);
    if (Number.isNaN(parsed.getTime())) return dateStr;
    return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function classifyClauses(clauses, activeSeason) {
    if (!Array.isArray(clauses) || clauses.length === 0) return { active: [], future: [] };
    const season = activeSeason ? Number(activeSeason) : null;
    const activeSeen = new Set();
    const futureSeen = new Set();
    const active = [];
    const future = [];

    clauses.forEach(c => {
        if (!c || typeof c.kind !== 'string' || !c.kind) return;
        const from = c.fromSeason != null ? Number(c.fromSeason) : null;
        const to = c.toSeason != null ? Number(c.toSeason) : null;

        let label = c.kind;
        if (c.listSize) {
            label = `${c.kind} (${c.listSize}-team)`;
        }

        if (season !== null) {
            if (to !== null && to < season) {
                return; // expired clause
            }
            if (from !== null && from > season) {
                const futureLabel = `${label} (${formatSeason(from)})`;
                if (!futureSeen.has(futureLabel)) {
                    futureSeen.add(futureLabel);
                    future.push(futureLabel);
                }
                return;
            }
        }

        if (!activeSeen.has(label)) {
            activeSeen.add(label);
            active.push(label);
        }
    });
    return { active, future };
}

function formatClauses(clauses, activeSeason) {
    return classifyClauses(clauses, activeSeason).active;
}

function renderClauseBadges(clauses, activeSeason) {
    const list = formatClauses(clauses, activeSeason);
    if (list.length === 0) return '<span class="muted">—</span>';
    return list.map(lbl => `<span class="badge clause-badge">${escapeHtml(lbl)}</span>`).join('');
}

function computeCapUsed(ceiling, rosterCapHit, deadCapTotal, offRosterCapHit, capSpaceEstimate) {
    if (ceiling && capSpaceEstimate !== null && capSpaceEstimate !== undefined) {
        return Number(ceiling) - Number(capSpaceEstimate);
    }
    return (Number(rosterCapHit) || 0) + (Number(deadCapTotal) || 0) + (Number(offRosterCapHit) || 0);
}

function slugifyPuckpedia(name) {
    return String(name || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

function puckpediaTeamUrl(teamName) {
    const slug = slugifyPuckpedia(teamName);
    return slug ? `https://puckpedia.com/team/${encodeURIComponent(slug)}` : 'https://puckpedia.com';
}

function puckpediaPlayerUrl(playerName) {
    const slug = slugifyPuckpedia(playerName);
    return slug ? `https://puckpedia.com/player/${encodeURIComponent(slug)}` : 'https://puckpedia.com';
}

const FINANCIAL_CONFLICT_FIELDS = new Set([
    'cap_hit_usd',
    'aav_usd',
    'total_usd',
    'term_years',
    'nhl_salary_usd',
]);

function detectContractAnomaly(contract, capCeiling) {
    if (!contract) return null;
    const reasons = [];
    const capHit = contract.capHit != null ? Number(contract.capHit) : null;
    const totalValue = contract.totalValue != null ? Number(contract.totalValue) : null;
    const termYears = contract.termYears != null ? Number(contract.termYears) : null;
    const ceiling = capCeiling != null ? Number(capCeiling) : null;

    if (capHit !== null && !Number.isNaN(capHit)) {
        if (capHit >= 17_500_000) {
            reasons.push('cap hit exceeds $17.5M (verify source figure)');
        } else if (ceiling > 0 && capHit > ceiling * 0.20) {
            reasons.push('cap hit exceeds 20% of salary cap ceiling');
        }
        if (
            String(contract.contractType || '').toUpperCase() !== 'ELC' &&
            capHit > 0 &&
            totalValue > 0 &&
            termYears > 0
        ) {
            const expectedAav = totalValue / termYears;
            const maxVal = Math.max(capHit, expectedAav);
            if (Math.abs(capHit - expectedAav) / maxVal > 0.10) {
                reasons.push(`cap hit (${formatCapShort(capHit)}) differs from total/term (${formatCapShort(expectedAav)})`);
            }
        }
    }

    if (Array.isArray(contract.conflicts) && contract.conflicts.length > 0) {
        const financialConflicts = contract.conflicts.filter(
            f => typeof f === 'string' && FINANCIAL_CONFLICT_FIELDS.has(f.toLowerCase())
        );
        if (financialConflicts.length > 0) {
            reasons.push(`conflicting financial source reports (${financialConflicts.join(', ')})`);
        }
    }

    return reasons.length > 0 ? reasons.join('; ') : null;
}

function assignForwardSlots(players, rosterById) {
    const slots = [null, null, null]; // [LW, C, RW]
    const valid = (players || []).filter(p => p && p.id);
    if (valid.length === 0) return slots;

    // 1. Pick Center first; disambiguate multiple C's by faceoffsTaken from NHL play-by-play
    const centers = valid.filter(p => String(p.position || '').toUpperCase() === 'C');
    let centerPick = null;
    if (centers.length > 1) {
        centerPick = centers[0];
        let bestFo = Number(centerPick.faceoffsTaken || 0);
        for (let i = 1; i < centers.length; i++) {
            const fo = Number(centers[i].faceoffsTaken || 0);
            if (fo > bestFo) {
                bestFo = fo;
                centerPick = centers[i];
            }
        }
    } else if (centers.length === 1) {
        centerPick = centers[0];
    } else {
        let bestFo = 0;
        for (const p of valid) {
            const fo = Number(p.faceoffsTaken || 0);
            if (fo > bestFo) {
                bestFo = fo;
                centerPick = p;
            }
        }
    }
    if (centerPick) {
        slots[1] = centerPick;
    }

    // 2. Place remaining players by natural wing position
    const remaining = valid.filter(p => p !== centerPick);
    const unassigned = [];
    remaining.forEach(p => {
        const pos = String(p.position || '').toUpperCase();
        if ((pos === 'L' || pos === 'LW') && !slots[0]) {
            slots[0] = p;
        } else if ((pos === 'R' || pos === 'RW') && !slots[2]) {
            slots[2] = p;
        } else {
            unassigned.push(p);
        }
    });

    // 3. When both wing slots are open, use handedness if available before fallback order
    const stillUnassigned = [];
    if (unassigned.length > 0 && !slots[0] && !slots[2] && rosterById) {
        unassigned.forEach(p => {
            const shoots = String(rosterById.get(p.id)?.shootsCatches || '').toUpperCase();
            if (shoots === 'L' && !slots[0]) {
                slots[0] = p;
            } else if (shoots === 'R' && !slots[2]) {
                slots[2] = p;
            } else {
                stillUnassigned.push(p);
            }
        });
    } else {
        stillUnassigned.push(...unassigned);
    }

    stillUnassigned.forEach(p => {
        const openIdx = [0, 2, 1].find(i => !slots[i]);
        if (openIdx !== undefined) {
            slots[openIdx] = p;
        }
    });

    return slots;
}

function formatExpiry(contract) {
    if (!contract) return '—';
    const year = formatSeasonEndYear(contract.endSeason);
    const type = contract.expiryType || '';
    if (!year && !type) return '—';
    const badge = type
        ? `<span class="expiry-badge expiry-${escapeHtml(type)}">${escapeHtml(type)}</span>`
        : '';
    return `${escapeHtml(year)}${year && type ? ' ' : ''}${badge}`;
}

function assignDefenseSlots(players, rosterById) {
    const list = (players || []).filter(p => p && p.id);
    if (list.length === 2 && rosterById) {
        const s0 = String(rosterById.get(list[0].id)?.shootsCatches || '').toUpperCase();
        const s1 = String(rosterById.get(list[1].id)?.shootsCatches || '').toUpperCase();
        if (s0 === 'R' && s1 === 'L') {
            return [list[1], list[0]];
        }
    }
    return [list[0] || null, list[1] || null];
}

function renderClinchBadge(code) {
    const normalized = String(code || '').toLowerCase();
    const titles = {
        x: 'Clinched Playoff Spot',
        y: 'Clinched Division',
        z: 'Clinched Conference',
        p: "Presidents' Trophy",
        e: 'Eliminated from Playoff Contention',
    };
    const title = titles[normalized] || 'Playoff Status';
    const cls = normalized === 'e' ? 'eliminated-badge' : 'clinch-badge';
    return `<span class="badge ${cls}" title="${escapeHtml(title)}">${escapeHtml(code)}</span>`;
}

function formatEstimateNote(note) {
    const map = {
        no_bonus_overages: 'excludes performance bonus overages',
        no_recapture: 'excludes recapture penalties',
        partial_coverage: 'partial contract coverage',
    };
    const key = typeof note === 'string' ? note : String(note || '');
    return map[key] || key.replace(/_/g, ' ');
}

function positionLabel(code) {
    const labels = {
        C: 'Center',
        L: 'Left Wing',
        LW: 'Left Wing',
        R: 'Right Wing',
        RW: 'Right Wing',
        D: 'Defense',
        G: 'Goalie',
    };
    return labels[code] || code || '';
}

function teamFromStandings(abbrev) {
    return standingsCache.find(t => t.teamAbbrev?.default === abbrev) || null;
}

function teamLogoUrl(abbrev) {
    const found = teamFromStandings(abbrev);
    if (found && found.teamLogo) return found.teamLogo;
    return `https://assets.nhle.com/logos/nhl/svg/${encodeURIComponent(abbrev)}_dark.svg`;
}

function getInitials(name) {
    if (!name) return '?';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

function playerHeadshotUrl(id, rosterPlayer) {
    if (rosterPlayer && rosterPlayer.headshot) return rosterPlayer.headshot;
    if (id) return `https://assets.nhle.com/mugs/nhl/latest/${id}.png`;
    return '';
}

function renderAvatarHtml(id, name, rosterPlayer) {
    const url = playerHeadshotUrl(id, rosterPlayer);
    const initials = escapeHtml(getInitials(name));
    if (!url) {
        return `<div class="player-avatar">${initials}</div>`;
    }
    return `<div class="player-avatar" data-initials="${initials}"><img src="${escapeHtml(url)}" alt="${escapeHtml(name)}" decoding="async" onerror="this.parentElement.textContent=this.parentElement.dataset.initials"></div>`;
}

function buildCapBarHtml(used, ceiling, floor, large = false) {
    if (!ceiling || used === null || used === undefined) return '';
    const pct = Math.max(0, (Number(used) / Number(ceiling)) * 100);
    const fillPct = Math.min(100, pct);
    const floorPct = floor ? Math.min(100, Math.max(0, (Number(floor) / Number(ceiling)) * 100)) : null;
    let stateClass = '';
    if (pct > 100) stateClass = 'over-cap';
    else if (pct >= 94) stateClass = 'near-cap';

    return `
        <div class="cap-bar-wrap ${large ? 'large' : ''}">
            <div class="cap-bar-fill ${stateClass}" style="width:${fillPct.toFixed(1)}%"></div>
            ${floorPct !== null ? `<div class="cap-bar-floor-tick" style="left:${floorPct.toFixed(1)}%" title="Cap Floor: ${escapeHtml(formatCapShort(floor))}"></div>` : ''}
        </div>
    `;
}

// --- Standings ---

async function loadStandings() {
    const token = nextNavToken();
    currentTeam = null;
    setBreadcrumb([]);
    showView('standings');
    showLoading(true);
    try {
        const data = await apiFetch('/api/standings');
        if (token !== navToken) return;
        standingsCache = data.standings || [];
        renderStandings(standingsCache);
    } catch (e) {
        if (token !== navToken) return;
        document.getElementById('standings-content').innerHTML =
            `<p class="loading">Failed to load standings: ${escapeHtml(e.message)}</p>`;
    } finally {
        if (token === navToken) showLoading(false);
    }
}

function renderStandings(standings) {
    const divisions = {};
    standings.forEach(t => {
        const div = t.divisionName;
        if (!divisions[div]) divisions[div] = [];
        divisions[div].push(t);
    });

    Object.values(divisions).forEach(teams =>
        teams.sort((a, b) => (a.divisionSequence || 99) - (b.divisionSequence || 99) || b.points - a.points || b.wins - a.wins)
    );

    const container = document.getElementById('standings-content');
    container.innerHTML = '';

    const divOrder = ['Atlantic', 'Metropolitan', 'Central', 'Pacific'];
    const conferences = { Atlantic: 'Eastern', Metropolitan: 'Eastern', Central: 'Western', Pacific: 'Western' };
    let lastConf = '';

    divOrder.forEach(divName => {
        const teams = divisions[divName];
        if (!teams) return;

        const conf = conferences[divName];
        if (conf !== lastConf) {
            const confBanner = document.createElement('div');
            confBanner.className = `conf-banner ${conf === 'Western' ? 'conf-west' : 'conf-east'}`;
            confBanner.innerHTML = `
                <div class="conf-banner-bar"></div>
                <h2>${escapeHtml(conf)} Conference</h2>
            `;
            container.appendChild(confBanner);
            lastConf = conf;
        }

        const group = document.createElement('div');
        group.className = 'division-group';
        group.innerHTML = `
            <div class="division-header">
                <h3>${escapeHtml(divName)} Division</h3>
                <span class="playoff-cutline-note">Dashed line = top 3 division playoff spots</span>
            </div>
        `;

        const scroll = document.createElement('div');
        scroll.className = 'table-scroll';

        const table = document.createElement('table');
        table.innerHTML = `
            <thead>
                <tr>
                    <th style="width:40px">#</th>
                    <th class="left">Team</th>
                    <th>GP</th>
                    <th>W</th>
                    <th>L</th>
                    <th>OTL</th>
                    <th>PTS</th>
                    <th>GF</th>
                    <th>GA</th>
                    <th>DIFF</th>
                    <th>STRK</th>
                    <th>L10</th>
                </tr>
            </thead>
            <tbody></tbody>
        `;

        const tbody = table.querySelector('tbody');
        teams.forEach((t, i) => {
            const abbrev = t.teamAbbrev.default;
            const name = t.teamName.default;
            const logo = t.teamLogo;
            const diff = t.goalDifferential;
            const diffClass = diff > 0 ? 'positive' : diff < 0 ? 'negative' : '';
            const streak = `${t.streakCode || ''}${t.streakCount ?? ''}`;
            const streakClass = `streak-${t.streakCode || ''}`;

            const badges = [];
            if (t.clinchIndicator) {
                badges.push(renderClinchBadge(t.clinchIndicator));
            }
            if (t.wildcardSequence === 1 || t.wildcardSequence === 2) {
                badges.push(`<span class="badge wc-badge">WC${t.wildcardSequence}</span>`);
            }

            const tr = document.createElement('tr');
            if (i === 2) tr.className = 'playoff-cutline';
            tr.innerHTML = `
                <td>${i + 1}</td>
                <td class="left">
                    <div class="team-cell">
                        <img src="${escapeHtml(logo)}" alt="${escapeHtml(abbrev)}">
                        <span class="team-name-link">${escapeHtml(name)}</span>
                        ${badges.join('')}
                    </div>
                </td>
                <td>${t.gamesPlayed}</td>
                <td>${t.wins}</td>
                <td>${t.losses}</td>
                <td>${t.otLosses}</td>
                <td class="points-cell">${t.points}</td>
                <td>${t.goalFor}</td>
                <td>${t.goalAgainst}</td>
                <td class="${diffClass}">${diff > 0 ? '+' : ''}${diff}</td>
                <td class="${streakClass}">${escapeHtml(streak)}</td>
                <td>${t.l10Wins}-${t.l10Losses}-${t.l10OtLosses}</td>
            `;
            tr.querySelector('.team-cell').onclick = () => loadTeam(abbrev, name, logo, 'lines');
            tbody.appendChild(tr);
        });

        scroll.appendChild(table);
        group.appendChild(scroll);
        container.appendChild(group);
    });
}

// --- League Salary Cap Overview ---

async function loadCapOverview() {
    const token = nextNavToken();
    currentTeam = null;
    setBreadcrumb([]);
    showView('cap');
    showLoading(true);
    try {
        const capPromise = apiFetch('/api/cap/teams');
        const standingsPromise = standingsCache.length === 0
            ? apiFetchOptional('/api/standings')
            : Promise.resolve(null);

        const [capRes, standRes] = await Promise.allSettled([capPromise, standingsPromise]);
        if (token !== navToken) return;
        if (standRes.status === 'fulfilled' && standRes.value?.standings) {
            standingsCache = standRes.value.standings;
        }
        if (capRes.status !== 'fulfilled') {
            throw capRes.reason;
        }
        leagueCapCache = capRes.value?.data || null;
        renderCapOverview();
    } catch (e) {
        if (token !== navToken) return;
        document.getElementById('cap-content').innerHTML =
            `<p class="loading">Failed to load salary cap overview: ${escapeHtml(e.message)}</p>`;
    } finally {
        if (token === navToken) showLoading(false);
    }
}

function sortLeagueTeams(teams) {
    const { key, dir } = leagueCapSort;
    const mult = dir === 'asc' ? 1 : -1;

    const getVal = (t) => {
        switch (key) {
            case 'team': {
                const st = teamFromStandings(t.team);
                return (st?.teamName?.default || t.team || '').toLowerCase();
            }
            case 'rosterCount': return t.rosterCount ?? -1;
            case 'rosterCapHit': return t.rosterCapHit ?? -1;
            case 'deadCapTotal': return t.deadCapTotal ?? -1;
            case 'ltirTotal': return t.ltir?.capHitTotal ?? 0;
            case 'capSpaceEstimate': return t.capSpaceEstimate ?? Number.NEGATIVE_INFINITY;
            case 'expiring': return (t.expiring?.ufa || 0) + (t.expiring?.rfa || 0);
            default: return t.rosterCapHit ?? -1;
        }
    };

    return [...teams].sort((a, b) => {
        const va = getVal(a);
        const vb = getVal(b);
        if (typeof va === 'string' && typeof vb === 'string') {
            return va.localeCompare(vb) * mult;
        }
        if (va === vb) return (a.team || '').localeCompare(b.team || '');
        return (va > vb ? 1 : -1) * mult;
    });
}

function renderCapOverview() {
    const container = document.getElementById('cap-content');
    container.innerHTML = '';

    if (!leagueCapCache || !Array.isArray(leagueCapCache.teams)) {
        container.innerHTML = `<p class="loading">Salary cap data is currently unavailable.</p>`;
        return;
    }

    const limits = leagueCapCache.capLimits || {};
    const ceiling = limits.ceiling || 0;
    const floor = limits.floor || 0;
    const minSalary = limits.minSalary || 0;

    const header = document.createElement('div');
    header.className = 'section-page-header';
    header.innerHTML = `
        <h2>NHL Salary Cap Tracker</h2>
        <span class="section-page-subtitle">${escapeHtml(formatSeason(leagueCapCache.season))} Season &middot; ${leagueCapCache.teamsKnown || leagueCapCache.teams.length} Teams</span>
    `;
    container.appendChild(header);

    const limitsBar = document.createElement('div');
    limitsBar.className = 'cap-limits-bar';
    limitsBar.innerHTML = `
        <div class="cap-limit-card accent-red">
            <div class="cap-limit-value">${escapeHtml(formatCapShort(ceiling))}</div>
            <div class="cap-limit-label">Cap Ceiling</div>
        </div>
        <div class="cap-limit-card">
            <div class="cap-limit-value">${escapeHtml(formatCapShort(floor))}</div>
            <div class="cap-limit-label">Cap Floor</div>
        </div>
        <div class="cap-limit-card accent-green">
            <div class="cap-limit-value">${escapeHtml(formatCapShort(minSalary))}</div>
            <div class="cap-limit-label">League Minimum</div>
        </div>
        <div class="cap-limit-card accent-gold">
            <div class="cap-limit-value">${escapeHtml(formatSeason(leagueCapCache.season))}</div>
            <div class="cap-limit-label">Season</div>
        </div>
    `;
    container.appendChild(limitsBar);

    const cols = [
        { key: 'team', label: 'Team', cls: 'left' },
        { key: 'rosterCount', label: 'Roster', cls: '' },
        { key: 'rosterCapHit', label: 'Active Cap Hit', cls: 'right' },
        { key: 'deadCapTotal', label: 'Dead Cap', cls: 'right' },
        { key: 'ltirTotal', label: 'LTIR', cls: 'right' },
        { key: 'capSpaceEstimate', label: 'Cap Space', cls: 'right' },
        { key: null, label: 'Cap Usage', cls: '' },
        { key: 'expiring', label: 'Expiring', cls: '' },
    ];

    const scroll = document.createElement('div');
    scroll.className = 'table-scroll';
    const table = document.createElement('table');

    const theadRow = document.createElement('tr');
    const rankTh = document.createElement('th');
    rankTh.style.width = '40px';
    rankTh.textContent = '#';
    theadRow.appendChild(rankTh);

    cols.forEach(c => {
        const th = document.createElement('th');
        if (c.cls) th.classList.add(c.cls);
        if (c.key) {
            th.classList.add('sortable');
            const isActive = leagueCapSort.key === c.key;
            if (isActive) th.classList.add('sort-active');
            const arrow = isActive ? (leagueCapSort.dir === 'asc' ? '▲' : '▼') : '↕';
            th.innerHTML = `${escapeHtml(c.label)}<span class="sort-arrow">${arrow}</span>`;
            th.onclick = () => {
                if (leagueCapSort.key === c.key) {
                    leagueCapSort.dir = leagueCapSort.dir === 'asc' ? 'desc' : 'asc';
                } else {
                    leagueCapSort.key = c.key;
                    leagueCapSort.dir = c.key === 'team' ? 'asc' : 'desc';
                }
                renderCapOverview();
            };
        } else {
            th.textContent = c.label;
        }
        theadRow.appendChild(th);
    });

    const thead = document.createElement('thead');
    thead.appendChild(theadRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    const sorted = sortLeagueTeams(leagueCapCache.teams);
    let anyPartial = false;

    sorted.forEach((t, i) => {
        const abbrev = t.team;
        const st = teamFromStandings(abbrev);
        const name = st?.teamName?.default || abbrev;
        const logo = teamLogoUrl(abbrev);
        const ltirTotal = t.ltir?.capHitTotal || 0;
        const offRosterLTIR = t.ltir?.offRosterCapHit || 0;
        const space = t.capSpaceEstimate;
        const spaceClass = space == null ? 'muted' : (space < 0 ? 'cap-space-neg' : 'cap-space-pos');
        const usedTotal = computeCapUsed(ceiling, t.rosterCapHit, t.deadCapTotal, offRosterLTIR, space);
        const pct = ceiling ? ((usedTotal / ceiling) * 100).toFixed(1) : null;
        const ufa = t.expiring?.ufa ?? 0;
        const rfa = t.expiring?.rfa ?? 0;
        const isPartial = t.rosterWithFigure != null && t.rosterCount != null && t.rosterWithFigure < t.rosterCount;
        if (isPartial) anyPartial = true;

        const rosterCellHtml = isPartial
            ? `${t.rosterCount} <span class="partial-tag" title="Only ${t.rosterWithFigure} of ${t.rosterCount} roster players have known cap figures">(${t.rosterWithFigure} priced)</span>`
            : `${t.rosterCount ?? '—'}`;
        const spaceText = `${formatCapShort(space)}${isPartial && space != null ? '*' : ''}`;

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${i + 1}</td>
            <td class="left">
                <div class="team-cell">
                    <img src="${escapeHtml(logo)}" alt="${escapeHtml(abbrev)}">
                    <span class="team-name-link">${escapeHtml(name)}</span>
                </div>
            </td>
            <td>${rosterCellHtml}</td>
            <td class="right">${escapeHtml(formatCapShort(t.rosterCapHit))}</td>
            <td class="right ${t.deadCapTotal ? '' : 'muted'}">${t.deadCapTotal ? escapeHtml(formatCapShort(t.deadCapTotal)) : '—'}</td>
            <td class="right ${ltirTotal ? '' : 'muted'}">${ltirTotal ? escapeHtml(formatCapShort(ltirTotal)) : '—'}</td>
            <td class="right ${spaceClass}" ${isPartial ? `title="Partial coverage: ${t.rosterWithFigure} of ${t.rosterCount} roster players priced; cap space may be overstated"` : ''}>${escapeHtml(spaceText)}</td>
            <td class="cap-bar-cell">
                ${buildCapBarHtml(usedTotal, ceiling, floor)}
                <div class="cap-bar-pct">${pct !== null ? `${pct}%` : '—'}</div>
            </td>
            <td>
                <span class="expiry-badge expiry-UFA">${ufa} UFA</span>
                <span class="expiry-badge expiry-RFA">${rfa} RFA</span>
            </td>
        `;
        tr.querySelector('.team-cell').onclick = () => loadTeam(abbrev, name, logo, 'cap');
        tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    scroll.appendChild(table);
    container.appendChild(scroll);

    const note = document.createElement('p');
    note.className = 'estimate-note';
    note.textContent = anyPartial
        ? '* Partial contract coverage (missing figures overstate cap space). Cap usage includes active roster cap hit, known dead cap, and off-roster LTIR against the season ceiling; estimates exclude performance bonus overages and recapture.'
        : 'Cap usage includes active roster cap hit, known dead cap, and off-roster LTIR against the season ceiling; estimates exclude performance bonus overages and recapture.';
    container.appendChild(note);

    const sourceMeta = document.createElement('div');
    sourceMeta.className = 'cap-source-meta';
    sourceMeta.innerHTML = `
        <span>Contract data via <a href="https://eyewallanalytics.com" target="_blank" rel="noopener noreferrer">EyeWall Analytics</a> (may contain upstream inaccuracies)</span>
        <a href="https://puckpedia.com" target="_blank" rel="noopener noreferrer">PuckPedia ↗</a>
    `;
    container.appendChild(sourceMeta);
}

// --- Team View (Depth Chart, Roster, Salary Cap Tabs) ---

async function loadTeam(abbrev, teamName, teamLogo, initialTab = 'lines') {
    const token = nextNavToken();
    const resolvedLogo = teamLogo || teamLogoUrl(abbrev);
    const resolvedName = teamName || teamFromStandings(abbrev)?.teamName?.default || abbrev;
    currentTeam = { abbrev, teamName: resolvedName, teamLogo: resolvedLogo };
    currentTeamTab = initialTab;
    currentTeamData = {
        roster: null,
        lines: null,
        cap: null,
        rosterLoading: true,
        linesLoading: true,
        capLoading: true,
        rosterById: new Map(),
        contractById: new Map(),
        ltirById: new Map(),
    };

    applyTeamTheme(abbrev);
    setBreadcrumb([{ label: resolvedName }]);
    showView('team');
    showLoading(true);
    document.getElementById('team-header').innerHTML = '';
    document.getElementById('team-tabs').innerHTML = '';
    document.getElementById('team-tab-content').innerHTML = '';

    const rosterPromise = apiFetch(`/api/roster/${encodeURIComponent(abbrev)}`);
    let rosterFailed = false;

    // Attach EyeWall handlers before awaiting roster so warm-cached hits hydrate into the first render
    const linesTask = apiFetchOptional(`/api/team/${encodeURIComponent(abbrev)}/lines`)
        .catch(() => null)
        .then(res => {
            if (token !== navToken) return;
            currentTeamData.lines = res?.data || null;
        })
        .finally(() => {
            if (token !== navToken) return;
            currentTeamData.linesLoading = false;
            if (!currentTeamData.rosterLoading && !rosterFailed && currentTeamTab === 'lines') {
                renderTeamViewSafe();
            }
        });

    const capTask = apiFetchOptional(`/api/team/${encodeURIComponent(abbrev)}/cap`)
        .catch(() => null)
        .then(res => {
            if (token !== navToken) return;
            const cap = res?.data || null;
            currentTeamData.cap = cap;
            const contractById = new Map();
            if (cap && Array.isArray(cap.contracts)) {
                cap.contracts.forEach(c => {
                    if (c?.player?.id && (!contractById.has(c.player.id) || c.onRoster)) {
                        contractById.set(c.player.id, c);
                    }
                });
            }
            const ltirById = new Map();
            const ltirPlayers = cap?.summary?.ltir?.players || [];
            ltirPlayers.forEach(lp => {
                if (lp?.player?.id) ltirById.set(lp.player.id, lp);
            });
            currentTeamData.contractById = contractById;
            currentTeamData.ltirById = ltirById;
        })
        .finally(() => {
            if (token !== navToken) return;
            currentTeamData.capLoading = false;
            if (!currentTeamData.rosterLoading && !rosterFailed) {
                renderTeamViewSafe();
            }
        });

    try {
        const roster = await rosterPromise;
        if (token !== navToken) return;
        const rosterById = new Map();
        [...(roster.forwards || []), ...(roster.defensemen || []), ...(roster.goalies || [])].forEach(p => {
            if (p && p.id) rosterById.set(p.id, p);
        });
        currentTeamData.roster = roster;
        currentTeamData.rosterById = rosterById;
    } catch (e) {
        if (token !== navToken) return;
        rosterFailed = true;
    } finally {
        if (token === navToken) {
            currentTeamData.rosterLoading = false;
            if (!rosterFailed) {
                showLoading(false);
                renderTeamViewSafe();
            }
        }
    }

    if (rosterFailed) {
        await Promise.allSettled([linesTask, capTask]);
        if (token !== navToken) return;
        showLoading(false);
        if (!currentTeamData.lines && !currentTeamData.cap) {
            document.getElementById('team-tab-content').innerHTML =
                `<p class="loading">Failed to load team data for ${escapeHtml(resolvedName)}.</p>`;
        } else {
            renderTeamViewSafe();
        }
    }
}

function renderTeamViewSafe() {
    try {
        renderTeamView();
    } catch (e) {
        const content = document.getElementById('team-tab-content');
        if (content) {
            content.innerHTML = `<div class="empty-state-card"><p>Unable to render this view: ${escapeHtml(e.message)}</p></div>`;
        }
    }
}

function renderTeamView() {
    if (!currentTeam || !currentTeamData) return;
    const { abbrev, teamName, teamLogo } = currentTeam;
    const { cap } = currentTeamData;
    const st = teamFromStandings(abbrev);

    // Header banner
    const header = document.getElementById('team-header');
    const metaParts = [];
    if (st) {
        metaParts.push(`${st.divisionName} Division`);
        metaParts.push(`${st.wins}-${st.losses}-${st.otLosses} (${st.points} PTS)`);
        if (st.streakCode) metaParts.push(`Streak: ${st.streakCode}${st.streakCount}`);
    } else {
        metaParts.push(abbrev);
    }

    let capSnapshotHtml = '';
    if (cap?.summary) {
        const s = cap.summary;
        const ceiling = s.capLimits?.ceiling || 0;
        const floor = s.capLimits?.floor || 0;
        const space = s.capSpaceEstimate;
        const used = computeCapUsed(ceiling, s.rosterCapHit, s.deadCapTotal, s.ltir?.offRosterCapHit, space);
        const spaceCls = space == null ? 'muted' : (space < 0 ? 'cap-space-neg' : 'cap-space-pos');
        const isPartial = s.rosterWithFigure != null && s.rosterCount != null && s.rosterWithFigure < s.rosterCount;

        capSnapshotHtml = `
            <div class="team-cap-snapshot">
                <div class="team-cap-snapshot-row">
                    <span class="team-cap-snapshot-label">Cap Hit / Ceiling</span>
                    <span class="team-cap-snapshot-value">${escapeHtml(formatCapShort(used))} / ${escapeHtml(formatCapShort(ceiling))}</span>
                </div>
                ${buildCapBarHtml(used, ceiling, floor)}
                <div class="team-cap-snapshot-footer">
                    <span>Cap Space${isPartial ? ` (${s.rosterWithFigure}/${s.rosterCount} priced)` : ''}</span>
                    <span class="${spaceCls}">${escapeHtml(formatCapShort(space))}${isPartial && space != null ? '*' : ''}</span>
                </div>
            </div>
        `;
    }

    header.innerHTML = `
        <div class="team-banner">
            <div class="team-banner-left">
                <img src="${escapeHtml(teamLogo)}" alt="${escapeHtml(teamName)}">
                <div class="team-banner-info">
                    <h2>${escapeHtml(teamName)}</h2>
                    <div class="team-banner-meta">${metaParts.map(m => `<span>${escapeHtml(m)}</span>`).join('')}</div>
                </div>
            </div>
            ${capSnapshotHtml}
        </div>
    `;

    // Tabs
    const tabsEl = document.getElementById('team-tabs');
    tabsEl.innerHTML = '';
    const tabs = [
        { id: 'lines', label: 'Lines & Depth Chart' },
        { id: 'roster', label: 'Full Roster' },
        { id: 'cap', label: 'Salary Cap' },
    ];
    tabs.forEach(t => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `team-tab ${currentTeamTab === t.id ? 'active' : ''}`;
        btn.textContent = t.label;
        btn.onclick = () => {
            currentTeamTab = t.id;
            renderTeamViewSafe();
        };
        tabsEl.appendChild(btn);
    });

    const content = document.getElementById('team-tab-content');
    content.innerHTML = '';

    if (currentTeamTab === 'lines') {
        renderDepthChartTab(content);
    } else if (currentTeamTab === 'roster') {
        renderRosterTab(content);
    } else {
        renderTeamCapTab(content);
    }
}

function buildDepthCard(player, slotPos) {
    const { rosterById, contractById, ltirById } = currentTeamData;
    const id = player.id;
    const rp = rosterById.get(id);
    const name = player.name || (rp ? `${rp.firstName.default} ${rp.lastName.default}` : 'TBD');
    const contract = contractById.get(id);
    const isLTIR = ltirById.has(id);
    const pos = slotPos || player.position || rp?.positionCode || '';

    const card = document.createElement('div');
    card.className = 'depth-card';
    card.onclick = () => loadPlayer(id, name);

    const metaParts = [];
    if (rp?.sweaterNumber) metaParts.push(`<span class="jersey-num">#${rp.sweaterNumber}</span>`);
    if (contract && contract.capHit != null) {
        const anomaly = detectContractAnomaly(contract, currentTeamData?.cap?.summary?.capLimits?.ceiling);
        if (anomaly) {
            metaParts.push(`<span class="cap-pill cap-pill-warn" title="${escapeHtml(anomaly)}">⚠ ${escapeHtml(formatCapShort(contract.capHit))}</span>`);
        } else {
            metaParts.push(`<span class="cap-pill">${escapeHtml(formatCapShort(contract.capHit))}</span>`);
        }
    }
    if (isLTIR) {
        metaParts.push(`<span class="badge ltir-badge">LTIR</span>`);
    }
    if (player.filledIn) {
        metaParts.push(`<span class="badge proj-badge" title="Projected fill-in slot">Proj</span>`);
    }

    card.innerHTML = `
        ${pos ? `<span class="slot-pos-tag">${escapeHtml(pos)}</span>` : ''}
        ${renderAvatarHtml(id, name, rp)}
        <div class="depth-card-info">
            <div class="depth-card-name">${escapeHtml(name)}</div>
            <div class="depth-card-meta">${metaParts.join('')}</div>
        </div>
    `;
    return card;
}

function renderDepthChartTab(container) {
    const { roster, rosterById, lines, linesLoading, contractById, ltirById } = currentTeamData;
    const forwardLines = lines?.forwardLines || [];
    const defensePairs = lines?.defensePairs || [];

    if (linesLoading) {
        container.innerHTML = `<div class="inline-loading"><div class="loading-spinner" aria-hidden="true"></div><span>Loading projected lines...</span></div>`;
        return;
    }

    if (!lines || (forwardLines.length === 0 && defensePairs.length === 0)) {
        const empty = document.createElement('div');
        empty.className = 'empty-state-card';
        empty.innerHTML = `
            <p>Projected line combinations are currently unavailable for this team.</p>
            <button type="button" class="btn-secondary">View Full Roster</button>
        `;
        empty.querySelector('button').onclick = () => {
            currentTeamTab = 'roster';
            renderTeamViewSafe();
        };
        container.appendChild(empty);
        return;
    }

    const sheet = document.createElement('div');
    sheet.className = 'rink-sheet';

    const scroll = document.createElement('div');
    scroll.className = 'rink-scroll';
    const formation = document.createElement('div');
    formation.className = 'rink-formation';

    const usedIds = new Set();

    // Forward Lines (LW | C | RW side-by-side, placed by natural position)
    if (forwardLines.length > 0) {
        const section = document.createElement('div');
        section.className = 'line-section';
        section.innerHTML = `
            <div class="line-section-title">Forward Lines</div>
            <div class="line-col-headers forwards">
                <div class="line-col-header">LW</div>
                <div class="line-col-header">C</div>
                <div class="line-col-header">RW</div>
            </div>
        `;
        const slotLabels = ['LW', 'C', 'RW'];
        forwardLines
            .slice()
            .sort((a, b) => (a.rank || 0) - (b.rank || 0))
            .forEach((line, idx) => {
                const block = document.createElement('div');
                block.className = 'line-block';

                const labelBar = document.createElement('div');
                labelBar.className = 'line-label-bar';
                labelBar.innerHTML = `<span class="line-label">Line ${line.rank || idx + 1}</span>`;
                block.appendChild(labelBar);

                const slots = document.createElement('div');
                slots.className = 'line-slots forwards';

                const assigned = assignForwardSlots(line.players || [], rosterById);
                for (let i = 0; i < 3; i++) {
                    const p = assigned[i];
                    if (p && p.id) {
                        usedIds.add(p.id);
                        slots.appendChild(buildDepthCard(p, slotLabels[i]));
                    } else {
                        const ph = document.createElement('div');
                        ph.className = 'depth-card empty-slot';
                        ph.textContent = `Open ${slotLabels[i]}`;
                        slots.appendChild(ph);
                    }
                }
                block.appendChild(slots);
                section.appendChild(block);
            });
        formation.appendChild(section);
    }

    // Defense Pairings (LD | RD side-by-side, centered)
    if (defensePairs.length > 0) {
        const section = document.createElement('div');
        section.className = 'line-section';
        section.innerHTML = `<div class="line-section-title defense">Defense Pairings</div>`;

        const defWrap = document.createElement('div');
        defWrap.className = 'defense-wrap';
        defWrap.innerHTML = `
            <div class="line-col-headers defense">
                <div class="line-col-header">LD</div>
                <div class="line-col-header">RD</div>
            </div>
        `;

        const slotLabels = ['LD', 'RD'];
        defensePairs
            .slice()
            .sort((a, b) => (a.rank || 0) - (b.rank || 0))
            .forEach((pair, idx) => {
                const block = document.createElement('div');
                block.className = 'line-block';

                const labelBar = document.createElement('div');
                labelBar.className = 'line-label-bar';
                labelBar.innerHTML = `<span class="line-label pair">Pair ${pair.rank || idx + 1}</span>`;
                block.appendChild(labelBar);

                const slots = document.createElement('div');
                slots.className = 'line-slots defense';

                const assigned = assignDefenseSlots(pair.players || [], rosterById);
                for (let i = 0; i < 2; i++) {
                    const p = assigned[i];
                    if (p && p.id) {
                        usedIds.add(p.id);
                        slots.appendChild(buildDepthCard(p, slotLabels[i]));
                    } else {
                        const ph = document.createElement('div');
                        ph.className = 'depth-card empty-slot';
                        ph.textContent = `Open ${slotLabels[i]}`;
                        slots.appendChild(ph);
                    }
                }
                block.appendChild(slots);
                defWrap.appendChild(block);
            });
        section.appendChild(defWrap);
        formation.appendChild(section);
    }

    // Goalies (healthy before LTIR; only healthy goalies receive G1/G2 roles)
    const goalies = (roster?.goalies || []).slice().sort((a, b) => {
        const la = ltirById.has(a.id) ? 1 : 0;
        const lb = ltirById.has(b.id) ? 1 : 0;
        if (la !== lb) return la - lb;
        const ca = contractById.get(a.id)?.capHit ?? -1;
        const cb = contractById.get(b.id)?.capHit ?? -1;
        if (cb !== ca) return cb - ca;
        return (a.sweaterNumber || 99) - (b.sweaterNumber || 99);
    });
    if (goalies.length > 0) {
        const section = document.createElement('div');
        section.className = 'line-section';
        section.innerHTML = `<div class="line-section-title goalies">Goalies</div>`;

        const gWrap = document.createElement('div');
        gWrap.className = 'goalies-wrap';
        const slots = document.createElement('div');
        slots.className = 'line-slots goalies';
        let healthyIdx = 0;
        goalies.forEach(g => {
            usedIds.add(g.id);
            const isLTIR = ltirById.has(g.id);
            let role = 'G';
            if (!isLTIR) {
                role = healthyIdx === 0 ? 'G1' : healthyIdx === 1 ? 'G2' : 'G';
                healthyIdx++;
            }
            slots.appendChild(buildDepthCard({
                id: g.id,
                name: `${g.firstName.default} ${g.lastName.default}`,
                position: role,
            }, role));
        });
        gWrap.appendChild(slots);
        section.appendChild(gWrap);
        formation.appendChild(section);
    }

    scroll.appendChild(formation);
    sheet.appendChild(scroll);

    // Extra / Depth Skaters
    const extras = [...(roster?.forwards || []), ...(roster?.defensemen || [])]
        .filter(p => p && p.id && !usedIds.has(p.id))
        .sort((a, b) => {
            const la = ltirById.has(a.id) ? 1 : 0;
            const lb = ltirById.has(b.id) ? 1 : 0;
            if (la !== lb) return la - lb;
            return (a.sweaterNumber || 99) - (b.sweaterNumber || 99);
        });
    if (extras.length > 0) {
        const section = document.createElement('div');
        section.className = 'line-section';
        section.style.marginTop = '24px';
        section.innerHTML = `<div class="line-section-title depth">Depth / Scratches</div>`;
        const grid = document.createElement('div');
        grid.className = 'depth-grid-compact';
        extras.forEach(p => {
            grid.appendChild(buildDepthCard({
                id: p.id,
                name: `${p.firstName.default} ${p.lastName.default}`,
                position: p.positionCode,
            }, p.positionCode));
        });
        section.appendChild(grid);
        sheet.appendChild(section);
    }

    // Attribution & basis meta
    const meta = document.createElement('div');
    meta.className = 'lines-meta';
    const basisText = lines.basis === 'last_game' ? 'Based on last game lineup' : `Basis: ${lines.basis || 'projected'}`;
    const updatedText = lines.generatedAt ? `Updated ${formatDate(lines.generatedAt)}` : '';
    meta.innerHTML = `
        <span>${escapeHtml(basisText)}${updatedText ? ` &middot; ${escapeHtml(updatedText)}` : ''}</span>
        <span>Projected lines by <a href="https://eyewallanalytics.com" target="_blank" rel="noopener noreferrer">EyeWall Analytics</a></span>
    `;
    sheet.appendChild(meta);

    container.appendChild(sheet);
}

function renderRosterTab(container) {
    const { roster, rosterLoading, contractById, ltirById } = currentTeamData;
    if (rosterLoading) {
        container.innerHTML = `<div class="inline-loading"><div class="loading-spinner" aria-hidden="true"></div><span>Loading roster...</span></div>`;
        return;
    }
    if (!roster) {
        container.innerHTML = `<div class="empty-state-card"><p>Roster data is currently unavailable.</p></div>`;
        return;
    }

    const groups = [
        { label: 'Forwards', players: roster.forwards || [] },
        { label: 'Defensemen', players: roster.defensemen || [] },
        { label: 'Goalies', players: roster.goalies || [] },
    ];

    groups.forEach(g => {
        if (g.players.length === 0) return;

        const section = document.createElement('div');
        section.className = 'position-group';
        section.innerHTML = `<h3>${escapeHtml(g.label)}</h3>`;

        const grid = document.createElement('div');
        grid.className = 'roster-grid';

        g.players
            .slice()
            .sort((a, b) => (a.sweaterNumber || 99) - (b.sweaterNumber || 99))
            .forEach(p => {
                const name = `${p.firstName.default} ${p.lastName.default}`;
                const contract = contractById.get(p.id);
                const isLTIR = ltirById.has(p.id);

                let capLineHtml = '';
                if (contract && (contract.capHit != null || contract.expiryType)) {
                    const anomaly = detectContractAnomaly(contract, currentTeamData?.cap?.summary?.capLimits?.ceiling);
                    const pill = contract.capHit != null
                        ? (anomaly
                            ? `<span class="cap-pill cap-pill-warn" title="${escapeHtml(anomaly)}">⚠ ${escapeHtml(formatCapShort(contract.capHit))}</span>`
                            : `<span class="cap-pill">${escapeHtml(formatCapShort(contract.capHit))}</span>`)
                        : '';
                    const expYear = formatSeasonEndYear(contract.endSeason);
                    const expShort = expYear ? `'${expYear.slice(-2)}` : '';
                    const expBadge = contract.expiryType
                        ? `<span class="expiry-badge expiry-${escapeHtml(contract.expiryType)}">${escapeHtml(contract.expiryType)}${expShort ? ` ${escapeHtml(expShort)}` : ''}</span>`
                        : '';
                    const ltirBadge = isLTIR ? `<span class="badge ltir-badge">LTIR</span>` : '';
                    capLineHtml = `<div class="player-cap-line">${pill}${expBadge}${ltirBadge}</div>`;
                } else if (isLTIR) {
                    capLineHtml = `<div class="player-cap-line"><span class="badge ltir-badge">LTIR</span></div>`;
                }

                const card = document.createElement('div');
                card.className = 'player-card';
                card.onclick = () => loadPlayer(p.id, name);
                card.innerHTML = `
                    ${renderAvatarHtml(p.id, name, p)}
                    <div class="player-info">
                        <div class="player-name">${escapeHtml(name)}</div>
                        <div class="player-meta">#${p.sweaterNumber} &middot; ${escapeHtml(positionLabel(p.positionCode))}</div>
                        ${capLineHtml}
                    </div>
                `;
                grid.appendChild(card);
            });

        section.appendChild(grid);
        container.appendChild(section);
    });
}

function renderTeamCapTab(container) {
    const { cap, capLoading } = currentTeamData;
    if (capLoading) {
        container.innerHTML = `<div class="inline-loading"><div class="loading-spinner" aria-hidden="true"></div><span>Loading salary cap...</span></div>`;
        return;
    }
    if (!cap || !cap.summary) {
        container.innerHTML = `<div class="empty-state-card"><p>Salary cap data is currently unavailable for this team.</p></div>`;
        return;
    }

    const s = cap.summary;
    const ceiling = s.capLimits?.ceiling || 0;
    const floor = s.capLimits?.floor || 0;
    const space = s.capSpaceEstimate;
    const ltir = s.ltir || { players: [], capHitTotal: 0, offRosterCapHit: 0 };
    const offRosterLTIR = ltir.offRosterCapHit || 0;
    const usedTotal = computeCapUsed(ceiling, s.rosterCapHit, s.deadCapTotal, offRosterLTIR, space);
    const spaceCls = space == null ? '' : (space < 0 ? 'cap-space-neg' : 'cap-space-pos');
    const ltirPlayers = ltir.players || [];
    const deadCap = cap.deadCap || [];
    const isPartial = s.rosterWithFigure != null && s.rosterCount != null && s.rosterWithFigure < s.rosterCount;

    // Summary scoreboard cards
    const summaryGrid = document.createElement('div');
    summaryGrid.className = 'cap-limits-bar';
    const cards = [
        { label: 'Cap Ceiling', value: formatCapShort(ceiling), cls: '' },
        { label: 'Active Roster Hit', value: formatCapShort(s.rosterCapHit), cls: '' },
        { label: 'Dead Cap', value: s.deadCapTotal ? formatCapShort(s.deadCapTotal) : '$0', cls: s.deadCapTotal ? 'accent-gold' : '' },
    ];
    if (ltir.capHitTotal) {
        cards.push({ label: 'LTIR Pool', value: formatCapShort(ltir.capHitTotal), cls: 'accent-red' });
    }
    if (offRosterLTIR > 0) {
        cards.push({ label: 'LTIR Off-Roster', value: formatCapShort(offRosterLTIR), cls: 'accent-red' });
    }
    cards.push({
        label: isPartial ? 'Cap Space Est.*' : 'Cap Space Est.',
        value: `${formatCapShort(space)}${isPartial && space != null ? '*' : ''}`,
        cls: space != null && space < 0 ? 'accent-red' : 'accent-green',
        valCls: spaceCls,
    });
    cards.push({
        label: 'Expiring Contracts',
        value: `${s.expiring?.ufa ?? 0} UFA / ${s.expiring?.rfa ?? 0} RFA`,
        cls: 'accent-gold',
        small: true,
    });

    cards.forEach(c => {
        const div = document.createElement('div');
        div.className = `cap-limit-card ${c.cls}`;
        div.innerHTML = `
            <div class="cap-limit-value ${c.valCls || ''}" ${c.small ? 'style="font-size:21px"' : ''}>${escapeHtml(c.value)}</div>
            <div class="cap-limit-label">${escapeHtml(c.label)}</div>
        `;
        summaryGrid.appendChild(div);
    });
    container.appendChild(summaryGrid);

    // Visual Cap Progress Bar
    const barSection = document.createElement('div');
    barSection.className = 'stats-section';
    const pct = ceiling ? ((usedTotal / ceiling) * 100).toFixed(1) : '—';
    barSection.innerHTML = `
        <div style="display:flex;justify-content:space-between;font-size:12.5px;color:var(--text-muted);margin-bottom:6px">
            <span>Floor: ${escapeHtml(formatCapShort(floor))}</span>
            <span>${escapeHtml(formatCapShort(usedTotal))} used (${pct}%) of ${escapeHtml(formatCapShort(ceiling))}</span>
        </div>
        ${buildCapBarHtml(usedTotal, ceiling, floor, true)}
    `;
    container.appendChild(barSection);

    const contracts = Array.isArray(cap.contracts) ? cap.contracts : [];
    const activeContracts = contracts.filter(c => c.onRoster).sort(sortByCapHitDesc);
    const offRosterContracts = contracts.filter(c => !c.onRoster).sort(sortByCapHitDesc);
    const anomalousActive = activeContracts.filter(c => detectContractAnomaly(c, ceiling));

    if (anomalousActive.length > 0) {
        const warnBanner = document.createElement('div');
        warnBanner.className = 'contract-warning-banner';
        const noun = anomalousActive.length === 1 ? 'figure appears' : 'figures appear';
        warnBanner.innerHTML = `
            <span>⚠ ${anomalousActive.length} active contract ${noun} anomalous in the upstream EyeWall dataset and may skew team cap totals.</span>
            <a href="${escapeHtml(puckpediaTeamUrl(currentTeam?.teamName))}" target="_blank" rel="noopener noreferrer">Verify on PuckPedia ↗</a>
        `;
        container.appendChild(warnBanner);
    }

    // Active Roster Table
    const activeSection = document.createElement('div');
    activeSection.className = 'stats-section';
    activeSection.innerHTML = `<h3>Active Roster Contracts (${activeContracts.length})</h3>`;
    activeSection.appendChild(buildContractsTable(activeContracts, ceiling, cap.season));
    container.appendChild(activeSection);

    // LTIR Table
    if (ltirPlayers.length > 0) {
        const ltirSection = document.createElement('div');
        ltirSection.className = 'stats-section';
        ltirSection.innerHTML = `<h3>Long-Term Injured Reserve (LTIR)</h3>`;
        const scroll = document.createElement('div');
        scroll.className = 'table-scroll';
        const table = document.createElement('table');
        table.innerHTML = `
            <thead>
                <tr>
                    <th class="left">Player</th>
                    <th class="right">Cap Hit</th>
                    <th class="right">Stated Relief</th>
                    <th>Since</th>
                </tr>
            </thead>
            <tbody></tbody>
        `;
        const tbody = table.querySelector('tbody');
        ltirPlayers.forEach(lp => {
            const pName = lp.player?.name || 'Unknown';
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td class="left"><span class="player-link">${escapeHtml(pName)}</span> <span class="badge ltir-badge">LTIR</span></td>
                <td class="right">${escapeHtml(formatCapFull(lp.capHit))}</td>
                <td class="right ${lp.statedRelief != null ? '' : 'muted'}">${lp.statedRelief != null ? escapeHtml(formatCapFull(lp.statedRelief)) : '—'}</td>
                <td>${escapeHtml(formatDate(lp.since || lp.firstSeen))}</td>
            `;
            if (lp.player?.id) {
                tr.querySelector('.player-link').onclick = () => loadPlayer(lp.player.id, pName);
            }
            tbody.appendChild(tr);
        });
        scroll.appendChild(table);
        ltirSection.appendChild(scroll);
        container.appendChild(ltirSection);
    }

    // Dead Cap Table
    if (deadCap.length > 0) {
        const deadSection = document.createElement('div');
        deadSection.className = 'stats-section';
        deadSection.innerHTML = `<h3>Dead Cap</h3>`;
        const scroll = document.createElement('div');
        scroll.className = 'table-scroll';
        const table = document.createElement('table');
        table.innerHTML = `
            <thead>
                <tr>
                    <th class="left">Player</th>
                    <th class="left">Type</th>
                    <th class="right">Cap Hit</th>
                    <th>Details</th>
                </tr>
            </thead>
            <tbody></tbody>
        `;
        const tbody = table.querySelector('tbody');
        deadCap.forEach(dc => {
            const pName = dc.player?.name || 'Unknown';
            const details = [];
            if (dc.pct != null) details.push(`${dc.pct}% retained`);
            if (dc.counterparty) details.push(`to ${dc.counterparty}`);
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td class="left"><span class="player-link">${escapeHtml(pName)}</span></td>
                <td class="left" style="text-transform:capitalize">${escapeHtml((dc.kind || 'dead cap').replace(/_/g, ' '))}</td>
                <td class="right">${escapeHtml(formatCapFull(dc.capHit))}</td>
                <td class="muted">${details.length ? escapeHtml(details.join(' · ')) : '—'}</td>
            `;
            if (dc.player?.id) {
                tr.querySelector('.player-link').onclick = () => loadPlayer(dc.player.id, pName);
            }
            tbody.appendChild(tr);
        });
        scroll.appendChild(table);
        deadSection.appendChild(scroll);
        container.appendChild(deadSection);
    }

    // Non-roster / Reserve Contracts (collapsible)
    if (offRosterContracts.length > 0) {
        const details = document.createElement('details');
        details.className = 'non-roster-details';
        details.innerHTML = `<summary>Off-Roster &amp; Reserve Contracts (${offRosterContracts.length})</summary>`;
        details.appendChild(buildContractsTable(offRosterContracts, ceiling, cap.season));
        container.appendChild(details);
    }

    if (isPartial) {
        const partialNote = document.createElement('p');
        partialNote.className = 'estimate-note';
        partialNote.innerHTML = `<span class="partial-tag">Partial</span> * Only ${s.rosterWithFigure} of ${s.rosterCount} roster players have known cap figures — cap space may be overstated.`;
        container.appendChild(partialNote);
    }

    if (Array.isArray(s.estimateNotes) && s.estimateNotes.length > 0) {
        const note = document.createElement('p');
        note.className = 'estimate-note';
        note.textContent = `Note: Cap space estimate ${s.estimateNotes.map(formatEstimateNote).join(', ')}.`;
        container.appendChild(note);
    }

    const sourceMeta = document.createElement('div');
    sourceMeta.className = 'cap-source-meta';
    sourceMeta.innerHTML = `
        <span>Contract data via <a href="https://eyewallanalytics.com" target="_blank" rel="noopener noreferrer">EyeWall Analytics</a></span>
        <a href="${escapeHtml(puckpediaTeamUrl(currentTeam?.teamName))}" target="_blank" rel="noopener noreferrer">Verify on PuckPedia ↗</a>
    `;
    container.appendChild(sourceMeta);
}

function sortByCapHitDesc(a, b) {
    const ha = a.capHit ?? -1;
    const hb = b.capHit ?? -1;
    if (hb !== ha) return hb - ha;
    return (a.player?.name || '').localeCompare(b.player?.name || '');
}

function buildContractsTable(contracts, ceiling, activeSeason) {
    const scroll = document.createElement('div');
    scroll.className = 'table-scroll';
    const table = document.createElement('table');
    table.innerHTML = `
        <thead>
            <tr>
                <th class="left">Player</th>
                <th>Pos</th>
                <th class="right">Cap Hit</th>
                <th>% Cap</th>
                <th class="right">Total Value</th>
                <th>Term</th>
                <th>Yrs Left</th>
                <th>Expiry</th>
                <th>Clauses</th>
            </tr>
        </thead>
        <tbody></tbody>
    `;
    const tbody = table.querySelector('tbody');

    contracts.forEach(c => {
        const pid = c.player?.id;
        const pName = c.player?.name || 'Unknown';
        const isLTIR = currentTeamData?.ltirById?.has(pid);
        const anomaly = detectContractAnomaly(c, ceiling);

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td class="left">
                <span class="player-link">${escapeHtml(pName)}</span>
                ${isLTIR ? ' <span class="badge ltir-badge">LTIR</span>' : ''}
            </td>
            <td class="muted">${escapeHtml(c.position || '—')}</td>
            <td class="right"><strong>${escapeHtml(formatCapFull(c.capHit))}</strong>${anomaly ? ` <a class="badge anomaly-badge" href="${escapeHtml(puckpediaPlayerUrl(pName))}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(anomaly)}">⚠ Verify</a>` : ''}</td>
            <td class="muted">${escapeHtml(formatCapPct(c.capHit, ceiling))}</td>
            <td class="right">${escapeHtml(formatCapShort(c.totalValue))}</td>
            <td>${c.termYears != null ? `${c.termYears} yr` : '—'}</td>
            <td>${c.yearsLeft != null ? c.yearsLeft : '—'}</td>
            <td>${formatExpiry(c)}</td>
            <td>${renderClauseBadges(c.clauses, activeSeason)}</td>
        `;
        if (pid) {
            tr.querySelector('.player-link').onclick = () => loadPlayer(pid, pName);
        }
        tbody.appendChild(tr);
    });

    scroll.appendChild(table);
    return scroll;
}

// --- Player Detail ---

async function loadPlayer(playerId, playerName, backCrumbs) {
    const token = nextNavToken();
    const fallbackTeam = !backCrumbs ? currentTeam?.abbrev : null;
    const crumbs = backCrumbs || (currentTeam
        ? [{ label: currentTeam.teamName, onClick: () => loadTeam(currentTeam.abbrev, currentTeam.teamName, currentTeam.teamLogo, currentTeamTab) }]
        : []);
    setBreadcrumb([...crumbs, { label: playerName }]);
    if (fallbackTeam) {
        applyTeamTheme(fallbackTeam);
    } else {
        clearTeamTheme();
    }
    showView('player');
    showLoading(true);
    document.getElementById('player-header').innerHTML = '';
    document.getElementById('player-stats').innerHTML = '';

    const playerPromise = apiFetch(`/api/player/${encodeURIComponent(playerId)}`);
    const contractPromise = apiFetchOptional(`/api/player/${encodeURIComponent(playerId)}/contract`).catch(() => null);

    let playerLoaded = false;
    let loadedPlayerName = playerName;
    try {
        const playerData = await playerPromise;
        if (token !== navToken) return;
        loadedPlayerName = `${playerData.firstName.default} ${playerData.lastName.default}`;
        applyTeamTheme(playerData?.currentTeamAbbrev || fallbackTeam);
        renderPlayer(playerData, null);
        playerLoaded = true;
    } catch (e) {
        if (token !== navToken) return;
        document.getElementById('player-stats').innerHTML =
            `<p class="loading">Failed to load player: ${escapeHtml(e.message || 'error')}</p>`;
    } finally {
        if (token === navToken) showLoading(false);
    }

    if (!playerLoaded) return;

    // Hydrate EyeWall contract data asynchronously without blocking NHL stats
    const contractRes = await contractPromise;
    if (token !== navToken) return;
    const contractData = contractRes?.data || null;
    if (contractData?.current) {
        injectPlayerContract(contractData, loadedPlayerName);
    }
}

function injectPlayerContract(contractData, playerName) {
    const currentContract = contractData?.current;
    if (!currentContract) return;

    const resolvedName = playerName || contractData?.player?.name || '';

    try {
        const badgeSlot = document.getElementById('player-hero-contract-slot');
        if (badgeSlot && currentContract.capHit != null) {
            const expYr = formatSeasonEndYear(currentContract.endSeason);
            const expTxt = currentContract.expiryType
                ? ` &middot; ${escapeHtml(currentContract.expiryType)}${expYr ? ` ${escapeHtml(expYr)}` : ''}`
                : '';
            const anomaly = detectContractAnomaly(currentContract, null);
            if (anomaly) {
                badgeSlot.innerHTML = `<span class="cap-pill cap-pill-warn" title="${escapeHtml(anomaly)}">⚠ Cap Hit: ${escapeHtml(formatCapShort(currentContract.capHit))}${expTxt}</span>`;
            } else {
                badgeSlot.innerHTML = `<span class="cap-pill">Cap Hit: ${escapeHtml(formatCapShort(currentContract.capHit))}${expTxt}</span>`;
            }
        }

        const sectionSlot = document.getElementById('player-contract-slot');
        if (sectionSlot) {
            sectionSlot.innerHTML = '';
            renderPlayerContractSection(sectionSlot, contractData, resolvedName);
        }
    } catch (e) {
        const sectionSlot = document.getElementById('player-contract-slot');
        if (sectionSlot) sectionSlot.innerHTML = '';
    }
}

function renderPlayer(p, contractData) {
    const name = `${p.firstName.default} ${p.lastName.default}`;
    const pos = positionLabel(p.position);
    const heroImg = p.heroImage || '';

    const header = document.getElementById('player-header');
    header.innerHTML = `
        <div class="player-hero">
            ${heroImg ? `<img class="player-hero-bg" src="${escapeHtml(heroImg)}" alt="">` : '<div class="player-hero-placeholder"></div>'}
            <div class="player-hero-info">
                <img src="${escapeHtml(p.headshot)}" alt="${escapeHtml(name)}">
                <div class="player-hero-details">
                    <h2>#${p.sweaterNumber} ${escapeHtml(name)}</h2>
                    <div class="meta">
                        <span>${escapeHtml(pos)}</span>
                        <span>Shoots: ${escapeHtml(p.shootsCatches)}</span>
                        ${p.heightInInches ? `<span>${escapeHtml(formatHeight(p.heightInInches))}</span>` : ''}
                        ${p.weightInPounds ? `<span>${p.weightInPounds} lbs</span>` : ''}
                        ${p.birthDate ? `<span>Born: ${escapeHtml(p.birthDate)}</span>` : ''}
                        ${p.birthCity ? `<span>${escapeHtml(p.birthCity.default)}, ${escapeHtml(p.birthCountry)}</span>` : ''}
                        <span id="player-hero-contract-slot"></span>
                    </div>
                </div>
            </div>
        </div>
    `;

    const statsContainer = document.getElementById('player-stats');
    statsContainer.innerHTML = '';

    const contractSlot = document.createElement('div');
    contractSlot.id = 'player-contract-slot';

    // Current season stats
    if (p.featuredStats) {
        const fs = p.featuredStats;
        const season = fs.regularSeason?.subSeason;
        const career = fs.regularSeason?.career;
        if (season) {
            appendFeaturedStatGrid(statsContainer, 'Current Season', p.position === 'G'
                ? [
                    { label: 'GP', value: season.gamesPlayed },
                    { label: 'W', value: season.wins },
                    { label: 'L', value: season.losses },
                    { label: 'OTL', value: season.otLosses },
                    { label: 'GAA', value: season.goalsAgainstAvg?.toFixed(2) },
                    { label: 'SV%', value: season.savePctg?.toFixed(3) },
                    { label: 'SO', value: season.shutouts },
                ]
                : [
                    { label: 'GP', value: season.gamesPlayed },
                    { label: 'G', value: season.goals },
                    { label: 'A', value: season.assists },
                    { label: 'PTS', value: season.points },
                    { label: '+/-', value: season.plusMinus },
                    { label: 'PIM', value: season.pim },
                    { label: 'PPG', value: season.powerPlayGoals },
                    { label: 'S', value: season.shots },
                ]
            );
        }

        // Contract slot right after Current Season
        statsContainer.appendChild(contractSlot);

        if (career) {
            appendFeaturedStatGrid(statsContainer, 'Career Totals', p.position === 'G'
                ? [
                    { label: 'GP', value: career.gamesPlayed },
                    { label: 'W', value: career.wins },
                    { label: 'L', value: career.losses },
                    { label: 'GAA', value: career.goalsAgainstAvg?.toFixed(2) },
                    { label: 'SV%', value: career.savePctg?.toFixed(3) },
                    { label: 'SO', value: career.shutouts },
                ]
                : [
                    { label: 'GP', value: career.gamesPlayed },
                    { label: 'G', value: career.goals },
                    { label: 'A', value: career.assists },
                    { label: 'PTS', value: career.points },
                    { label: '+/-', value: career.plusMinus },
                    { label: 'GWG', value: career.gameWinningGoals },
                ]
            );
        }

        if (fs.playoffs?.subSeason) {
            const ps = fs.playoffs.subSeason;
            appendFeaturedStatGrid(statsContainer, 'Current Playoffs', p.position === 'G'
                ? [
                    { label: 'GP', value: ps.gamesPlayed },
                    { label: 'W', value: ps.wins },
                    { label: 'L', value: ps.losses },
                    { label: 'GAA', value: ps.goalsAgainstAvg?.toFixed(2) },
                    { label: 'SV%', value: ps.savePctg?.toFixed(3) },
                    { label: 'SO', value: ps.shutouts },
                ]
                : [
                    { label: 'GP', value: ps.gamesPlayed },
                    { label: 'G', value: ps.goals },
                    { label: 'A', value: ps.assists },
                    { label: 'PTS', value: ps.points },
                    { label: '+/-', value: ps.plusMinus },
                    { label: 'PIM', value: ps.pim },
                    { label: 'PPG', value: ps.powerPlayGoals },
                    { label: 'S', value: ps.shots },
                ]
            );
        }
    } else {
        statsContainer.appendChild(contractSlot);
    }

    if (contractData?.current) {
        injectPlayerContract(contractData, name);
    }

    // Last 5 games
    if (p.last5Games && p.last5Games.length > 0) {
        const isGoalie = p.position === 'G';
        const section = document.createElement('div');
        section.className = 'stats-section';
        section.innerHTML = '<h3>Last 5 Games</h3>';

        const scroll = document.createElement('div');
        scroll.className = 'table-scroll';
        const table = document.createElement('table');
        if (isGoalie) {
            table.innerHTML = `
                <thead>
                    <tr>
                        <th class="left">Opponent</th>
                        <th>Decision</th>
                        <th>GA</th>
                        <th>SA</th>
                        <th>SV%</th>
                        <th>TOI</th>
                    </tr>
                </thead>
                <tbody></tbody>
            `;
            const tbody = table.querySelector('tbody');
            p.last5Games.forEach(g => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td class="left">${escapeHtml(g.opponentAbbrev || '—')}</td>
                    <td>${escapeHtml(g.decision || '—')}</td>
                    <td>${g.goalsAgainst ?? '—'}</td>
                    <td>${g.shotsAgainst ?? '—'}</td>
                    <td>${g.savePctg != null ? g.savePctg.toFixed(3) : '—'}</td>
                    <td>${escapeHtml(g.toi || '—')}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            table.innerHTML = `
                <thead>
                    <tr>
                        <th class="left">Opponent</th>
                        <th>G</th>
                        <th>A</th>
                        <th>PTS</th>
                        <th>+/-</th>
                        <th>PIM</th>
                        <th>S</th>
                        <th>TOI</th>
                    </tr>
                </thead>
                <tbody></tbody>
            `;
            const tbody = table.querySelector('tbody');
            p.last5Games.forEach(g => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td class="left">${escapeHtml(g.opponentAbbrev || '—')}</td>
                    <td>${g.goals ?? '—'}</td>
                    <td>${g.assists ?? '—'}</td>
                    <td>${g.points ?? '—'}</td>
                    <td>${g.plusMinus ?? '—'}</td>
                    <td>${g.pim ?? '—'}</td>
                    <td>${g.shots ?? '—'}</td>
                    <td>${escapeHtml(g.toi || '—')}</td>
                `;
                tbody.appendChild(tr);
            });
        }

        scroll.appendChild(table);
        section.appendChild(scroll);
        statsContainer.appendChild(section);
    }

    // Season-by-season totals
    if (p.seasonTotals && p.seasonTotals.length > 0) {
        const nhlSeasons = p.seasonTotals.filter(s => s.leagueAbbrev === 'NHL' && s.gameTypeId !== 3);
        if (nhlSeasons.length > 0) {
            appendSeasonHistoryTable(statsContainer, 'NHL Season History', nhlSeasons, p.position === 'G', false);
        }
        const playoffSeasons = p.seasonTotals.filter(s => s.leagueAbbrev === 'NHL' && s.gameTypeId === 3);
        if (playoffSeasons.length > 0) {
            appendSeasonHistoryTable(statsContainer, 'NHL Playoff History', playoffSeasons, p.position === 'G', true);
        }
    }
}

function appendFeaturedStatGrid(container, title, cards) {
    const section = document.createElement('div');
    section.className = 'stats-section';
    section.innerHTML = `<h3>${escapeHtml(title)}</h3>`;

    const grid = document.createElement('div');
    grid.className = 'featured-stats';
    cards.forEach(c => {
        if (c.value === undefined || c.value === null) return;
        const card = document.createElement('div');
        card.className = 'stat-card';
        card.innerHTML = `
            <div class="stat-value">${escapeHtml(c.value)}</div>
            <div class="stat-label">${escapeHtml(c.label)}</div>
        `;
        grid.appendChild(card);
    });
    section.appendChild(grid);
    container.appendChild(section);
}

function renderPlayerContractSection(container, contractData, playerName) {
    const c = contractData.current;
    const history = Array.isArray(contractData.history) ? contractData.history : [];
    const resolvedName = playerName || contractData?.player?.name || '';

    const section = document.createElement('div');
    section.className = 'stats-section';
    section.innerHTML = '<h3>Contract &amp; Salary Cap</h3>';

    const anomaly = detectContractAnomaly(c, null);
    if (anomaly) {
        const warnBanner = document.createElement('div');
        warnBanner.className = 'contract-warning-banner';
        warnBanner.innerHTML = `
            <span>⚠ Upstream contract figure looks anomalous: ${escapeHtml(anomaly)}.</span>
            <a href="${escapeHtml(puckpediaPlayerUrl(resolvedName))}" target="_blank" rel="noopener noreferrer">Verify on PuckPedia ↗</a>
        `;
        section.appendChild(warnBanner);
    }

    const subParts = [];
    if (c.signedAt) subParts.push(`Signed ${formatDate(c.signedAt)}`);
    if (c.signingTeam) subParts.push(String(c.signingTeam));
    if (typeof c.contractType === 'string' && c.contractType) {
        subParts.push(c.contractType.charAt(0).toUpperCase() + c.contractType.slice(1).replace(/_/g, ' '));
    }

    const { active: activeClauses, future: futureClauses } = classifyClauses(c.clauses, contractData.season);
    if (futureClauses.length > 0) {
        subParts.push(`Upcoming: ${futureClauses.join(', ')}`);
    }

    if (subParts.length > 0) {
        const sub = document.createElement('div');
        sub.className = 'contract-subtitle';
        sub.textContent = subParts.join(' · ');
        section.appendChild(sub);
    }

    const expiryYear = formatSeasonEndYear(c.endSeason);
    const expiryLabel = [expiryYear, c.expiryType].filter(Boolean).join(' ') || '—';

    const clauseStatus = typeof c.clauseStatus?.status === 'string' ? c.clauseStatus.status.toLowerCase() : '';
    let clauseCardValue = 'Unknown';
    if (activeClauses.length > 0) {
        clauseCardValue = activeClauses.join(', ');
    } else if (clauseStatus === 'none' || clauseStatus === 'none_likely') {
        clauseCardValue = 'None';
    } else if (clauseStatus === 'unknown') {
        clauseCardValue = 'Unknown';
    } else if (futureClauses.length > 0) {
        clauseCardValue = 'None';
    }

    const cards = [
        { label: 'Cap Hit', value: formatCapShort(c.capHit), small: false },
        { label: 'AAV', value: formatCapShort(c.aav), small: false },
        { label: 'Total Value', value: formatCapShort(c.totalValue), small: false },
        { label: 'Term', value: c.termYears != null ? `${c.termYears} yr` : '—', small: false },
        { label: 'Years Left', value: c.yearsLeft != null ? String(c.yearsLeft) : '—', small: false },
        { label: 'Expiry', value: expiryLabel, small: true },
        { label: 'Clause', value: clauseCardValue, small: true },
    ];

    const grid = document.createElement('div');
    grid.className = 'contract-summary-grid';
    cards.forEach(item => {
        const card = document.createElement('div');
        card.className = 'stat-card';
        card.innerHTML = `
            <div class="stat-value ${item.small ? 'small-value' : ''}">${escapeHtml(item.value)}</div>
            <div class="stat-label">${escapeHtml(item.label)}</div>
        `;
        grid.appendChild(card);
    });
    section.appendChild(grid);

    // Year-by-year breakdown for matching current contract
    const matchingHistory = history.find(h => h.key && h.key === c.key) || history.find(h => h.current) || null;
    const seasons = Array.isArray(matchingHistory?.seasons) ? matchingHistory.seasons : [];
    if (seasons.length > 0) {
        const h4 = document.createElement('div');
        h4.className = 'contract-subheading';
        h4.textContent = 'Year-by-Year Salary Breakdown';
        section.appendChild(h4);

        const scroll = document.createElement('div');
        scroll.className = 'table-scroll';
        const table = document.createElement('table');
        table.innerHTML = `
            <thead>
                <tr>
                    <th class="left">Season</th>
                    <th class="right">Cap Hit</th>
                    <th class="right">Base Salary</th>
                    <th class="right">Signing Bonus</th>
                    <th class="right">Perf. Bonus</th>
                    <th class="right">Total Salary</th>
                    <th>Clause</th>
                </tr>
            </thead>
            <tbody></tbody>
        `;
        const tbody = table.querySelector('tbody');
        seasons.forEach(s => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td class="left">${escapeHtml(formatSeason(s.season))}</td>
                <td class="right"><strong>${escapeHtml(formatCapFull(s.capHit))}</strong></td>
                <td class="right">${escapeHtml(formatCapFull(s.baseSalary))}</td>
                <td class="right ${s.signingBonus ? '' : 'muted'}">${s.signingBonus ? escapeHtml(formatCapFull(s.signingBonus)) : '—'}</td>
                <td class="right ${s.performanceBonus ? '' : 'muted'}">${s.performanceBonus ? escapeHtml(formatCapFull(s.performanceBonus)) : '—'}</td>
                <td class="right">${escapeHtml(formatCapFull(s.totalSalary))}</td>
                <td>${s.clause ? `<span class="badge clause-badge">${escapeHtml(s.clause)}</span>` : '<span class="muted">—</span>'}</td>
            `;
            tbody.appendChild(tr);
        });
        scroll.appendChild(table);
        section.appendChild(scroll);
    }

    // Contract history
    if (history.length > 1) {
        const h4 = document.createElement('div');
        h4.className = 'contract-subheading';
        h4.textContent = 'Contract History';
        section.appendChild(h4);

        const scroll = document.createElement('div');
        scroll.className = 'table-scroll';
        const table = document.createElement('table');
        table.innerHTML = `
            <thead>
                <tr>
                    <th class="left">Signed</th>
                    <th>Team</th>
                    <th class="left">Type</th>
                    <th>Term</th>
                    <th class="right">Total Value</th>
                    <th class="right">AAV</th>
                    <th>Seasons</th>
                </tr>
            </thead>
            <tbody></tbody>
        `;
        const tbody = table.querySelector('tbody');
        history.forEach(h => {
            const span = (h.startSeason && h.endSeason)
                ? `${formatSeason(h.startSeason)} to ${formatSeason(h.endSeason)}`
                : '—';
            const contractTypeLabel = typeof h.contractType === 'string' && h.contractType
                ? h.contractType.replace(/_/g, ' ')
                : '—';
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td class="left">${escapeHtml(formatDate(h.signedAt))}</td>
                <td>${escapeHtml(h.signingTeam || '—')}</td>
                <td class="left" style="text-transform:capitalize">${escapeHtml(contractTypeLabel)}</td>
                <td>${h.termYears != null ? `${h.termYears} yr` : '—'}</td>
                <td class="right">${escapeHtml(formatCapShort(h.totalValue))}</td>
                <td class="right">${escapeHtml(formatCapShort(h.aav ?? h.capHit))}</td>
                <td class="muted">${escapeHtml(span)}</td>
            `;
            tbody.appendChild(tr);
        });
        scroll.appendChild(table);
        section.appendChild(scroll);
    }

    const sourceMeta = document.createElement('div');
    sourceMeta.className = 'cap-source-meta';
    sourceMeta.innerHTML = `
        <span>Contract data via <a href="https://eyewallanalytics.com" target="_blank" rel="noopener noreferrer">EyeWall Analytics</a></span>
        <a href="${escapeHtml(puckpediaPlayerUrl(resolvedName))}" target="_blank" rel="noopener noreferrer">Verify on PuckPedia ↗</a>
    `;
    section.appendChild(sourceMeta);

    container.appendChild(section);
}

function appendSeasonHistoryTable(container, title, seasons, isGoalie, isPlayoffs) {
    const section = document.createElement('div');
    section.className = 'stats-section';
    section.innerHTML = `<h3>${escapeHtml(title)}</h3>`;

    const scroll = document.createElement('div');
    scroll.className = 'table-scroll';
    const table = document.createElement('table');
    if (isGoalie) {
        table.innerHTML = `
            <thead>
                <tr>
                    <th class="left">Season</th>
                    <th class="left">Team</th>
                    <th>GP</th>
                    <th>W</th>
                    <th>L</th>
                    ${isPlayoffs ? '' : '<th>OTL</th>'}
                    <th>GAA</th>
                    <th>SV%</th>
                    <th>SO</th>
                </tr>
            </thead>
            <tbody></tbody>
        `;
        const tbody = table.querySelector('tbody');
        seasons.forEach(s => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td class="left">${escapeHtml(formatSeason(s.season))}</td>
                <td class="left">${escapeHtml(s.teamName?.default || '—')}</td>
                <td>${s.gamesPlayed}</td>
                <td>${s.wins}</td>
                <td>${s.losses}</td>
                ${isPlayoffs ? '' : `<td>${s.otLosses ?? '—'}</td>`}
                <td>${s.goalsAgainstAvg?.toFixed(2) ?? '—'}</td>
                <td>${s.savePctg?.toFixed(3) ?? '—'}</td>
                <td>${s.shutouts ?? '—'}</td>
            `;
            tbody.appendChild(tr);
        });
    } else {
        table.innerHTML = `
            <thead>
                <tr>
                    <th class="left">Season</th>
                    <th class="left">Team</th>
                    <th>GP</th>
                    <th>G</th>
                    <th>A</th>
                    <th>PTS</th>
                    <th>+/-</th>
                    <th>PIM</th>
                    <th>PPG</th>
                    ${isPlayoffs ? '' : '<th>S</th>'}
                </tr>
            </thead>
            <tbody></tbody>
        `;
        const tbody = table.querySelector('tbody');
        seasons.forEach(s => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td class="left">${escapeHtml(formatSeason(s.season))}</td>
                <td class="left">${escapeHtml(s.teamName?.default || '—')}</td>
                <td>${s.gamesPlayed}</td>
                <td>${s.goals}</td>
                <td>${s.assists}</td>
                <td>${s.points}</td>
                <td>${s.plusMinus ?? '—'}</td>
                <td>${s.pim ?? '—'}</td>
                <td>${s.powerPlayGoals ?? '—'}</td>
                ${isPlayoffs ? '' : `<td>${s.shots ?? '—'}</td>`}
            `;
            tbody.appendChild(tr);
        });
    }

    scroll.appendChild(table);
    section.appendChild(scroll);
    container.appendChild(section);
}

// --- Playoffs: Bracket ---

async function loadBracket() {
    const token = nextNavToken();
    currentTeam = null;
    currentSeries = null;
    currentGame = null;
    setBreadcrumb([]);
    showView('bracket');
    showLoading(true);
    try {
        const data = await apiFetch('/api/playoff-bracket');
        if (token !== navToken) return;
        renderBracket(data);
    } catch (e) {
        if (token !== navToken) return;
        document.getElementById('bracket-content').innerHTML =
            `<p class="loading">Failed to load bracket: ${escapeHtml(e.message)}</p>`;
    } finally {
        if (token === navToken) showLoading(false);
    }
}

function renderBracket(data) {
    const container = document.getElementById('bracket-content');
    container.innerHTML = '';

    const series = data.series || [];
    const letterToGroup = {
        A: 'e1', B: 'e1', C: 'e1', D: 'e1',
        E: 'w1', F: 'w1', G: 'w1', H: 'w1',
        I: 'e2', J: 'e2',
        K: 'w2', L: 'w2',
        M: 'e3',
        N: 'w3',
        O: 'f',
    };

    const groups = { w1: [], w2: [], w3: [], f: [], e3: [], e2: [], e1: [] };
    series.forEach(s => {
        const g = letterToGroup[s.seriesLetter];
        if (g) groups[g].push(s);
    });

    const wrap = document.createElement('div');
    wrap.className = 'bracket-wrap';

    const confRow = document.createElement('div');
    confRow.className = 'bracket-conf-row';
    confRow.innerHTML = `
        <div class="bracket-conf-label bracket-conf-west">Western Conference</div>
        <div class="bracket-conf-label bracket-conf-final">Stanley Cup</div>
        <div class="bracket-conf-label bracket-conf-east">Eastern Conference</div>
    `;
    wrap.appendChild(confRow);

    const grid = document.createElement('div');
    grid.className = 'bracket-grid';

    const columns = [
        { header: '1st Round',  side: 'west',  list: groups.w1, count: 4 },
        { header: '2nd Round',  side: 'west',  list: groups.w2, count: 2 },
        { header: 'Conf Final', side: 'west',  list: groups.w3, count: 1 },
        { header: 'Final',      side: 'final', list: groups.f,  count: 1 },
        { header: 'Conf Final', side: 'east',  list: groups.e3, count: 1 },
        { header: '2nd Round',  side: 'east',  list: groups.e2, count: 2 },
        { header: '1st Round',  side: 'east',  list: groups.e1, count: 4 },
    ];

    columns.forEach(c => {
        const col = document.createElement('div');
        col.className = `bracket-col bracket-col-${c.side}`;

        const header = document.createElement('div');
        header.className = 'bracket-round-header';
        header.textContent = c.header;
        col.appendChild(header);

        const colWrap = document.createElement('div');
        colWrap.className = 'bracket-col-cards';

        if (c.list.length > 0) {
            c.list.forEach(s => colWrap.appendChild(buildSeriesCard(s)));
        } else {
            for (let i = 0; i < c.count; i++) colWrap.appendChild(buildPlaceholder());
        }
        col.appendChild(colWrap);
        grid.appendChild(col);
    });

    wrap.appendChild(grid);
    container.appendChild(wrap);
    renderLeaderboards(container, { limit: 10, topN: 10, title: 'Playoff Leaders' });
}

function buildPlaceholder() {
    const ph = document.createElement('div');
    ph.className = 'bracket-series bracket-placeholder';
    ph.textContent = 'TBD';
    return ph;
}

function buildSeriesCard(s) {
    const card = document.createElement('div');
    card.className = 'bracket-series';
    if (s.winningTeamId) card.classList.add('series-complete');

    const top = s.topSeedTeam || {};
    const bot = s.bottomSeedTeam || {};

    if (!top.abbrev && !bot.abbrev) {
        card.classList.add('bracket-placeholder');
        card.textContent = 'TBD';
        return card;
    }

    const topWon = s.winningTeamId && s.winningTeamId === top.id;
    const botWon = s.winningTeamId && s.winningTeamId === bot.id;

    card.innerHTML = `
        <div class="bracket-series-label">${escapeHtml(s.seriesLetter)}</div>
        ${renderBracketTeam(top, s.topSeedRankAbbrev, s.topSeedWins, topWon, botWon)}
        ${renderBracketTeam(bot, s.bottomSeedRankAbbrev, s.bottomSeedWins, botWon, topWon)}
    `;
    card.onclick = () => loadSeries(s.seriesLetter, top, bot);
    return card;
}

function renderBracketTeam(team, seedAbbrev, wins, won, otherWon) {
    const isTBD = !team.abbrev || team.abbrev === 'TBD';
    const logoHtml = (team.darkLogo || team.logo)
        ? `<img src="${escapeHtml(team.darkLogo || team.logo)}" alt="${escapeHtml(team.abbrev || '')}">`
        : '<span class="bracket-logo-empty"></span>';
    const cls = isTBD ? 'bracket-tbd' : (won ? 'bracket-winner' : (otherWon ? 'bracket-loser' : ''));
    return `
        <div class="bracket-team ${cls}">
            ${logoHtml}
            <span class="bracket-seed">${escapeHtml(seedAbbrev || '')}</span>
            <span class="bracket-abbrev">${escapeHtml(team.abbrev || 'TBD')}</span>
            <span class="bracket-wins">${(wins ?? '') === '' ? '' : wins}</span>
        </div>
    `;
}

// --- Playoffs: Series Detail ---

async function loadSeries(letter, topTeam, botTeam) {
    const token = nextNavToken();
    currentTeam = null;
    currentSeries = { letter, topTeam, botTeam };
    currentGame = null;
    const label = `${topTeam.abbrev || 'TBD'} vs ${botTeam.abbrev || 'TBD'}`;
    setBreadcrumb([
        { label: 'Playoffs', onClick: loadBracket },
        { label: label },
    ]);
    showView('series');
    showLoading(true);
    try {
        const data = await apiFetch(`/api/playoff-series/${encodeURIComponent(letter)}`);
        if (token !== navToken) return;
        renderSeries(data);
    } catch (e) {
        if (token !== navToken) return;
        document.getElementById('series-content').innerHTML =
            `<p class="loading">Failed to load series: ${escapeHtml(e.message)}</p>`;
    } finally {
        if (token === navToken) showLoading(false);
    }
}

function renderSeries(data) {
    const container = document.getElementById('series-content');
    container.innerHTML = '';

    const top = data.topSeedTeam;
    const bot = data.bottomSeedTeam;
    const bestOf = (data.neededToWin || 4) * 2 - 1;

    const header = document.createElement('div');
    header.className = 'series-header';
    header.innerHTML = `
        <div class="series-header-teams">
            <div class="series-header-team" data-abbrev="${escapeHtml(top.abbrev)}">
                <img src="${escapeHtml(top.darkLogo || top.logo)}" alt="${escapeHtml(top.abbrev)}">
                <span>#${top.seed} ${escapeHtml(top.abbrev)}</span>
            </div>
            <div class="series-score-display">${top.seriesWins} &ndash; ${bot.seriesWins}</div>
            <div class="series-header-team" data-abbrev="${escapeHtml(bot.abbrev)}">
                <img src="${escapeHtml(bot.darkLogo || bot.logo)}" alt="${escapeHtml(bot.abbrev)}">
                <span>#${bot.seed} ${escapeHtml(bot.abbrev)}</span>
            </div>
        </div>
        <div class="series-meta-label">Best of ${bestOf} &middot; ${escapeHtml(data.roundLabel || '')}</div>
    `;
    header.querySelectorAll('.series-header-team').forEach(el => {
        const abbrev = el.dataset.abbrev;
        const team = abbrev === top.abbrev ? top : bot;
        const fullName = team.name?.default || abbrev;
        el.style.cursor = 'pointer';
        el.onclick = () => loadTeam(abbrev, fullName, team.darkLogo || team.logo, 'lines');
    });
    container.appendChild(header);

    const section = document.createElement('div');
    section.className = 'stats-section';
    section.innerHTML = '<h3>Games</h3>';

    const scroll = document.createElement('div');
    scroll.className = 'table-scroll';
    const table = document.createElement('table');
    table.innerHTML = `
        <thead>
            <tr>
                <th class="left">Game</th>
                <th class="left">Date</th>
                <th class="left">Matchup</th>
                <th>Score</th>
                <th>Status</th>
            </tr>
        </thead>
        <tbody></tbody>
    `;

    const tbody = table.querySelector('tbody');
    (data.games || []).forEach(g => {
        if (g.ifNecessary && g.gameState === 'FUT') return;
        const date = g.startTimeUTC
            ? new Date(g.startTimeUTC).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
            : '—';
        const away = g.awayTeam.abbrev;
        const home = g.homeTeam.abbrev;
        let score = '—';
        let status = 'Upcoming';
        if (g.gameState === 'OFF' || g.gameState === 'FINAL') {
            score = `${g.awayTeam.score} – ${g.homeTeam.score}`;
            status = 'Final';
        } else if (g.gameState === 'LIVE') {
            score = `${g.awayTeam.score} – ${g.homeTeam.score}`;
            status = 'Live';
        }

        const tr = document.createElement('tr');
        const clickable = g.gameState === 'OFF' || g.gameState === 'FINAL' || g.gameState === 'LIVE';
        if (clickable && g.id) {
            tr.classList.add('game-row-clickable');
            tr.onclick = () => loadGame(g.id, g.gameNumber, away, home);
        }
        tr.innerHTML = `
            <td class="left">Game ${g.gameNumber}</td>
            <td class="left">${escapeHtml(date)}</td>
            <td class="left">${escapeHtml(away)} @ ${escapeHtml(home)}</td>
            <td>${escapeHtml(score)}</td>
            <td>${escapeHtml(status)}</td>
        `;
        tbody.appendChild(tr);
    });

    scroll.appendChild(table);
    section.appendChild(scroll);
    container.appendChild(section);

    const seriesTeams = [top.abbrev, bot.abbrev].filter(Boolean);
    renderLeaderboards(container, { teamAbbrevs: seriesTeams, limit: 50, topN: 5, title: 'Playoff Leaders — This Series' });
}

// --- Game Summary ---

async function loadGame(gameId, gameNumber, away, home) {
    const token = nextNavToken();
    currentTeam = null;
    currentGame = { gameId, gameNumber, away, home };
    const gameLabel = `Game ${gameNumber}`;
    const crumbs = [{ label: 'Playoffs', onClick: loadBracket }];
    if (currentSeries) {
        const seriesLabel = `${currentSeries.topTeam.abbrev || 'TBD'} vs ${currentSeries.botTeam.abbrev || 'TBD'}`;
        const { letter, topTeam, botTeam } = currentSeries;
        crumbs.push({ label: seriesLabel, onClick: () => loadSeries(letter, topTeam, botTeam) });
    }
    setBreadcrumb([...crumbs, { label: gameLabel }]);
    showView('game');
    showLoading(true);
    try {
        const data = await apiFetch(`/api/game/${encodeURIComponent(gameId)}`);
        if (token !== navToken) return;
        renderGame(data);
    } catch (e) {
        if (token !== navToken) return;
        document.getElementById('game-content').innerHTML =
            `<p class="loading">Failed to load game: ${escapeHtml(e.message)}</p>`;
    } finally {
        if (token === navToken) showLoading(false);
    }
}

function renderGame(data) {
    const container = document.getElementById('game-content');
    container.innerHTML = '';

    const away = data.awayTeam || {};
    const home = data.homeTeam || {};

    const stateLabel = (() => {
        if (data.gameState === 'OFF' || data.gameState === 'FINAL') return 'Final';
        if (data.gameState === 'LIVE') return 'Live';
        return data.gameState || '';
    })();
    const dateStr = data.gameDate
        ? new Date(data.gameDate + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
        : '';

    const header = document.createElement('div');
    header.className = 'game-summary-header';
    header.innerHTML = `
        <div class="game-summary-team">
            <img src="${escapeHtml(away.darkLogo || away.logo || '')}" alt="${escapeHtml(away.abbrev || '')}">
            <span class="game-summary-team-abbrev">${escapeHtml(away.abbrev || '')}</span>
        </div>
        <div class="game-summary-score">
            <div class="game-summary-scoreline">${away.score ?? '—'} – ${home.score ?? '—'}</div>
            <div class="game-summary-status">${escapeHtml(stateLabel)}</div>
            <div class="game-summary-date">${escapeHtml(dateStr)}</div>
        </div>
        <div class="game-summary-team">
            <img src="${escapeHtml(home.darkLogo || home.logo || '')}" alt="${escapeHtml(home.abbrev || '')}">
            <span class="game-summary-team-abbrev">${escapeHtml(home.abbrev || '')}</span>
        </div>
    `;
    container.appendChild(header);

    const summary = data.summary || {};

    const stars = summary.threeStars || [];
    if (stars.length) {
        const starsSection = document.createElement('div');
        starsSection.className = 'stats-section';
        starsSection.innerHTML = '<h3>Three Stars</h3>';
        const row = document.createElement('div');
        row.className = 'three-stars-row';
        stars.forEach(s => {
            const card = document.createElement('div');
            card.className = 'three-star-card';
            const statLine = `${s.goals}G ${s.assists}A ${s.points}P`;
            const starLabels = ['1st Star', '2nd Star', '3rd Star'];
            const starName = s.name?.default || '';
            card.innerHTML = `
                <img src="${escapeHtml(s.headshot || '')}" alt="${escapeHtml(starName)}">
                <div class="three-star-info">
                    <div class="three-star-rank">${escapeHtml(starLabels[s.star - 1] || '')}</div>
                    <div class="three-star-name">${escapeHtml(starName)}</div>
                    <div class="three-star-stat">${escapeHtml(s.teamAbbrev)} &middot; ${escapeHtml(statLine)}</div>
                </div>
            `;
            if (s.playerId) {
                const backCrumbs = buildGameBackCrumbs();
                card.onclick = () => loadPlayer(s.playerId, starName, backCrumbs);
            }
            row.appendChild(card);
        });
        starsSection.appendChild(row);
        container.appendChild(starsSection);
    }

    const scoring = summary.scoring || [];
    if (scoring.length) {
        const scoringSection = document.createElement('div');
        scoringSection.className = 'stats-section';
        scoringSection.innerHTML = '<h3>Scoring Summary</h3>';

        scoring.forEach(period => {
            const goals = period.goals || [];
            if (!goals.length) return;

            const pd = period.periodDescriptor || {};
            const periodLabel = pd.periodType === 'OT' ? 'OT'
                : pd.periodType === 'SO' ? 'SO'
                : `${pd.number}${pd.number === 1 ? 'st' : pd.number === 2 ? 'nd' : 'rd'} Period`;

            const scroll = document.createElement('div');
            scroll.className = 'table-scroll';
            scroll.style.marginBottom = '12px';

            const table = document.createElement('table');
            table.innerHTML = `
                <thead>
                    <tr>
                        <th colspan="2" class="left">${escapeHtml(periodLabel)}</th>
                        <th class="left">Goal</th>
                        <th class="left">Assists</th>
                        <th>Type</th>
                    </tr>
                </thead>
                <tbody></tbody>
            `;
            const tbody = table.querySelector('tbody');

            goals.forEach(g => {
                const tr = document.createElement('tr');
                const scorerName = `${g.firstName?.default || ''} ${g.lastName?.default || ''}`.trim();
                const teamAbbrev = g.teamAbbrev?.default || '';
                const assistsHtml = (g.assists || []).map(a => {
                    const aName = `${a.firstName?.default || ''} ${a.lastName?.default || ''}`.trim();
                    return `<span class="player-link" data-id="${escapeHtml(a.playerId || '')}">${escapeHtml(aName)}</span>`;
                }).join(', ');
                const backCrumbs = buildGameBackCrumbs();

                tr.innerHTML = `
                    <td class="muted" style="font-size:12.5px;min-width:46px">${escapeHtml(g.timeInPeriod || '')}</td>
                    <td class="muted" style="font-size:12.5px">${escapeHtml(teamAbbrev)}</td>
                    <td class="left"><span class="player-link" data-id="${escapeHtml(g.playerId || '')}">${escapeHtml(scorerName)}</span></td>
                    <td class="left muted" style="font-size:13px">${assistsHtml}</td>
                    <td class="muted" style="font-size:12px;text-transform:uppercase">${escapeHtml(g.strength || 'ev')}</td>
                `;

                tr.querySelectorAll('.player-link').forEach(el => {
                    const pid = parseInt(el.dataset.id, 10);
                    if (!pid) return;
                    el.onclick = (e) => {
                        e.stopPropagation();
                        loadPlayer(pid, el.textContent.trim(), backCrumbs);
                    };
                });

                tbody.appendChild(tr);
            });

            scroll.appendChild(table);
            scoringSection.appendChild(scroll);
        });

        container.appendChild(scoringSection);
    }
}

function buildGameBackCrumbs() {
    const crumbs = [{ label: 'Playoffs', onClick: loadBracket }];
    if (currentSeries) {
        const seriesLabel = `${currentSeries.topTeam.abbrev || 'TBD'} vs ${currentSeries.botTeam.abbrev || 'TBD'}`;
        const { letter, topTeam, botTeam } = currentSeries;
        crumbs.push({ label: seriesLabel, onClick: () => loadSeries(letter, topTeam, botTeam) });
    }
    if (currentGame) {
        const { gameId, gameNumber, away, home } = currentGame;
        crumbs.push({ label: `Game ${gameNumber}`, onClick: () => loadGame(gameId, gameNumber, away, home) });
    }
    return crumbs;
}

// --- Playoff Leaderboards ---

function renderLeaderboards(container, opts = {}) {
    const { teamAbbrevs, limit = 10, topN = 10, title = 'Playoff Leaders' } = opts;

    const section = document.createElement('div');
    section.className = 'leaderboards-section';
    section.innerHTML = `<h3>${escapeHtml(title)}</h3>`;

    const grid = document.createElement('div');
    grid.className = 'leaderboards-grid';
    section.appendChild(grid);
    container.appendChild(section);

    const categories = [
        { url: `/api/playoff-leaders/skaters?category=goals&limit=${limit}`, label: 'Goals', fmt: v => v },
        { url: `/api/playoff-leaders/skaters?category=assists&limit=${limit}`, label: 'Assists', fmt: v => v },
        { url: `/api/playoff-leaders/skaters?category=points&limit=${limit}`, label: 'Points', fmt: v => v },
        { url: `/api/playoff-leaders/goalies?category=savePctg&limit=${limit}`, label: 'Save %', fmt: v => (v * 100).toFixed(1) + '%' },
    ];

    const seriesSnapshot = currentSeries;
    categories.forEach(cat => {
        const card = document.createElement('div');
        card.className = 'leaderboard-card';
        card.innerHTML = `<div class="leaderboard-card-title">${escapeHtml(cat.label)}</div><div class="leaderboard-entries"></div>`;
        grid.appendChild(card);
        const entriesEl = card.querySelector('.leaderboard-entries');

        apiFetch(cat.url).then(data => {
            let players = data.players || [];
            if (teamAbbrevs && teamAbbrevs.length) {
                players = players.filter(p => teamAbbrevs.includes(p.teamAbbrev));
            }
            players = players.slice(0, topN);

            if (!players.length) {
                entriesEl.innerHTML = '<p class="muted" style="font-size:12.5px;padding:4px 0">No data</p>';
                return;
            }

            players.forEach(p => {
                const name = `${p.firstName?.default || ''} ${p.lastName?.default || ''}`.trim();
                const entry = document.createElement('div');
                entry.className = 'leaderboard-entry';
                entry.innerHTML = `
                    <img src="${escapeHtml(p.headshot || '')}" alt="${escapeHtml(name)}">
                    <div class="leaderboard-entry-info">
                        <div class="leaderboard-entry-name">${escapeHtml(name)}</div>
                        <div class="leaderboard-entry-team">${escapeHtml(p.teamAbbrev || '')}</div>
                    </div>
                    <div class="leaderboard-entry-value">${escapeHtml(cat.fmt(p.value))}</div>
                `;
                if (p.id) {
                    const backCrumbs = seriesSnapshot
                        ? [{ label: 'Playoffs', onClick: loadBracket },
                           { label: `${seriesSnapshot.topTeam.abbrev} vs ${seriesSnapshot.botTeam.abbrev}`,
                             onClick: () => loadSeries(seriesSnapshot.letter, seriesSnapshot.topTeam, seriesSnapshot.botTeam) }]
                        : [{ label: 'Playoffs', onClick: loadBracket }];
                    entry.onclick = () => loadPlayer(p.id, name, backCrumbs);
                }
                entriesEl.appendChild(entry);
            });
        }).catch(() => {
            entriesEl.innerHTML = '<p class="muted" style="font-size:12.5px;padding:4px 0">Unavailable</p>';
        });
    });
}
