from __future__ import annotations

import json
import os
from datetime import date, timedelta
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


BASE_URL = os.getenv("SHIFTLOGIC_BASE_URL", "http://127.0.0.1:5000").rstrip("/")


def request_json(method: str, path: str, payload: dict) -> dict:
    body = json.dumps(payload).encode("utf-8")
    request = Request(
        f"{BASE_URL}{path}",
        data=body,
        headers={"Content-Type": "application/json", "Accept": "application/json"},
        method=method,
    )
    try:
        with urlopen(request, timeout=15) as response:
            response_body = response.read().decode("utf-8")
            parsed = json.loads(response_body) if response_body else {}
            if response.status < 200 or response.status >= 300:
                raise RuntimeError(
                    f"HTTP {response.status} {method} {path}: {response_body}"
                )
            return parsed
    except HTTPError as error:
        response_body = error.read().decode("utf-8")
        raise RuntimeError(
            f"HTTP {error.code} {method} {path}: {response_body}"
        ) from error
    except URLError as error:
        raise RuntimeError(f"HTTP request failed {method} {path}: {error}") from error


def main() -> None:
    facility = request_json("POST", "/facilities", {"name": "Willow Creek Care"})
    facility_id = facility["id"]

    staff_payloads = [
        {
            "facilityId": facility_id,
            "id": "s1",
            "name": "Alex Morgan",
            "certifications": ["RN"],
            "maxHoursPerWeek": 40,
            "minRestHours": 10,
            "unavailableDates": ["2026-08-15"],
        },
        {
            "facilityId": facility_id,
            "id": "s2",
            "name": "Marc Pedromano",
            "certifications": ["RN", "ACLS"],
            "maxHoursPerWeek": 36,
            "minRestHours": 12,
            "unavailableDates": ["2026-08-13", "2026-08-19"],
        },
        {
            "facilityId": facility_id,
            "id": "s3",
            "name": "Priya Shah",
            "certifications": ["LPN"],
            "maxHoursPerWeek": 40,
            "minRestHours": 10,
            "unavailableDates": ["2026-08-14"],
        },
        {
            "facilityId": facility_id,
            "id": "s4",
            "name": "Jordan Lee",
            "certifications": ["LPN", "CNA"],
            "maxHoursPerWeek": 32,
            "minRestHours": 10,
            "unavailableDates": ["2026-08-16", "2026-08-17"],
        },
        {
            "facilityId": facility_id,
            "id": "s5",
            "name": "Maya Chen",
            "certifications": ["CNA"],
            "maxHoursPerWeek": 40,
            "minRestHours": 8,
            "unavailableDates": ["2026-08-14", "2026-08-20"],
        },
        {
            "facilityId": facility_id,
            "id": "s6",
            "name": "Theo Brooks",
            "certifications": ["CNA"],
            "maxHoursPerWeek": 40,
            "minRestHours": 8,
            "unavailableDates": ["2026-08-12"],
        },
        {
            "facilityId": facility_id,
            "id": "s7",
            "name": "Nina Patel",
            "certifications": ["RN"],
            "maxHoursPerWeek": 36,
            "minRestHours": 12,
            "unavailableDates": ["2026-08-13", "2026-08-18"],
        },
        {
            "facilityId": facility_id,
            "id": "s8",
            "name": "Sam Rivera",
            "certifications": ["LPN"],
            "maxHoursPerWeek": 40,
            "minRestHours": 10,
            "unavailableDates": ["2026-08-15", "2026-08-16"],
        },
        {
            "facilityId": facility_id,
            "id": "s9",
            "name": "Riley Adams",
            "certifications": ["CNA"],
            "maxHoursPerWeek": 32,
            "minRestHours": 8,
            "unavailableDates": ["2026-08-12", "2026-08-19"],
        },
        {
            "facilityId": facility_id,
            "id": "s10",
            "name": "Owen Wright",
            "certifications": ["RN", "LPN"],
            "maxHoursPerWeek": 40,
            "minRestHours": 12,
            "unavailableDates": ["2026-08-17"],
        },
        {
            "facilityId": facility_id,
            "id": "s11",
            "name": "Tess Wilson",
            "certifications": ["CNA"],
            "maxHoursPerWeek": 32,
            "minRestHours": 8,
            "unavailableDates": ["2026-08-14"],
        },
    ]
    for staff in staff_payloads:
        request_json("POST", "/staff", staff)

    start_date = date(2026, 8, 10)
    shift_count = 0
    for day_index in range(7):
        current_date = start_date + timedelta(days=day_index)
        date_text = current_date.isoformat()
        day_certification = "RN" if day_index % 3 == 0 else "LPN"
        shifts = [
            {
                "facilityId": facility_id,
                "id": f"{date_text}-day",
                "date": date_text,
                "startTime": "07:00",
                "endTime": "15:00",
                "requiredCertification": day_certification,
                "minStaffRequired": 2,
            },
            {
                "facilityId": facility_id,
                "id": f"{date_text}-eve",
                "date": date_text,
                "startTime": "15:00",
                "endTime": "23:00",
                "requiredCertification": "CNA",
                "minStaffRequired": 2,
            },
            {
                "facilityId": facility_id,
                "id": f"{date_text}-night",
                "date": date_text,
                "startTime": "23:00",
                "endTime": "07:00",
                "requiredCertification": "RN",
                "minStaffRequired": 1,
            },
        ]
        for shift in shifts:
            request_json("POST", "/shifts", shift)
            shift_count += 1

    schedule = request_json(
        "POST",
        "/schedule/generate",
        {
            "facilityId": facility_id,
            "startDate": "2026-08-10",
            "endDate": "2026-08-16",
        },
    )
    print("ShiftLogic demo seed complete")
    print(f"Facility ID: {facility_id}")
    print(f"Staff created: {len(staff_payloads)}")
    print(f"Shifts created: {shift_count}")
    print(f"Schedule ID: {schedule['scheduleId']}")
    print(f"Assignments: {len(schedule['assignments'])}")
    print(f"Unfilled shifts: {len(schedule['unfilled'])}")


if __name__ == "__main__":
    main()