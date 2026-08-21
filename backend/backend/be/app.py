from __future__ import annotations

from flask import Flask, jsonify, request
from werkzeug.exceptions import HTTPException
from sqlalchemy.exc import IntegrityError

from config import Config
from database import create_db
from routes import api
from validation import ApiError


def create_app() -> Flask:
    app = Flask(__name__)
    app.config.from_object(Config)

    # Ensure database schema is initialized
    create_db()

    app.register_blueprint(api)

    @app.get("/health")
    def health():
        return jsonify({"status": "ok", "app": "ShiftLogic API"})

    @app.before_request
    def handle_preflight():
        if request.method == "OPTIONS":
            response = app.make_default_options_response()
            response.headers["Access-Control-Allow-Origin"] = app.config.get("ALLOWED_ORIGIN", "*")
            response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS, PATCH"
            response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, Accept, X-Requested-With"
            response.headers["Access-Control-Max-Age"] = "86400"
            return response

    @app.after_request
    def add_cors_headers(response):
        response.headers["Access-Control-Allow-Origin"] = app.config.get("ALLOWED_ORIGIN", "*")
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS, PATCH"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, Accept, X-Requested-With"
        return response

    @app.errorhandler(ApiError)
    def handle_api_error(error: ApiError):
        return jsonify({"error": error.message}), error.status_code

    @app.errorhandler(HTTPException)
    def handle_http_error(error: HTTPException):
        return jsonify({"error": error.description}), error.code or 500

    @app.errorhandler(IntegrityError)
    def handle_integrity_error(error: IntegrityError):
        app.logger.exception("Database integrity error", exc_info=error)
        return jsonify({"error": "Database integrity error"}), 409

    @app.errorhandler(Exception)
    def handle_unexpected_error(error: Exception):
        app.logger.exception("Unexpected server error", exc_info=error)
        return jsonify({"error": "Unexpected server error"}), 500

    return app


app = create_app()


if __name__ == "__main__":
    create_db()
    app.run(
        host="0.0.0.0",
        port=app.config["PORT"],
        debug=app.config["FLASK_DEBUG"],
    )