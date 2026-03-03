/**
 * gameEngine.js  (v2 – with turn timer, auto-draw, UNO penalty)
 * Server-authoritative UNO game logic.
 */

const { generateDeck, shuffle } = require('./deck');

const TURN_DURATION = 30;  // seconds per turn
const UNO_CALL_WINDOW = 5;   // seconds after turn to call UNO before penalty
const STACK_WINDOW_MS = 4000; // ms window for stacking +6 before auto-draw fires
const COLORS = ['red', 'green', 'blue', 'yellow'];
const STACKABLE_DRAW_TYPES = ['+2', '+6', '+4'];

// ─── Init ──────────────────────────────────────────────────────

/**
 * Initializes a new game state for a room.
 * @param {Array} players  [{ id, name }]
 * @returns {Object} Full game state
 */
function initGame(players) {
    const deck = generateDeck();
    const hands = {};
    for (const player of players) hands[player.id] = deck.splice(0, 7);

    // Guarantee first discard is not wild/+10
    let topCard;
    do {
        topCard = deck.shift();
        if (topCard.type === 'wild' || topCard.value === '+10') deck.push(topCard);
        else break;
    } while (true);

    return {
        drawPile: deck,
        discardPile: [topCard],
        hands,
        playerOrder: players.map(p => p.id),
        currentPlayerIndex: 0,
        direction: 1,        // 1 = clockwise, -1 = counter-clockwise
        pendingDraw: 0,
        currentColor: topCard.color,
        status: 'playing',
        winner: null,
        unoCallRequired: {},       // playerId → true
        lastAction: null,
        turnStartTime: Date.now(),
        turnTimeLeft: TURN_DURATION,
        // Internal timer handles kept by socketHandler (not serialised)
        _turnTimerId: null,
        _unoTimers: {},
    };
}

// ─── Helpers ──────────────────────────────────────────────────

function getCurrentPlayerId(state) {
    return state.playerOrder[state.currentPlayerIndex];
}

function advanceTurn(state, extraSkips = 0) {
    const len = state.playerOrder.length;
    state.currentPlayerIndex =
        ((state.currentPlayerIndex + state.direction * (1 + extraSkips)) % len + len) % len;
}

function drawCards(state, count) {
    const drawn = [];
    for (let i = 0; i < count; i++) {
        if (state.drawPile.length === 0) {
            if (state.discardPile.length <= 1) break;
            const top = state.discardPile.pop();
            state.drawPile = shuffle(state.discardPile);
            state.discardPile = [top];
        }
        if (state.drawPile.length > 0) drawn.push(state.drawPile.shift());
    }
    return drawn;
}

function forceDraw(state, targetId) {
    if (state.pendingDraw === 0) return 0;
    const id = targetId || getCurrentPlayerId(state);
    const drawn = drawCards(state, state.pendingDraw);
    const count = drawn.length;
    state.hands[id].push(...drawn);
    state.lastAction = { type: 'force_draw', playerId: id, count };
    state.pendingDraw = 0;
    return count;
}

// ─── Validation ───────────────────────────────────────────────

function isValidPlay(card, state) {
    const { currentColor, discardPile, pendingDraw } = state;
    const topCard = discardPile[discardPile.length - 1];

    if (pendingDraw > 0) {
        if (!card.stackable) return { valid: false, reason: `Must stack ${topCard.value} or draw ${pendingDraw} cards.` };
        if (!STACKABLE_DRAW_TYPES.includes(card.value) || card.value !== topCard.value)
            return { valid: false, reason: `Stacking only allowed with same draw type (${topCard.value}).` };
        return { valid: true };
    }

    if (card.type === 'wild') return { valid: true };
    if (card.color === currentColor) return { valid: true };
    if (card.value === topCard.value) return { valid: true };
    return { valid: false, reason: `Doesn't match color (${currentColor}) or value (${topCard.value}).` };
}

// ─── Card Effects ─────────────────────────────────────────────

/**
 * Returns the victim index BEFORE advancing; used for auto-draw scheduling.
 */
