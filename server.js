
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const rooms = new Map();

app.use(express.static(__dirname));

app.get("/health", (req, res) => {
  res.send("Foursight server is running!");
});

function makeRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;

  do {
    code = "";
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
  } while (rooms.has(code));

  return code;
}

io.on("connection", (socket) => {
  console.log("Player connected:", socket.id);

  socket.on("createRoom", ({ name } = {}, callback) => {
    const playerName =
      String(name || "Player 1").trim().slice(0, 20);

    const code = makeRoomCode();

    rooms.set(code, {
      players: [socket.id],
      names: [playerName],
      gameState: null
    });

    socket.join(code);
    socket.data.roomCode = code;

    if (typeof callback === "function") {
      callback({ success: true, code, player: 1 });
    }
  });

  socket.on("joinRoom", ({ code, name } = {}, callback) => {
    code = String(code || "").trim().toUpperCase();

    const room = rooms.get(code);

    if (!room) {
      return callback?.({
        success: false,
        message: "Room not found."
      });
    }

    if (room.players.length >= 2) {
      return callback?.({
        success: false,
        message: "This room is already full."
      });
    }

    const playerName =
      String(name || "Player 2").trim().slice(0, 20);

    room.players.push(socket.id);
    room.names.push(playerName);

    socket.join(code);
    socket.data.roomCode = code;

    callback?.({
      success: true,
      code,
      player: 2,
      opponent: room.names[0]
    });

    io.to(code).emit("playerJoined", {
      names: room.names
    });
  });

  socket.on("gameAction", (data) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);

    if (!room || !room.players.includes(socket.id)) return;

    socket.to(code).emit("gameAction", data);
  });

  socket.on("disconnect", () => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);

    if (room) {
      room.players = room.players.filter(
        (id) => id !== socket.id
      );

      io.to(code).emit("opponentDisconnected");

      if (room.players.length === 0) {
        rooms.delete(code);
      }
    }

    console.log("Player disconnected:", socket.id);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Foursight server running on port ${PORT}`);
});
