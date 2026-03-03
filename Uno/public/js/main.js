/**
 * main.js  (v2)
 * App entry: initialises socket, wires lobby UI, routes all server events.
 */

import { initSocket, getSocket, registerEvents, emit } from './socketHandler.js';
import {
    setMyId, setRoomId, getRoomId,
    handleLobbyUpdate, handleStateUpdate, handleGameOver,
    handlePlayerDisconnect, handleUnoCalled, handleUnoPenalty,
    handleUnoAutoPenalty, handleError, handleDrawCard, handleCallUno,
    handleTimerTick, handleAutoDraw, handleTurnTimeout
} from './gameController.js';
import { showScreen, showToast } from './uiController.js';

// ── Socket init ───────────────────────────────────────────────
const socket = initSocket();
setMyId(socket.id);
socket.on('connect', () => setMyId(socket.id));

// ── Server event bindings ─────────────────────────────────────
registerEvents({
    onRoomCreated: ({ roomId }) => {
        setRoomId(roomId);
        document.getElementById('display-room-id').textContent = roomId;
        document.getElementById('hud-room-id').textContent = `Room: ${roomId}`;
        showScreen('screen-waiting');
    },
    onRoomJoined: ({ roomId }) => {
        setRoomId(roomId);
        document.getElementById('display-room-id').textContent = roomId;
        document.getElementById('hud-room-id').textContent = `Room: ${roomId}`;
        showScreen('screen-waiting');
    },
    onLobbyUpdate: handleLobbyUpdate,
    onStateUpdate: (state) => {
        if (!document.getElementById('screen-game').classList.contains('active')) {
            showScreen('screen-game');
        }
        handleStateUpdate(state);
    },
    onGameOver: handleGameOver,
    onUnoCalled: handleUnoCalled,
    onUnoPenalty: handleUnoPenalty,
    onUnoAutoPenalty: handleUnoAutoPenalty,
    onPlayerDisconnect: handlePlayerDisconnect,
    onTimerTick: handleTimerTick,
    onAutoDraw: handleAutoDraw,
    onTurnTimeout: handleTurnTimeout,
    onError: (data) => {
        handleError(data);
        if (document.getElementById('screen-lobby').classList.contains('active')) showFormError(data.message);
    },
});

// ── Lobby form ────────────────────────────────────────────────
const btnCreate = document.getElementById('btn-create');
const btnJoin = document.getElementById('btn-join');
const inputName = document.getElementById('input-name');
const inputRoomId = document.getElementById('input-room-id');
const errorMsg = document.getElementById('error-msg');

function showFormError(msg) {
    errorMsg.textContent = msg;
    errorMsg.classList.remove('hidden');
    setTimeout(() => errorMsg.classList.add('hidden'), 4000);
}

function validateName() {
    const n = inputName.value.trim();
    if (!n) { showFormError('Please enter your name.'); inputName.focus(); return null; }
    return n;
}

btnCreate.addEventListener('click', () => {
    const n = validateName(); if (!n) return;
    emit.createRoom(n);
});
btnJoin.addEventListener('click', () => {
    const n = validateName(); if (!n) return;
    const rid = inputRoomId.value.trim().toUpperCase();
    if (!rid || rid.length !== 6) { showFormError('Enter a valid 6-character Room ID.'); inputRoomId.focus(); return; }
    emit.joinRoom(rid, n);
});
inputName.addEventListener('keydown', e => e.key === 'Enter' && btnCreate.click());
inputRoomId.addEventListener('keydown', e => e.key === 'Enter' && btnJoin.click());

// ── Waiting room ──────────────────────────────────────────────
document.getElementById('btn-start').addEventListener('click', () => {
    const rid = getRoomId(); if (rid) emit.startGame(rid);
});
document.getElementById('btn-copy-id').addEventListener('click', () => {
    const rid = getRoomId();
    if (rid) navigator.clipboard.writeText(rid).then(() => showToast('Room ID copied!', 'success', 2000));
});

// ── In-game actions ───────────────────────────────────────────
document.getElementById('draw-pile').addEventListener('click', () => handleDrawCard());
document.getElementById('draw-pile').addEventListener('keydown', e => (e.key === 'Enter' || e.key === ' ') && handleDrawCard());
document.getElementById('btn-uno').addEventListener('click', () => handleCallUno());

// ── Play again ────────────────────────────────────────────────
document.getElementById('btn-play-again').addEventListener('click', () => {
    document.getElementById('overlay-game-over').classList.add('hidden');
    setRoomId(null);
    window.__roomId = null;
    inputName.value = '';
    inputRoomId.value = '';
    showScreen('screen-lobby');
});
