from __future__ import annotations

import math
import re
from datetime import date, datetime, time
from typing import Any

from flask import request


class ApiError(Exception):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


_DATE_STRICT = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_DATE_MDY = re.compile(r"^(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})$")
_DATE_MDY2 = re.compile(r"^(\d{1,2})[/\-](\d{1,2})[/\-](\d{2})$")
_TIME_PATTERN = re.compile(r"^\d{1,2}:\d{2}$")


def json_body() -> dict[str, Any]:
    if not request.is_json:
        raise ApiError("JSON body is required")
    body = request.get_json(silent=True)
    if body is None:
        raise ApiError("Malformed JSON body")
    if not isinstance(body, dict):
        raise ApiError("JSON body must be an object")
    return body


def required_value(body: dict[str, Any], field: str, message: str | None = None) -> Any:
    if field not in body or body[field] is None:
        raise ApiError(message or f"{field} is required")
    return body[field]


def required_string(
    body: dict[str, Any],
    field: str,
    message: str,
) -> str:
    value = required_value(body, field, message)
    if not isinstance(value, str) or not value.strip():
        raise ApiError(message)
    return value.strip()


def positive_integer(value: Any, field: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        raise ApiError(f"{field} must be a positive integer")
    return value


def required_positive_number(value: Any, field: str) -> int | float:
    if (
        isinstance(value, bool)
        or not isinstance(value, (int, float))
        or not math.isfinite(value)
        or value <= 0
    ):
        raise ApiError(f"{field} must be a positive number")
    return value


def nonnegative_number(value: Any, field: str) -> int | float:
    if (
        isinstance(value, bool)
        or not isinstance(value, (int, float))
        or not math.isfinite(value)
        or value < 0
    ):
        raise ApiError(f"{field} must be a non-negative number")
    return value


def parse_query_facility_id() -> int:
    raw_value = request.args.get("facilityId")
    if raw_value is None or not raw_value.strip():
        raise ApiError("facilityId is required")
    if not raw_value.isdigit():
        raise ApiError("facilityId must be a positive integer")
    return positive_integer(int(raw_value), "facilityId")


def parse_body_facility_id(body: dict[str, Any]) -> int:
    value = required_value(body, "facilityId", "facilityId is required")
    return positive_integer(value, "facilityId")


def _normalize_date_string(value: str) -> str | None:
    """Try to normalize a date string to YYYY-MM-DD. Returns None if unparseable."""
    v = value.strip()
    if not v:
        return None

    # YYYY-MM-DD
    if _DATE_STRICT.fullmatch(v):
        return v

    # M/D/YYYY or MM-DD-YYYY
    m = _DATE_MDY.fullmatch(v)
    if m:
        month = int(m.group(1))
        day = int(m.group(2))
        year = int(m.group(3))
        return f"{year:04d}-{month:02d}-{day:02d}"

    # M/D/YY or MM-DD-YY
    m2 = _DATE_MDY2.fullmatch(v)
    if m2:
        month = int(m2.group(1))
        day = int(m2.group(2))
        yr = int(m2.group(3))
        year = 2000 + yr if yr < 50 else 1900 + yr
        return f"{year:04d}-{month:02d}-{day:02d}"

    # Fallback: try Python's dateutil-style parsing
    try:
        parsed = datetime.strptime(v, "%Y-%m-%d")
        return parsed.strftime("%Y-%m-%d")
    except ValueError:
        pass

    return None


def parse_date_value(value: Any, field: str) -> date:
    if not isinstance(value, str):
        raise ApiError(f"{field} must be a valid date in YYYY-MM-DD format")
    normalized = _normalize_date_string(value)
    if normalized is None:
        raise ApiError(f"{field} must be a valid date in YYYY-MM-DD format")
    try:
        return datetime.strptime(normalized, "%Y-%m-%d").date()
    except ValueError as exc:
        raise ApiError(f"{field} must be a valid date in YYYY-MM-DD format") from exc


def parse_time_value(value: Any, field: str) -> time:
    if not isinstance(value, str):
        raise ApiError(f"{field} must be a valid time in HH:MM format")
    v = value.strip()
    if not _TIME_PATTERN.fullmatch(v):
        raise ApiError(f"{field} must be a valid time in HH:MM format")
    # Pad single-digit hour: "6:00" -> "06:00"
    parts = v.split(":")
    v = f"{int(parts[0]):02d}:{parts[1]}"
    try:
        return datetime.strptime(v, "%H:%M").time()
    except ValueError as exc:
        raise ApiError(f"{field} must be a valid time in HH:MM format") from exc


def parse_required_date(body: dict[str, Any], field: str) -> date:
    return parse_date_value(required_value(body, field, f"{field} is required"), field)


def parse_optional_query_date(field: str) -> date | None:
    raw_value = request.args.get(field)
    if raw_value is None:
        return None
    return parse_date_value(raw_value, field)


def normalized_certifications(body: dict[str, Any]) -> list[str]:
    value = required_value(body, "certifications", "certifications is required")
    if not isinstance(value, list):
        raise ApiError("certifications must be an array")
    normalized: list[str] = []
    for certification in value:
        if not isinstance(certification, str) or not certification.strip():
            raise ApiError("certification strings must be non-empty")
        normalized.append(certification.strip().upper())
    return normalized


def normalized_required_certification(body: dict[str, Any]) -> str:
    value = required_string(
        body,
        "requiredCertification",
        "requiredCertification is required",
    )
    return value.upper()


def normalized_unavailable_dates(body: dict[str, Any]) -> list[str]:
    value = body.get("unavailableDates", [])
    if not isinstance(value, list):
        raise ApiError("unavailableDates must be an array")
    result: list[str] = []
    for item in value:
        if not isinstance(item, str) or not item.strip():
            continue  # silently skip empty entries
        normalized = _normalize_date_string(item)
        if normalized is not None:
            try:
                datetime.strptime(normalized, "%Y-%m-%d").date()
                result.append(normalized)
            except ValueError:
                continue  # silently skip unparseable dates
    return result