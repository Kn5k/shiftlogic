from __future__ import annotations

from models import Assignment, Schedule, Shift, StaffRecord, UnfilledShift


def timestamp_to_json(value) -> str | None:
    return value.isoformat() if value is not None else None


def staff_to_json(staff: StaffRecord) -> dict:
    return {
        "id": staff.id,
        "name": staff.name,
        "certifications": list(staff.certifications or []),
        "maxHoursPerWeek": staff.max_hours_per_week,
        "minRestHours": staff.min_rest_hours,
        "unavailableDates": list(staff.unavailable_dates or []),
    }


def shift_to_json(shift: Shift) -> dict:
    return {
        "id": shift.id,
        "date": shift.date.isoformat(),
        "startTime": shift.start_time.strftime("%H:%M"),
        "endTime": shift.end_time.strftime("%H:%M"),
        "requiredCertification": shift.required_certification,
        "minStaffRequired": shift.min_staff_required,
    }


def assignment_to_json(assignment: Assignment) -> dict:
    return {
        "shiftId": assignment.shift_id,
        "staffId": assignment.staff_id,
    }


def unfilled_to_json(unfilled: UnfilledShift) -> dict:
    return {
        "shiftId": unfilled.shift_id,
        "needed": unfilled.needed,
        "assigned": unfilled.assigned,
        "reasons": list(unfilled.reasons or []),
    }


def schedule_summary_to_json(schedule: Schedule) -> dict:
    return {
        "scheduleId": schedule.id,
        "facilityId": schedule.facility_id,
        "startDate": schedule.start_date.isoformat(),
        "endDate": schedule.end_date.isoformat(),
        "createdAt": timestamp_to_json(schedule.created_at),
    }