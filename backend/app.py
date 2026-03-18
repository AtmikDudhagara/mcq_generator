"""
Flask Backend API for MCQ Generator
Supports PDF, PPTX, and Image file uploads, text extraction,
MCQ generation, short notes, and keyword extraction.
"""

import os
import uuid
import json
from flask import Flask, request, jsonify
from flask_cors import CORS
from dotenv import load_dotenv
from werkzeug.utils import secure_filename

from document_processor import process_document
from mcq_engine import generate_mcqs, generate_short_notes, extract_keywords

load_dotenv()

app = Flask(__name__)
CORS(app, origins="*")

app.config["SECRET_KEY"] = os.getenv("FLASK_SECRET_KEY", "dev-secret-key")
app.config["UPLOAD_FOLDER"] = os.path.join(
    os.path.dirname(__file__), "..", "uploads"
)
app.config["MAX_CONTENT_LENGTH"] = int(
    os.getenv("MAX_CONTENT_LENGTH", 16 * 1024 * 1024)
)

ALLOWED_EXTENSIONS = {".pdf", ".pptx", ".ppt", ".jpg", ".jpeg", ".png", ".txt"}

os.makedirs(app.config["UPLOAD_FOLDER"], exist_ok=True)


def allowed_file(filename: str) -> bool:
    ext = os.path.splitext(filename)[1].lower()
    return ext in ALLOWED_EXTENSIONS


def error_response(message: str, status: int = 400) -> tuple:
    return jsonify({"success": False, "error": message}), status


# ── Routes ────────────────────────────────────────────────────────────────────

@app.route("/", methods=["GET"])
def health_check():
    """Health check endpoint."""
    return jsonify(
        {
            "success": True,
            "message": "MCQ Generator API is running",
            "version": "2.0.0",
            "supported_formats": list(ALLOWED_EXTENSIONS),
        }
    )


@app.route("/api/upload", methods=["POST"])
def upload_file():
    """
    Upload a PDF, PPTX, or Image file and extract its text.

    Request:  multipart/form-data  { file: <file> }
    Response: { success, file_id, filename, file_type, word_count, preview }
    """
    if "file" not in request.files:
        return error_response("No file part in request")

    file = request.files["file"]

    if file.filename == "":
        return error_response("No file selected")

    if not allowed_file(file.filename):
        return error_response(
            f"Unsupported file type. Allowed: {', '.join(ALLOWED_EXTENSIONS)}"
        )

    ext = os.path.splitext(secure_filename(file.filename))[1].lower()
    file_id = str(uuid.uuid4())
    saved_filename = f"{file_id}{ext}"
    file_path = os.path.join(app.config["UPLOAD_FOLDER"], saved_filename)
    file.save(file_path)

    try:
        doc = process_document(file_path, file.filename)
    except Exception as e:
        os.remove(file_path)
        return error_response(f"Failed to process document: {str(e)}")

    return jsonify(
        {
            "success": True,
            "file_id": file_id,
            "filename": file.filename,
            "file_type": doc["file_type"],
            "word_count": doc["word_count"],
            "char_count": doc["char_count"],
            "preview": doc["text"][:500] + "..." if len(doc["text"]) > 500 else doc["text"],
        }
    )


@app.route("/api/generate", methods=["POST"])
def generate():
    """
    Generate MCQs from a previously uploaded file.

    Request (JSON):
        {
            "file_id": "<uuid>",
            "num_questions": 10,
            "difficulty": "medium",
            "topic": "optional topic label"
        }

    Response:
        { success, questions: [...], total, difficulty, topic }
    """
    data = request.get_json(silent=True)
    if not data:
        return error_response("Request body must be JSON")

    file_id = data.get("file_id")
    if not file_id:
        return error_response("file_id is required")

    num_questions = int(data.get("num_questions", 10))
    num_questions = max(1, min(num_questions, 30))

    difficulty = data.get("difficulty", "medium").lower()
    if difficulty not in ("easy", "medium", "hard"):
        difficulty = "medium"

    topic = data.get("topic", "").strip()

    uploaded_file = _find_uploaded_file(file_id)
    if not uploaded_file:
        return error_response("File not found. Please upload again.", 404)

    try:
        doc = process_document(uploaded_file, os.path.basename(uploaded_file))
    except Exception as e:
        return error_response(f"Failed to read document: {str(e)}")

    try:
        questions = generate_mcqs(
            text=doc["text"],
            num_questions=num_questions,
            difficulty=difficulty,
            topic=topic,
            use_openai=True,
        )
    except Exception as e:
        return error_response(f"MCQ generation failed: {str(e)}", 500)

    if not questions:
        return error_response("Could not generate MCQs from this document", 500)

    return jsonify(
        {
            "success": True,
            "questions": questions,
            "total": len(questions),
            "difficulty": difficulty,
            "topic": topic or "General",
        }
    )


