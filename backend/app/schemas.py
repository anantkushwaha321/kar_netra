"""Pydantic request/response schemas for KarNetra API."""

from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    username: str
    password: str


class RegisterRequest(BaseModel):
    username: str = Field(min_length=3, max_length=60)
    password: str = Field(min_length=6, max_length=128)
    full_name: str = Field(min_length=2, max_length=160)
    role: Literal["commissioner", "tax_superintendent", "inspector"]
    ulb_id: str | None = None
    ulb_name: str = Field(default="", max_length=200)
    state: str = "India"


class UserOut(BaseModel):
    id: str
    username: str
    full_name: str
    role: Literal["commissioner", "tax_superintendent", "inspector"]
    ulb_id: str


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class KPIOut(BaseModel):
    ulb_name: str
    yearly_tax_gap: float
    expected_total_tax: float
    register_total_tax: float
    total_buildings: int
    missing_buildings: int
    under_assessed: int
    matched: int
    matching_rate_pct: float
    confirmed_count: int
    false_positive_count: int
    detection_precision_pct: float | None


class LinkedPropertyOut(BaseModel):
    id: str
    property_id: str
    owner: str
    address: str
    plot_area: float
    builtup_area: float
    floors: int
    use: str
    tax_assessed: float
    tax_paid: float
    method: str
    match_confidence: str
    score: float


class VisitOut(BaseModel):
    id: str
    finding_id: str
    inspector_id: str
    photos: list[str]
    gps: dict | None
    measured_area: float | None
    measured_floors: int | None
    measured_use: str | None
    outcome: str
    notes: str
    visited_at: datetime


class BuildingFindingOut(BaseModel):
    finding_id: str
    building_id: str
    ward_id: str
    ward_name: str
    geometry: dict
    centroid_lat: float
    centroid_lon: float
    detected_area: float
    detected_floors: int
    detected_use: str
    confidence: float
    imagery_date: str
    source: str
    previous_area: float | None = None
    shadow_length_m: float | None = None
    status: Literal["matched", "under_assessed", "not_in_register"]
    estimated_gap: float
    expected_tax: float
    register_tax: float
    gap_reason: str
    review_status: str
    reviewed_by: str | None
    assigned_to: str | None
    linked_properties: list[LinkedPropertyOut] = Field(default_factory=list)
    visits: list[VisitOut] = Field(default_factory=list)


class AssignVisitRequest(BaseModel):
    inspector_id: str


class VisitSubmitRequest(BaseModel):
    finding_id: str
    outcome: Literal["confirm", "false_positive", "need_revisit"]
    notes: str = ""
    measured_area: float | None = None
    measured_floors: int | None = None
    measured_use: Literal["residential", "commercial", "mixed"] | None = None
    gps: dict | None = None
    photos: list[str] = Field(default_factory=list)
    client_visit_id: str | None = None


class BatchSyncRequest(BaseModel):
    visits: list[VisitSubmitRequest]


class TaxConfigUpdate(BaseModel):
    rate_per_sqft_residential: float
    rate_per_sqft_commercial: float
    rate_per_sqft_mixed: float
    conservative_factor: float = Field(ge=0.5, le=1.0)
    zone_factors: dict[str, float]
    age_factors: dict[str, float]


class GoogleVerifyRequest(BaseModel):
    credential: str | None = None
    email: str | None = None
    full_name: str | None = None
    ulb_or_org: str = ""
    auth_source: str = ""


class GoogleUserOut(BaseModel):
    id: str
    email: str
    full_name: str
    avatar_url: str
    ulb_or_org: str
    auth_provider: str
    login_count: int
    first_seen_at: datetime
    last_seen_at: datetime


class GoogleAuthResponse(BaseModel):
    visitor_token: str
    user: GoogleUserOut


class WardCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    geometry: dict


class DemoRequestCreate(BaseModel):
    email: str = Field(min_length=3, max_length=255)


class PublicStatsOut(BaseModel):
    wards_mapped: int
    properties_scanned: int
    leakage_flagged_inr: float
    field_audits_done: int
    matched_count: int
    under_assessed_count: int
    not_in_register_count: int
    expected_total_tax: float
    register_total_tax: float
