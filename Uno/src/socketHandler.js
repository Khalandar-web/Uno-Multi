/**
 * socketHandler.js  (v2 — with turn timer, auto-draw scheduling, UNO timers)
 * Manages all Socket.io events and broadcasts. Runs all server-side timers.
 */

const roomManager = require('./roomManager');
const gameEngine = require('./gameEngine');

// ─── Per-room timer storage ───────────────────────────────────
// Stored outside room objects so they don't pollute serialisable state.
const roomTimers = new Map(); // roomId → { turnTimer, stackTimer, unoTimers: Map, tickTimer }

function getTimers(roomId) {
    if (!roomTimers.has(roomId)) roomTimers.set(roomId, { turnTimer: null, stackTimer: null, unoTimers: new Map(), tickTimer: null });
    return roomTimers.get(roomId);
}

function clearRoomTimers(roomId) {
    const t = roomTimers.get(roomId);
    if (!t) return;
    clearTimeout(t.turnTimer);
    clearTimeout(t.stackTimer);
    clearInterval(t.tickTimer);
    for (const id of t.unoTimers.values()) clearTimeout(id);
    roomTimers.delete(roomId);
}

// ─── Broadcast helpers ────────────────────────────────────────

function broadcastGameState(io, room) {
    if (!room?.game) return;
    for (const player of room.players) {
        io.to(player.id).emit('state_update', gameEngine.buildClientState(room.game, player.id, room.players, room.hostId));
    }
}

function broadcastLobbyState(io, room) {
    if (!room) return;
    io.to(room.id).emit('lobby_update', {
        roomId: room.id,
        hostId: room.hostId,
        players: room.players.map(p => ({ id: p.id, name: p.name })),
        status: room.status,
    });
}

// ─── Turn timer helpers ───────────────────────────────────────

/**
 * Starts (or restarts) the 30-second turn countdown for the active room.
 * Also kicks off the 1-second tick broadcaster and the stack-window auto-draw.
 */
function startTurnTimer(io, roomId) {
    const room = roomManager.getRoom(roomId);
    if (!room?.game || room.game.status !== 'playing') return;

    const timers = getTimers(roomId);

    // Clear any existing turn timer
    clearTimeout(timers.turnTimer);
    clearTimeout(timers.stackTimer);
    clearInterval(timers.tickTimer);

    const { TURN_DURATION, STACK_WINDOW_MS } = gameEngine;

    // ── 1-second tick: keep turnTimeLeft accurate on clients ──
    timers.tickTimer = setInterval(() => {
        const r = roomManager.getRoom(roomId);
        if (!r?.game || r.game.status !== 'playing') { clearInterval(timers.tickTimer); return; }
        r.game.turnTimeLeft = Math.max(0, TURN_DURATION - Math.floor((Date.now() - r.game.turnStartTime) / 1000));
        io.to(roomId).emit('timer_tick', { timeLeft: r.game.turnTimeLeft });
    }, 1000);

    // ── Stack window: if a +6 is pending, auto-draw after STACK_WINDOW_MS ──
    if (room.game.stackWindowOpen && room.game.pendingDraw > 0) {
        timers.stackTimer = setTimeout(() => {
            const r = roomManager.getRoom(roomId);
            if (!r?.game || r.game.status !== 'playing') return;
            const result = gameEngine.autoDrawPending(r.game);
            if (result.applied) {
                io.to(roomId).emit('auto_draw', { playerId: result.victimId, count: result.applied });
                broadcastGameState(io, r);
                startTurnTimer(io, roomId); // restart for new current player
            }
        }, STACK_WINDOW_MS);
    }

    // ── Turn timeout: auto-draw +1 (or pending) if player idles 30s ──
    timers.turnTimer = setTimeout(() => {
        const r = roomManager.getRoom(roomId);
        if (!r?.game || r.game.status !== 'playing') return;
        const result = gameEngine.handleTurnTimeout(r.game);
        if (result.applied) {
            io.to(roomId).emit('turn_timeout', { playerId: result.playerId });
            broadcastGameState(io, r);
            startTurnTimer(io, roomId); // restart for new current player
        }
    }, TURN_DURATION * 1000);
}

