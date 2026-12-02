const { WebSocketServer, WebSocket } = require("ws");
const crypto = require("crypto");

const quizRepository = require("../repositories/quizRepository");

const rooms = new Map();

function send(ws, type, payload = {}) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            type,
            payload
        }));
    }
}

function sendError(ws, message) {
    send(ws, "error", { message });
}

function generatePin() {
    let pin;

    do {
        pin = String(
            Math.floor(10000 + Math.random() * 90000)
        );
    } while (rooms.has(pin));

    return pin;
}

function getRanking(room) {
    return Array.from(room.players.values())
        .map(player => ({
            id: player.id,
            name: player.name,
            score: player.score
        }))
        .sort((a, b) => b.score - a.score);
}

function updateRoom(room) {
    const payload = {
        pin: room.pin,
        status: room.status,
        players: getRanking(room)
    };

    // Atualiza o painel administrativo.
    send(room.host, "room:updated", payload);

    // Atualiza todos os jogadores conectados.
    for (const player of room.players.values()) {
        send(player.ws, "room:updated", payload);
    }
}

function closeRoom(room) {
    if (room.timer) {
        clearTimeout(room.timer);
    }

    for (const player of room.players.values()) {
        send(player.ws, "room:closed", {
            message: "A partida foi encerrada pelo administrador."
        });

        player.ws.roomPin = null;
    }

    send(room.host, "room:closed", {
        message: "Sala encerrada."
    });

    rooms.delete(room.pin);
}

function createRoom(ws, quizId) {
    if (ws.roomPin) {
        return sendError(ws, "Este painel já possui uma sala ativa.");
    }

    const quiz = quizRepository.getQuizById(Number(quizId));

    if (!quiz) {
        return sendError(ws, "Questionário não encontrado.");
    }

    if (!quiz.questions.length) {
        return sendError(ws, "O questionário não possui perguntas.");
    }

    const pin = generatePin();

    const room = {
        id: crypto.randomUUID(),
        pin,
        quizId: quiz.id,
        quizTitle: quiz.title,
        questions: quiz.questions,

        host: ws,
        players: new Map(),

        questionIndex: -1,
        status: "waiting",

        answers: new Map(),
        timer: null
    };

    rooms.set(pin, room);

    ws.role = "host";
    ws.roomPin = pin;

    send(ws, "room:created", {
        roomId: room.id,
        pin,
        quizTitle: quiz.title
    });

    updateRoom(room);
}

function joinRoom(ws, pin, name) {
    const room = rooms.get(String(pin));

    if (!room) {
        return sendError(ws, "Sala não encontrada.");
    }

    if (room.status !== "waiting") {
        return sendError(ws, "Esta partida já foi iniciada.");
    }

    if (
        typeof name !== "string" ||
        !name.trim() ||
        name.trim().length > 24
    ) {
        return sendError(ws, "Informe um nome com até 24 caracteres.");
    }

    if (room.players.size >= 30) {
        return sendError(ws, "A sala atingiu o limite de jogadores.");
    }

    const playerId = crypto.randomUUID();

    const player = {
        id: playerId,
        name: name.trim(),
        score: 0,
        ws
    };

    room.players.set(playerId, player);

    ws.role = "player";
    ws.roomPin = room.pin;
    ws.playerId = playerId;

    send(ws, "room:joined", {
        pin: room.pin,
        playerId,
        playerName: player.name,
        quizTitle: room.quizTitle
    });

    updateRoom(room);
}

function finishQuestion(room) {
    if (room.status !== "question") {
        return;
    }

    if (room.timer) {
        clearTimeout(room.timer);
        room.timer = null;
    }

    const question = room.questions[room.questionIndex];

    const correctOption = question.options.find(
        option => option.is_correct === 1
    );

    const results = [];

    for (const player of room.players.values()) {
        const answer = room.answers.get(player.id);

        const isCorrect = Boolean(
            answer &&
            correctOption &&
            Number(answer.optionId) === correctOption.id
        );

        const points = isCorrect ? 1000 : 0;

        player.score += points;

        const result = {
            playerId: player.id,
            name: player.name,
            selectedOptionId: answer ? answer.optionId : null,
            isCorrect,
            points,
            totalScore: player.score
        };

        results.push(result);

        send(player.ws, "answer:result", {
            isCorrect,
            correctOptionId: correctOption ? correctOption.id : null,
            points,
            totalScore: player.score
        });
    }

    room.status = "result";

    const payload = {
        questionIndex: room.questionIndex,
        correctOptionId: correctOption ? correctOption.id : null,
        results,
        ranking: getRanking(room)
    };

    send(room.host, "question:result", payload);

    for (const player of room.players.values()) {
        send(player.ws, "question:result", {
            questionIndex: payload.questionIndex,
            correctOptionId: payload.correctOptionId,
            ranking: payload.ranking
        });
    }
}

