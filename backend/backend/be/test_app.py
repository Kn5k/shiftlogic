from __future__ import annotations

import json
import os
import tempfile
import unittest
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path


_TEMP_DIR = tempfile.TemporaryDirectory(prefix="shiftlogic-tests-")
_DATABASE_PATH = Path(_TEMP_DIR.name) / "test.sqlite"
os.environ["DATABASE_URL"] = f"sqlite:///{_DATABASE_PATH}"
os.environ["FLASK_DEBUG"] = "false"

from app import app  # noqa: E402
from database import SessionLocal, create_db, engine  # noqa: E402
from models import Assignment, Base, Schedule, UnfilledShift  # noqa: E402


INDEPENDENT_VALIDATOR_REPORT: dict[str, object] | None = None


def _interval(shift: dict) -> tuple[datetime, datetime]:
    start = datetime.strptime(
        f"{shift['date']} {shift['startTime']}", "%Y-%m-%d %H:%M"
    )
    end = datetime.strptime(
        f"{shift['date']} {shift['endTime']}", "%Y-%m-%d %H:%M"
    )
    if end <= start:
        end += timedelta(days=1)
    return start, end


def validate_schedule_independently(
    assignments: list[dict],
    staff: list[dict],
    shifts: list[dict],
) -> dict[str, object]:
    staff_by_id = {item["id"]: item for item in staff}
    shifts_by_id = {item["id"]: item for item in shifts}
    intervals_by_staff: dict[str, list[tuple[dict, datetime, datetime]]] = defaultdict(list)
    assignment_counts: dict[str, int] = defaultdict(int)
    violations = {
        "double_booking": [],
        "weekly_hours": [],
        "rest_period": [],
        "certification": [],
        "availability": [],
        "staffing_capacity": [],
        "referential_integrity": [],
    }

    for assignment in assignments:
        staff_id = assignment.get("staffId")
        shift_id = assignment.get("shiftId")
        if staff_id not in staff_by_id or shift_id not in shifts_by_id:
            violations["referential_integrity"].append(assignment)
            continue
        staff_member = staff_by_id[staff_id]
        shift = shifts_by_id[shift_id]
        start, end = _interval(shift)
        intervals_by_staff[staff_id].append((shift, start, end))
        assignment_counts[shift_id] += 1

        if shift["requiredCertification"] not in staff_member["certifications"]:
            violations["certification"].append(assignment)
        if shift["date"] in staff_member.get("unavailableDates", []):
            violations["availability"].append(assignment)

    for shift_id, count in assignment_counts.items():
        if count > shifts_by_id[shift_id]["minStaffRequired"]:
            violations["staffing_capacity"].append((shift_id, count))

    for staff_id, assigned in intervals_by_staff.items():
        assigned.sort(key=lambda item: item[1])
        staff_member = staff_by_id[staff_id]

        for index, (_, start_a, end_a) in enumerate(assigned):
            for _, start_b, end_b in assigned[index + 1 :]:
                if start_a < end_b and start_b < end_a:
                    violations["double_booking"].append((staff_id, start_a, start_b))

        hours_by_week: dict[tuple[int, int], float] = defaultdict(float)
        for shift, start, end in assigned:
            iso = date.fromisoformat(shift["date"]).isocalendar()
            hours_by_week[(iso.year, iso.week)] += (
                end - start
            ).total_seconds() / 3600
        for week, hours in hours_by_week.items():
            if hours > float(staff_member["maxHoursPerWeek"]) + 1e-9:
                violations["weekly_hours"].append((staff_id, week, hours))

        for previous, current in zip(assigned, assigned[1:]):
            gap_hours = (current[1] - previous[2]).total_seconds() / 3600
            if gap_hours < float(staff_member["minRestHours"]):
                violations["rest_period"].append((staff_id, gap_hours))

    report = {
        "assignments_checked": len(assignments),
        "double_booking": len(violations["double_booking"]),
        "weekly_hours": len(violations["weekly_hours"]),
        "rest_period": len(violations["rest_period"]),
        "certification": len(violations["certification"]),
        "availability": len(violations["availability"]),
        "staffing_capacity": len(violations["staffing_capacity"]),
        "referential_integrity": len(violations["referential_integrity"]),
        "violations": violations,
    }
    return report


class ShiftLogicApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        create_db()

    @classmethod
    def tearDownClass(cls):
        engine.dispose()

    def setUp(self):
        with engine.begin() as connection:
            Base.metadata.drop_all(connection)
            Base.metadata.create_all(connection)
        self.client = app.test_client()

    def api(self, method: str, path: str, payload: dict | None = None):
        response = self.client.open(path, method=method, json=payload)
        body = response.get_json(silent=True)
        return response, body

    def assert_error(self, response, body, status: int):
        self.assertEqual(response.status_code, status)
        self.assertTrue(response.is_json)
        self.assertIsInstance(body, dict)
        self.assertEqual(set(body), {"error"})
        self.assertNotIn("Traceback", json.dumps(body))

    def create_facility(self, name: str = "Test Facility") -> int:
        response, body = self.api("POST", "/facilities", {"name": name})
        self.assertEqual(response.status_code, 201)
        return body["id"]

    def create_staff(
        self,
        facility_id: int,
        staff_id: str,
        certifications: list[str],
        *,
        name: str | None = None,
        max_hours: int | float = 40,
        min_rest: int | float = 8,
        unavailable_dates: list[str] | None = None,
    ) -> dict:
        response, body = self.api(
            "POST",
            "/staff",
            {
                "facilityId": facility_id,
                "id": staff_id,
                "name": name or staff_id,
                "certifications": certifications,
                "maxHoursPerWeek": max_hours,
                "minRestHours": min_rest,
                "unavailableDates": unavailable_dates or [],
            },
        )
        self.assertEqual(response.status_code, 201)
        return body

    def create_shift(
        self,
        facility_id: int,
        shift_id: str,
        shift_date: str,
        start_time: str,
        end_time: str,
        certification: str,
        min_staff: int = 1,
    ) -> dict:
        response, body = self.api(
            "POST",
            "/shifts",
            {
                "facilityId": facility_id,
                "id": shift_id,
                "date": shift_date,
                "startTime": start_time,
                "endTime": end_time,
                "requiredCertification": certification,
                "minStaffRequired": min_staff,
            },
        )
        self.assertEqual(response.status_code, 201)
        return body

    def generate(self, facility_id: int, start_date: str, end_date: str):
        return self.api(
            "POST",
            "/schedule/generate",
            {
                "facilityId": facility_id,
                "startDate": start_date,
                "endDate": end_date,
            },
        )

    def test_facility_create_retrieve_and_validation(self):
        response, facility = self.api("POST", "/facilities", {"name": "  Willow Creek  "})
        self.assertEqual(response.status_code, 201)
        self.assertEqual(facility["name"], "Willow Creek")

        response, retrieved = self.api("GET", f"/facilities/{facility['id']}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(retrieved, facility)

        response, body = self.api("GET", "/facilities/999999")
        self.assert_error(response, body, 404)
        response, body = self.api("POST", "/facilities", {})
        self.assert_error(response, body, 400)

    def test_staff_api_validation_and_normalization(self):
        facility_id = self.create_facility()
        staff = self.create_staff(
            facility_id,
            "s1",
            ["rn", " ACLS "],
            name="Alex Morgan",
            unavailable_dates=[],
        )
        self.assertEqual(staff["certifications"], ["RN", "ACLS"])
        self.assertNotIn("facilityId", staff)

        response, listed = self.api("GET", f"/staff?facilityId={facility_id}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(listed[0]["id"], "s1")

        response, body = self.api(
            "POST",
            "/staff",
            {
                "facilityId": facility_id,
                "id": "s1",
                "name": "Duplicate",
                "certifications": ["RN"],
                "maxHoursPerWeek": 40,
            },
        )
        # Upsert: duplicate ID now updates the record (201, not 409)
        self.assertEqual(response.status_code, 201)
        self.assertEqual(body["name"], "Duplicate")

        for payload, status in [
            (
                {
                    "facilityId": facility_id,
                    "id": "negative",
                    "name": "Negative",
                    "certifications": ["RN"],
                    "maxHoursPerWeek": -5,
                },
                400,
            ),
            (
                {
                    "facilityId": 999999,
                    "id": "ghost",
                    "name": "Ghost",
                    "certifications": ["RN"],
                    "maxHoursPerWeek": 40,
                },
                404,
            ),
            (
                {
                    "facilityId": facility_id,
                    "id": "bad-date",
                    "name": "Bad Date",
                    "certifications": ["RN"],
                    "maxHoursPerWeek": 40,
                    "unavailableDates": ["2026-02-30"],
                },
                201,  # Bad dates are silently dropped, staff still created
            ),
            ({"facilityId": facility_id}, 400),
        ]:
            response, body = self.api("POST", "/staff", payload)
            if status == 201:
                self.assertEqual(response.status_code, 201)
                # The impossible date should have been silently dropped
                self.assertEqual(body.get("unavailableDates", []), [])
            else:
                self.assert_error(response, body, status)

    def test_shift_api_validation_and_normalization(self):
        facility_id = self.create_facility()
        shift = self.create_shift(
            facility_id,
            "shift-1",
            "2026-08-10",
            "07:00",
            "15:00",
            "rn",
            2,
        )
        self.assertEqual(shift["requiredCertification"], "RN")

        response, listed = self.api("GET", f"/shifts?facilityId={facility_id}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(listed[0], shift)

        overnight = self.create_shift(
            facility_id,
            "overnight",
            "2026-08-10",
            "23:00",
            "07:00",
            "lpn",
        )
        self.assertEqual(overnight["startTime"], "23:00")

        cases = [
            (
                {
                    "facilityId": facility_id,
                    "id": "shift-1",
                    "date": "2026-08-10",
                    "startTime": "07:00",
                    "endTime": "15:00",
                    "requiredCertification": "RN",
                },
                201,  # Upsert: duplicate shift ID now updates the record
            ),
            (
                {
                    "facilityId": 999999,
                    "id": "ghost",
                    "date": "2026-08-10",
                    "startTime": "07:00",
                    "endTime": "15:00",
                    "requiredCertification": "RN",
                },
                404,
            ),
            (
                {
                    "facilityId": facility_id,
                    "id": "bad-date",
                    "date": "2026-02-30",
                    "startTime": "07:00",
                    "endTime": "15:00",
                    "requiredCertification": "RN",
                },
                400,
            ),
            (
                {
                    "facilityId": facility_id,
                    "id": "bad-time",
                    "date": "2026-08-10",
                    "startTime": "9am",
                    "endTime": "15:00",
                    "requiredCertification": "RN",
                },
                400,
            ),
            (
                {
                    "facilityId": facility_id,
                    "id": "bad-min",
                    "date": "2026-08-10",
                    "startTime": "07:00",
                    "endTime": "15:00",
                    "requiredCertification": "RN",
                    "minStaffRequired": 0,
                },
                400,
            ),
        ]
        for payload, status in cases:
            response, body = self.api("POST", "/shifts", payload)
            if status == 201:
                self.assertEqual(response.status_code, 201)
            else:
                self.assert_error(response, body, status)

    def test_realistic_schedule_and_independent_validator(self):
        global INDEPENDENT_VALIDATOR_REPORT
        facility_id = self.create_facility("Realistic Facility")
        staff = [
            self.create_staff(facility_id, "rn-1", ["RN"], max_hours=40),
            self.create_staff(facility_id, "rn-2", ["RN"], max_hours=40),
            self.create_staff(facility_id, "rn-3", ["RN"], max_hours=40),
            self.create_staff(facility_id, "lpn-1", ["LPN"], max_hours=40),
            self.create_staff(facility_id, "lpn-2", ["LPN"], max_hours=40),
            self.create_staff(facility_id, "lpn-3", ["LPN"], max_hours=40),
            self.create_staff(facility_id, "cna-1", ["CNA"], max_hours=40),
            self.create_staff(facility_id, "cna-2", ["CNA"], max_hours=40),
        ]
        shifts = []
        start = date(2026, 8, 10)
        for day_index in range(7):
            current = start + timedelta(days=day_index)
            text = current.isoformat()
            shifts.extend(
                [
                    self.create_shift(
                        facility_id,
                        f"{text}-day",
                        text,
                        "07:00",
                        "15:00",
                        "RN" if day_index % 3 == 0 else "LPN",
                        2,
                    ),
                    self.create_shift(
                        facility_id,
                        f"{text}-eve",
                        text,
                        "15:00",
                        "23:00",
                        "CNA",
                        2,
                    ),
                    self.create_shift(
                        facility_id,
                        f"{text}-night",
                        text,
                        "23:00",
                        "07:00",
                        "RN",
                        1,
                    ),
                ]
            )

        response, generated = self.generate(facility_id, "2026-08-10", "2026-08-16")
        self.assertEqual(response.status_code, 201)
        self.assertIsInstance(generated["scheduleId"], int)
        self.assertIsInstance(generated["assignments"], list)
        self.assertIsInstance(generated["unfilled"], list)
        for assignment in generated["assignments"]:
            self.assertIn("shiftId", assignment)
            self.assertIn("staffId", assignment)
        for unfilled in generated["unfilled"]:
            self.assertTrue({"shiftId", "needed", "assigned", "reasons"} <= set(unfilled))

        report = validate_schedule_independently(generated["assignments"], staff, shifts)
        INDEPENDENT_VALIDATOR_REPORT = report
        for key in (
            "double_booking",
            "weekly_hours",
            "rest_period",
            "certification",
            "availability",
            "staffing_capacity",
            "referential_integrity",
        ):
            self.assertEqual(report[key], 0, report)

        response, fetched = self.api("GET", f"/schedule/{generated['scheduleId']}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(fetched, generated)

        response, staff_list = self.api("GET", f"/staff?facilityId={facility_id}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(staff_list), len(staff))
        response, shift_list = self.api(
            "GET",
            f"/shifts?facilityId={facility_id}&startDate=2026-08-10&endDate=2026-08-16",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(shift_list), len(shifts))
        response, summaries = self.api("GET", f"/schedules?facilityId={facility_id}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(summaries), 1)
        self.assertNotIn("assignments", summaries[0])

        with SessionLocal() as session:
            schedule_rows = session.query(Schedule).all()
            assignment_rows = session.query(Assignment).all()
            unfilled_rows = session.query(UnfilledShift).all()
            self.assertEqual(len(schedule_rows), 1)
            self.assertEqual(
                {(row.shift_id, row.staff_id) for row in assignment_rows},
                {(item["shiftId"], item["staffId"]) for item in generated["assignments"]},
            )
            self.assertEqual(
                {row.shift_id for row in unfilled_rows},
                {item["shiftId"] for item in generated["unfilled"]},
            )

    def test_impossible_shift_reports_blocker(self):
        facility_id = self.create_facility("Impossible Facility")
        for index in range(3):
            self.create_staff(
                facility_id,
                f"icu-{index}",
                ["ICU-RN"],
                max_hours=40,
                unavailable_dates=["2026-08-12"] if index == 2 else [],
            )
        self.create_shift(
            facility_id,
            "impossible",
            "2026-08-12",
            "07:00",
            "15:00",
            "ICU-RN",
            3,
        )
        response, generated = self.generate(facility_id, "2026-08-12", "2026-08-12")
        self.assertEqual(response.status_code, 201)
        result = next(item for item in generated["unfilled"] if item["shiftId"] == "impossible")
        self.assertLess(result["assigned"], result["needed"])
        self.assertTrue(
            any(
                phrase in reason.lower()
                for reason in result["reasons"]
                for phrase in ("available", "unavailable", "certification")
            )
        )

    def test_certification_matching(self):
        facility_id = self.create_facility("Certification Facility")
        rn = self.create_staff(facility_id, "rn", ["rn"], min_rest=0)
        lpn = self.create_staff(facility_id, "lpn", ["LPN"], min_rest=0)
        rn_shift = self.create_shift(
            facility_id, "rn-shift", "2026-08-10", "07:00", "15:00", "rn"
        )
        lpn_shift = self.create_shift(
            facility_id, "lpn-shift", "2026-08-10", "15:00", "23:00", "lpn"
        )
        response, generated = self.generate(facility_id, "2026-08-10", "2026-08-10")
        self.assertEqual(response.status_code, 201)
        assignments = {
            item["shiftId"]: item["staffId"] for item in generated["assignments"]
        }
        self.assertEqual(rn["certifications"], ["RN"])
        self.assertEqual(assignments[rn_shift["id"]], "rn")
        self.assertEqual(assignments[lpn_shift["id"]], lpn["id"])

    def test_double_booking(self):
        facility_id = self.create_facility("Overlap Facility")
        self.create_staff(facility_id, "only", ["RN"], min_rest=0)
        first = self.create_shift(
            facility_id, "first", "2026-08-10", "08:00", "12:00", "RN"
        )
        second = self.create_shift(
            facility_id, "second", "2026-08-10", "10:00", "14:00", "RN"
        )
        response, generated = self.generate(facility_id, "2026-08-10", "2026-08-10")
        self.assertEqual(response.status_code, 201)
        assigned_shift_ids = {
            item["shiftId"]
            for item in generated["assignments"]
            if item["staffId"] == "only"
        }
        self.assertLessEqual(len(assigned_shift_ids), 1)
        self.assertTrue(
            any(
                item["shiftId"] in {first["id"], second["id"]}
                for item in generated["unfilled"]
            )
        )

    def test_rest_period(self):
        facility_id = self.create_facility("Rest Facility")
        self.create_staff(facility_id, "rest", ["RN"], min_rest=12)
        first = self.create_shift(
            facility_id, "rest-a", "2026-08-10", "07:00", "15:00", "RN"
        )
        second = self.create_shift(
            facility_id, "rest-b", "2026-08-10", "20:00", "04:00", "RN"
        )
        response, generated = self.generate(facility_id, "2026-08-10", "2026-08-10")
        self.assertEqual(response.status_code, 201)
        assigned = {
            item["shiftId"]
            for item in generated["assignments"]
            if item["staffId"] == "rest"
        }
        self.assertFalse({first["id"], second["id"]} <= assigned)

    def test_weekly_hours(self):
        facility_id = self.create_facility("Hours Facility")
        self.create_staff(facility_id, "limited", ["RN"], max_hours=8, min_rest=0)
        first = self.create_shift(
            facility_id, "hours-a", "2026-08-10", "07:00", "15:00", "RN"
        )
        second = self.create_shift(
            facility_id, "hours-b", "2026-08-11", "07:00", "15:00", "RN"
        )
        response, generated = self.generate(facility_id, "2026-08-10", "2026-08-16")
        self.assertEqual(response.status_code, 201)
        assigned = {
            item["shiftId"]
            for item in generated["assignments"]
            if item["staffId"] == "limited"
        }
        self.assertEqual(len(assigned), 1)
        self.assertTrue(
            any(
                item["shiftId"] in {first["id"], second["id"]}
                for item in generated["unfilled"]
            )
        )

    def test_unavailable_date(self):
        facility_id = self.create_facility("Availability Facility")
        self.create_staff(
            facility_id,
            "unavailable",
            ["RN"],
            unavailable_dates=["2026-08-12"],
        )
        shift = self.create_shift(
            facility_id, "unavailable-shift", "2026-08-12", "07:00", "15:00", "RN"
        )
        response, generated = self.generate(facility_id, "2026-08-12", "2026-08-12")
        self.assertEqual(response.status_code, 201)
        self.assertNotIn(
            "unavailable",
            {item["staffId"] for item in generated["assignments"]},
        )
        self.assertIn(
            shift["id"],
            {item["shiftId"] for item in generated["unfilled"]},
        )

    def test_date_range_and_empty_facility_cases(self):
        facility_id = self.create_facility("Date Range Facility")
        response, body = self.generate(facility_id, "2026-08-16", "2026-08-10")
        self.assert_error(response, body, 400)

        self.create_staff(facility_id, "range-staff", ["RN"])
        self.create_shift(
            facility_id, "outside", "2026-09-01", "07:00", "15:00", "RN"
        )
        response, body = self.generate(facility_id, "2026-08-10", "2026-08-16")
        self.assert_error(response, body, 422)

        no_staff_id = self.create_facility("No Staff Facility")
        self.create_shift(
            no_staff_id, "no-staff-shift", "2026-08-10", "07:00", "15:00", "RN"
        )
        response, body = self.generate(no_staff_id, "2026-08-10", "2026-08-10")
        self.assert_error(response, body, 422)

    def test_tenant_isolation(self):
        facility_a = self.create_facility("Facility A")
        facility_b = self.create_facility("Facility B")
        self.create_staff(facility_a, "a-rn", ["RN"])
        self.create_shift(
            facility_b, "b-shift", "2026-08-10", "07:00", "15:00", "RN"
        )

        response, staff_b = self.api("GET", f"/staff?facilityId={facility_b}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(staff_b, [])

        response, generated = self.generate(facility_b, "2026-08-10", "2026-08-10")
        self.assert_error(response, generated, 422)

    def test_cors_preflight_and_error_json(self):
        response, body = self.api("OPTIONS", "/schedule/generate")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["Access-Control-Allow-Origin"], "*")
        self.assertIn("POST", response.headers["Access-Control-Allow-Methods"])
        self.assertIn("Content-Type", response.headers["Access-Control-Allow-Headers"])

        response, body = self.api("POST", "/facilities", None)
        self.assert_error(response, body, 400)

    def test_facility_list_delete_and_seed_demo(self):
        # 1. Create facilities
        fac_1 = self.create_facility("Willow Creek")
        fac_2 = self.create_facility("Oak Ridge")

        # 2. List facilities
        response, facilities = self.api("GET", "/facilities")
        self.assertEqual(response.status_code, 200)
        self.assertIsInstance(facilities, list)
        fac_ids = [f["id"] for f in facilities]
        self.assertIn(fac_1, fac_ids)
        self.assertIn(fac_2, fac_ids)

        # 3. Seed demo dataset into facility 1
        response, seed_res = self.api("POST", f"/facilities/{fac_1}/seed-demo")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(seed_res["facilityId"], fac_1)

        # Verify staff and shifts were seeded
        response, staff = self.api("GET", f"/staff?facilityId={fac_1}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(staff), 11)

        response, shifts = self.api("GET", f"/shifts?facilityId={fac_1}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(shifts), 21)

        # Generate schedule for seeded range
        response, sched = self.generate(fac_1, "2026-08-10", "2026-08-16")
        self.assertEqual(response.status_code, 201)
        self.assertTrue(len(sched["assignments"]) > 0)

        # 4. Delete facility 2
        response, del_res = self.api("DELETE", f"/facilities/{fac_2}")
        self.assertEqual(response.status_code, 200)

        # Confirm facility 2 is gone
        response, body = self.api("GET", f"/facilities/{fac_2}")
        self.assertEqual(response.status_code, 404)


def _print_independent_validator() -> None:
    report = INDEPENDENT_VALIDATOR_REPORT
    if report is None:
        return
    print("\nIndependent schedule verification")
    print("--------------------------------")
    print(f"Assignments checked: {report['assignments_checked']}")
    print(f"Double-booking violations: {report['double_booking']}")
    print(f"Weekly-hour violations: {report['weekly_hours']}")
    print(f"Rest-period violations: {report['rest_period']}")
    print(f"Certification violations: {report['certification']}")
    print(f"Availability violations: {report['availability']}")
    print(f"Staffing-capacity violations: {report['staffing_capacity']}")
    print(f"Referential-integrity violations: {report['referential_integrity']}")
    print("RESULT: PASS" if all(
        report[key] == 0
        for key in (
            "double_booking",
            "weekly_hours",
            "rest_period",
            "certification",
            "availability",
            "staffing_capacity",
            "referential_integrity",
        )
    ) else "RESULT: FAIL")


if __name__ == "__main__":
    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(unittest.defaultTestLoader.loadTestsFromTestCase(ShiftLogicApiTests))
    _print_independent_validator()
    failed = len(result.failures) + len(result.errors)
    passed = result.testsRun - failed - len(result.skipped)
    print(f"\nTests run: {result.testsRun}")
    print(f"Passed: {passed}")
    print(f"Failed: {failed}")
    raise SystemExit(0 if result.wasSuccessful() else 1)