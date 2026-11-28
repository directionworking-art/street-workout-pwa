from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from auth import get_current_user
from db import get_conn

router = APIRouter(prefix="/spots", tags=["spots"])

ALLOWED_EQUIPMENT = {
    "pullup_bar",
    "dip_bars",
    "monkey_bars",
    "wall_bars",
    "abs_bench",
    "outdoor_gym",
}


class SpotCreate(BaseModel):
    title: str
    lat: float
    lng: float
    equipment: List[str] = []
    notes: Optional[str] = None


@router.get("")
def list_spots(user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    s.id,
                    s.user_id,
                    (s.user_id = %s) AS is_mine,
                    s.title,
                    s.lat,
                    s.lng,
                    s.equipment,
                    s.notes,
                    s.created_at
                FROM workout_spots s
                ORDER BY s.id DESC;
                """,
                (user["id"],),
            )
            return cur.fetchall()


@router.post("", status_code=201)
def create_spot(item: SpotCreate, user: dict = Depends(get_current_user)):
    title = item.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="Title is required")
    if not (-90.0 <= item.lat <= 90.0 and -180.0 <= item.lng <= 180.0):
        raise HTTPException(status_code=400, detail="Invalid coordinates")

    clean_eq = [e for e in dict.fromkeys(item.equipment) if e in ALLOWED_EQUIPMENT]

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO workout_spots (user_id, title, lat, lng, equipment, notes)
                VALUES (%s, %s, %s, %s, %s, %s)
                RETURNING id, user_id, TRUE AS is_mine, title, lat, lng, equipment, notes, created_at;
                """,
                (user["id"], title, item.lat, item.lng, clean_eq, item.notes),
            )
            row = cur.fetchone()
        conn.commit()
    return row


@router.delete("/{spot_id}")
def delete_spot(spot_id: int, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                DELETE FROM workout_spots
                WHERE id = %s AND user_id = %s
                RETURNING id;
                """,
                (spot_id, user["id"]),
            )
            deleted = cur.fetchone()
            if not deleted:
                raise HTTPException(status_code=404, detail="Spot not found or not yours")
        conn.commit()
    return {"deleted_id": deleted["id"]}