function startQuestion(room) {
    room.questionIndex++;

    if (room.questionIndex >= room.questions.length) {
        room.status = "finished";

        send(room.host, "game:finished", {
            ranking: getRanking(room)
        });

        for (const player of room.players.values()) {
            send(player.ws, "game:finished", {
                ranking: getRanking(room)
            });
        }

        return;
    }

    const question = room.questions[room.questionIndex];

    room.status = "question";
    room.answers = new Map();

    const publicQuestion = {
        index: room.questionIndex + 1,
        total: room.questions.length,
        text: question.text,
        timeLimit: question.time_limit,

        questionType: question.question_type || "multiple_choice",

        options: question.options.map(option => ({
            id: option.id,
            text: option.text
        }))
    };
    
    send(room.host, "question:started", publicQuestion);

    for (const player of room.players.values()) {
        send(player.ws, "question:show", publicQuestion);
    }

    room.timer = setTimeout(() => {
        finishQuestion(room);
    }, question.time_limit * 1000);
}

function submitAnswer(ws, payload) {
    const room = rooms.get(ws.roomPin);

    if (!room || room.status !== "question") {
        return sendError(ws, "Não existe uma pergunta ativa.");
    }

    if (ws.role !== "player") {
        return sendError(ws, "Apenas jogadores podem responder.");
    }

    const player = room.players.get(ws.playerId);

    if (!player) {
        return sendError(ws, "Jogador não encontrado.");
    }

    if (room.answers.has(player.id)) {
        return sendError(ws, "Você já respondeu esta pergunta.");
    }

    const question = room.questions[room.questionIndex];

    const optionExists = question.options.some(
        option => option.id === Number(payload.optionId)
    );

    if (!optionExists) {
        return sendError(ws, "Alternativa inválida.");
    }

    room.answers.set(player.id, {
        optionId: Number(payload.optionId),
        answeredAt: Date.now()
    });

    send(ws, "answer:received", {
        message: "Resposta recebida."
    });

    // Encerra antecipadamente quando todos os jogadores responderem.
    if (room.answers.size === room.players.size) {
        finishQuestion(room);
    }
}

function handleHostMessage(ws, type) {
    const room = rooms.get(ws.roomPin);

    if (!room || room.host !== ws) {
        return sendError(ws, "Sala não encontrada.");
    }

    if (type === "game:start") {
        if (room.status !== "waiting") {
            return sendError(ws, "A partida já foi iniciada.");
        }

        if (room.players.size === 0) {
            return sendError(ws, "É necessário ter pelo menos um jogador.");
        }

        startQuestion(room);
    }

    else if (type === "game:next") {
        if (room.status !== "result") {
            return sendError(ws, "A pergunta atual ainda não foi encerrada.");
        }

        startQuestion(room);
    }

    else if (type === "room:close") {
        closeRoom(room);
    }
}

function handleDisconnect(ws) {
    if (!ws.roomPin) {
        return;
    }

    const room = rooms.get(ws.roomPin);

    if (!room) {
        return;
    }

    // Se quem desconectou foi o administrador, encerra a sala.
    if (ws.role === "host") {
        closeRoom(room);
        return;
    }

    if (ws.role === "player") {
        room.players.delete(ws.playerId);

        updateRoom(room);

        if (
            room.status === "question" &&
            room.players.size > 0 &&
            room.answers.size === room.players.size
        ) {
            finishQuestion(room);
        }
    }
}

function startWebSocketServer(port = 3001) {
    const wss = new WebSocketServer({
        host: "0.0.0.0",
        port
    });

    wss.on("connection", ws => {
        ws.role = null;
        ws.roomPin = null;
        ws.playerId = null;

        ws.on("message", rawMessage => {
            try {
                const message = JSON.parse(rawMessage.toString());

                const { type, payload = {} } = message;

                if (type === "room:create") {
                    createRoom(ws, payload.quizId);
                }

                else if (type === "room:check") {
                    const room = rooms.get(String(payload.pin));

                    if (!room) {
                        send(ws, "room:unavailable", {
                            message: "Código de sala não encontrado."
                        });
                    }

                    else if (room.status !== "waiting") {
                        send(ws, "room:unavailable", {
                            message: "Essa partida já foi iniciada."
                        });
                    }

                    else {
                        send(ws, "room:available", {
                            pin: room.pin,
                            quizTitle: room.quizTitle
                        });
                    }
                }

                else if (type === "room:join") {
                    joinRoom(ws, payload.pin, payload.name);
                }

                else if (type === "answer:submit") {
                    submitAnswer(ws, payload);
                }

                else if (
                    ws.role === "host" &&
                    ["game:start", "game:next", "room:close"].includes(type)
                ) {
                    handleHostMessage(ws, type);
                }

                else {
                    sendError(ws, "Evento não reconhecido ou não autorizado.");
                }

            } catch (error) {
                console.error("Erro ao processar mensagem:", error);
                sendError(ws, "Mensagem inválida.");
            }
        });

        ws.on("close", () => {
            handleDisconnect(ws);
        });
    });

    console.log(`WebSocket ativo na porta ${port}`);

    return wss;
}

module.exports = {
    startWebSocketServer
};
