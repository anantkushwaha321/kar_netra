"""SQLAlchemy ORM models corresponding to Section 7 core tables."""

from datetime import datetime, timezone
from sqlalchemy import (
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class ULB(Base):
    __tablename__ = "ulb"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    state: Mapped[str] = mapped_column(String(120), nullable=False)
    tax_config: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    wards: Mapped[list["Ward"]] = relationship(back_populates="ulb", cascade="all, delete-orphan")


class Ward(Base):
    __tablename__ = "ward"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    ulb_id: Mapped[str] = mapped_column(ForeignKey("ulb.id", ondelete="CASCADE"), nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    geometry: Mapped[dict] = mapped_column(JSON, nullable=False)  # GeoJSON Polygon/MultiPolygon

    ulb: Mapped["ULB"] = relationship(back_populates="wards")
    buildings: Mapped[list["Building"]] = relationship(back_populates="ward", cascade="all, delete-orphan")


class Property(Base):
    __tablename__ = "property"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    ulb_id: Mapped[str] = mapped_column(ForeignKey("ulb.id", ondelete="CASCADE"), nullable=False)
    ward_id: Mapped[str | None] = mapped_column(ForeignKey("ward.id", ondelete="SET NULL"), nullable=True)
    property_id: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    owner: Mapped[str] = mapped_column(String(200), nullable=False)
    address: Mapped[str] = mapped_column(Text, nullable=False)
    normalized_address: Mapped[str] = mapped_column(Text, nullable=False, default="")
    plot_area: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    builtup_area: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    floors: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    use: Mapped[str] = mapped_column(String(40), nullable=False, default="residential")
    tax_assessed: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    tax_paid: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lon: Mapped[float | None] = mapped_column(Float, nullable=True)
    zone: Mapped[str] = mapped_column(String(32), nullable=False, default="B")
    age_band: Mapped[str] = mapped_column(String(32), nullable=False, default="10_20_yrs")


class Building(Base):
    __tablename__ = "building"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    ward_id: Mapped[str] = mapped_column(ForeignKey("ward.id", ondelete="CASCADE"), nullable=False)
    geometry: Mapped[dict] = mapped_column(JSON, nullable=False)  # GeoJSON Polygon
    centroid_lat: Mapped[float] = mapped_column(Float, nullable=False)
    centroid_lon: Mapped[float] = mapped_column(Float, nullable=False)
    detected_area: Mapped[float] = mapped_column(Float, nullable=False)
    detected_floors: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    detected_use: Mapped[str] = mapped_column(String(40), nullable=False, default="residential")
    confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.85)
    imagery_date: Mapped[str] = mapped_column(String(32), nullable=False)
    source: Mapped[str] = mapped_column(String(64), nullable=False, default="drone_sam")
    previous_area: Mapped[float | None] = mapped_column(Float, nullable=True)
    shadow_length_m: Mapped[float | None] = mapped_column(Float, nullable=True)

    ward: Mapped["Ward"] = relationship(back_populates="buildings")
    finding: Mapped["Finding | None"] = relationship(back_populates="building", uselist=False, cascade="all, delete-orphan")


class Match(Base):
    __tablename__ = "match"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    property_id: Mapped[str] = mapped_column(ForeignKey("property.id", ondelete="CASCADE"), nullable=False)
    building_id: Mapped[str] = mapped_column(ForeignKey("building.id", ondelete="CASCADE"), nullable=False)
    method: Mapped[str] = mapped_column(String(64), nullable=False)
    match_confidence: Mapped[str] = mapped_column(String(16), nullable=False)  # high, medium, low
    score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)


class Finding(Base):
    __tablename__ = "finding"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    building_id: Mapped[str] = mapped_column(ForeignKey("building.id", ondelete="CASCADE"), nullable=False, unique=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False)  # matched, under_assessed, not_in_register
    estimated_gap: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    expected_tax: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    register_tax: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    gap_reason: Mapped[str] = mapped_column(Text, nullable=False, default="")
    reviewed_by: Mapped[str | None] = mapped_column(String(64), nullable=True)
    review_status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    assigned_to: Mapped[str | None] = mapped_column(String(64), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    building: Mapped["Building"] = relationship(back_populates="finding")
    visits: Mapped[list["Visit"]] = relationship(back_populates="finding", cascade="all, delete-orphan")


class Visit(Base):
    __tablename__ = "visit"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    finding_id: Mapped[str] = mapped_column(ForeignKey("finding.id", ondelete="CASCADE"), nullable=False)
    inspector_id: Mapped[str] = mapped_column(String(64), nullable=False)
    photos: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    gps: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    measured_area: Mapped[float | None] = mapped_column(Float, nullable=True)
    measured_floors: Mapped[int | None] = mapped_column(Integer, nullable=True)
    measured_use: Mapped[str | None] = mapped_column(String(40), nullable=True)
    outcome: Mapped[str] = mapped_column(String(32), nullable=False)  # confirm, false_positive, need_revisit
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    visited_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    finding: Mapped["Finding"] = relationship(back_populates="visits")


class User(Base):
    __tablename__ = "user"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    username: Mapped[str] = mapped_column(String(80), nullable=False, unique=True)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    role: Mapped[str] = mapped_column(String(40), nullable=False)  # commissioner, tax_superintendent, inspector
    ulb_id: Mapped[str] = mapped_column(ForeignKey("ulb.id", ondelete="CASCADE"), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)


class AccessLog(Base):
    __tablename__ = "access_log"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), nullable=False)
    action: Mapped[str] = mapped_column(String(80), nullable=False)
    resource: Mapped[str] = mapped_column(String(120), nullable=False)
    details: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class GoogleUser(Base):
    __tablename__ = "google_user"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    google_sub: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    avatar_url: Mapped[str] = mapped_column(Text, nullable=False, default="")
    ulb_or_org: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    auth_provider: Mapped[str] = mapped_column(String(40), nullable=False, default="google_gis")
    login_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    first_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class DemoRequest(Base):
    __tablename__ = "demo_request"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    email: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
