const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http, {
    cors: { origin: "*", methods: ["GET", "POST"] }
});

app.use(express.static('public'));

// ذاكرة الغرف
const rooms = {};

// الأدوار المتاحة باللعبة
const rolesList = ['مافيا', 'طبيب', 'محقق', 'مواطن', 'مواطن', 'مافيا', 'مواطن', 'مواطن'];

io.on('connection', (socket) => {
    console.log('⚡ لاعب متصل:', socket.id);

    // 1. الانضمام للغرفة
    socket.on('joinRoom', ({ playerName, roomCode }) => {
        socket.join(roomCode);
        if (!rooms[roomCode]) {
            rooms[roomCode] = { players: [], state: 'lobby', phase: 'day' };
        }
        
        const newPlayer = { id: socket.id, name: playerName, role: null, isAlive: true };
        rooms[roomCode].players.push(newPlayer);
        
        io.to(roomCode).emit('updatePlayers', rooms[roomCode].players);
    });

    // 2. بدء اللعبة وتوزيع الأدوار
    socket.on('startGame', (roomCode) => {
        const room = rooms[roomCode];
        if(!room) return;

        room.state = 'playing';
        room.phase = 'night'; // اللعبة تبدأ بالليل

        // خلط الأدوار وتوزيعها
        let shuffledRoles = rolesList.slice(0, room.players.length).sort(() => Math.random() - 0.5);
        
        room.players.forEach((player, index) => {
            player.role = shuffledRoles[index] || 'مواطن';
            // إرسال الدور لكل لاعب بشكل سري
            io.to(player.id).emit('assignRole', { role: player.role, phase: room.phase });
        });

        io.to(roomCode).emit('gameStarted', { phase: room.phase });
    });

    // ==========================================
    // 🎤 نظام الاتصال الصوتي (WebRTC Signaling)
    // ==========================================
    socket.on('voice-offer', (data) => {
        io.to(data.target).emit('voice-offer', { caller: socket.id, sdp: data.sdp });
    });

    socket.on('voice-answer', (data) => {
        io.to(data.target).emit('voice-answer', { answerer: socket.id, sdp: data.sdp });
    });

    socket.on('ice-candidate', (data) => {
        io.to(data.target).emit('ice-candidate', { sender: socket.id, candidate: data.candidate });
    });

    // ==========================================
    // 3. خروج اللاعب
    socket.on('disconnect', () => {
        for (const roomCode in rooms) {
            const room = rooms[roomCode];
            const pIndex = room.players.findIndex(p => p.id === socket.id);
            if (pIndex !== -1) {
                room.players.splice(pIndex, 1);
                io.to(roomCode).emit('updatePlayers', room.players);
                // تنبيه البقية لإغلاق الاتصال الصوتي معه
                io.to(roomCode).emit('playerLeft', socket.id);
            }
        }
    });
});

const PORT = process.env.PORT || 3000;
http.listen(PORT, () => {
    console.log(`🚀 خادم اللعبة يعمل على بورت ${PORT}`);
});