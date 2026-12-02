
const db = require("../database/database");

function createQuiz(title, description = "") {
    const result = db.prepare(`
        INSERT INTO quizzes (title, description)
        VALUES (?, ?)
    `).run(title, description);

    return getQuizById(Number(result.lastInsertRowid));
}

function getQuizzes() {
    return db.prepare(`
        SELECT
            q.*,
            COUNT(DISTINCT questions.id) AS question_count
        FROM quizzes q
        LEFT JOIN questions
            ON questions.quiz_id = q.id
        GROUP BY q.id
        ORDER BY q.created_at DESC
    `).all();
}

function getQuizById(id) {
    const quiz = db.prepare(`
        SELECT * FROM quizzes WHERE id = ?
    `).get(id);

    if (!quiz) {
        return null;
    }

    const questions = db.prepare(`
        SELECT * FROM questions
        WHERE quiz_id = ?
        ORDER BY id
    `).all(id);

    const getOptions = db.prepare(`
        SELECT * FROM options
        WHERE question_id = ?
        ORDER BY id
    `);

    quiz.questions = questions.map(question => ({
        ...question,
        options: getOptions.all(question.id)
    }));

    return quiz;
}

function addQuestion(
    quizId,
    text,
    options,
    timeLimit = 20,
    questionType = "multiple_choice"
) {
    const transaction = db.transaction(() => {
        const question = db.prepare(`
            INSERT INTO questions (
                quiz_id,
                text,
                time_limit,
                question_type
            )
            VALUES (?, ?, ?, ?)
        `).run(
            quizId,
            text,
            timeLimit,
            questionType
        );

        const questionId = Number(question.lastInsertRowid);

        const insertOption = db.prepare(`
            INSERT INTO options (question_id, text, is_correct)
            VALUES (?, ?, ?)
        `);

        for (const option of options) {
            insertOption.run(
                questionId,
                option.text,
                option.isCorrect ? 1 : 0
            );
        }
    });

    transaction();

    return getQuizById(quizId);
}

function deleteQuiz(id) {
    return db.prepare(`
        DELETE FROM quizzes WHERE id = ?
    `).run(id).changes > 0;
}

module.exports = {
    createQuiz,
    getQuizzes,
    getQuizById,
    addQuestion,
    deleteQuiz
};
