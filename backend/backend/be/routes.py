from __future__ import annotations

from datetime import date

from flask import Blueprint, jsonify, request
from sqlalchemy import select

from database import SessionLocal
from models import (
    Assignment,
    Facility,
    Schedule,
    Shift as ShiftRecord,
    StaffRecord,
    UnfilledShift,
)
from scheduler import Shift, Solver, Staff
from serialization import (
    assignment_to_json,
    schedule_summary_to_json,
    shift_to_json,
    staff_to_json,
    timestamp_to_json,
    unfilled_to_json,
)
from validation import (
    ApiError,
    json_body,
    normalized_certifications,
    normalized_required_certification,
    normalized_unavailable_dates,
    nonnegative_number,
    parse_body_facility_id,
    parse_date_value,
    parse_optional_query_date,
    parse_query_facility_id,
    parse_required_date,
    parse_time_value,
    positive_integer,
    required_positive_number,
    required_string,
    required_value,
)


api = Blueprint("api", __name__)


def _facility_or_404(session, facility_id: int) -> Facility:
    facility = session.get(Facility, facility_id)
    if facility is None:
        raise ApiError(f"Facility {facility_id} was not found", 404)
    return facility


def _schedule_to_json(session, schedule_id: int) -> dict:
    schedule = session.get(Schedule, schedule_id)
    if schedule is None:
        raise ApiError(f"Schedule {schedule_id} was not found", 404)

    assignments = session.scalars(
        select(Assignment)
        .where(Assignment.schedule_id == schedule.id)
        .order_by(Assignment.id)
    ).all()
    unfilled = session.scalars(
        select(UnfilledShift)
        .where(UnfilledShift.schedule_id == schedule.id)
        .order_by(UnfilledShift.id)
    ).all()
    response = schedule_summary_to_json(schedule)
    response["assignments"] = [assignment_to_json(item) for item in assignments]
    response["unfilled"] = [unfilled_to_json(item) for item in unfilled]
    return response


@api.get("/facilities")
def list_facilities():
    with SessionLocal() as session:
        facilities = session.scalars(
            select(Facility).order_by(Facility.created_at.desc(), Facility.id.desc())
        ).all()
        return jsonify(
            [
                {
                    "id": item.id,
                    "name": item.name,
                    "createdAt": timestamp_to_json(item.created_at),
                }
                for item in facilities
            ]
        )


@api.post("/facilities")
def create_facility():
    body = json_body()
    name = required_string(body, "name", "Facility name is required")

    with SessionLocal() as session:
        with session.begin():
            facility = Facility(name=name)
            session.add(facility)
            session.flush()
            session.refresh(facility)
        return jsonify(
            {
                "id": facility.id,
                "name": facility.name,
                "createdAt": timestamp_to_json(facility.created_at),
            }
        ), 201


@api.get("/facilities/<int:facility_id>")
def get_facility(facility_id: int):
    with SessionLocal() as session:
        facility = _facility_or_404(session, facility_id)
        return jsonify(
            {
                "id": facility.id,
                "name": facility.name,
                "createdAt": timestamp_to_json(facility.created_at),
            }
        )


@api.delete("/facilities/<int:facility_id>")
def delete_facility(facility_id: int):
    with SessionLocal() as session:
        with session.begin():
            facility = _facility_or_404(session, facility_id)
            session.delete(facility)
        return jsonify({"message": f"Facility {facility_id} deleted successfully", "id": facility_id})


