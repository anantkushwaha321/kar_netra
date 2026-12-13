export type Role = 'commissioner' | 'tax_superintendent' | 'inspector';
export type BuildingStatus = 'matched' | 'under_assessed' | 'not_in_register';
export type Language = 'en' | 'hi';
export type ThemeMode = 'system' | 'light' | 'dark';

export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

export interface GeoJsonFeature<G = GeoJsonPolygon, P = Record<string, unknown>> {
  type: 'Feature';
  id?: string | number;
  geometry: G;
  properties: P;
}

export interface GeoJsonFeatureCollection<G = GeoJsonPolygon, P = Record<string, unknown>> {
  type: 'FeatureCollection';
  features: GeoJsonFeature<G, P>[];
}

export interface User {
  id: string;
  username: string;
  full_name: string;
  role: Role;
  ulb_id: string;
}

export interface KPI {
  ulb_name: string;
  yearly_tax_gap: number;
  expected_total_tax: number;
  register_total_tax: number;
  total_buildings: number;
  missing_buildings: number;
  under_assessed: number;
  matched: number;
  matching_rate_pct: number;
  confirmed_count: number;
  false_positive_count: number;
  detection_precision_pct: number | null;
}

export interface Ward {
  id: string;
  name: string;
  geometry: GeoJsonPolygon;
}

export interface LinkedProperty {
  id: string;
  property_id: string;
  owner: string;
  address: string;
  plot_area: number;
  builtup_area: number;
  floors: number;
  use: string;
  tax_assessed: number;
  tax_paid: number;
  method: string;
  match_confidence: string;
  score: number;
}

export interface VisitRecord {
  id: string;
  finding_id: string;
  inspector_id: string;
  photos: string[];
  gps: { lat: number; lon: number; accuracy?: number } | null;
  measured_area: number | null;
  measured_floors: number | null;
  measured_use: string | null;
  outcome: 'confirm' | 'false_positive' | 'need_revisit';
  notes: string;
  visited_at: string;
}

export interface BuildingFinding {
  finding_id: string;
  building_id: string;
  ward_id: string;
  ward_name: string;
  geometry: GeoJsonPolygon;
  centroid_lat: number;
  centroid_lon: number;
  detected_area: number;
  detected_floors: number;
  detected_use: 'residential' | 'commercial' | 'mixed';
  confidence: number;
  imagery_date: string;
  source: string;
  previous_area: number | null;
  shadow_length_m: number | null;
  status: BuildingStatus;
  estimated_gap: number;
  expected_tax: number;
  register_tax: number;
  gap_reason: string;
  review_status: string;
  reviewed_by: string | null;
  assigned_to: string | null;
  linked_properties: LinkedProperty[];
  visits: VisitRecord[];
}

export interface OfflineQueuedVisit {
  client_visit_id: string;
  finding_id: string;
  building_id: string;
  outcome: 'confirm' | 'false_positive' | 'need_revisit';
  notes: string;
  measured_area: number | null;
  measured_floors: number | null;
  measured_use: 'residential' | 'commercial' | 'mixed' | null;
  gps: { lat: number; lon: number; accuracy?: number } | null;
  photos: string[];
  queued_at: string;
}

export interface GoogleVisitorUser {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string;
  ulb_or_org: string;
  auth_provider: string;
  login_count: number;
  first_seen_at: string;
  last_seen_at: string;
}

export interface PublicStats {
  wards_mapped: number;
  properties_scanned: number;
  leakage_flagged_inr: number;
  field_audits_done: number;
  matched_count: number;
  under_assessed_count: number;
  not_in_register_count: number;
  expected_total_tax: number;
  register_total_tax: number;
}

export interface PublicUlbSummary {
  id: string;
  name: string;
  state: string;
  ward_count: number;
  building_count: number;
  member_count: number;
}

export interface TeamActivityItem {
  id: string;
  user_id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  resource: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface AppReleaseInfo {
  version: string;
  version_code: number;
  release_notes: string;
  apk_url: string;
  force_update: boolean;
  updated_at: string;
  apk_available: boolean;
  apk_size_bytes: number;
}
