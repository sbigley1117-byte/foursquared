const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const rooms = new Map();

app.use(express.static(__dirname));
app.get("/health", (req, res) => res.send("four² server is running!"));

function makeRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;
  do {
    code = "";
    for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  } while (rooms.has(code));
  return code;
}

function removePlayerFromRoom(socket) {
  const code = socket.data.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  socket.data.roomCode = null;
  socket.leave(code);
  if (!room) return;
  room.players = room.players.filter((id) => id !== socket.id);
  if (room.players.length === 0) {
    rooms.delete(code);
    return;
  }
  const remaining = io.sockets.sockets.get(room.players[0]);
  if (remaining) remaining.data.playerNumber = 1;
  room.gameState = null;
  io.to(code).emit("opponentDisconnected");
}

function startNewRound(room, options = {}) {
  const startingPlayer = Math.random() < 0.5 ? 1 : 2;
  room.gameState = null;
  io.to(room.code).emit("newRoundStarted", {
    startingPlayer,
    blindMode: !!options.blindMode,
    timeControl: options.timeControl || "5min"
  });
  console.log(`New round in ${room.code}; Player ${startingPlayer} starts`);
}

io.on("connection", (socket) => {
  console.log("Player connected:", socket.id);

  socket.on("createRoom", () => {
    removePlayerFromRoom(socket);
    const roomCode = makeRoomCode();
    rooms.set(roomCode, { code: roomCode, players: [socket.id], gameState: null });
    socket.join(roomCode);
    socket.data.roomCode = roomCode;
    socket.data.playerNumber = 1;
    socket.emit("roomCreated", { roomCode });
    console.log("Private room created:", roomCode);
  });

  socket.on("joinRoom", (rawCode) => {
    const code = String(rawCode || "").trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return socket.emit("roomError", "That room code was not found. Check the code and try again.");
    if (room.players.includes(socket.id)) return socket.emit("roomError", "You are already in that room.");
    if (room.players.length >= 2) return socket.emit("roomError", "That room is already full.");
    removePlayerFromRoom(socket);
    room.players.push(socket.id);
    socket.join(code);
    socket.data.roomCode = code;
    socket.data.playerNumber = 2;
    socket.emit("joinedRoom", { roomCode: code, player: 2 });
    io.to(code).emit("playerJoined", { playerCount: room.players.length });
    console.log("Player joined room:", code);
  });

  socket.on("newRound", (options) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room || room.players.length !== 2 || room.players[0] !== socket.id) return;
    startNewRound(room, options);
  });

  socket.on("requestNewRound", () => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room || room.players.length !== 2 || room.players[1] !== socket.id) return;
    const host = io.sockets.sockets.get(room.players[0]);
    if (host) host.emit("newRoundRequested");
  });

  socket.on("gameAction", (state) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room || room.players.length !== 2 || !room.players.includes(socket.id)) return;
    room.gameState = state;
    socket.to(code).emit("gameState", state);
  });

  socket.on("disconnect", () => {
    removePlayerFromRoom(socket);
    console.log("Player disconnected:", socket.id);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Foursight server running on port ${PORT}`);
});
