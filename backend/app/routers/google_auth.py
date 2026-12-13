"""Google Sign-In verification and registered user directory endpoints."""

import csv
from datetime import datetime, timedelta, timezone
import hashlib
import io
import uuid

from fastapi import APIRouter, Depends, Form, HTTPException, Request, status
from fastapi.responses import RedirectResponse, Response
import httpx
import jwt
from sqlalchemy.orm import Session

from ..auth import get_current_user, log_access, require_roles
from ..config import ACCESS_TOKEN_EXPIRE_HOURS, ALGORITHM, GOOGLE_CLIENT_ID, SECRET_KEY
from ..database import get_db
from ..models import GoogleUser, User
from ..schemas import GoogleAuthResponse, GoogleUserOut, GoogleVerifyRequest
from ..services.sync_bus import sync_bus

router = APIRouter(prefix="/api/google-auth", tags=["google-auth"])


def _to_out(g: GoogleUser) -> GoogleUserOut:
    return GoogleUserOut(
        id=g.id,
        email=g.email,
        full_name=g.full_name,
        avatar_url=g.avatar_url,
        ulb_or_org=g.ulb_or_org,
        auth_provider=g.auth_provider,
        login_count=g.login_count,
        first_seen_at=g.first_seen_at,
        last_seen_at=g.last_seen_at,
    )


def _create_visitor_token(g: GoogleUser) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": g.id,
        "email": g.email,
        "name": g.full_name,
        "kind": "google_visitor",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=ACCESS_TOKEN_EXPIRE_HOURS * 7)).timestamp()),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


@router.get("/config")
def get_google_config():
    """Expose public Google OAuth Client ID and whether live GIS verification is configured."""
    return {
        "client_id": GOOGLE_CLIENT_ID,
        "google_enabled": bool(GOOGLE_CLIENT_ID),
    }


@router.post("/verify", response_model=GoogleAuthResponse)
def verify_google_signin(payload: GoogleVerifyRequest, db: Session = Depends(get_db)):
    """
    Verify Google Identity Services credential (when GOOGLE_CLIENT_ID is configured),
    or store local preview Google profile when GOOGLE_CLIENT_ID is unset in dev.
    """
    if GOOGLE_CLIENT_ID and payload.credential:
        try:
            resp = httpx.get(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": payload.credential},
                timeout=8.0,
            )
        except httpx.HTTPError as exc:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Failed to reach Google tokeninfo") from exc

        if resp.status_code != 200:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Google ID token")

        info = resp.json()
        if info.get("aud") != GOOGLE_CLIENT_ID:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google token audience mismatch")
        if str(info.get("email_verified", "")).lower() != "true":
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google email not verified")

        email = str(info.get("email", "")).strip().lower()
        full_name = str(info.get("name") or email.split("@")[0]).strip()
        avatar_url = str(info.get("picture") or "").strip()
        google_sub = str(info.get("sub") or email)
        provider = "google_gis"
    elif GOOGLE_CLIENT_ID and payload.auth_source != "android_app":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Google ID token credential required")
    else:
        email = (payload.email or "").strip().lower()
        full_name = (payload.full_name or "").strip()
        if not email or "@" not in email or not full_name:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Valid email and full_name are required",
            )
        avatar_url = ""
        google_sub = f"local_{hashlib.sha256(email.encode()).hexdigest()[:16]}"
        provider = "android_app" if payload.auth_source == "android_app" else "local_dev_preview"

    now = datetime.now(timezone.utc)
    existing = db.query(GoogleUser).filter(GoogleUser.email == email).first()
    if existing:
        existing.full_name = full_name or existing.full_name
        if avatar_url:
            existing.avatar_url = avatar_url
        if payload.ulb_or_org.strip():
            existing.ulb_or_org = payload.ulb_or_org.strip()
        existing.last_seen_at = now
        existing.login_count += 1
        existing.auth_provider = provider
        record = existing
    else:
        record = GoogleUser(
            id=f"gusr_{uuid.uuid4().hex[:10]}",
            google_sub=google_sub,
            email=email,
            full_name=full_name,
            avatar_url=avatar_url,
            ulb_or_org=payload.ulb_or_org.strip(),
            auth_provider=provider,
            login_count=1,
            first_seen_at=now,
            last_seen_at=now,
        )
        db.add(record)

    db.commit()
    db.refresh(record)
    log_access(db, record.id, "google_signin", "google_user", {"email": record.email, "provider": provider})
    sync_bus.publish(None, "visitor_registered", record.full_name, f"{record.full_name} signed in via Google")
    return GoogleAuthResponse(visitor_token=_create_visitor_token(record), user=_to_out(record))


@router.post("/gsi-callback")
def gsi_redirect_callback(
    request: Request,
    credential: str = Form(...),
    db: Session = Depends(get_db),
):
    """Handle Google Identity Services ux_mode='redirect' POST and return user to frontend."""
    auth_resp = verify_google_signin(GoogleVerifyRequest(credential=credential), db=db)
    import json
    from urllib.parse import quote

    xfwd_host = request.headers.get("x-forwarded-host", "").split(",")[0].strip()
    xfwd_proto = request.headers.get("x-forwarded-proto", "http").split(",")[0].strip()
    allowed_hosts = {"localhost:5173", "127.0.0.1:5173"}
    if xfwd_host in allowed_hosts:
        base = f"{xfwd_proto}://{xfwd_host}"
    else:
        base = "http://127.0.0.1:5173"
    user_json = quote(json.dumps(auth_resp.user.model_dump(mode="json")))
    return RedirectResponse(
        url=f"{base}/?g_token={quote(auth_resp.visitor_token)}&g_user={user_json}",
        status_code=status.HTTP_303_SEE_OTHER,
    )


@router.get("/users", response_model=list[GoogleUserOut])
def list_registered_google_users(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List all users who completed first-time Google Sign-In so all team users see each other."""
    rows = db.query(GoogleUser).order_by(GoogleUser.last_seen_at.desc()).all()
    log_access(db, user.id, "view_google_users", "google_user", {"count": len(rows)})
    return [_to_out(r) for r in rows]


@router.get("/users/export")
def export_registered_google_users_csv(
    user: User = Depends(require_roles("commissioner", "tax_superintendent")),
    db: Session = Depends(get_db),
):
    """Export captured Google user information as CSV."""
    rows = db.query(GoogleUser).order_by(GoogleUser.first_seen_at.desc()).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["ID", "Full Name", "Email", "ULB / Organization", "Auth Provider", "Logins", "First Seen", "Last Seen"])
    for r in rows:
        writer.writerow([
            r.id,
            r.full_name,
            r.email,
            r.ulb_or_org,
            r.auth_provider,
            r.login_count,
            r.first_seen_at.isoformat(),
            r.last_seen_at.isoformat(),
        ])
    log_access(db, user.id, "export_google_users_csv", "google_user", {"count": len(rows)})
    return Response(
        content=buf.getvalue().encode("utf-8"),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="karnetra_registered_users.csv"'},
    )