@api.post("/facilities/<int:facility_id>/seed-demo")
def seed_demo_facility(facility_id: int):
    with SessionLocal() as session:
        with session.begin():
            _facility_or_404(session, facility_id)

            demo_staff = [
                ("s1", "Alex Morgan", ["RN"], 40.0, 10.0, ["2026-08-15"]),
                ("s2", "Marc Pedromano", ["RN", "ACLS"], 36.0, 12.0, ["2026-08-13", "2026-08-19"]),
                ("s3", "Priya Shah", ["LPN"], 40.0, 10.0, ["2026-08-14"]),
                ("s4", "Jordan Lee", ["LPN", "CNA"], 32.0, 10.0, ["2026-08-16", "2026-08-17"]),
                ("s5", "Maya Chen", ["CNA"], 40.0, 8.0, ["2026-08-14", "2026-08-20"]),
                ("s6", "Theo Brooks", ["CNA"], 40.0, 8.0, ["2026-08-12"]),
                ("s7", "Nina Patel", ["RN"], 36.0, 12.0, ["2026-08-13", "2026-08-18"]),
                ("s8", "Sam Rivera", ["LPN"], 40.0, 10.0, ["2026-08-15", "2026-08-16"]),
                ("s9", "Riley Adams", ["CNA"], 32.0, 8.0, ["2026-08-12", "2026-08-19"]),
                ("s10", "Owen Wright", ["RN", "LPN"], 40.0, 12.0, ["2026-08-17"]),
                ("s11", "Tess Wilson", ["CNA"], 32.0, 8.0, ["2026-08-14"]),
            ]

            for s_id, s_name, s_certs, s_max, s_rest, s_unavail in demo_staff:
                existing = session.get(StaffRecord, (facility_id, s_id))
                if existing is None:
                    session.add(
                        StaffRecord(
                            facility_id=facility_id,
                            id=s_id,
                            name=s_name,
                            certifications=s_certs,
                            max_hours_per_week=s_max,
                            min_rest_hours=s_rest,
                            unavailable_dates=s_unavail,
                        )
                    )

            from datetime import timedelta, time as dtime
            start_date = date(2026, 8, 10)
            for day_index in range(7):
                current_date = start_date + timedelta(days=day_index)
                date_text = current_date.isoformat()
                day_cert = "RN" if day_index % 3 == 0 else "LPN"
                shifts_data = [
                    (f"{date_text}-day", current_date, dtime(7, 0), dtime(15, 0), day_cert, 2),
                    (f"{date_text}-eve", current_date, dtime(15, 0), dtime(23, 0), "CNA", 2),
                    (f"{date_text}-night", current_date, dtime(23, 0), dtime(7, 0), "RN", 1),
                ]
                for sh_id, sh_d, sh_st, sh_et, sh_c, sh_min in shifts_data:
                    existing_sh = session.get(ShiftRecord, (facility_id, sh_id))
                    if existing_sh is None:
                        session.add(
                            ShiftRecord(
                                facility_id=facility_id,
                                id=sh_id,
                                date=sh_d,
                                start_time=sh_st,
                                end_time=sh_et,
                                required_certification=sh_c,
                                min_staff_required=sh_min,
                            )
                        )

        return jsonify(
            {
                "message": "Demo data successfully seeded for facility",
                "facilityId": facility_id,
                "startDate": "2026-08-10",
                "endDate": "2026-08-16",
            }
        ), 200


@api.post("/staff")
def create_staff():
    body = json_body()
    facility_id = parse_body_facility_id(body)
    staff_id = required_string(body, "id", "Staff id is required")
    name = required_string(body, "name", "Staff name is required")
    certifications = normalized_certifications(body)
    max_hours = required_positive_number(
        required_value(body, "maxHoursPerWeek", "maxHoursPerWeek is required"),
        "maxHoursPerWeek",
    )
    min_rest = nonnegative_number(body.get("minRestHours", 8), "minRestHours")
    unavailable_dates = normalized_unavailable_dates(body)

    with SessionLocal() as session:
        with session.begin():
            _facility_or_404(session, facility_id)
            existing = session.get(StaffRecord, (facility_id, staff_id))
            if existing is not None:
                # Upsert: update existing staff record
                existing.name = name
                existing.certifications = certifications
                existing.max_hours_per_week = max_hours
                existing.min_rest_hours = min_rest
                existing.unavailable_dates = unavailable_dates
                staff = existing
            else:
                staff = StaffRecord(
                    facility_id=facility_id,
                    id=staff_id,
                    name=name,
                    certifications=certifications,
                    max_hours_per_week=max_hours,
                    min_rest_hours=min_rest,
                    unavailable_dates=unavailable_dates,
                )
                session.add(staff)
            session.flush()
        return jsonify(staff_to_json(staff)), 201


@api.get("/staff")
def list_staff():
    facility_id = parse_query_facility_id()
    with SessionLocal() as session:
        _facility_or_404(session, facility_id)
        staff = session.scalars(
            select(StaffRecord)
            .where(StaffRecord.facility_id == facility_id)
            .order_by(StaffRecord.id)
        ).all()
        return jsonify([staff_to_json(item) for item in staff])


@api.post("/shifts")
def create_shift():
    body = json_body()
    facility_id = parse_body_facility_id(body)
    shift_id = required_string(body, "id", "Shift id is required")
    shift_date = parse_required_date(body, "date")
    start_time = parse_time_value(
        required_value(body, "startTime", "startTime is required"),
        "startTime",
    )
    end_time = parse_time_value(
        required_value(body, "endTime", "endTime is required"),
        "endTime",
    )
    required_certification = normalized_required_certification(body)
    min_staff = positive_integer(body.get("minStaffRequired", 1), "minStaffRequired")

    with SessionLocal() as session:
        with session.begin():
            _facility_or_404(session, facility_id)
            existing = session.get(ShiftRecord, (facility_id, shift_id))
            if existing is not None:
                # Upsert: update existing shift record
                existing.date = shift_date
                existing.start_time = start_time
                existing.end_time = end_time
                existing.required_certification = required_certification
                existing.min_staff_required = min_staff
                shift = existing
            else:
                shift = ShiftRecord(
                    facility_id=facility_id,
                    id=shift_id,
                    date=shift_date,
                    start_time=start_time,
                    end_time=end_time,
                    required_certification=required_certification,
                    min_staff_required=min_staff,
                )
                session.add(shift)
            session.flush()
        return jsonify(shift_to_json(shift)), 201


