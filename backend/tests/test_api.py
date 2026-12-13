"""Integration tests for FastAPI auth registration, pipeline ingestion, sync, exports, and public stats."""

import json
from pathlib import Path
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import app


def test_full_api_flow(tmp_path: Path, monkeypatch):
    db_path = tmp_path / "test_karnetra.db"
    engine = create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False})
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as client:
            # 1. Health & clean empty public stats
            r = client.get("/api/health")
            assert r.status_code == 200
            assert r.json()["status"] == "ok"

            pub0 = client.get("/api/public/stats")
            assert pub0.status_code == 200
            assert pub0.json()["wards_mapped"] == 0
            assert pub0.json()["properties_scanned"] == 0

            # 2. Register real Commissioner & Inspector accounts
            reg_comm = client.post(
                "/api/auth/register",
                json={
                    "username": "comm_test",
                    "password": "securepassword123",
                    "full_name": "Commissioner Test",
                    "role": "commissioner",
                    "ulb_name": "Test Municipal Council",
                    "state": "MP",
                },
            )
            assert reg_comm.status_code == 200
            comm_ulb_id = reg_comm.json()["user"]["ulb_id"]
            headers = {"Authorization": f"Bearer {reg_comm.json()['access_token']}"}

            # Public ULB list exposes shared workspace so team members can join it
            ulbs_res = client.get("/api/public/ulbs")
            assert ulbs_res.status_code == 200
            ulbs = ulbs_res.json()
            assert any(u["id"] == comm_ulb_id for u in ulbs)

            reg_insp = client.post(
                "/api/auth/register",
                json={
                    "username": "insp_test",
                    "password": "securepassword123",
                    "full_name": "Inspector Test",
                    "role": "inspector",
                    "ulb_id": comm_ulb_id,
                    "state": "MP",
                },
            )
            assert reg_insp.status_code == 200
            assert reg_insp.json()["user"]["ulb_id"] == comm_ulb_id
            insp_id = reg_insp.json()["user"]["id"]
            insp_headers = {"Authorization": f"Bearer {reg_insp.json()['access_token']}"}

            # 3. Ingest GeoJSON footprints (auto-creates Ward) + CSV tax register
            geojson_payload = {
                "type": "FeatureCollection",
                "features": [
                    {
                        "type": "Feature",
                        "properties": {"detected_floors": 3, "detected_use": "commercial", "confidence": 0.92},
                        "geometry": {
                            "type": "Polygon",
                            "coordinates": [[[75.7850, 23.1775], [75.7852, 23.1775], [75.7852, 23.1777], [75.7850, 23.1777], [75.7850, 23.1775]]],
                        },
                    },
                    {
                        "type": "Feature",
                        "properties": {"detected_floors": 2, "detected_use": "commercial", "confidence": 0.89},
                        "geometry": {
                            "type": "Polygon",
                            "coordinates": [[[75.7880, 23.1775], [75.7882, 23.1775], [75.7882, 23.1777], [75.7880, 23.1777], [75.7880, 23.1775]]],
                        },
                    },
                ],
            }
            ingest_res = client.post(
                "/api/pipeline/ingest-footprints",
                files={"file": ("footprints.geojson", json.dumps(geojson_payload).encode(), "application/geo+json")},
                data={"ward_name": "Ward 01 Test"},
                headers=headers,
            )
            assert ingest_res.status_code == 200
            assert ingest_res.json()["buildings_added"] == 2

            csv_bytes = (
                "property_id,owner,address,plot_area,builtup_area,floors,use,tax_assessed,tax_paid,lat,lon,zone\n"
                "P-001,Owner One,Main Road,1200,900,1,residential,1800,1800,23.1776,75.7851,A\n"
            ).encode()
            reg_res = client.post(
                "/api/pipeline/import-register",
                files={"file": ("register.csv", csv_bytes, "text/csv")},
                headers=headers,
            )
            assert reg_res.status_code == 200
            assert reg_res.json()["inserted"] == 1

            # 4. Check KPIs, Buildings, Assign Visit & Offline Batch Sync
            kpis = client.get("/api/dashboard/kpis", headers=headers)
            assert kpis.status_code == 200
            assert kpis.json()["total_buildings"] == 2
            assert kpis.json()["missing_buildings"] == 1
            assert kpis.json()["yearly_tax_gap"] > 0

            b_list = client.get("/api/dashboard/buildings", headers=headers).json()
            target = next(b for b in b_list if b["status"] == "not_in_register")

            assign_res = client.post(
                f"/api/visits/assign/{target['finding_id']}",
                json={"inspector_id": insp_id},
                headers=headers,
            )
            assert assign_res.status_code == 200

            sync_res = client.post(
                "/api/visits/sync-batch",
                json={
                    "visits": [
                        {
                            "finding_id": target["finding_id"],
                            "outcome": "confirm",
                            "notes": "Verified on field via PWA",
                            "measured_area": 1850,
                            "measured_floors": 2,
                            "measured_use": "commercial",
                            "gps": {"lat": 23.1776, "lon": 75.7881, "accuracy": 4.0},
                            "photos": [],
                            "client_visit_id": "vst_test_sync_001",
                        }
                    ]
                },
                headers=insp_headers,
            )
            assert sync_res.status_code == 200
            assert sync_res.json()["synced_count"] == 1

            # 5. Exports & Public Stats / Demo Request
            xlsx = client.get("/api/exports/excel", headers=headers)
            assert xlsx.status_code == 200
            assert len(xlsx.content) > 1500

            pdf = client.get("/api/exports/pdf", headers=headers)
            assert pdf.status_code == 200
            assert pdf.content.startswith(b"%PDF")

            pub1 = client.get("/api/public/stats")
            assert pub1.status_code == 200
            assert pub1.json()["wards_mapped"] == 1
            assert pub1.json()["properties_scanned"] == 1
            assert pub1.json()["field_audits_done"] == 1

            demo_req = client.post("/api/public/demo-request", json={"email": "commissioner@city.gov.in"})
            assert demo_req.status_code == 200

            # 6. Shared team visibility & sync endpoints (accessible by both commissioner & inspector)
            team_res = client.get("/api/dashboard/team", headers=insp_headers)
            assert team_res.status_code == 200
            team_usernames = {m["username"] for m in team_res.json()}
            assert {"comm_test", "insp_test"}.issubset(team_usernames)

            sync_state = client.get("/api/sync/state", headers=insp_headers)
            assert sync_state.status_code == 200
            assert sync_state.json()["ulb_id"] == comm_ulb_id
            assert sync_state.json()["version"] >= 1

            sync_activity = client.get("/api/sync/activity", headers=insp_headers)
            assert sync_activity.status_code == 200
            assert len(sync_activity.json()) >= 1

            # 7. App version & release publish endpoints (isolated to tmp_path)
            app_ver = client.get("/api/public/app-version")
            assert app_ver.status_code == 200
            assert "version" in app_ver.json()
            assert "version_code" in app_ver.json()

            monkeypatch.setattr("app.routers.dashboard.ROOT_DIR", tmp_path)
            pub_rel = client.post(
                "/api/dashboard/app-release",
                data={
                    "version": "1.0.99",
                    "version_code": "99",
                    "release_notes": "Test update release",
                    "force_update": "false",
                },
                headers=headers,
            )
            assert pub_rel.status_code == 200
            assert pub_rel.json()["version"] == "1.0.99"
            assert pub_rel.json()["version_code"] == 99

            # Non-commissioner cannot publish app updates
            forbidden_rel = client.post(
                "/api/dashboard/app-release",
                data={"version": "1.0.100", "version_code": "100"},
                headers=insp_headers,
            )
            assert forbidden_rel.status_code == 403

            # 8. Android APK visitor sign-in works even when GOOGLE_CLIENT_ID is set
            monkeypatch.setattr("app.routers.google_auth.GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com")
            android_signin = client.post(
                "/api/google-auth/verify",
                json={
                    "email": "android.user@gmail.com",
                    "full_name": "Android Field Officer",
                    "ulb_or_org": "Prayagraj",
                    "auth_source": "android_app",
                },
            )
            assert android_signin.status_code == 200
            assert android_signin.json()["user"]["email"] == "android.user@gmail.com"
            assert android_signin.json()["user"]["auth_provider"] == "android_app"

            web_without_cred = client.post(
                "/api/google-auth/verify",
                json={
                    "email": "web.user@gmail.com",
                    "full_name": "Web User",
                    "auth_source": "web_local",
                },
            )
            assert web_without_cred.status_code == 400
    finally:
        app.dependency_overrides.clear()
