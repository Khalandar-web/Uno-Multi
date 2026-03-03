/**
 * server.js
 * Entry point: initializes Express server, serves static files, and boots Socket.io.
 */

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const { registerSocketHandlers } = require('./src/socketHandler');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: '*' },
});

// Serve the frontend from 'public/'
app.use(express.static(path.join(__dirname, 'public')));

// Fallback: all unknown routes -> index.html (SPA behavior)
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Register Socket.io handlers on each client connection
io.on('connection', (socket) => {
    console.log(`[Socket] Client connected: ${socket.id}`);
    registerSocketHandlers(io, socket);
    socket.on('disconnect', () => {
        console.log(`[Socket] Client disconnected: ${socket.id}`);
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`\n🎮 UNO Server running at http://localhost:${PORT}\n`);
});