function getNextPlayerIndex(state, extra = 0) {
    const len = state.playerOrder.length;
    return ((state.currentPlayerIndex + state.direction * (1 + extra)) % len + len) % len;
}

function applyCardEffect(state, card) {
    switch (card.value) {
        case 'skip':
            advanceTurn(state, 1);
            break;

        case 'reverse':
            state.direction *= -1;
            if (state.playerOrder.length === 2) advanceTurn(state, 1);
            else advanceTurn(state);
            break;

        case '+2':
            state.pendingDraw += 2;
            advanceTurn(state);
            break;

        case '+4':
            state.pendingDraw += 4;
            advanceTurn(state);
            break;

        case '+6':
            // Schedule auto-draw via external timer (socketHandler handles it)
            // Here we only set the pendingDraw & advance turn.
            state.pendingDraw += 6;
            state.stackWindowOpen = true;   // signal: victim can still stack
            advanceTurn(state);
            break;

        case '+10':
            state.pendingDraw += 10;
            advanceTurn(state);          // move to victim
            forceDraw(state);            // immediately force draw
            advanceTurn(state);          // skip past victim
            break;

        case 'wild':
            advanceTurn(state);
            break;

        default:
            advanceTurn(state);
            break;
    }
}

// ─── Public Actions ───────────────────────────────────────────

/**
 * Play a card from a player's hand.
 */
function playCard(state, playerId, cardId, chosenColor) {
    if (state.status !== 'playing') return { success: false, error: 'Game not active.' };
    if (getCurrentPlayerId(state) !== playerId) return { success: false, error: 'Not your turn.' };

    const hand = state.hands[playerId];
    const idx = hand.findIndex(c => c.id === cardId);
    if (idx === -1) return { success: false, error: 'Card not in your hand.' };

    const card = hand[idx];
    const check = isValidPlay(card, state);
    if (!check.valid) return { success: false, error: check.reason };

    // Remove from hand & place on discard
    hand.splice(idx, 1);
    state.discardPile.push(card);
    state.lastAction = { type: 'play', card, playerId };

    // Wild colour choice
    if (card.type === 'wild') {
        state.currentColor = COLORS.includes(chosenColor) ? chosenColor : COLORS[Math.floor(Math.random() * 4)];
        card.chosenColor = state.currentColor;
    } else {
        state.currentColor = card.color;
    }

    // Stacking a +6 closes the previous stack window
    if (STACKABLE_DRAW_TYPES.includes(card.value)) state.stackWindowOpen = true;

    // UNO tracking
    if (hand.length === 1) {
        state.unoCallRequired[playerId] = true;
    } else {
        delete state.unoCallRequired[playerId];
    }

    // Win condition
    if (hand.length === 0) {
        state.status = 'finished';
        state.winner = playerId;
        return { success: true, state, event: 'game_over' };
    }

    applyCardEffect(state, card);
    state.turnStartTime = Date.now();
    state.turnTimeLeft = TURN_DURATION;

    return { success: true, state, event: 'state_update' };
}

/**
 * Player manually draws a card (or accepts pending draw).
 */
function drawPlayerCard(state, playerId) {
    if (state.status !== 'playing') return { success: false, error: 'Game not active.' };
    if (getCurrentPlayerId(state) !== playerId) return { success: false, error: 'Not your turn.' };

    let drawCount = 1;
    if (state.pendingDraw > 0) {
        drawCount = state.pendingDraw;
        state.pendingDraw = 0;
        state.stackWindowOpen = false;
    }

    const drawn = drawCards(state, drawCount);
    state.hands[playerId].push(...drawn);
    state.lastAction = { type: 'draw', playerId, count: drawn.length, forced: drawCount > 1 };

    advanceTurn(state);
    state.turnStartTime = Date.now();
    state.turnTimeLeft = TURN_DURATION;

    return { success: true, state, drawn };
}

/**
 * Automatically draws pending cards from +6 stack (called server-side after STACK_WINDOW_MS).
 * Returns the victim's ID.
 */
