"""Authentication and ULB user registration endpoints."""

import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..auth import create_access_token, get_current_user, hash_password, log_access, verify_password
from ..database import get_db
from ..models import ULB, User
from ..schemas import LoginRequest, LoginResponse, RegisterRequest, UserOut
from ..services.sync_bus import sync_bus
from ..services.tax_gap import DEFAULT_TAX_CONFIG

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _slugify_ulb(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", name.strip().lower()).strip("_")
    return f"ulb_{slug[:48] or 'default'}"


@router.post("/register", response_model=LoginResponse)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    """Create a real ULB officer/inspector account and link or initialize their ULB."""
    uname = payload.username.strip().lower()
    if db.query(User).filter(User.username == uname).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username already exists")

    if payload.ulb_id:
        ulb = db.get(ULB, payload.ulb_id)
        if not ulb:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selected ULB not found")
        ulb_id = ulb.id
    else:
        if not payload.ulb_name.strip():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="ulb_name or ulb_id is required")
        ulb_id = _slugify_ulb(payload.ulb_name)
        ulb = db.get(ULB, ulb_id)
        if not ulb:
            ulb = ULB(
                id=ulb_id,
                name=payload.ulb_name.strip(),
                state=payload.state.strip() or "India",
                tax_config=DEFAULT_TAX_CONFIG,
            )
            db.add(ulb)
            db.flush()

    user = User(
        id=f"usr_{uuid.uuid4().hex[:10]}",
        username=uname,
        full_name=payload.full_name.strip(),
        role=payload.role,
        ulb_id=ulb.id,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user)
    log_access(db, user.id, "register", "auth", {"role": user.role, "ulb_id": ulb.id})
    sync_bus.publish(ulb.id, "team_updated", user.full_name, f"{user.full_name} joined as {user.role}")
    return LoginResponse(
        access_token=token,
        user=UserOut(
            id=user.id,
            username=user.username,
            full_name=user.full_name,
            role=user.role,
            ulb_id=user.ulb_id,
        ),
    )


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == payload.username.strip().lower()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid username or password")

    token = create_access_token(user)
    log_access(db, user.id, "login", "auth", {"role": user.role})
    return LoginResponse(
        access_token=token,
        user=UserOut(
            id=user.id,
            username=user.username,
            full_name=user.full_name,
            role=user.role,
            ulb_id=user.ulb_id,
        ),
    )


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return UserOut(
        id=user.id,
        username=user.username,
        full_name=user.full_name,
        role=user.role,
        ulb_id=user.ulb_id,
    )
