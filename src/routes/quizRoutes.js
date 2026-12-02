
const express = require("express");
const router = express.Router();

const quizRepository = require("../repositories/quizRepository");

// Listar questionários
router.get("/", (req, res) => {
    const quizzes = quizRepository.getQuizzes();
    res.json(quizzes);
});

// Consultar questionário e suas perguntas
router.get("/:id", (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
            error: "ID inválido."
        });
    }

    const quiz = quizRepository.getQuizById(id);

    if (!quiz) {
        return res.status(404).json({
            error: "Questionário não encontrado."
        });
    }

    res.json(quiz);
});

// Criar questionário
router.post("/", (req, res) => {
    const { title, description = "" } = req.body;

    if (!title || typeof title !== "string" || !title.trim()) {
        return res.status(400).json({
            error: "O título é obrigatório."
        });
    }

    if (title.trim().length > 100) {
        return res.status(400).json({
            error: "O título deve ter no máximo 100 caracteres."
        });
    }

    const quiz = quizRepository.createQuiz(
        title.trim(),
        typeof description === "string" ? description.trim() : ""
    );

    res.status(201).json(quiz);
});

// Adicionar pergunta
router.post("/:id/questions", (req, res) => {
    const quizId = Number(req.params.id);

    const {
        text,
        options,
        timeLimit = 20,
        questionType = "multiple_choice",
        correctAnswer
    } = req.body;

    if (!Number.isInteger(quizId) || quizId <= 0) {
        return res.status(400).json({
            error: "ID de questionário inválido."
        });
    }

    const quiz = quizRepository.getQuizById(quizId);

    if (!quiz) {
        return res.status(404).json({
            error: "Questionário não encontrado."
        });
    }

    if (!text || typeof text !== "string" || !text.trim()) {
        return res.status(400).json({
            error: "O texto da pergunta é obrigatório."
        });
    }

    if (!["multiple_choice", "true_false"].includes(questionType)) {
        return res.status(400).json({
            error: "Tipo de questão inválido."
        });
    }

    let normalizedOptions;

    if (questionType === "true_false") {
        if (typeof correctAnswer !== "boolean") {
            return res.status(400).json({
                error: "Informe se a resposta correta é verdadeira ou falsa."
            });
        }

        normalizedOptions = [
            {
                text: "Verdadeiro",
                isCorrect: correctAnswer === true
            },
            {
                text: "Falso",
                isCorrect: correctAnswer === false
            }
        ];
    } else {
        if (
            !Array.isArray(options) ||
            options.length < 2 ||
            options.length > 6
        ) {
            return res.status(400).json({
                error: "Informe entre 2 e 6 alternativas."
            });
        }

        const validOptions = options.every(option =>
            option &&
            typeof option.text === "string" &&
            option.text.trim().length > 0
        );

        if (!validOptions) {
            return res.status(400).json({
                error: "Todas as alternativas precisam ter texto."
            });
        }

        const correctOptions = options.filter(
            option => option.isCorrect === true
        );

        if (correctOptions.length !== 1) {
            return res.status(400).json({
                error: "É necessário marcar exatamente uma alternativa correta."
            });
        }

        normalizedOptions = options.map(option => ({
            text: option.text.trim(),
            isCorrect: option.isCorrect === true
        }));
    }

    if (
        !Number.isInteger(timeLimit) ||
        timeLimit < 5 ||
        timeLimit > 120
    ) {
        return res.status(400).json({
            error: "O tempo deve estar entre 5 e 120 segundos."
        });
    }

    const updatedQuiz = quizRepository.addQuestion(
        quizId,
        text.trim(),
        normalizedOptions,
        timeLimit,
        questionType
    );

    res.status(201).json(updatedQuiz);
});

// Excluir questionário
router.delete("/:id", (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
            error: "ID inválido."
        });
    }

    const deleted = quizRepository.deleteQuiz(id);

    if (!deleted) {
        return res.status(404).json({
            error: "Questionário não encontrado."
        });
    }

    res.json({
        message: "Questionário excluído com sucesso."
    });
});

module.exports = router;