/**
 * Starts a UNO call window timer. If the player with 1 card doesn't call UNO
 * within UNO_CALL_WINDOW seconds after a successful play, auto-penalise.
 */
function startUnoTimer(io, roomId, playerId) {
    const timers = getTimers(roomId);
    // Clear any existing UNO timer for this player
    if (timers.unoTimers.has(playerId)) {
        clearTimeout(timers.unoTimers.get(playerId));
        timers.unoTimers.delete(playerId);
    }

    const timerId = setTimeout(() => {
        const room = roomManager.getRoom(roomId);
        if (!room?.game) return;
        const result = gameEngine.applyUnoPenalty(room.game, playerId);
        if (result.applied) {
            io.to(roomId).emit('uno_auto_penalty', { playerId });
            broadcastGameState(io, room);
        }
    }, gameEngine.UNO_CALL_WINDOW * 1000);

    timers.unoTimers.set(playerId, timerId);
}

function cancelUnoTimer(roomId, playerId) {
    const timers = roomTimers.get(roomId);
    if (!timers) return;
    if (timers.unoTimers.has(playerId)) {
        clearTimeout(timers.unoTimers.get(playerId));
        timers.unoTimers.delete(playerId);
    }
}

// ─── Socket Registration ──────────────────────────────────────

function registerSocketHandlers(io, socket) {

    // ── LOBBY ──────────────────────────────────────────────────

    socket.on('create_room', ({ playerName }) => {
        if (!playerName?.trim()) return socket.emit('error', { message: 'A valid player name is required.' });
        const room = roomManager.createRoom(socket.id, playerName.trim());
        socket.join(room.id);
        socket.emit('room_created', { roomId: room.id });
        broadcastLobbyState(io, room);
    });

    socket.on('join_room', ({ roomId, playerName }) => {
        if (!playerName?.trim()) return socket.emit('error', { message: 'A valid player name is required.' });
        const result = roomManager.joinRoom(roomId?.toUpperCase(), socket.id, playerName.trim());
        if (!result.success) return socket.emit('error', { message: result.error });
        socket.join(result.room.id);
        socket.emit('room_joined', { roomId: result.room.id });
        broadcastLobbyState(io, result.room);
    });

    socket.on('start_game', ({ roomId }) => {
        const room = roomManager.getRoom(roomId);
        if (!room) return socket.emit('error', { message: 'Room not found.' });
        if (room.hostId !== socket.id) return socket.emit('error', { message: 'Only the host can start the game.' });
        if (room.players.length < 2) return socket.emit('error', { message: 'At least 2 players required.' });
        if (room.status !== 'waiting') return socket.emit('error', { message: 'Game already in progress.' });

        room.status = 'playing';
        room.game = gameEngine.initGame(room.players);
        broadcastGameState(io, room);
        startTurnTimer(io, roomId);
    });

    socket.on('pause_game', ({ roomId }) => {
        const room = roomManager.getRoom(roomId);
        if (!room) return socket.emit('error', { message: 'Room not found.' });
        if (room.hostId !== socket.id) return socket.emit('error', { message: 'Only the host can pause the game.' });
        if (room.status !== 'playing') return socket.emit('error', { message: 'Game is not active.' });

        room.status = 'paused';
        room.game.status = 'paused';
        clearRoomTimers(roomId);
        broadcastGameState(io, room);
    });

    socket.on('resume_game', ({ roomId }) => {
        const room = roomManager.getRoom(roomId);
        if (!room) return socket.emit('error', { message: 'Room not found.' });
        if (room.hostId !== socket.id) return socket.emit('error', { message: 'Only the host can resume the game.' });
        if (room.status !== 'paused') return socket.emit('error', { message: 'Game is not paused.' });

        room.status = 'playing';
        room.game.status = 'playing';
        room.game.turnStartTime = Date.now() - ((gameEngine.TURN_DURATION - room.game.turnTimeLeft) * 1000);

        broadcastGameState(io, room);
        startTurnTimer(io, roomId);
    });

    socket.on('restart_game', ({ roomId }) => {
        const room = roomManager.getRoom(roomId);
        if (!room) return socket.emit('error', { message: 'Room not found.' });
        if (room.hostId !== socket.id) return socket.emit('error', { message: 'Only the host can restart the game.' });

        clearRoomTimers(roomId);
        room.status = 'playing';
        room.game = gameEngine.initGame(room.players);
        broadcastGameState(io, room);
        startTurnTimer(io, roomId);
    });

    // ── GAME ───────────────────────────────────────────────────

    socket.on('play_card', ({ roomId, cardId, chosenColor }) => {
        const room = roomManager.getRoom(roomId);
        if (!room || room.status !== 'playing') return socket.emit('error', { message: 'Game not active.' });

        // Cancel the active stack window if playing now
        const timers = getTimers(roomId);
        clearTimeout(timers.stackTimer);

        const result = gameEngine.playCard(room.game, socket.id, cardId, chosenColor);
        if (!result.success) return socket.emit('error', { message: result.error });

        // Restart the per-turn timers
        clearInterval(timers.tickTimer);

        if (result.event === 'game_over') {
            clearRoomTimers(roomId);
            const winner = room.players.find(p => p.id === room.game.winner);
            room.status = 'finished';
            io.to(roomId).emit('game_over', { winnerId: room.game.winner, winnerName: winner?.name });
            broadcastGameState(io, room);
        } else {
            broadcastGameState(io, room);

            // ── +6 auto-draw: schedule stack window ──
            if (room.game.stackWindowOpen) {
                startTurnTimer(io, roomId); // this will also set up the stackTimer
            } else {
                startTurnTimer(io, roomId);
            }

            // ── UNO timer: if we just went to 1 card ──
            if (room.game.unoCallRequired[socket.id]) {
                startUnoTimer(io, roomId, socket.id);
            }
        }
    });

    socket.on('draw_card', ({ roomId }) => {
        const room = roomManager.getRoom(roomId);
        if (!room || room.status !== 'playing') return socket.emit('error', { message: 'Game not active.' });

        const timers = getTimers(roomId);
        clearTimeout(timers.stackTimer);

        const result = gameEngine.drawPlayerCard(room.game, socket.id);
        if (!result.success) return socket.emit('error', { message: result.error });

        broadcastGameState(io, room);
        clearInterval(timers.tickTimer);
        startTurnTimer(io, roomId);
    });

    socket.on('call_uno', ({ roomId, targetId }) => {
        const room = roomManager.getRoom(roomId);
        if (!room || room.status !== 'playing') return socket.emit('error', { message: 'Game not active.' });

        const result = gameEngine.callUno(room.game, socket.id, targetId);
        if (!result.success) return socket.emit('error', { message: result.error });

        broadcastGameState(io, room);

        if (result.penalized) {
            io.to(roomId).emit('uno_penalty', { penalized: result.penalized, by: socket.id });
        } else {
            // Player successfully called UNO for themselves — cancel their timer
            cancelUnoTimer(roomId, socket.id);
            io.to(roomId).emit('uno_called', { playerId: socket.id, playerName: room.players.find(p => p.id === socket.id)?.name });
        }
    });

    // ── DISCONNECT ─────────────────────────────────────────────

    socket.on('disconnect', () => {
        const room = roomManager.handleDisconnect(socket.id);
        if (!room) return;

        if (room.status === 'waiting') {
            broadcastLobbyState(io, room);
        } else if (room.status === 'playing') {
            const player = room.players.find(p => p.id === socket.id);
            io.to(room.id).emit('player_disconnected', { playerId: socket.id, name: player?.name });

            const connected = room.players.filter(p => p.connected);
            if (connected.length === 1) {
                clearRoomTimers(room.id);
                room.status = 'finished';
                room.game.winner = connected[0].id;
                room.game.status = 'finished';
                io.to(room.id).emit('game_over', { winnerId: connected[0].id, winnerName: connected[0].name, reason: 'All others disconnected' });
            } else {
                broadcastGameState(io, room);
            }
        }
    });
}

module.exports = { registerSocketHandlers };