@app.route("/api/notes", methods=["POST"])
def generate_notes():
    """
    Generate short notes from a previously uploaded file.

    Request (JSON):
        { "file_id": "<uuid>", "topic": "optional" }

    Response:
        { success, notes: { title, sections, summary } }
    """
    data = request.get_json(silent=True)
    if not data:
        return error_response("Request body must be JSON")

    file_id = data.get("file_id")
    if not file_id:
        return error_response("file_id is required")

    topic = data.get("topic", "").strip()

    uploaded_file = _find_uploaded_file(file_id)
    if not uploaded_file:
        return error_response("File not found. Please upload again.", 404)

    try:
        doc = process_document(uploaded_file, os.path.basename(uploaded_file))
    except Exception as e:
        return error_response(f"Failed to read document: {str(e)}")

    try:
        notes = generate_short_notes(
            text=doc["text"],
            topic=topic,
            use_openai=True,
        )
    except Exception as e:
        return error_response(f"Notes generation failed: {str(e)}", 500)

    if not notes:
        return error_response("Could not generate notes from this document", 500)

    return jsonify({"success": True, "notes": notes})


@app.route("/api/keywords", methods=["POST"])
def get_keywords():
    """
    Extract key terms from a previously uploaded file.

    Request (JSON):
        { "file_id": "<uuid>", "topic": "optional" }

    Response:
        { success, keywords: [ { term, definition, importance } ] }
    """
    data = request.get_json(silent=True)
    if not data:
        return error_response("Request body must be JSON")

    file_id = data.get("file_id")
    if not file_id:
        return error_response("file_id is required")

    topic = data.get("topic", "").strip()

    uploaded_file = _find_uploaded_file(file_id)
    if not uploaded_file:
        return error_response("File not found. Please upload again.", 404)

    try:
        doc = process_document(uploaded_file, os.path.basename(uploaded_file))
    except Exception as e:
        return error_response(f"Failed to read document: {str(e)}")

    try:
        keywords = extract_keywords(
            text=doc["text"],
            topic=topic,
            use_openai=True,
        )
    except Exception as e:
        return error_response(f"Keyword extraction failed: {str(e)}", 500)

    if not keywords:
        return error_response("Could not extract keywords from this document", 500)

    return jsonify({"success": True, "keywords": keywords})


@app.route("/api/quiz/submit", methods=["POST"])
def submit_quiz():
    """Evaluate user answers against correct answers."""
    data = request.get_json(silent=True)
    if not data:
        return error_response("Request body must be JSON")

    user_answers = data.get("answers", {})
    questions = data.get("questions", [])

    if not questions:
        return error_response("No questions provided")

    results = []
    score = 0

    for i, q in enumerate(questions):
        user_ans = user_answers.get(str(i), "")
        correct_ans = q.get("correct_answer", "")
        is_correct = user_ans.upper() == correct_ans.upper()

        if is_correct:
            score += 1

        results.append(
            {
                "question_index": i,
                "question": q.get("question", ""),
                "user_answer": user_ans,
                "correct_answer": correct_ans,
                "is_correct": is_correct,
                "explanation": q.get("explanation", ""),
                "options": q.get("options", {}),
            }
        )

    total = len(questions)
    percentage = round((score / total) * 100, 1) if total > 0 else 0

    return jsonify(
        {
            "success": True,
            "score": score,
            "total": total,
            "percentage": percentage,
            "grade": get_grade(percentage),
            "results": results,
        }
    )


def get_grade(percentage: float) -> str:
    if percentage >= 90:
        return "A+"
    elif percentage >= 80:
        return "A"
    elif percentage >= 70:
        return "B"
    elif percentage >= 60:
        return "C"
    elif percentage >= 50:
        return "D"
    else:
        return "F"


def _find_uploaded_file(file_id: str) -> str | None:
    """Locate an uploaded file by its UUID across all supported extensions."""
    for ext in ALLOWED_EXTENSIONS:
        candidate = os.path.join(app.config["UPLOAD_FOLDER"], f"{file_id}{ext}")
        if os.path.exists(candidate):
            return candidate
    return None


if __name__ == "__main__":
    port = int(os.getenv("FLASK_PORT", 5000))
    debug = os.getenv("FLASK_DEBUG", "true").lower() == "true"
    print(f"[MCQ Generator] Starting server on http://localhost:{port}")
    app.run(host="0.0.0.0", port=port, debug=debug)
