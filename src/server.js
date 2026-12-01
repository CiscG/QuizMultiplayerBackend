require("dotenv").config();

const express = require("express");
const cors = require("cors");

const quizRoutes = require("./routes/quizRoutes");
const { startWebSocketServer } = require("./websocket/wsServer");

// Inicializa o banco.
require("./database/database");

const app = express();

const PORT = Number(process.env.PORT || 3000);
const WS_PORT = Number(process.env.WS_PORT || 3001);

const allowedOrigin = process.env.CORS_ORIGIN ||
    "http://localhost:5173";

app.use(cors({
    origin: allowedOrigin
}));

app.use(express.json());

app.get("/api/health", (req, res) => {
    res.json({
        status: "online",
        service: "QuizMultiplayerBackend"
    });
});

app.use("/api/quizzes", quizRoutes);

app.listen(PORT, "0.0.0.0", () => {
    console.log(`API REST ativa na porta ${PORT}`);
});

startWebSocketServer(WS_PORT);
