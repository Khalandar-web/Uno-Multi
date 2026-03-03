/**
 * gameController.js  (v2)
 * Orchestrates server events → UI + audio.
 * Now handles: timer_tick, auto_draw, turn_timeout, uno_called announcement.
 */

import { emit } from './socketHandler.js';
import {
    showScreen, updateHUD, renderDiscardPile, renderMyHand,
    renderOpponents, showToast, triggerExplosion, flashScreen,
    showGameOver, openColorPicker, animateDrawCards, animatePlayCard,
    updateLobby, showUnoAnnounce, updateTimerBar
} from './uiController.js';
import audio from './audioController.js';

// ─── State ────────────────────────────────────────────────────
let myId = null;
let roomId = null;
let gameState = null;

export function setMyId(id) { myId = id; }
export function setRoomId(id) { roomId = id; window.__roomId = id; }
export function getMyId() { return myId; }
export function getRoomId() { return roomId; }

// ─── Server event handlers ────────────────────────────────────

export function handleLobbyUpdate(data) {
    updateLobby(data, myId);
}

export function handleStateUpdate(state) {
    const isNewGame = (!gameState || gameState.status !== 'playing') && state.status === 'playing';
    const prevAction = gameState?.lastAction;
    gameState = state;

    if (isNewGame) {
        document.getElementById('sfx-yoo')?.play().catch(e => console.log('Autoplay blocked for start music: ', e));
    }

    updateHUD(state, myId);
    renderDiscardPile(state);
    renderOpponents(state, myId, handleUnoAccuse);
    updateTimerBar(state.turnTimeLeft ?? 30);

    const myPlayer = state.players[myId];
    if (myPlayer?.hand) renderMyHand(myPlayer.hand, state, myId, handleCardPlay);

    // React to action with sound/effects
    if (state.lastAction && state.lastAction !== prevAction) {
        applyActionEffects(state.lastAction, state);
    }

    const pauseOverlay = document.getElementById('overlay-pause-menu');
    const hostControls = document.getElementById('host-pause-controls');
    const guestControls = document.getElementById('guest-pause-controls');

    if (state.status === 'paused') {
        pauseOverlay.classList.remove('hidden');
        if (state.hostId === myId) {
            hostControls.classList.remove('hidden');
            guestControls.classList.add('hidden');
        } else {
            hostControls.classList.add('hidden');
            guestControls.classList.remove('hidden');
        }
    } else {
        pauseOverlay.classList.add('hidden');
    }

    // Your turn toast
    if (state.currentPlayerId === myId && state.status === 'playing') {
        showToast("⚡ It's your turn!", 'success', 2000);
    }
    if (state.pendingDraw > 0 && state.currentPlayerId === myId) {
        showToast(`Stack or draw ${state.pendingDraw} cards!`, 'warning', 3000);
    }
}

function applyActionEffects(action, state) {
    if (!action) return;
    if (action.type === 'play' && action.card) {
        switch (action.card.value) {
            case '+2': audio.play('draw2'); document.getElementById('sfx-fah')?.play().catch(e => console.log(e)); break;
            case '+4': audio.play('draw2'); document.getElementById('sfx-fah')?.play().catch(e => console.log(e)); triggerExplosion('#9c27b0', 18); break;
            case '+6': audio.play('draw6'); document.getElementById('sfx-dun-dun')?.play().catch(e => console.log(e)); triggerExplosion('#0095ff', 22); flashScreen('rgba(0,149,255,.25)'); break;
            case '+10': audio.play('draw10'); document.getElementById('sfx-dun-dun')?.play().catch(e => console.log(e)); triggerExplosion('#ff006e', 45); flashScreen('rgba(255,0,110,.45)'); break;
            case 'reverse': audio.play('reverse'); document.getElementById('sfx-eh-eh-eh')?.play().catch(e => console.log(e)); break;
            case 'skip': audio.play('skip'); document.getElementById('sfx-ewww')?.play().catch(e => console.log(e)); break;
            case 'wild': audio.play('wild'); document.getElementById('sfx-yoo')?.play().catch(e => console.log(e)); break;
            default: audio.play('card'); document.getElementById('sfx-aayein')?.play().catch(e => console.log(e)); break;
        }
    }
    if (action.type === 'draw' || action.type === 'force_draw') {
        audio.play('draw');
        document.getElementById('sfx-aayein')?.play().catch(e => console.log(e));
        if (action.playerId === myId) animateDrawCards(action.count ?? 1);
    }
    if (action.type === 'timeout_draw' || action.type === 'auto_draw') {
        audio.play('draw');
        document.getElementById('sfx-aayein')?.play().catch(e => console.log(e));
        if (action.playerId === myId) animateDrawCards(action.count ?? 1);
    }
    if (action.type === 'uno_penalty' || action.type === 'uno_auto_penalty') {
        audio.play('error');
        document.getElementById('sfx-ewww')?.play().catch(e => console.log(e));
        const name = state.players[action.penalized]?.name ?? 'A player';
        showToast(`${name} forgot UNO! +2 cards! 😈`, 'error', 3500);
    }
}

/** Called when server sends timer_tick event */
export function handleTimerTick({ timeLeft }) {
    if (gameState) gameState.turnTimeLeft = timeLeft;
    updateTimerBar(timeLeft);
    // Refresh opponent rings when timer ticks (only the active opponent timer)
    if (gameState) renderOpponents(gameState, myId, handleUnoAccuse);
}

/** Called when server auto-draws for +6 stack window expiry */
export function handleAutoDraw({ playerId, count }) {
    audio.play('draw6');
    if (playerId === myId) {
        animateDrawCards(count);
        showToast(`You were auto-dealt ${count} cards! 😲`, 'error', 3000);
    }
}

/** Called when server's turn timer fires */
export function handleTurnTimeout({ playerId }) {
    if (playerId === myId) {
        audio.play('error');
        showToast('⏰ Time up! Auto drew a card.', 'warning', 2500);
    }
}

export function handleGameOver(data) {
    showGameOver(data.winnerName, data.winnerId === myId);
    if (data.reason) showToast(data.reason, 'warning', 5000);
    if (data.winnerId === myId) audio.play('win');
}

export function handlePlayerDisconnect(data) {
    showToast(`${data.name} disconnected.`, 'warning', 4000);
}

export function handleUnoCalled(data) {
    const name = gameState?.players[data.playerId]?.name ?? 'Someone';
    audio.play('uno');
    showUnoAnnounce(name);
}

export function handleUnoPenalty(data) {
    const penalized = gameState?.players[data.penalized]?.name ?? 'A player';
    audio.play('error');
    showToast(`${penalized} caught without UNO! +2 penalty! 😂`, 'error', 3500);
}

export function handleUnoAutoPenalty(data) {
    const name = gameState?.players[data.playerId]?.name ?? 'A player';
    showToast(`${name} forgot to say UNO! Auto +2!`, 'error', 3000);
    audio.play('error');
}

export function handleError(data) {
    audio.play('error');
    showToast(data.message, 'error', 3500);
}

// ─── User actions ─────────────────────────────────────────────

async function handleCardPlay(card, el) {
    if (!roomId) return;
    let chosenColor = null;
    if (card.type === 'wild') chosenColor = await openColorPicker();
    if (el) await animatePlayCard(el);
    emit.playCard(roomId, card.id, chosenColor);
}

export function handleDrawCard() {
    if (!roomId) return;
    emit.drawCard(roomId);
}

export function handleCallUno() {
    if (!roomId) return;
    emit.callUno(roomId, null);
}

export function handleUnoAccuse(targetId) {
    if (!roomId) return;
    emit.callUno(roomId, targetId);
}
