import os
from datetime import datetime, timedelta, timezone
from typing import Optional

import jwt
from fastapi import Depends, HTTPException, Query
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from passlib.context import CryptContext

from db import get_conn

JWT_SECRET = os.getenv("WORKOUT_JWT_SECRET", "change-me-super-secret-workout-key-2026")
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_DAYS = 30

FREE_MAX_PLANS = 3
FREE_MAX_EXERCISES = 10

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(plain: str) -> str:
    return pwd_context.hash(plain)


def verify_password(plain: str, hashed: str) -> bool:
    return pwd_context.verify(plain, hashed)


def create_access_token(user_id: int, email: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(days=JWT_EXPIRE_DAYS)
    payload = {
        "sub": str(user_id),
        "email": email,
        "exp": expire,
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def decode_token(token: str) -> int:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        return int(payload["sub"])
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired token") from exc


def fetch_user_by_id(user_id: int) -> dict:
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, email, tier, created_at FROM users WHERE id = %s;",
                (user_id,),
            )
            user = cur.fetchone()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


def get_current_user(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    token: Optional[str] = Query(default=None),
) -> dict:
    raw_token = creds.credentials if creds else token
    if not raw_token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    user_id = decode_token(raw_token)
    return fetch_user_by_id(user_id)


def require_pro(user: dict = Depends(get_current_user)) -> dict:
    if user.get("tier") != "pro":
        raise HTTPException(
            status_code=403,
            detail="PRO_REQUIRED",
        )
    return user