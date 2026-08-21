"""
ShiftLogic - standalone constraint-satisfaction scheduling solver.
No web layer, no external dependencies beyond the standard library.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, time, datetime, timedelta
from typing import Optional


@dataclass
class Staff:
    id: str
    name: str
    certifications: set[str]
    max_hours_per_week: float
    min_rest_hours: float = 8.0
    unavailable_dates: set[date] = field(default_factory=set)


@dataclass
class Shift:
    id: str
    date: date
    start_time: time
    end_time: time
    required_certification: str
    min_staff_required: int = 1

    def datetime_range(self) -> tuple[datetime, datetime]:
        start_dt = datetime.combine(self.date, self.start_time)
        end_dt = datetime.combine(self.date, self.end_time)
        if end_dt <= start_dt:
            end_dt += timedelta(days=1)
        return start_dt, end_dt

    def duration_hours(self) -> float:
        start_dt, end_dt = self.datetime_range()
        return (end_dt - start_dt).total_seconds() / 3600

    def iso_week_key(self) -> tuple[int, int]:
        iso = self.date.isocalendar()
        return (iso[0], iso[1])


@dataclass
class Assignment:
    shift_id: str
    staff_id: str


@dataclass
class UnfilledShift:
    shift_id: str
    needed: int
    assigned: int
    reasons: list[str]


@dataclass
class ScheduleResult:
    assignments: list[Assignment]
    unfilled: list[UnfilledShift]

    def assignments_by_shift(self) -> dict[str, list[str]]:
        out: dict[str, list[str]] = {}
        for a in self.assignments:
            out.setdefault(a.shift_id, []).append(a.staff_id)
        return out

    def assignments_by_staff(self) -> dict[str, list[str]]:
        out: dict[str, list[str]] = {}
        for a in self.assignments:
            out.setdefault(a.staff_id, []).append(a.shift_id)
        return out


class Solver:
    def __init__(self, staff_list: list[Staff], shifts: list[Shift]):
        self.staff: dict[str, Staff] = {s.id: s for s in staff_list}
        self.shifts: dict[str, Shift] = {s.id: s for s in shifts}
        self._assigned_shifts_by_staff: dict[str, list[Shift]] = {
            sid: [] for sid in self.staff
        }

    def _cert_pool(self, shift: Shift) -> list[Staff]:
        return [s for s in self.staff.values() if shift.required_certification in s.certifications]

    def _availability_pool(self, cert_pool: list[Staff], shift: Shift) -> list[Staff]:
        return [s for s in cert_pool if shift.date not in s.unavailable_dates]

    def _check_dynamic(self, staff: Staff, shift: Shift) -> tuple[bool, Optional[str]]:
        assigned = self._assigned_shifts_by_staff[staff.id]
        shift_start, shift_end = shift.datetime_range()
        for other in assigned:
            other_start, other_end = other.datetime_range()
            if shift_start < other_end and other_start < shift_end:
                return False, "would already be booked on an overlapping shift"
            if shift_start >= other_end:
                gap_hours = (shift_start - other_end).total_seconds() / 3600
            else:
                gap_hours = (other_start - shift_end).total_seconds() / 3600
            if gap_hours < staff.min_rest_hours:
                return False, f"would have less than {staff.min_rest_hours}h rest between shifts"
        week_key = shift.iso_week_key()
        week_hours = sum(o.duration_hours() for o in assigned if o.iso_week_key() == week_key)
        if week_hours + shift.duration_hours() > staff.max_hours_per_week + 1e-9:
            return False, "would exceed their weekly hour limit"
        return True, None

    def _hours_assigned_so_far(self, staff_id: str) -> float:
        return sum(s.duration_hours() for s in self._assigned_shifts_by_staff[staff_id])

    def solve(self) -> ScheduleResult:
        static_pool: dict[str, tuple[list[Staff], list[Staff]]] = {}
        for shift in self.shifts.values():
            cert_pool = self._cert_pool(shift)
            avail_pool = self._availability_pool(cert_pool, shift)
            static_pool[shift.id] = (cert_pool, avail_pool)

        ordered_shifts = sorted(
            self.shifts.values(),
            key=lambda sh: (len(static_pool[sh.id][1]), sh.date, sh.start_time, sh.id),
        )

        assignments: list[Assignment] = []
        unfilled: list[UnfilledShift] = []

        for shift in ordered_shifts:
            cert_pool, avail_pool = static_pool[shift.id]
            needed = shift.min_staff_required
            usable: list[Staff] = []
            reason_counts: dict[str, int] = {}
            for staff in avail_pool:
                ok, reason = self._check_dynamic(staff, shift)
                if ok:
                    usable.append(staff)
                else:
                    reason_counts[reason] = reason_counts.get(reason, 0) + 1
            usable.sort(key=lambda s: (self._hours_assigned_so_far(s.id), s.id))
            selected = usable[:needed]
            for staff in selected:
                self._assigned_shifts_by_staff[staff.id].append(shift)
                assignments.append(Assignment(shift_id=shift.id, staff_id=staff.id))
            filled = len(selected)
            if filled < needed:
                reasons: list[str] = []
                if not cert_pool:
                    reasons.append(f"No staff hold the required certification ({shift.required_certification})")
                elif not avail_pool:
                    reasons.append("All certified staff are marked unavailable on this date")
                elif reason_counts:
                    for reason, count in sorted(reason_counts.items(), key=lambda kv: -kv[1]):
                        plural = "staff member" if count == 1 else "staff"
                        reasons.append(f"{count} certified {plural} {reason}")
                else:
                    reasons.append("Not enough certified, available staff to fill this shift")
                unfilled.append(UnfilledShift(shift_id=shift.id, needed=needed, assigned=filled, reasons=reasons))

        return ScheduleResult(assignments=assignments, unfilled=unfilled)
