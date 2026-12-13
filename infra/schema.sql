-- KarNetra: PostgreSQL + PostGIS Core Schema (Section 7 of Guide)
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS ulb (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    state TEXT NOT NULL,
    tax_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ward (
    id TEXT PRIMARY KEY,
    ulb_id TEXT NOT NULL REFERENCES ulb(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    geometry GEOMETRY(MultiPolygon, 4326) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ward_geom ON ward USING GIST (geometry);

CREATE TABLE IF NOT EXISTS property (
    id TEXT PRIMARY KEY,
    ulb_id TEXT NOT NULL REFERENCES ulb(id) ON DELETE CASCADE,
    ward_id TEXT REFERENCES ward(id) ON DELETE SET NULL,
    property_id TEXT NOT NULL,
    owner TEXT NOT NULL,
    address TEXT NOT NULL,
    normalized_address TEXT NOT NULL DEFAULT '',
    plot_area DOUBLE PRECISION NOT NULL DEFAULT 0,
    builtup_area DOUBLE PRECISION NOT NULL DEFAULT 0,
    floors INTEGER NOT NULL DEFAULT 1,
    use TEXT NOT NULL DEFAULT 'residential',
    tax_assessed DOUBLE PRECISION NOT NULL DEFAULT 0,
    tax_paid DOUBLE PRECISION NOT NULL DEFAULT 0,
    location GEOMETRY(Point, 4326),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (ulb_id, property_id)
);
CREATE INDEX IF NOT EXISTS idx_property_loc ON property USING GIST (location);

CREATE TABLE IF NOT EXISTS building (
    id TEXT PRIMARY KEY,
    ward_id TEXT NOT NULL REFERENCES ward(id) ON DELETE CASCADE,
    geometry GEOMETRY(Polygon, 4326) NOT NULL,
    detected_area DOUBLE PRECISION NOT NULL,
    detected_floors INTEGER NOT NULL DEFAULT 1,
    detected_use TEXT NOT NULL DEFAULT 'residential',
    confidence DOUBLE PRECISION NOT NULL DEFAULT 0.85,
    imagery_date DATE NOT NULL,
    source TEXT NOT NULL DEFAULT 'drone_sam',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_building_geom ON building USING GIST (geometry);

CREATE TABLE IF NOT EXISTS match (
    id TEXT PRIMARY KEY,
    property_id TEXT NOT NULL REFERENCES property(id) ON DELETE CASCADE,
    building_id TEXT NOT NULL REFERENCES building(id) ON DELETE CASCADE,
    method TEXT NOT NULL,
    match_confidence TEXT NOT NULL CHECK (match_confidence IN ('high', 'medium', 'low')),
    score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finding (
    id TEXT PRIMARY KEY,
    building_id TEXT NOT NULL REFERENCES building(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('matched', 'under_assessed', 'not_in_register')),
    estimated_gap DOUBLE PRECISION NOT NULL DEFAULT 0,
    expected_tax DOUBLE PRECISION NOT NULL DEFAULT 0,
    register_tax DOUBLE PRECISION NOT NULL DEFAULT 0,
    gap_reason TEXT NOT NULL DEFAULT '',
    reviewed_by TEXT,
    review_status TEXT NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending', 'assigned', 'confirmed', 'false_positive', 'need_revisit')),
    assigned_to TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS visit (
    id TEXT PRIMARY KEY,
    finding_id TEXT NOT NULL REFERENCES finding(id) ON DELETE CASCADE,
    inspector_id TEXT NOT NULL,
    photos JSONB NOT NULL DEFAULT '[]'::jsonb,
    gps JSONB,
    measured_area DOUBLE PRECISION,
    measured_floors INTEGER,
    measured_use TEXT,
    outcome TEXT NOT NULL CHECK (outcome IN ('confirm', 'false_positive', 'need_revisit')),
    notes TEXT NOT NULL DEFAULT '',
    visited_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "user" (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('commissioner', 'tax_superintendent', 'inspector')),
    ulb_id TEXT NOT NULL REFERENCES ulb(id) ON DELETE CASCADE,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Section 11: Access logs for sensitive government / DPDP Act 2023 compliance
CREATE TABLE IF NOT EXISTS access_log (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    action TEXT NOT NULL,
    resource TEXT NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Google Sign-In first-time visitor registry
CREATE TABLE IF NOT EXISTS google_user (
    id TEXT PRIMARY KEY,
    google_sub TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    avatar_url TEXT NOT NULL DEFAULT '',
    ulb_or_org TEXT NOT NULL DEFAULT '',
    auth_provider TEXT NOT NULL DEFAULT 'google_gis',
    login_count INTEGER NOT NULL DEFAULT 1,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Public municipal pilot / demo inquiries
CREATE TABLE IF NOT EXISTS demo_request (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
