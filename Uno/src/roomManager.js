/**
 * roomManager.js
 * Manages active game rooms, player connections, and player lifecycle.
 */

const { v4: uuidv4 } = require('uuid');

// Map of roomId -> Room object
const rooms = new Map();

/**
 * Creates a new room and assigns the creator as the host.
 * @param {string} playerId - The socket ID of the creating player.
 * @param {string} playerName - The display name of the player.
 * @returns {Object} The newly created room object.
 */
function createRoom(playerId, playerName) {
    const roomId = uuidv4().substring(0, 6).toUpperCase();
    const room = {
        id: roomId,
        hostId: playerId,
        players: [{ id: playerId, name: playerName, connected: true }],
        status: 'waiting', // 'waiting' | 'playing' | 'finished'
        game: null,
    };
    rooms.set(roomId, room);
    return room;
}

/**
 * Adds a player to an existing room.
 * @param {string} roomId
 * @param {string} playerId
 * @param {string} playerName
 * @returns {{ success: boolean, room?: Object, error?: string }}
 */
function joinRoom(roomId, playerId, playerName) {
    const room = rooms.get(roomId);
    if (!room) return { success: false, error: 'Room not found.' };
    if (room.status !== 'waiting') return { success: false, error: 'Game already in progress.' };
    if (room.players.length >= 8) return { success: false, error: 'Room is full (max 8 players).' };
    if (room.players.find((p) => p.id === playerId)) return { success: false, error: 'Already in room.' };

    room.players.push({ id: playerId, name: playerName, connected: true });
    return { success: true, room };
}

/**
 * Retrieves a room by its ID.
 * @param {string} roomId
 * @returns {Object|undefined}
 */
function getRoom(roomId) {
    return rooms.get(roomId);
}

/**
 * Finds which room a player is currently in.
 * @param {string} playerId
 * @returns {Object|undefined}
 */
function getRoomByPlayerId(playerId) {
    for (const room of rooms.values()) {
        if (room.players.find((p) => p.id === playerId)) return room;
    }
    return undefined;
}

/**
 * Marks a player as disconnected. If the room is in 'waiting' status,
 * the player is completely removed. If game is in progress, they are
 * marked as disconnected so the game can continue.
 * @param {string} playerId
 * @returns {Object|null} The affected room, or null if no room found.
 */
function handleDisconnect(playerId) {
    const room = getRoomByPlayerId(playerId);
    if (!room) return null;

    if (room.status === 'waiting') {
        // Remove player entirely from the lobby
        room.players = room.players.filter((p) => p.id !== playerId);
        // If the host left, reassign host to next player
        if (room.hostId === playerId && room.players.length > 0) {
            room.hostId = room.players[0].id;
        }
        // If room is empty, delete it
        if (room.players.length === 0) {
            rooms.delete(room.id);
            return null;
        }
    } else {
        // During gameplay, mark as disconnected (keep in game state)
        const player = room.players.find((p) => p.id === playerId);
        if (player) player.connected = false;
    }
    return room;
}

/**
 * Attempts to reconnect a player to a room using their name.
 * @param {string} roomId
 * @param {string} playerId - New socket ID
 * @param {string} playerName
 * @returns {{ success: boolean, room?: Object, error?: string }}
 */
function reconnectPlayer(roomId, playerId, playerName) {
    const room = rooms.get(roomId);
    if (!room) return { success: false, error: 'Room not found.' };

    const player = room.players.find((p) => p.name === playerName && !p.connected);
    if (!player) return { success: false, error: 'No disconnected player with that name.' };

    player.id = playerId;
    player.connected = true;
    return { success: true, room };
}

/**
 * Cleans up a room after the game ends.
 * @param {string} roomId
 */
function destroyRoom(roomId) {
    rooms.delete(roomId);
}

module.exports = {
    createRoom,
    joinRoom,
    getRoom,
    getRoomByPlayerId,
    handleDisconnect,
    reconnectPlayer,
    destroyRoom,
};