@api.get("/shifts")
def list_shifts():
    facility_id = parse_query_facility_id()
    start_date = parse_optional_query_date("startDate")
    end_date = parse_optional_query_date("endDate")
    if start_date is not None and end_date is not None and end_date < start_date:
        raise ApiError("endDate must be on or after startDate")

    with SessionLocal() as session:
        _facility_or_404(session, facility_id)
        query = select(ShiftRecord).where(ShiftRecord.facility_id == facility_id)
        if start_date is not None:
            query = query.where(ShiftRecord.date >= start_date)
        if end_date is not None:
            query = query.where(ShiftRecord.date <= end_date)
        shifts = session.scalars(
            query.order_by(ShiftRecord.date, ShiftRecord.start_time, ShiftRecord.id)
        ).all()
        return jsonify([shift_to_json(item) for item in shifts])


@api.post("/schedule/generate")
def generate_schedule():
    body = json_body()
    facility_id = parse_body_facility_id(body)
    start_date = parse_required_date(body, "startDate")
    end_date = parse_required_date(body, "endDate")
    if end_date < start_date:
        raise ApiError("endDate must be on or after startDate")

    with SessionLocal() as session:
        with session.begin():
            _facility_or_404(session, facility_id)
            staff_records = session.scalars(
                select(StaffRecord)
                .where(StaffRecord.facility_id == facility_id)
                .order_by(StaffRecord.id)
            ).all()
            if not staff_records:
                raise ApiError("Facility has no staff", 422)

            shift_records = session.scalars(
                select(ShiftRecord)
                .where(
                    ShiftRecord.facility_id == facility_id,
                    ShiftRecord.date >= start_date,
                    ShiftRecord.date <= end_date,
                )
                .order_by(ShiftRecord.date, ShiftRecord.start_time, ShiftRecord.id)
            ).all()
            if not shift_records:
                raise ApiError("No shifts found for the requested date range", 422)

            staff_list = [
                Staff(
                    id=staff.id,
                    name=staff.name,
                    certifications=set(staff.certifications or []),
                    max_hours_per_week=float(staff.max_hours_per_week),
                    min_rest_hours=float(staff.min_rest_hours),
                    unavailable_dates={
                        parse_date_value(item, "unavailableDates")
                        for item in (staff.unavailable_dates or [])
                    },
                )
                for staff in staff_records
            ]
            shifts = [
                Shift(
                    id=shift.id,
                    date=shift.date,
                    start_time=shift.start_time,
                    end_time=shift.end_time,
                    required_certification=shift.required_certification,
                    min_staff_required=shift.min_staff_required,
                )
                for shift in shift_records
            ]

            solver = Solver(staff_list, shifts)
            result = solver.solve()

            schedule = Schedule(
                facility_id=facility_id,
                start_date=start_date,
                end_date=end_date,
            )
            session.add(schedule)
            session.flush()
            session.add_all(
                [
                    Assignment(
                        schedule_id=schedule.id,
                        shift_id=assignment.shift_id,
                        staff_id=assignment.staff_id,
                    )
                    for assignment in result.assignments
                ]
            )
            session.add_all(
                [
                    UnfilledShift(
                        schedule_id=schedule.id,
                        shift_id=unfilled.shift_id,
                        needed=unfilled.needed,
                        assigned=unfilled.assigned,
                        reasons=unfilled.reasons,
                    )
                    for unfilled in result.unfilled
                ]
            )
            schedule_id = schedule.id

        return jsonify(_schedule_to_json(session, schedule_id)), 201


@api.get("/schedule/<int:schedule_id>")
def get_schedule(schedule_id: int):
    with SessionLocal() as session:
        return jsonify(_schedule_to_json(session, schedule_id))


@api.get("/schedules")
def list_schedules():
    facility_id = parse_query_facility_id()
    with SessionLocal() as session:
        _facility_or_404(session, facility_id)
        schedules = session.scalars(
            select(Schedule)
            .where(Schedule.facility_id == facility_id)
            .order_by(Schedule.created_at.desc(), Schedule.id.desc())
        ).all()
        return jsonify([schedule_summary_to_json(item) for item in schedules])