function autoDrawPending(state) {
    if (state.pendingDraw === 0 || !state.stackWindowOpen) return { applied: false };
    const victimId = getCurrentPlayerId(state);
    forceDraw(state, victimId);
    state.stackWindowOpen = false;
    advanceTurn(state);
    state.turnStartTime = Date.now();
    state.turnTimeLeft = TURN_DURATION;
    return { applied: true, victimId };
}

/**
 * Called when the turn timer expires (server-side). Auto-draws 1 card.
 */
function handleTurnTimeout(state) {
    if (state.status !== 'playing') return { applied: false };
    const playerId = getCurrentPlayerId(state);
    let drawn;

    if (state.pendingDraw > 0) {
        drawn = drawCards(state, state.pendingDraw);
        state.pendingDraw = 0;
        state.stackWindowOpen = false;
    } else {
        drawn = drawCards(state, 1);
    }

    state.hands[playerId].push(...drawn);
    state.lastAction = { type: 'timeout_draw', playerId, count: drawn.length };

    advanceTurn(state);
    state.turnStartTime = Date.now();
    state.turnTimeLeft = TURN_DURATION;

    return { applied: true, playerId };
}

/**
 * UNO call / accusation.
 */
function callUno(state, playerId, targetId) {
    if (targetId && targetId !== playerId) {
        if (state.unoCallRequired[targetId]) {
            const drawn = drawCards(state, 2);
            state.hands[targetId].push(...drawn);
            delete state.unoCallRequired[targetId];
            state.lastAction = { type: 'uno_penalty', penalized: targetId, by: playerId };
            return { success: true, state, penalized: targetId };
        }
        return { success: false, error: 'That player already called UNO or has more than 1 card.' };
    }

    if (state.hands[playerId]?.length === 1) {
        delete state.unoCallRequired[playerId];
        state.lastAction = { type: 'uno_call', playerId };
        return { success: true, state };
    }
    return { success: false, error: 'You can only call UNO with exactly 1 card.' };
}

/**
 * Auto-penalty when UNO timer expires (called by socketHandler after UNO_CALL_WINDOW).
 */
function applyUnoPenalty(state, playerId) {
    if (!state.unoCallRequired[playerId]) return { applied: false };
    const drawn = drawCards(state, 2);
    state.hands[playerId].push(...drawn);
    delete state.unoCallRequired[playerId];
    state.lastAction = { type: 'uno_auto_penalty', penalized: playerId };
    return { applied: true, playerId };
}

// ─── Client State Serialisation ───────────────────────────────

function buildClientState(state, playerId, players, hostId) {
    const playerStates = {};
    for (const pid of state.playerOrder) {
        const player = players.find(p => p.id === pid);
        playerStates[pid] = {
            name: player?.name ?? 'Unknown',
            cardCount: state.hands[pid]?.length ?? 0,
            connected: player?.connected ?? false,
            unoCallRequired: !!state.unoCallRequired[pid],
            hand: pid === playerId ? state.hands[pid] : undefined,
        };
    }

    return {
        myId: playerId,
        hostId: hostId,
        currentPlayerId: getCurrentPlayerId(state),
        direction: state.direction,
        currentColor: state.currentColor,
        discardTop: state.discardPile[state.discardPile.length - 1],
        drawPileCount: state.drawPile.length,
        pendingDraw: state.pendingDraw,
        stackWindowOpen: !!state.stackWindowOpen,
        status: state.status,
        winner: state.winner,
        lastAction: state.lastAction,
        players: playerStates,
        playerOrder: state.playerOrder,
        turnTimeLeft: state.turnTimeLeft,
        turnStartTime: state.turnStartTime,
    };
}

module.exports = {
    initGame,
    playCard,
    drawPlayerCard,
    autoDrawPending,
    handleTurnTimeout,
    callUno,
    applyUnoPenalty,
    buildClientState,
    getCurrentPlayerId,
    TURN_DURATION,
    STACK_WINDOW_MS,
    UNO_CALL_WINDOW,
};
