/**
 * socketHandler.js (client v2)
 * Socket.io client wrapper — clean emit helpers + event subscriptions.
 */

let socket = null;

export function initSocket() {
    socket = io({ transports: ['websocket', 'polling'] });
    return socket;
}

export function getSocket() { return socket; }

export function registerEvents(cbs) {
    if (!socket) throw new Error('Call initSocket() first.');
    if (cbs.onRoomCreated) socket.on('room_created', cbs.onRoomCreated);
    if (cbs.onRoomJoined) socket.on('room_joined', cbs.onRoomJoined);
    if (cbs.onLobbyUpdate) socket.on('lobby_update', cbs.onLobbyUpdate);
    if (cbs.onStateUpdate) socket.on('state_update', cbs.onStateUpdate);
    if (cbs.onGameOver) socket.on('game_over', cbs.onGameOver);
    if (cbs.onUnoCalled) socket.on('uno_called', cbs.onUnoCalled);
    if (cbs.onUnoPenalty) socket.on('uno_penalty', cbs.onUnoPenalty);
    if (cbs.onUnoAutoPenalty) socket.on('uno_auto_penalty', cbs.onUnoAutoPenalty);
    if (cbs.onPlayerDisconnect) socket.on('player_disconnected', cbs.onPlayerDisconnect);
    if (cbs.onTimerTick) socket.on('timer_tick', cbs.onTimerTick);
    if (cbs.onAutoDraw) socket.on('auto_draw', cbs.onAutoDraw);
    if (cbs.onTurnTimeout) socket.on('turn_timeout', cbs.onTurnTimeout);
    if (cbs.onError) socket.on('error', cbs.onError);
}

export const emit = {
    createRoom: (name) => socket.emit('create_room', { playerName: name }),
    joinRoom: (rid, name) => socket.emit('join_room', { roomId: rid, playerName: name }),
    startGame: (rid) => socket.emit('start_game', { roomId: rid }),
    playCard: (rid, cardId, color) => socket.emit('play_card', { roomId: rid, cardId, chosenColor: color }),
    drawCard: (rid) => socket.emit('draw_card', { roomId: rid }),
    callUno: (rid, targetId) => socket.emit('call_uno', { roomId: rid, targetId }),
    pauseGame: (rid) => socket.emit('pause_game', { roomId: rid }),
    resumeGame: (rid) => socket.emit('resume_game', { roomId: rid }),
    restartGame: (rid) => socket.emit('restart_game', { roomId: rid }),
};
