from __future__ import annotations

from datetime import date, datetime, time

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    JSON,
    PrimaryKeyConstraint,
    String,
    Time,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Facility(Base):
    __tablename__ = "facilities"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.current_timestamp()
    )

    __table_args__ = (
        CheckConstraint("length(trim(name)) > 0", name="ck_facilities_name_not_empty"),
    )


class StaffRecord(Base):
    __tablename__ = "staff"

    facility_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("facilities.id", ondelete="CASCADE"), nullable=False
    )
    id: Mapped[str] = mapped_column(String(100), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    certifications: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    max_hours_per_week: Mapped[float] = mapped_column(Float, nullable=False)
    min_rest_hours: Mapped[float] = mapped_column(Float, nullable=False, default=8.0)
    unavailable_dates: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)

    __table_args__ = (
        PrimaryKeyConstraint("facility_id", "id"),
        CheckConstraint("length(trim(id)) > 0", name="ck_staff_id_not_empty"),
        CheckConstraint("length(trim(name)) > 0", name="ck_staff_name_not_empty"),
        CheckConstraint("max_hours_per_week >= 0", name="ck_staff_max_hours_nonnegative"),
        CheckConstraint("min_rest_hours >= 0", name="ck_staff_min_rest_nonnegative"),
        Index("ix_staff_facility_id", "facility_id"),
    )


class Shift(Base):
    __tablename__ = "shifts"

    facility_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("facilities.id", ondelete="CASCADE"), nullable=False
    )
    id: Mapped[str] = mapped_column(String(100), nullable=False)
    date: Mapped[date] = mapped_column(Date, nullable=False)
    start_time: Mapped[time] = mapped_column(Time, nullable=False)
    end_time: Mapped[time] = mapped_column(Time, nullable=False)
    required_certification: Mapped[str] = mapped_column(String(100), nullable=False)
    min_staff_required: Mapped[int] = mapped_column(Integer, nullable=False, default=1)

    __table_args__ = (
        PrimaryKeyConstraint("facility_id", "id"),
        CheckConstraint("length(trim(id)) > 0", name="ck_shifts_id_not_empty"),
        CheckConstraint(
            "length(trim(required_certification)) > 0",
            name="ck_shifts_required_certification_not_empty",
        ),
        CheckConstraint("min_staff_required > 0", name="ck_shifts_min_staff_positive"),
        Index("ix_shifts_facility_date", "facility_id", "date"),
    )


class Schedule(Base):
    __tablename__ = "schedules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    facility_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("facilities.id", ondelete="CASCADE"), nullable=False
    )
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.current_timestamp()
    )

    __table_args__ = (
        CheckConstraint("end_date >= start_date", name="ck_schedules_date_range"),
        Index("ix_schedules_facility_id", "facility_id"),
    )


class Assignment(Base):
    __tablename__ = "assignments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    schedule_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("schedules.id", ondelete="CASCADE"), nullable=False
    )
    shift_id: Mapped[str] = mapped_column(String(100), nullable=False)
    staff_id: Mapped[str] = mapped_column(String(100), nullable=False)

    __table_args__ = (
        UniqueConstraint(
            "schedule_id", "shift_id", "staff_id", name="uq_assignments_schedule_shift_staff"
        ),
        Index("ix_assignments_schedule_id", "schedule_id"),
        Index("ix_assignments_shift_id", "shift_id"),
        Index("ix_assignments_staff_id", "staff_id"),
    )


class UnfilledShift(Base):
    __tablename__ = "unfilled_shifts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    schedule_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("schedules.id", ondelete="CASCADE"), nullable=False
    )
    shift_id: Mapped[str] = mapped_column(String(100), nullable=False)
    needed: Mapped[int] = mapped_column(Integer, nullable=False)
    assigned: Mapped[int] = mapped_column(Integer, nullable=False)
    reasons: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)

    __table_args__ = (
        UniqueConstraint("schedule_id", "shift_id", name="uq_unfilled_schedule_shift"),
        CheckConstraint("needed > 0", name="ck_unfilled_needed_positive"),
        CheckConstraint("assigned >= 0", name="ck_unfilled_assigned_nonnegative"),
        CheckConstraint("assigned <= needed", name="ck_unfilled_assigned_not_over_needed"),
        Index("ix_unfilled_shifts_schedule_id", "schedule_id"),
        Index("ix_unfilled_shifts_shift_id", "shift_id"),
    )


__all__ = [
    "Assignment",
    "Base",
    "Facility",
    "Schedule",
    "Shift",
    "StaffRecord",
    "UnfilledShift",
]