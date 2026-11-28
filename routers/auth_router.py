import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from auth import (
    FREE_MAX_EXERCISES,
    FREE_MAX_PLANS,
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from db import claim_orphan_records, get_conn, seed_default_exercises

router = APIRouter(prefix="/auth", tags=["auth"])


class AuthCredentials(BaseModel):
    email: str
    password: str


class TierPatch(BaseModel):
    tier: str


def normalize_email(raw: str) -> str:
    email = raw.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1] or len(email) < 5:
        raise HTTPException(status_code=400, detail="Invalid email format")
    return email


def validate_password(raw: str):
    if len(raw) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")


def user_response(user: dict) -> dict:
    return {
        "id": user["id"],
        "email": user["email"],
        "tier": user["tier"],
        "limits": {
            "max_plans": None if user["tier"] == "pro" else FREE_MAX_PLANS,
            "max_exercises": None if user["tier"] == "pro" else FREE_MAX_EXERCISES,
        },
    }


@router.post("/register", status_code=201)
def register(body: AuthCredentials):
    email = normalize_email(body.email)
    validate_password(body.password)
    pw_hash = hash_password(body.password)

    with get_conn() as conn:
        with conn.cursor() as cur:
            try:
                cur.execute(
                    """
                    INSERT INTO users (email, password_hash, tier)
                    VALUES (%s, %s, 'free')
                    RETURNING id, email, tier, created_at;
                    """,
                    (email, pw_hash),
                )
                user = cur.fetchone()
            except psycopg.UniqueViolation as exc:
                raise HTTPException(status_code=409, detail="EMAIL_EXISTS") from exc
        conn.commit()

    claim_orphan_records(user["id"])
    seed_default_exercises(user["id"])
    token = create_access_token(user["id"], user["email"])
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": user_response(user),
    }


@router.post("/login")
def login(body: AuthCredentials):
    email = normalize_email(body.email)

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, email, password_hash, tier, created_at FROM users WHERE email = %s;",
                (email,),
            )
            user = cur.fetchone()

    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="INVALID_CREDENTIALS")

    token = create_access_token(user["id"], user["email"])
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": user_response(user),
    }


@router.get("/me")
def me(user: dict = Depends(get_current_user)):
    return user_response(user)


@router.patch("/tier")
def switch_tier(body: TierPatch, user: dict = Depends(get_current_user)):
    new_tier = body.tier.strip().lower()
    if new_tier not in ("free", "pro"):
        raise HTTPException(status_code=400, detail="Tier must be 'free' or 'pro'")

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE users
                SET tier = %s
                WHERE id = %s
                RETURNING id, email, tier, created_at;
                """,
                (new_tier, user["id"]),
            )
            updated = cur.fetchone()
        conn.commit()

    return user_response(updated)