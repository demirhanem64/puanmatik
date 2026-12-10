document.addEventListener('DOMContentLoaded', () => {
    // --- Constants ---
    const MAX_ENTRY_SCORE = 999999;
    const MAX_ROUND = 9999;
    const MAX_PLAYER_NAME_LENGTH = 30;
    const MAX_ENTRY_TIMESTAMP = Number.MAX_SAFE_INTEGER - 1000000;
    const STORAGE_KEY = 'puanmatik_state_v3';
    const VALID_INPUT_MODES = new Set(['penalty', 'reward']);
    const VALID_PLAYER_IDS = new Set([0, 1, 2, 3]);

    let lastEntryTimestamp = 0;

    function createDefaultPlayers() {
        return [
            { id: 0, name: 'Oyuncu 1', score: 0, history: [], isCik: false },
            { id: 1, name: 'Oyuncu 2', score: 0, history: [], isCik: false },
            { id: 2, name: 'Oyuncu 3', score: 0, history: [], isCik: false },
            { id: 3, name: 'Oyuncu 4', score: 0, history: [], isCik: false }
        ];
    }

    function isPlainObject(value) {
        return value !== null && typeof value === 'object' && !Array.isArray(value);
    }

    function parseStrictPositiveInt(raw, max) {
        if (typeof raw !== 'number' && typeof raw !== 'string') {
            return null;
        }
        const str = String(raw).trim();
        if (!/^[1-9]\d*$/.test(str)) {
            return null;
        }
        const n = Number(str);
        if (!Number.isSafeInteger(n) || n < 1 || n > max) {
            return null;
        }
        return n;
    }

    function isValidHistoryEntry(item) {
        return isPlainObject(item)
            && VALID_INPUT_MODES.has(item.type)
            && Number.isSafeInteger(item.value)
            && item.value >= 1
            && item.value <= MAX_ENTRY_SCORE
            && Number.isSafeInteger(item.round)
            && item.round >= 1
            && item.round <= MAX_ROUND;
    }

    function getEntryDelta(item) {
        if (!isValidHistoryEntry(item)) return 0;
        if (item.type === 'penalty') return item.value;
        if (item.type === 'reward') return -item.value;
        return 0;
    }

    function generateEntryTimestamp() {
        const now = Date.now();
        lastEntryTimestamp = now > lastEntryTimestamp ? now : lastEntryTimestamp + 1;
        return lastEntryTimestamp;
    }

    // --- State ---
    let gameState = {
        players: createDefaultPlayers(),
        round: 1,
        viewedRound: 1,
        activePlayerId: null,
        currentInput: '0',
        inputMode: 'penalty', // 'penalty' or 'reward'
        dealerId: null
    };

    function roundHasReward(roundNum) {
        return gameState.players.some(player =>
            Array.isArray(player.history)
            && player.history.some(
                item => isValidHistoryEntry(item)
                    && item.round === roundNum
                    && item.type === 'reward'
            )
        );
    }

    function isPatRound(roundNum) {
        return Number.isSafeInteger(roundNum)
            && roundNum >= 1
            && roundNum < gameState.round
            && !roundHasReward(roundNum);
    }

    // --- DOM Elements ---
    const roundCounter = document.getElementById('roundCounter');
    const roundPatBadge = document.getElementById('roundPatBadge');
    const prevRoundBtn = document.getElementById('prevRoundBtn');
    const nextRoundNavBtn = document.getElementById('nextRoundNavBtn');
    const allHistoryBtn = document.getElementById('allHistoryBtn');
    const nextRoundBtn = document.getElementById('nextRoundBtn');
    const resetBtn = document.getElementById('resetBtn');

    const modalOverlay = document.getElementById('modalOverlay');
    const closeModal = document.getElementById('closeModal');
    const modalPlayerName = document.getElementById('modalPlayerName');

    const globalHistoryModal = document.getElementById('globalHistoryModal');
    const closeGlobalModal = document.getElementById('closeGlobalModal');
    const globalHistoryContainer = document.getElementById('globalHistoryContainer');

    const pastRoundModal = document.getElementById('pastRoundModal');
    const closePastModal = document.getElementById('closePastModal');
    const pastModalPlayerName = document.getElementById('pastModalPlayerName');
    const pastModalRoundInfo = document.getElementById('pastModalRoundInfo');
    const pastHistoryContainer = document.getElementById('pastHistoryContainer');

    const resultsModal = document.getElementById('resultsModal');
    const closeResultsBtn = document.getElementById('closeResultsModal');
    const finishGameBtn = document.getElementById('finishGameBtn');
    const newGameBtn = document.getElementById('newGameBtn');
    const shareResultBtn = document.getElementById('shareResultBtn');
    const rankingList = document.getElementById('rankingList');
    const winnerNameDisplay = document.getElementById('winnerNameDisplay');
    const trophyImg = document.getElementById('trophyImg');
    const penaltyBtn = document.getElementById('penaltyBtn');
    const rewardBtn = document.getElementById('rewardBtn');
    const currentInputDisplay = document.getElementById('currentInput');
    const saveScoreBtn = document.getElementById('saveScoreBtn');
    const numButtons = document.querySelectorAll('.num-btn[data-val]');
    const doubleZeroBtn = document.getElementById('doubleZeroBtn');
    const clearBtn = document.querySelector('.num-btn.clear');
    const backspaceBtn = document.getElementById('backspace');
    const tableContainer = document.querySelector('.table-container');
    const historyContainer = document.getElementById('historyContainer');
    const cikIndicator = document.getElementById('cikIndicator');

    // --- Initialization ---
    function sanitizeSavedState(parsed) {
        if (!isPlainObject(parsed) || !Array.isArray(parsed.players) || parsed.players.length !== 4) {
            return null;
        }

        const templates = createDefaultPlayers();
        const seenTimestamps = new Set();
        let maxTimestamp = lastEntryTimestamp;
        const sanitizedPlayers = [];

        for (const template of templates) {
            const rawPlayer = parsed.players.find(p => isPlainObject(p) && p.id === template.id);
            if (!rawPlayer) {
                return null;
            }

            let sanitizedName = template.name;
            if (typeof rawPlayer.name === 'string') {
                const trimmed = rawPlayer.name.trim();
                if (trimmed.length > 0 && trimmed.length <= MAX_PLAYER_NAME_LENGTH) {
                    sanitizedName = trimmed;
                }
            }

            const sanitizedHistory = [];
            if (Array.isArray(rawPlayer.history)) {
                for (const rawEntry of rawPlayer.history) {
                    if (!isPlainObject(rawEntry)) continue;

                    const type = VALID_INPUT_MODES.has(rawEntry.type) ? rawEntry.type : null;
                    const value = parseStrictPositiveInt(rawEntry.value, MAX_ENTRY_SCORE);
                    const rawRound = rawEntry.round === undefined ? 1 : rawEntry.round;
                    const round = parseStrictPositiveInt(rawRound, MAX_ROUND);
                    let timestamp = parseStrictPositiveInt(rawEntry.timestamp, MAX_ENTRY_TIMESTAMP);

                    if (type === null || value === null || round === null || timestamp === null) {
                        continue;
                    }

                    if (seenTimestamps.has(timestamp)) {
                        const nextTs = Math.max(maxTimestamp, timestamp) + 1;
                        if (!Number.isSafeInteger(nextTs) || nextTs > MAX_ENTRY_TIMESTAMP) {
                            continue;
                        }
                        timestamp = nextTs;
                    }
                    if (timestamp > maxTimestamp) {
                        maxTimestamp = timestamp;
                    }
                    seenTimestamps.add(timestamp);

                    sanitizedHistory.push({
                        timestamp,
                        value,
                        type,
                        round
                    });
                }
            }

            const sanitizedPlayer = {
                id: template.id,
                name: sanitizedName,
                score: 0,
                history: sanitizedHistory,
                isCik: Boolean(rawPlayer.isCik)
            };
            recalculatePlayerScore(sanitizedPlayer);
            sanitizedPlayers.push(sanitizedPlayer);
        }

        const sanitizedRound = parseStrictPositiveInt(parsed.round, MAX_ROUND) ?? 1;
        const parsedViewedRound = parseStrictPositiveInt(parsed.viewedRound, sanitizedRound);
        const sanitizedViewedRound = parsedViewedRound ?? sanitizedRound;
        const sanitizedDealerId = VALID_PLAYER_IDS.has(parsed.dealerId) ? parsed.dealerId : null;

        lastEntryTimestamp = maxTimestamp;

        return {
            players: sanitizedPlayers,
            round: sanitizedRound,
            viewedRound: sanitizedViewedRound,
            dealerId: sanitizedDealerId
        };
    }

    function init() {
        let savedData = null;
        try {
            savedData = sessionStorage.getItem(STORAGE_KEY);
        } catch (e) {
            console.error('Cache read error', e);
        }

        if (savedData) {
            try {
                const parsed = JSON.parse(savedData);
                const sanitized = sanitizeSavedState(parsed);
                if (sanitized) {
                    gameState.players = sanitized.players;
                    gameState.round = sanitized.round;
                    gameState.viewedRound = sanitized.viewedRound;
                    gameState.dealerId = sanitized.dealerId;
                } else {
                    console.warn('Invalid saved state schema; falling back to default state.');
                }
            } catch (e) {
                console.error('Cache parsing error', e);
            }
        }
        updateUI();
    }

    function saveState() {
        try {
            sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
                players: gameState.players,
                round: gameState.round,
                dealerId: gameState.dealerId
            }));
        } catch (e) {
            console.error('Cache write error', e);
        }
    }

    // --- UI Updates ---
    function updateUI() {
        const viewedRoundIsPat = isPatRound(gameState.viewedRound);
        const isViewingPastRound = gameState.viewedRound < gameState.round;

        if (roundCounter) {
            roundCounter.textContent = gameState.viewedRound;
            // Highlight if viewing past round
            roundCounter.style.color = gameState.viewedRound === gameState.round ? 'var(--accent-primary)' : 'var(--accent-secondary)';
        }

        if (roundPatBadge) {
            roundPatBadge.style.display = viewedRoundIsPat ? 'inline-flex' : 'none';
        }

        // Cik indicator logic
        if (cikIndicator) {
            const cikRounds = [1, 5, 9, 13];
            cikIndicator.style.display = cikRounds.includes(gameState.viewedRound) ? 'flex' : 'none';
        }

        // Find min and max scores (excluding 0 if nobody has points, or just handle all zero)
        const scores = gameState.players.map(p => p.score);
        const maxScore = Math.max(...scores);
        const minScore = Math.min(...scores);
        const allZero = scores.every(s => s === 0);

        gameState.players.forEach(player => {
            const scoreEl = document.getElementById(`score-${player.id}`);
            const nameEl = document.getElementById(`name-${player.id}`);
            const historyPreview = document.getElementById(`history-preview-${player.id}`);
            const roundScoreBadge = document.getElementById(`round-score-${player.id}`);
            const card = document.querySelector(`.player-card[data-player-id="${player.id}"]`);

            const roundHistory = player.history.filter(
                h => h.round === gameState.viewedRound && isValidHistoryEntry(h)
            );

            if (scoreEl) scoreEl.textContent = player.score;
            if (nameEl) nameEl.textContent = player.name;

            if (card) {
                // Remove existing highlights
                card.classList.remove('card-highest', 'card-lowest');
                card.classList.toggle('viewing-past-round', isViewingPastRound);
                
                if (!allZero) {
                    if (player.score === maxScore) {
                        card.classList.add('card-highest');
                    }
                    if (player.score === minScore) {
                        card.classList.add('card-lowest');
                    }
                }
            }

            if (roundScoreBadge) {
                roundScoreBadge.classList.remove('score-negative', 'score-positive', 'score-zero');
                if (isViewingPastRound) {
                    const roundNetScore = roundHistory.reduce((sum, item) => sum + getEntryDelta(item), 0);
                    roundScoreBadge.textContent = `${gameState.viewedRound}. Tur: ${formatSignedScore(roundNetScore)}`;
                    if (roundNetScore < 0) {
                        roundScoreBadge.classList.add('score-negative');
                    } else if (roundNetScore > 0) {
                        roundScoreBadge.classList.add('score-positive');
                    } else {
                        roundScoreBadge.classList.add('score-zero');
                    }
                    roundScoreBadge.style.display = 'inline-flex';
                } else {
                    roundScoreBadge.textContent = '';
                    roundScoreBadge.style.display = 'none';
                }
            }

            if (historyPreview) {
                const allItems = roundHistory.slice().reverse();
                const fragment = document.createDocumentFragment();

                if (allItems.length === 0) {
                    const emptyEl = document.createElement('div');
                    emptyEl.style.fontSize = '0.7rem';
                    if (viewedRoundIsPat) {
                        emptyEl.style.opacity = '0.9';
                        emptyEl.style.color = 'var(--warning)';
                        emptyEl.style.fontWeight = '700';
                        emptyEl.textContent = `${gameState.viewedRound}. Tur: PAT`;
                    } else {
                        emptyEl.style.opacity = '0.3';
                        emptyEl.textContent = `${gameState.viewedRound}. Turda işlem yok`;
                    }
                    fragment.appendChild(emptyEl);
                } else {
                    allItems.forEach(item => {
                        const isPenalty = item.type === 'penalty';
                        const row = document.createElement('div');
                        row.className = 'history-item-mini';

                        const valSpan = document.createElement('span');
                        valSpan.className = isPenalty ? 'history-val-penalty' : 'history-val-reward';
                        valSpan.textContent = `${isPenalty ? '+' : '-'}${item.value}`;

                        const labelSpan = document.createElement('span');
                        labelSpan.textContent = isPenalty ? 'Ceza' : 'Ödül';

                        row.append(valSpan, labelSpan);
                        fragment.appendChild(row);
                    });
                }

                historyPreview.replaceChildren(fragment);
            }

            // Update Cik Toggle UI
            const cikToggle = card ? card.querySelector('.cik-toggle') : null;
            if (cikToggle) {
                if (player.isCik) {
                    cikToggle.classList.add('active');
                    // Check if it's a blinking round (1, 5, 9, 13)
                    const cikRounds = [1, 5, 9, 13];
                    if (cikRounds.includes(gameState.viewedRound)) {
                        cikToggle.classList.add('blinking');
                    } else {
                        cikToggle.classList.remove('blinking');
                    }
                } else {
                    cikToggle.classList.remove('active', 'blinking');
                }
            }

            // Update Dealer UI
            if (card) {
                if (gameState.dealerId === player.id) {
                    card.classList.add('is-dealer');
                } else {
                    card.classList.remove('is-dealer');
                }
            }
        });

        // Update Losing Probabilities
        updateLosingProbabilities();
    }

    function updateLosingProbabilities() {
        const players = gameState.players;
        const scores = players.map(p => (Number.isFinite(p.score) ? p.score : 0));
        const minScore = Math.min(...scores);
        const maxScore = Math.max(...scores);
        const allZero = scores.every(s => s === 0);

        if (allZero) {
            players.forEach(p => {
                const probEl = document.getElementById(`prob-${p.id}`);
                if (probEl) probEl.textContent = '%25';
            });
            return;
        }

        // Logic: Distance from the leader (minScore) determines losing probability
        // High score = further from leader = high losing probability
        const buffer = 10; // Small buffer to ensure even the leader has a tiny %
        const weights = scores.map(s => (s - minScore) + buffer);
        const totalWeight = weights.reduce((sum, w) => sum + w, 0);

        players.forEach((player, index) => {
            const probEl = document.getElementById(`prob-${player.id}`);
            if (probEl) {
                const probability = Math.round((weights[index] / totalWeight) * 100);
                probEl.textContent = `%${probability}`;
            }
        });
    }

    function updateModalDisplay() {
        currentInputDisplay.textContent = gameState.currentInput;
        renderHistoryList();
    }

    function renderHistoryList() {
        if (gameState.activePlayerId === null || !historyContainer) return;

        const player = gameState.players.find(p => p.id === gameState.activePlayerId);
        if (!player) return;

        // Only show items from the round being viewed
        const roundHistory = player.history.filter(
            h => h.round === gameState.viewedRound && isValidHistoryEntry(h)
        );
        const fragment = document.createDocumentFragment();

        if (roundHistory.length === 0) {
            const emptyMsg = document.createElement('p');
            emptyMsg.style.textAlign = 'center';
            emptyMsg.style.color = 'var(--text-secondary)';
            emptyMsg.style.fontSize = '0.8rem';
            emptyMsg.style.padding = '1rem';
            emptyMsg.textContent = `${gameState.viewedRound}. Turda henüz işlem yok.`;
            fragment.appendChild(emptyMsg);
            historyContainer.replaceChildren(fragment);
            return;
        }

        const header = document.createElement('div');
        header.style.fontSize = '0.7rem';
        header.style.color = 'var(--accent-secondary)';
        header.style.marginBottom = '0.5rem';
        header.style.textAlign = 'center';
        header.style.opacity = '0.8';
        header.textContent = `${gameState.viewedRound}. Tur İşlemleri`;
        fragment.appendChild(header);

        roundHistory.slice().reverse().forEach(item => {
            const isPenalty = item.type === 'penalty';

            const row = document.createElement('div');
            row.className = 'history-row';

            const info = document.createElement('div');
            info.className = 'history-info';

            const tag = document.createElement('span');
            tag.className = `history-type-tag ${isPenalty ? 'type-penalty' : 'type-reward'}`;
            tag.textContent = `${isPenalty ? '+' : '-'}${item.value}`;

            const label = document.createElement('span');
            label.style.fontSize = '0.9rem';
            label.style.fontWeight = '600';
            label.textContent = isPenalty ? 'Ceza' : 'Ödül';

            info.append(tag, label);

            const actions = document.createElement('div');
            actions.className = 'history-actions';

            const editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.className = 'action-btn edit';
            editBtn.dataset.entryId = String(item.timestamp);
            editBtn.dataset.playerId = String(player.id);
            editBtn.title = 'Düzenle';
            editBtn.textContent = '✎';
            editBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                editHistoryEntry(player.id, item.timestamp);
            });

            const deleteBtn = document.createElement('button');
            deleteBtn.type = 'button';
            deleteBtn.className = 'action-btn delete';
            deleteBtn.dataset.entryId = String(item.timestamp);
            deleteBtn.dataset.playerId = String(player.id);
            deleteBtn.title = 'Sil';
            deleteBtn.textContent = '🗑';
            deleteBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                deleteHistoryEntry(player.id, item.timestamp);
            });

            actions.append(editBtn, deleteBtn);
            row.append(info, actions);
            fragment.appendChild(row);
        });

        historyContainer.replaceChildren(fragment);
    }

    function formatSignedScore(val) {
        return val > 0 ? `+${val}` : String(val);
    }

    function getScoreColor(val) {
        if (val < 0) return 'var(--success)';
        if (val === 0) return 'var(--text-secondary)';
        return 'var(--danger)';
    }

    function renderGlobalHistoryList() {
        if (!globalHistoryContainer) return;

        // Group by round
        const rounds = Object.create(null);
        gameState.players.forEach(player => {
            player.history.forEach(item => {
                if (!isValidHistoryEntry(item)) return;
                if (!rounds[item.round]) rounds[item.round] = Object.create(null);
                if (!rounds[item.round][player.id]) rounds[item.round][player.id] = [];
                rounds[item.round][player.id].push(item);
            });
        });

        for (let r = 1; r < gameState.round; r++) {
            if (!rounds[r]) rounds[r] = Object.create(null);
        }

        const sortedRounds = Object.keys(rounds).sort((a, b) => Number(b) - Number(a));
        const fragment = document.createDocumentFragment();

        if (sortedRounds.length === 0) {
            const emptyMsg = document.createElement('p');
            emptyMsg.style.textAlign = 'center';
            emptyMsg.style.color = 'var(--text-secondary)';
            emptyMsg.style.padding = '2rem';
            emptyMsg.textContent = 'Henüz kayıtlı işlem bulunamadı.';
            fragment.appendChild(emptyMsg);
            globalHistoryContainer.replaceChildren(fragment);
            return;
        }

        // Overall Standings Summary Card (lowest score at top)
        const overallCard = document.createElement('div');
        overallCard.className = 'round-group overall-standings-card';

        const overallTitle = document.createElement('div');
        overallTitle.className = 'round-group-title';

        const overallHeading = document.createElement('span');
        overallHeading.textContent = 'GENEL SIRALAMA';

        const overallSubtitle = document.createElement('span');
        overallSubtitle.className = 'overall-subtitle';
        overallSubtitle.textContent = 'Toplam Skor';

        overallTitle.append(overallHeading, overallSubtitle);
        overallCard.appendChild(overallTitle);

        const sortedStandings = [...gameState.players].sort(
            (a, b) => (a.score - b.score) || (a.id - b.id)
        );
        sortedStandings.forEach((player, idx) => {
            const row = document.createElement('div');
            row.className = 'overall-rank-row';

            const left = document.createElement('div');
            left.className = 'overall-rank-left';

            const rankNum = document.createElement('span');
            rankNum.className = 'overall-rank-num';
            rankNum.textContent = `${idx + 1}.`;

            const nameSpan = document.createElement('span');
            nameSpan.className = 'overall-rank-name';
            nameSpan.textContent = player.name;

            left.append(rankNum, nameSpan);

            const scoreSpan = document.createElement('span');
            scoreSpan.className = 'overall-rank-score';
            scoreSpan.style.color = getScoreColor(player.score);
            scoreSpan.textContent = `${formatSignedScore(player.score)} Puan`;

            row.append(left, scoreSpan);
            overallCard.appendChild(row);
        });

        fragment.appendChild(overallCard);

        sortedRounds.forEach(rNum => {
            const roundNumber = parseInt(rNum, 10);
            const hasReward = roundHasReward(roundNumber);
            const patRound = isPatRound(roundNumber);

            const playerSummaries = gameState.players.map(player => {
                const entries = rounds[rNum][player.id] || [];
                const total = entries.reduce((sum, item) => sum + getEntryDelta(item), 0);
                const cumulativeTotal = player.history.reduce((sum, item) => (
                    isValidHistoryEntry(item) && item.round <= roundNumber
                        ? sum + getEntryDelta(item)
                        : sum
                ), 0);
                return { player, entries, total, cumulativeTotal };
            }).sort((a, b) =>
                (a.total - b.total)
                || (a.cumulativeTotal - b.cumulativeTotal)
                || (a.player.id - b.player.id)
            );

            const minRoundScore = playerSummaries.length > 0 ? playerSummaries[0].total : 0;
            const leaders = playerSummaries.filter(s => s.total === minRoundScore);
            const winnerPlayer = (hasReward && leaders.length === 1 && minRoundScore !== 0)
                ? leaders[0].player
                : null;

            const roundGroup = document.createElement('div');
            roundGroup.className = 'round-group';

            const roundTitle = document.createElement('div');
            roundTitle.className = 'round-group-title';

            const titleSpan = document.createElement('span');
            titleSpan.append(document.createTextNode(`${rNum}. TUR`));
            if (winnerPlayer) {
                titleSpan.append(document.createTextNode(' '));
                const winnerSpan = document.createElement('span');
                winnerSpan.style.color = 'var(--success)';
                winnerSpan.style.fontSize = '0.9em';
                winnerSpan.style.marginLeft = '10px';
                winnerSpan.textContent = `- ${winnerPlayer.name} 🏆`;
                titleSpan.append(winnerSpan);
            }
            roundTitle.appendChild(titleSpan);
            if (patRound) {
                const patBadge = document.createElement('span');
                patBadge.className = 'pat-badge';
                patBadge.textContent = 'PAT';
                roundTitle.appendChild(patBadge);
            }
            roundGroup.appendChild(roundTitle);

            playerSummaries.forEach(({ player, entries, total: pTotal, cumulativeTotal }, idx) => {
                const playerGroup = document.createElement('div');
                playerGroup.className = entries.length === 0
                    ? 'player-history-group player-history-group-empty'
                    : 'player-history-group';

                const playerHeader = document.createElement('div');
                playerHeader.className = 'player-group-name player-round-header';

                const roundColor = getScoreColor(pTotal);

                const nameBox = document.createElement('div');
                nameBox.className = 'player-round-name';

                const rankSpan = document.createElement('span');
                rankSpan.className = 'round-rank-num';
                rankSpan.textContent = `${idx + 1}.`;

                const dotSpan = document.createElement('span');
                dotSpan.className = 'round-player-dot';
                dotSpan.style.color = roundColor;
                dotSpan.textContent = '●';

                const labelSpan = document.createElement('span');
                labelSpan.className = 'round-player-label';
                labelSpan.textContent = player.name;

                nameBox.append(rankSpan, dotSpan, labelSpan);

                const scoresBox = document.createElement('div');
                scoresBox.className = 'player-round-scores';

                const roundScoreSpan = document.createElement('span');
                roundScoreSpan.className = 'round-score-val';
                roundScoreSpan.style.color = roundColor;
                roundScoreSpan.textContent = `Tur: ${formatSignedScore(pTotal)}`;

                const totalPill = document.createElement('span');
                totalPill.className = 'total-score-pill';
                totalPill.style.color = getScoreColor(cumulativeTotal);
                totalPill.textContent = `Toplam: ${formatSignedScore(cumulativeTotal)}`;

                scoresBox.append(roundScoreSpan, totalPill);
                playerHeader.append(nameBox, scoresBox);
                playerGroup.appendChild(playerHeader);

                entries.forEach(item => {
                    const isPenalty = item.type === 'penalty';

                    const row = document.createElement('div');
                    row.className = 'history-row history-row-compact';

                    const info = document.createElement('div');
                    info.className = 'history-info';

                    const tag = document.createElement('span');
                    tag.className = `history-type-tag ${isPenalty ? 'type-penalty' : 'type-reward'}`;
                    tag.style.fontSize = '0.7rem';
                    tag.textContent = `${isPenalty ? '+' : '-'}${item.value}`;

                    const label = document.createElement('span');
                    label.style.fontSize = '0.8rem';
                    label.style.fontWeight = '600';
                    label.style.color = 'var(--text-secondary)';
                    label.textContent = isPenalty ? 'Ceza' : 'Ödül';

                    info.append(tag, label);

                    const actions = document.createElement('div');
                    actions.className = 'history-actions';

                    const editBtn = document.createElement('button');
                    editBtn.type = 'button';
                    editBtn.className = 'action-btn edit';
                    editBtn.dataset.playerId = String(player.id);
                    editBtn.dataset.entryId = String(item.timestamp);
                    editBtn.style.fontSize = '0.9rem';
                    editBtn.title = 'Düzenle';
                    editBtn.textContent = '✎';
                    editBtn.addEventListener('click', () => {
                        editHistoryEntry(player.id, item.timestamp);
                        renderGlobalHistoryList();
                    });

                    const deleteBtn = document.createElement('button');
                    deleteBtn.type = 'button';
                    deleteBtn.className = 'action-btn delete';
                    deleteBtn.dataset.playerId = String(player.id);
                    deleteBtn.dataset.entryId = String(item.timestamp);
                    deleteBtn.style.fontSize = '0.9rem';
                    deleteBtn.title = 'Sil';
                    deleteBtn.textContent = '🗑';
                    deleteBtn.addEventListener('click', () => {
                        deleteHistoryEntry(player.id, item.timestamp);
                        renderGlobalHistoryList();
                    });

                    actions.append(editBtn, deleteBtn);
                    row.append(info, actions);
                    playerGroup.appendChild(row);
                });

                roundGroup.appendChild(playerGroup);
            });

            fragment.appendChild(roundGroup);
        });

        globalHistoryContainer.replaceChildren(fragment);
    }

    // --- Actions ---
    function editPlayerName(playerId) {
        const player = gameState.players.find(p => p.id === playerId);
        if (!player) return;

        const newName = prompt(`${player.name} için yeni isim girin:`, player.name);
        if (newName === null) return;

        const trimmedName = newName.trim();
        if (trimmedName.length === 0) {
            alert('Oyuncu adı boş olamaz.');
            return;
        }
        if (trimmedName.length > MAX_PLAYER_NAME_LENGTH) {
            alert(`Oyuncu adı en fazla ${MAX_PLAYER_NAME_LENGTH} karakter olabilir.`);
            return;
        }

        player.name = trimmedName;
        updateUI();
        saveState();
    }

    function deleteHistoryEntry(playerId, timestamp) {
        const player = gameState.players.find(p => p.id === playerId);
        if (!player) return;
        const entry = player.history.find(item => item.timestamp === timestamp);
        if (!entry) return;

        if (!confirm('Bu işlemi silmek istediğinize emin misiniz?')) return;
        player.history = player.history.filter(item => item.timestamp !== timestamp);
        recalculatePlayerScore(player);
        updateUI();
        saveState();
        renderHistoryList();
    }

    function editHistoryEntry(playerId, timestamp) {
        const player = gameState.players.find(p => p.id === playerId);
        if (!player) return;
        const entry = player.history.find(item => item.timestamp === timestamp);
        if (!entry) return;

        const newValue = prompt(`Yeni değeri girin (${entry.type === 'penalty' ? 'Ceza' : 'Ödül'}):`, String(entry.value));
        if (newValue === null) return;

        const parsedValue = parseStrictPositiveInt(newValue, MAX_ENTRY_SCORE);
        if (parsedValue === null) {
            alert(`Lütfen 1 ile ${MAX_ENTRY_SCORE} arasında geçerli bir tam sayı girin.`);
            return;
        }

        entry.value = parsedValue;
        recalculatePlayerScore(player);
        updateUI();
        saveState();
        renderHistoryList();
    }

    function recalculatePlayerScore(player) {
        if (!player || !Array.isArray(player.history)) return;
        player.score = player.history.reduce((total, item) => total + getEntryDelta(item), 0);
    }

    function nextRound() {
        if (gameState.round >= MAX_ROUND) {
            alert(`Maksimum tur sayısına (${MAX_ROUND}) ulaşıldı.`);
            return;
        }

        const currentRoundIsPat = !roundHasReward(gameState.round);
        const confirmMessage = currentRoundIsPat
            ? 'Bu turda ödül girilmedi. Turu "PAT" olarak bitirip yeni tura geçmek istediğinize emin misiniz?'
            : 'Turu bitirip yeni tura geçmek istediğinize emin misiniz?';

        if (confirm(confirmMessage)) {
            gameState.round++;
            gameState.viewedRound = gameState.round;
            
            // Dealer Rotation (Counter-Clockwise based on arrows: 1 -> 3 -> 0 -> 2 -> 1)
            if (gameState.dealerId !== null) {
                const rotationMap = {
                    '1': 3, // Bottom -> Right
                    '3': 0, // Right -> Top
                    '0': 2, // Top -> Left
                    '2': 1  // Left -> Bottom
                };
                gameState.dealerId = Object.prototype.hasOwnProperty.call(rotationMap, String(gameState.dealerId))
                    ? rotationMap[String(gameState.dealerId)]
                    : null;
            }

            updateUI();
            saveState();
        }
    }

    function changeViewedRound(dir) {
        const target = gameState.viewedRound + dir;
        if (target >= 1 && target <= gameState.round) {
            gameState.viewedRound = target;
            updateUI();
        }
    }

    function resetGame() {
        if (confirm('Tüm skorları ve turları sıfırlamak istediğinize emin misiniz? (Oyuncu isimleri korunacaktır)')) {
            gameState.players.forEach(p => {
                p.score = 0;
                p.history = [];
                p.isCik = false;
            });
            gameState.round = 1;
            gameState.viewedRound = 1;
            gameState.dealerId = null;
            saveState(); // Overwrite cache with 0 score state instead of removing, keeps names
            updateUI();
        }
    }

    function openPlayerModal(playerId) {
        const player = gameState.players.find(p => p.id === playerId);
        if (!player) return;

        // Only allow adding scores to the current round
        if (gameState.viewedRound !== gameState.round) {
            openPastRoundModal(playerId);
            return;
        }

        gameState.activePlayerId = playerId;
        gameState.currentInput = '0';
        gameState.inputMode = 'penalty';

        modalPlayerName.textContent = player.name;

        penaltyBtn.classList.add('active');
        rewardBtn.classList.remove('active');

        updateModalDisplay();
        modalOverlay.style.display = 'flex';
        document.body.style.overflow = 'hidden'; // Prevent scroll
    }

    function openGlobalHistoryModal() {
        renderGlobalHistoryList();
        globalHistoryModal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
    }

    function closeGlobalHistoryModal() {
        globalHistoryModal.style.display = 'none';
        document.body.style.overflow = '';
    }

    function openPastRoundModal(playerId) {
        const player = gameState.players.find(p => p.id === playerId);
        if (!player || !pastHistoryContainer) return;

        const roundHistory = player.history.filter(
            h => h.round === gameState.viewedRound && isValidHistoryEntry(h)
        );

        const viewedRoundIsPat = isPatRound(gameState.viewedRound);

        pastModalPlayerName.textContent = player.name;
        pastModalRoundInfo.replaceChildren(document.createTextNode(`${gameState.viewedRound}. Tur Geçmişi`));
        if (viewedRoundIsPat) {
            const patBadge = document.createElement('span');
            patBadge.className = 'pat-badge pat-badge-inline';
            patBadge.textContent = 'PAT';
            pastModalRoundInfo.appendChild(patBadge);
        }

        const fragment = document.createDocumentFragment();
        if (roundHistory.length === 0) {
            const emptyMsg = document.createElement('p');
            emptyMsg.style.textAlign = 'center';
            emptyMsg.style.color = 'var(--text-secondary)';
            emptyMsg.style.padding = '1rem';
            emptyMsg.textContent = viewedRoundIsPat ? 'Bu tur PAT bitti (işlem yok).' : 'Bu turda işlem yok.';
            fragment.appendChild(emptyMsg);
        } else {
            roundHistory.slice().reverse().forEach(item => {
                const isPenalty = item.type === 'penalty';

                const row = document.createElement('div');
                row.className = 'history-row';

                const info = document.createElement('div');
                info.className = 'history-info';

                const tag = document.createElement('span');
                tag.className = `history-type-tag ${isPenalty ? 'type-penalty' : 'type-reward'}`;
                tag.textContent = `${isPenalty ? '+' : '-'}${item.value}`;

                const label = document.createElement('span');
                label.style.fontSize = '0.9rem';
                label.style.fontWeight = '600';
                label.textContent = isPenalty ? 'Ceza' : 'Ödül';

                info.append(tag, label);
                row.appendChild(info);
                fragment.appendChild(row);
            });
        }

        pastHistoryContainer.replaceChildren(fragment);

        pastRoundModal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
    }

    function closePastRoundModal() {
        pastRoundModal.style.display = 'none';
        document.body.style.overflow = '';
    }

    function finishGame() {
        // Find winner (lowest score)
        const sortedPlayers = [...gameState.players].sort((a, b) => a.score - b.score);
        const winner = sortedPlayers[0];
        if (!winner) return;

        // Update UI
        winnerNameDisplay.textContent = winner.name;
        // Update trophy image path
        trophyImg.src = 'winner_trophy.png';

        const fragment = document.createDocumentFragment();
        sortedPlayers.forEach((player, index) => {
            const rankItem = document.createElement('div');
            rankItem.className = 'rank-item';

            const rankInfo = document.createElement('div');
            rankInfo.className = 'rank-info';

            const rankNum = document.createElement('span');
            rankNum.className = 'rank-num';
            rankNum.textContent = `${index + 1}.`;

            const rankName = document.createElement('span');
            rankName.className = 'rank-name';
            rankName.textContent = player.name;

            rankInfo.append(rankNum, rankName);

            const rankScore = document.createElement('span');
            rankScore.className = 'rank-score';
            rankScore.textContent = String(player.score);

            rankItem.append(rankInfo, rankScore);
            fragment.appendChild(rankItem);
        });
        rankingList.replaceChildren(fragment);

        resultsModal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
    }

    function closeResultsModal() {
        resultsModal.style.display = 'none';
        document.body.style.overflow = '';
    }

    function closePlayerModal() {
        modalOverlay.style.display = 'none';
        gameState.activePlayerId = null;
        document.body.style.overflow = '';
    }

    function handleNumClick(val) {
        if (typeof val !== 'string' || !/^[0-9]$/.test(val)) return;
        if (gameState.currentInput === '0') {
            gameState.currentInput = val;
        } else if (gameState.currentInput.length < 6) { // Safety limit (<= MAX_ENTRY_SCORE)
            gameState.currentInput += val;
        }
        updateModalDisplay();
    }

    function handleClear() {
        gameState.currentInput = '0';
        updateModalDisplay();
    }

    function handleBackspace() {
        if (gameState.currentInput.length > 1) {
            gameState.currentInput = gameState.currentInput.slice(0, -1);
        } else {
            gameState.currentInput = '0';
        }
        updateModalDisplay();
    }

    function switchMode(mode) {
        if (!VALID_INPUT_MODES.has(mode)) return;
        gameState.inputMode = mode;
        if (mode === 'penalty') {
            penaltyBtn.classList.add('active');
            rewardBtn.classList.remove('active');
        } else {
            penaltyBtn.classList.remove('active');
            rewardBtn.classList.add('active');
        }
    }

    function saveScore() {
        if (gameState.currentInput === '0') {
            closePlayerModal();
            return;
        }

        const value = parseStrictPositiveInt(gameState.currentInput, MAX_ENTRY_SCORE);
        if (value === null) {
            alert(`Lütfen 1 ile ${MAX_ENTRY_SCORE} arasında geçerli bir tam sayı girin.`);
            return;
        }

        if (!VALID_INPUT_MODES.has(gameState.inputMode)) {
            return;
        }

        const targetPlayerId = gameState.activePlayerId;
        const player = gameState.players.find(p => p.id === targetPlayerId);
        if (!player) {
            closePlayerModal();
            return;
        }

        const entry = {
            timestamp: generateEntryTimestamp(),
            value: value,
            type: gameState.inputMode,
            round: gameState.round
        };

        player.history.push(entry);
        recalculatePlayerScore(player);

        updateUI();
        saveState();
        closePlayerModal();

        // Animation
        const card = document.querySelector(`.player-card[data-player-id="${targetPlayerId}"]`);
        if (card) {
            card.style.scale = '1.05';
            setTimeout(() => {
                card.style.scale = '';
            }, 200);
        }
    }

    // --- Delegate Event Listeners (More robust) ---

    // Header controls
    if (nextRoundBtn) nextRoundBtn.addEventListener('click', nextRound);
    if (resetBtn) resetBtn.addEventListener('click', resetGame);
    if (prevRoundBtn) prevRoundBtn.addEventListener('click', () => changeViewedRound(-1));
    if (nextRoundNavBtn) nextRoundNavBtn.addEventListener('click', () => changeViewedRound(1));
    if (allHistoryBtn) allHistoryBtn.addEventListener('click', openGlobalHistoryModal);
    if (finishGameBtn) finishGameBtn.addEventListener('click', finishGame);

    // Modal controls
    if (closeModal) closeModal.addEventListener('click', closePlayerModal);
    if (closeGlobalModal) closeGlobalModal.addEventListener('click', closeGlobalHistoryModal);
    if (closePastModal) closePastModal.addEventListener('click', closePastRoundModal);
    if (closeResultsBtn) closeResultsBtn.addEventListener('click', closeResultsModal);
    if (newGameBtn) newGameBtn.addEventListener('click', () => {
        closeResultsModal();
        resetGame();
    });
    if (penaltyBtn) penaltyBtn.addEventListener('click', () => switchMode('penalty'));
    if (rewardBtn) rewardBtn.addEventListener('click', () => switchMode('reward'));
    if (saveScoreBtn) saveScoreBtn.addEventListener('click', saveScore);
    if (clearBtn) clearBtn.addEventListener('click', handleClear);
    if (backspaceBtn) backspaceBtn.addEventListener('click', handleBackspace);
    if (doubleZeroBtn) doubleZeroBtn.addEventListener('click', () => {
        if (gameState.currentInput === '0') return; // don't add 00 to a bare zero
        if (gameState.currentInput.length < 5) {
            gameState.currentInput += '00';
            updateModalDisplay();
        }
    });

    // Prevent double-tap zoom on all numpad buttons
    document.querySelectorAll('.num-btn, .type-btn, .btn-save').forEach(btn => {
        btn.style.touchAction = 'manipulation';
    });

    numButtons.forEach(btn => {
        btn.addEventListener('click', () => handleNumClick(btn.dataset.val));
    });

    // Body delegation for cards and edit buttons
    document.addEventListener('click', (e) => {
        // Edit name button
        const editBtn = e.target.closest('.edit-name-btn');
        if (editBtn) {
            e.stopPropagation();
            const id = parseInt(editBtn.dataset.playerId, 10);
            editPlayerName(id);
            return;
        }

        // Card click
        const card = e.target.closest('.player-card');
        const cikBtn = e.target.closest('.cik-toggle');

        if (cikBtn) {
            e.stopPropagation();
            const id = parseInt(cikBtn.dataset.playerId, 10);
            toggleCik(id);
            return;
        }

        if (card) {
            const id = parseInt(card.dataset.playerId, 10);
            openPlayerModal(id);
            return;
        }

        // Close modal on overlay click
        if (e.target === modalOverlay) {
            closePlayerModal();
        }
        if (e.target === globalHistoryModal) {
            closeGlobalHistoryModal();
        }
        if (e.target === pastRoundModal) {
            closePastRoundModal();
        }
        if (e.target === resultsModal) {
            closeResultsModal();
        }
    });

    function toggleCik(playerId) {
        const player = gameState.players.find(p => p.id === playerId);
        if (!player) return;

        player.isCik = !player.isCik;
        
        // Initial Dealer Assignment: If no dealer exists yet, the first person to get Cik becomes the dealer
        if (player.isCik && gameState.dealerId === null) {
            gameState.dealerId = playerId;
        }

        updateUI();
        saveState();
    }

    // Capture and Share Logic
    let isSharing = false;
    if (shareResultBtn) {
        shareResultBtn.addEventListener('click', async () => {
            if (isSharing) return;

            const resultsContent = document.querySelector('.results-content');
            if (!resultsContent) {
                console.error("Results content not found for sharing");
                return;
            }

            isSharing = true;
            shareResultBtn.disabled = true;

            // Temporarily hide elements we don't want in the screenshot
            const actionsDiv = document.querySelector('.results-actions');
            const closeBtn = document.getElementById('closeResultsModal');
            const originalBtnChildren = Array.from(shareResultBtn.childNodes).map(node => node.cloneNode(true));

            if (actionsDiv) actionsDiv.style.visibility = 'hidden';
            if (closeBtn) closeBtn.style.visibility = 'hidden';

            // Change Share button text to indicate loading
            shareResultBtn.replaceChildren(document.createTextNode('Hazırlanıyor...'));

            try {
                // Wait a tiny bit for the DOM changes (visibility) to apply
                await new Promise(resolve => setTimeout(resolve, 150));

                if (typeof html2canvas !== 'function') {
                    throw new Error('html2canvas is unavailable');
                }

                const canvas = await html2canvas(resultsContent, {
                    backgroundColor: '#ffffff', // High-contrast for sharing
                    scale: 3, // Higher resolution for crisp text
                    useCORS: true,
                    logging: false,
                    onclone: (clonedDoc) => {
                        const clonedContent = clonedDoc.querySelector('.results-content');
                        if (clonedContent) {
                            // 1. Force Solid Base Theme
                            clonedContent.style.setProperty('background', '#ffffff', 'important');
                            clonedContent.style.setProperty('color', '#000000', 'important');
                            clonedContent.style.setProperty('opacity', '1', 'important');
                            clonedContent.style.setProperty('filter', 'none', 'important');
                            clonedContent.style.setProperty('backdrop-filter', 'none', 'important');
                            clonedContent.style.setProperty('border', '1px solid #e2e8f0', 'important');
                            clonedContent.style.setProperty('border-radius', '0', 'important');
                            clonedContent.style.setProperty('transform', 'none', 'important');
                            clonedContent.style.setProperty('animation', 'none', 'important');

                            // 2. Clear Header Interference (Gradients and Text Masks)
                            const congrats = clonedContent.querySelector('.congrats-text');
                            if (congrats) {
                                congrats.style.setProperty('color', '#1e1b4b', 'important');
                                congrats.style.setProperty('-webkit-text-fill-color', '#1e1b4b', 'important');
                                congrats.style.setProperty('background', 'transparent', 'important');
                                congrats.style.setProperty('-webkit-background-clip', 'padding-box', 'important');
                                congrats.style.setProperty('text-shadow', 'none', 'important');
                                congrats.style.setProperty('font-size', '42px', 'important');
                                congrats.style.setProperty('opacity', '1', 'important');
                                congrats.style.setProperty('animation', 'none', 'important');
                            }

                            const trophy = clonedContent.querySelector('.winner-trophy');
                            if (trophy) {
                                trophy.style.setProperty('animation', 'none', 'important');
                                trophy.style.setProperty('transform', 'none', 'important');
                            }

                            const winnerName = clonedContent.querySelector('.winner-name');
                            if (winnerName) {
                                winnerName.style.setProperty('color', '#000000', 'important');
                                winnerName.style.setProperty('font-size', '32px', 'important');
                                winnerName.style.setProperty('opacity', '1', 'important');
                            }

                            const winnerLabel = clonedContent.querySelector('.winner-label');
                            if (winnerLabel) {
                                winnerLabel.style.setProperty('color', '#6b7280', 'important');
                                winnerLabel.style.setProperty('font-weight', '700', 'important');
                                winnerLabel.style.setProperty('opacity', '1', 'important');
                            }

                            // 3. Clear Rank Item Opacity and Gradients
                            const rankItems = clonedContent.querySelectorAll('.rank-item');
                            rankItems.forEach((item, idx) => {
                                item.style.setProperty('background', '#f8fafc', 'important');
                                item.style.setProperty('border', '1px solid #e2e8f0', 'important');
                                item.style.setProperty('color', '#000000', 'important');
                                item.style.setProperty('transform', 'none', 'important');
                                item.style.setProperty('opacity', '1', 'important');
                                item.style.setProperty('animation', 'none', 'important');
                                
                                const num = item.querySelector('.rank-num');
                                if (num) num.style.setProperty('color', idx === 0 ? '#b45309' : '#6b7280', 'important');

                                const name = item.querySelector('.rank-name');
                                if (name) name.style.setProperty('color', '#000000', 'important');

                                const score = item.querySelector('.rank-score');
                                if (score) score.style.setProperty('color', idx === 0 ? '#16a34a' : '#000000', 'important');
                            });

                            // Winner Highlighting
                            if (rankItems[0]) {
                                rankItems[0].style.setProperty('border', '2px solid #16a34a', 'important');
                                rankItems[0].style.setProperty('background', '#f0fdf4', 'important');
                                rankItems[0].style.setProperty('transform', 'scale(1)', 'important');
                            }
                        }
                    }
                });

                // Restore hidden elements before share sheet / download
                if (actionsDiv) actionsDiv.style.visibility = 'visible';
                if (closeBtn) closeBtn.style.visibility = 'visible';

                const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
                if (!blob) {
                    console.error('Error generating screenshot: canvas.toBlob returned null');
                    alert('Görsel oluşturulurken bir hata oluştu. Lütfen tekrar deneyin.');
                    return;
                }

                const file = new File([blob], 'cetele-sonuclar.png', { type: 'image/png' });

                // Only try Web Share API if Mobile/Supported
                if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] }) && /Mobi|Android/i.test(navigator.userAgent)) {
                    try {
                        await navigator.share({
                            title: 'Cetele - Oyun Sonucu',
                            text: 'İşte oyunumuzun sonuçları! 🏆',
                            files: [file]
                        });
                    } catch (err) {
                        console.log('Share API failed or user cancelled:', err);
                        fallbackDownload(blob);
                    }
                } else {
                    // Fallback: direct download for Desktop
                    fallbackDownload(blob);
                }

            } catch (error) {
                console.error('Error generating screenshot:', error);
                alert('Görsel oluşturulurken bir hata oluştu. Lütfen tekrar deneyin.');
            } finally {
                if (actionsDiv) actionsDiv.style.visibility = 'visible';
                if (closeBtn) closeBtn.style.visibility = 'visible';
                shareResultBtn.replaceChildren(...originalBtnChildren);
                shareResultBtn.disabled = false;
                isSharing = false;
            }
        });
    }

    function fallbackDownload(blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'cetele-sonuclar.png';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    init();
});
