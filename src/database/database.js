
const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

// Diretório do banco na raiz do projeto.
const dataDirectory = path.resolve(__dirname, "../../data");

fs.mkdirSync(dataDirectory, { recursive: true });

const databasePath = path.join(dataDirectory, "quiz.db");

const db = new Database(databasePath);

db.pragma("foreign_keys = ON");

db.exec(`
    CREATE TABLE IF NOT EXISTS quizzes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        quiz_id INTEGER NOT NULL,
        text TEXT NOT NULL,
        time_limit INTEGER NOT NULL DEFAULT 20,
        question_type TEXT NOT NULL DEFAULT 'multiple_choice',

        FOREIGN KEY (quiz_id)
            REFERENCES quizzes(id)
            ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS options (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        question_id INTEGER NOT NULL,
        text TEXT NOT NULL,
        is_correct INTEGER NOT NULL DEFAULT 0,

        FOREIGN KEY (question_id)
            REFERENCES questions(id)
            ON DELETE CASCADE
    );
`);

// Migração para bancos que já existiam.
const columns = db.prepare(`
    PRAGMA table_info(questions)
`).all();

const hasQuestionType = columns.some(
    column => column.name === "question_type"
);

if (!hasQuestionType) {
    db.exec(`
        ALTER TABLE questions
        ADD COLUMN question_type TEXT NOT NULL
        DEFAULT 'multiple_choice'
    `);
}

console.log(`Banco SQLite conectado: ${databasePath}`);

module.exports = db;
