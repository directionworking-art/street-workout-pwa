import csv
import io
from datetime import date
from typing import List, Optional

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from auth import FREE_MAX_EXERCISES, FREE_MAX_PLANS, get_current_user, require_pro
from db import get_conn

router = APIRouter(tags=["workout"])

EXERCISE_TRANSLATIONS = {
    "pull-ups": {"en": "Pull-ups", "pl": "Podciąganie", "uk": "Підтягування", "ru": "Подтягивания"},
    "dips": {"en": "Dips", "pl": "Pompki na poręczach", "uk": "Віджимання на брусах", "ru": "Отжимания на брусьях"},
    "push-ups": {"en": "Push-ups", "pl": "Pompki klasyczne", "uk": "Віджимання від підлоги", "ru": "Отжимания от пола"},
    "muscle-up": {"en": "Muscle-up", "pl": "Wejście siłowe (Muscle-up)", "uk": "Вихід силою", "ru": "Выход силой"},
    "australian pull-ups": {"en": "Australian pull-ups", "pl": "Podciąganie australijskie", "uk": "Австралійські підтягування", "ru": "Австралийские подтягивания"},
    "plank": {"en": "Plank", "pl": "Deska (Plank)", "uk": "Планка", "ru": "Планка"},
    "incline push-ups": {"en": "Incline Push-ups", "pl": "Pompki na podwyższeniu", "uk": "Віджимання від перекладини", "ru": "Отжимания от перекладины"},
    "wide push-ups": {"en": "Wide Push-ups", "pl": "Pompki szerokie", "uk": "Широкі віджимання", "ru": "Широкие отжимания"},
    "archer push-ups": {"en": "Archer Push-ups", "pl": "Pompki łucznika", "uk": "Віджимання лучника", "ru": "Отжимания лучника"},
    "scapular pull-ups": {"en": "Scapular Pull-ups", "pl": "Podciąganie łopatkowe", "uk": "Лопаткові підтягування", "ru": "Лопаточные подтягивания"},
    "wide-grip pull-ups": {"en": "Wide-Grip Pull-ups", "pl": "Podciąganie szerokim chwytem", "uk": "Підтягування широким хватом", "ru": "Подтягивания широким хватом"},
    "explosive pull-ups": {"en": "Explosive Pull-ups", "pl": "Podciąganie eksplozywne", "uk": "Вибухові підтягування", "ru": "Взрывные подтягивания"},
    "deep dips": {"en": "Deep Dips", "pl": "Głębokie pompki na poręczach", "uk": "Глибокі віджимання на брусах", "ru": "Глубокие отжимания на брусьях"},
    "parallel bar dips": {"en": "Parallel Bar Dips", "pl": "Pompki na poręczach (triceps)", "uk": "Віджимання на брусах (трицепс)", "ru": "Отжимания на брусьях (трицепс)"},
    "pike push-ups": {"en": "Pike Push-ups", "pl": "Pompki w skłonie (Pike)", "uk": "Віджимання будиночком", "ru": "Отжимания домиком"},
    "plank shoulder taps": {"en": "Plank Shoulder Taps", "pl": "Dotykanie barków w desce", "uk": "Торкання плечей у планці", "ru": "Касания плеч в планке"},
    "wall handstand hold": {"en": "Wall Handstand Hold", "pl": "Stanie na rękach przy podporze", "uk": "Стійка на руках біля опори", "ru": "Стойка на руках у опоры"},
    "decline pike push-ups": {"en": "Decline Pike Push-ups", "pl": "Pompki Pike z nogami wyżej", "uk": "Віджимання будиночком (ноги вище)", "ru": "Отжимания домиком (ноги выше)"},
    "supinated australian pull-ups": {"en": "Supinated Australian Pull-ups", "pl": "Podciąganie australijskie podchwytem", "uk": "Зворотні австралійські підтягування", "ru": "Обратные австралийские подтягивания"},
    "chin-ups": {"en": "Chin-ups", "pl": "Podciąganie podchwytem", "uk": "Підтягування зворотним хватом", "ru": "Подтягивания обратным хватом"},
    "close-grip chin-ups": {"en": "Close-Grip Chin-ups", "pl": "Podciąganie wąskim podchwytem", "uk": "Підтягування вузьким зворотним хватом", "ru": "Подтягивания узким обратным хватом"},
    "bench dips": {"en": "Bench Dips", "pl": "Pompki tyłem na ławce", "uk": "Зворотні віджимання від лави", "ru": "Обратные отжимания от скамьи"},
    "diamond push-ups": {"en": "Diamond Push-ups", "pl": "Pompki diamentowe", "uk": "Алмазні віджимання", "ru": "Алмазные отжимания"},
    "hanging knee raises": {"en": "Hanging Knee Raises", "pl": "Unoszenie kolan w zwisie", "uk": "Підйом колін у висі", "ru": "Подъём коленей в висе"},
    "hanging leg raises": {"en": "Hanging Leg Raises", "pl": "Unoszenie prostych nóg w zwisie", "uk": "Підйом прямих ніг у висі", "ru": "Подъём прямых ног в висе"},
    "bench crunches": {"en": "Bench Crunches", "pl": "Spięcia brzucha na ławce", "uk": "Скручування на лаві", "ru": "Скручивания на скамье"},
    "superman hold": {"en": "Superman Hold", "pl": "Supermen (izometria)", "uk": "Човник (утримання)", "ru": "Лодочка (удержание)"},
    "glute bridge": {"en": "Glute Bridge", "pl": "Unoszenie bioder (Glute Bridge)", "uk": "Сідничний місток", "ru": "Ягодичный мостик"},
    "reverse hyperextensions": {"en": "Reverse Hyperextensions", "pl": "Odwrotne wyprosty tułowia", "uk": "Зворотні гіперекстензії", "ru": "Обратные гиперэкстензии"},
    "bodyweight squats": {"en": "Bodyweight Squats", "pl": "Przysiady klasyczne", "uk": "Присідання", "ru": "Приседания"},
    "lunges": {"en": "Lunges", "pl": "Wykroki w miejscu", "uk": "Випади на місці", "ru": "Выпады на месте"},
    "jump squats": {"en": "Jump Squats", "pl": "Przysiady z wyskokiem", "uk": "Вистрибування з присіду", "ru": "Выпрыгивания из приседа"},
    "bulgarian split squats": {"en": "Bulgarian Split Squats", "pl": "Przysiady bułgarskie", "uk": "Болгарські випади", "ru": "Болгарские выпады"},
}


def localize_exercise_name(raw_name: str, locale: str) -> str:
    if not raw_name:
        return ""
    base = raw_name.split("/")[0].strip().lower()
    entry = EXERCISE_TRANSLATIONS.get(base)
    if entry:
        return entry.get(locale) or entry["en"]
    return raw_name


MUSCLE_LABELS = {
    "chest": {"en": "Chest", "pl": "Klatka", "uk": "Груди", "ru": "Грудь"},
    "back": {"en": "Back", "pl": "Plecy", "uk": "Спина", "ru": "Спина"},
    "shoulders": {"en": "Shoulders", "pl": "Barki", "uk": "Плечі", "ru": "Плечи"},
    "biceps": {"en": "Biceps", "pl": "Biceps", "uk": "Біцепс", "ru": "Бицепс"},
    "triceps": {"en": "Triceps", "pl": "Triceps", "uk": "Трицепс", "ru": "Трицепс"},
    "core": {"en": "Abs & Core", "pl": "Brzuch", "uk": "Прес", "ru": "Пресс"},
    "lower_back": {"en": "Lower Back", "pl": "Lędźwie", "uk": "Поперек", "ru": "Поясница"},
    "legs": {"en": "Legs", "pl": "Nogi", "uk": "Ноги", "ru": "Ноги"},
}

MUSCLE_EXERCISE_BANK = {
    "chest": [
        {"name": "Incline Push-ups", "eq": None, "levels": ["beginner"], "sets": 3, "reps": 12, "sec": None, "rest": 60},
        {"name": "Push-ups", "eq": None, "levels": ["beginner", "intermediate", "advanced"], "sets": 3, "reps": 15, "sec": None, "rest": 60},
        {"name": "Dips", "eq": "dip_bars", "levels": ["intermediate", "advanced"], "sets": 4, "reps": 10, "sec": None, "rest": 90},
        {"name": "Wide Push-ups", "eq": None, "levels": ["beginner", "intermediate"], "sets": 3, "reps": 12, "sec": None, "rest": 60},
        {"name": "Archer Push-ups", "eq": None, "levels": ["advanced"], "sets": 3, "reps": 8, "sec": None, "rest": 90},
    ],
    "back": [
        {"name": "Australian pull-ups", "eq": "pullup_bar", "levels": ["beginner", "intermediate"], "sets": 3, "reps": 10, "sec": None, "rest": 60},
        {"name": "Scapular Pull-ups", "eq": "pullup_bar", "levels": ["beginner"], "sets": 3, "reps": 8, "sec": None, "rest": 60},
        {"name": "Pull-ups", "eq": "pullup_bar", "levels": ["intermediate", "advanced"], "sets": 4, "reps": 7, "sec": None, "rest": 90},
        {"name": "Wide-Grip Pull-ups", "eq": "pullup_bar", "levels": ["advanced"], "sets": 4, "reps": 6, "sec": None, "rest": 120},
    ],
    "shoulders": [
        {"name": "Pike Push-ups", "eq": None, "levels": ["beginner", "intermediate", "advanced"], "sets": 3, "reps": 10, "sec": None, "rest": 75},
        {"name": "Plank Shoulder Taps", "eq": None, "levels": ["beginner", "intermediate"], "sets": 3, "reps": 16, "sec": None, "rest": 60},
        {"name": "Wall Handstand Hold", "eq": "wall_bars", "levels": ["intermediate", "advanced"], "sets": 3, "reps": None, "sec": 25, "rest": 90},
        {"name": "Decline Pike Push-ups", "eq": "abs_bench", "levels": ["advanced"], "sets": 3, "reps": 8, "sec": None, "rest": 90},
    ],
    "biceps": [
        {"name": "Supinated Australian Pull-ups", "eq": "pullup_bar", "levels": ["beginner", "intermediate"], "sets": 3, "reps": 10, "sec": None, "rest": 60},
        {"name": "Chin-ups", "eq": "pullup_bar", "levels": ["intermediate", "advanced"], "sets": 4, "reps": 7, "sec": None, "rest": 90},
        {"name": "Close-Grip Chin-ups", "eq": "pullup_bar", "levels": ["advanced"], "sets": 3, "reps": 6, "sec": None, "rest": 90},
    ],
    "triceps": [
        {"name": "Bench Dips", "eq": "abs_bench", "levels": ["beginner"], "sets": 3, "reps": 12, "sec": None, "rest": 60},
        {"name": "Diamond Push-ups", "eq": None, "levels": ["beginner", "intermediate", "advanced"], "sets": 3, "reps": 10, "sec": None, "rest": 75},
        {"name": "Parallel Bar Dips", "eq": "dip_bars", "levels": ["intermediate", "advanced"], "sets": 4, "reps": 10, "sec": None, "rest": 90},
    ],
    "core": [
        {"name": "Plank", "eq": None, "levels": ["beginner", "intermediate", "advanced"], "sets": 3, "reps": None, "sec": 40, "rest": 60},
        {"name": "Hanging Knee Raises", "eq": "pullup_bar", "levels": ["beginner", "intermediate"], "sets": 3, "reps": 12, "sec": None, "rest": 60},
        {"name": "Hanging Leg Raises", "eq": "pullup_bar", "levels": ["intermediate", "advanced"], "sets": 3, "reps": 10, "sec": None, "rest": 75},
        {"name": "Bench Crunches", "eq": "abs_bench", "levels": ["beginner", "intermediate"], "sets": 3, "reps": 15, "sec": None, "rest": 60},
    ],
    "lower_back": [
        {"name": "Superman Hold", "eq": None, "levels": ["beginner", "intermediate", "advanced"], "sets": 3, "reps": None, "sec": 30, "rest": 60},
        {"name": "Glute Bridge", "eq": None, "levels": ["beginner", "intermediate"], "sets": 3, "reps": 15, "sec": None, "rest": 60},
        {"name": "Reverse Hyperextensions", "eq": "abs_bench", "levels": ["intermediate", "advanced"], "sets": 3, "reps": 12, "sec": None, "rest": 75},
    ],
    "legs": [
        {"name": "Bodyweight Squats", "eq": None, "levels": ["beginner", "intermediate"], "sets": 4, "reps": 18, "sec": None, "rest": 60},
        {"name": "Lunges", "eq": None, "levels": ["beginner", "intermediate", "advanced"], "sets": 3, "reps": 12, "sec": None, "rest": 60},
        {"name": "Jump Squats", "eq": None, "levels": ["intermediate", "advanced"], "sets": 3, "reps": 12, "sec": None, "rest": 75},
        {"name": "Bulgarian Split Squats", "eq": "abs_bench", "levels": ["advanced"], "sets": 3, "reps": 10, "sec": None, "rest": 90},
    ],
}

WORKOUT_TEMPLATES = [
    {
        "code": "beginner_base",
        "pro_only": False,
        "title": {
            "en": "Beginner Base (Bar & Floor)",
            "pl": "Baza dla początkujących",
            "uk": "База новачка (Турнік і підлога)",
            "ru": "База новичка (Турник и пол)",
        },
        "level": {"en": "Beginner", "pl": "Początkujący", "uk": "Початківець", "ru": "Новичок"},
        "items": [
            {"name": "Australian pull-ups", "category": "back", "sets": 3, "reps": 10, "sec": None, "rest": 60},
            {"name": "Push-ups", "category": "chest", "sets": 3, "reps": 12, "sec": None, "rest": 60},
            {"name": "Plank", "category": "core", "sets": 3, "reps": None, "sec": 30, "rest": 45},
        ],
    },
    {
        "code": "classic_street",
        "pro_only": False,
        "title": {
            "en": "Classic Street Workout",
            "pl": "Klasyczny Street Workout",
            "uk": "Класичний Street Workout",
            "ru": "Классический Street Workout",
        },
        "level": {"en": "Basic", "pl": "Podstawowy", "uk": "Базовий", "ru": "Базовый"},
        "items": [
            {"name": "Pull-ups", "category": "back", "sets": 3, "reps": 6, "sec": None, "rest": 90},
            {"name": "Dips", "category": "chest / triceps", "sets": 3, "reps": 8, "sec": None, "rest": 90},
            {"name": "Hanging Leg Raises", "category": "core", "sets": 3, "reps": 10, "sec": None, "rest": 60},
        ],
    },
    {
        "code": "muscleup_prep",
        "pro_only": True,
        "title": {
            "en": "Muscle-Up Progression",
            "pl": "Progresja do Muscle-Up",
            "uk": "Вихід силою (Підводящі)",
            "ru": "Выход силой (Подводящие)",
        },
        "level": {"en": "Intermediate", "pl": "Średni", "uk": "Середній", "ru": "Средний"},
        "items": [
            {"name": "Explosive Pull-ups", "category": "back", "sets": 4, "reps": 5, "sec": None, "rest": 120},
            {"name": "Deep Dips", "category": "chest / triceps", "sets": 4, "reps": 8, "sec": None, "rest": 90},
            {"name": "Muscle-up", "category": "full body", "sets": 3, "reps": 3, "sec": None, "rest": 120},
        ],
    },
    {
        "code": "endurance_circuit",
        "pro_only": True,
        "title": {
            "en": "Full-Body Endurance",
            "pl": "Wytrzymałość całego ciała",
            "uk": "Витривалість на все тіло",
            "ru": "Выносливость на всё тело",
        },
        "level": {"en": "Advanced", "pl": "Zaawansowany", "uk": "Просунутий", "ru": "Продвинутый"},
        "items": [
            {"name": "Pull-ups", "category": "back", "sets": 4, "reps": 8, "sec": None, "rest": 75},
            {"name": "Dips", "category": "chest / triceps", "sets": 4, "reps": 12, "sec": None, "rest": 75},
            {"name": "Push-ups", "category": "chest", "sets": 4, "reps": 15, "sec": None, "rest": 60},
            {"name": "Plank", "category": "core", "sets": 3, "reps": None, "sec": 45, "rest": 45},
        ],
    },
]

WEEKDAY_SHORT = {
    "en": ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    "pl": ["Pon", "Wt", "Śr", "Czw", "Pt", "Sob", "Nd"],
    "uk": ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"],
    "ru": ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
}

LOG_SORT_MAP = {
    "newest": "id DESC",
    "oldest": "id ASC",
    "set_asc": "set_number ASC, id ASC",
    "weight_desc": "weight_kg DESC NULLS LAST, id DESC",
    "reps_desc": "reps DESC NULLS LAST, id DESC",
}

CSV_HEADERS = {
    "en": [
        "ID", "Logged At", "Workout", "Workout Date", "Exercise", "Category",
        "Set #", "Reps", "Weight (kg)", "Duration (sec)", "Tonnage (kg)", "Notes",
    ],
    "pl": [
        "ID", "Data i czas wpisu", "Trening", "Data treningu", "Ćwiczenie", "Kategoria",
        "Seria nr", "Powtórzenia", "Ciężar (kg)", "Czas (sek)", "Tonaż (kg)", "Notatka",
    ],
    "uk": [
        "ID", "Дата і час запису", "Тренування", "Дата тренування", "Вправа", "Категорія",
        "Підхід №", "Повторення", "Вага (кг)", "Час (сек)", "Тоннаж (кг)", "Нотатка",
    ],
    "ru": [
        "ID", "Дата и время записи", "Тренировка", "Дата тренировки", "Упражнение", "Категория",
        "Подход №", "Повторения", "Вес (кг)", "Время (сек)", "Тоннаж (кг)", "Заметка",
    ],
}

CSV_NO_PLAN = {
    "en": "No workout",
    "pl": "Bez treningu",
    "uk": "Без тренування",
    "ru": "Без тренировки",
}


class TemplateStartBody(BaseModel):
    lang: str = "en"
    spot_id: Optional[int] = None


class MuscleGenerateBody(BaseModel):
    muscles: List[str]
    level: str = "beginner"
    lang: str = "en"
    spot_id: Optional[int] = None


class PlanCreate(BaseModel):
    title: str
    scheduled_date: Optional[date] = None
    status: str = "planned"
    spot_id: Optional[int] = None
    notes: Optional[str] = None


class PlanUpdate(BaseModel):
    title: Optional[str] = None
    scheduled_date: Optional[date] = None
    status: Optional[str] = None
    spot_id: Optional[int] = None
    clear_spot: bool = False
    notes: Optional[str] = None


class ExerciseCreate(BaseModel):
    name: str
    category: Optional[str] = None
    notes: Optional[str] = None


class ExerciseUpdate(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    notes: Optional[str] = None


class PlanItemCreate(BaseModel):
    plan_id: int
    exercise_id: int
    sort_order: int = 1
    target_sets: Optional[int] = 3
    target_reps: Optional[int] = None
    target_seconds: Optional[int] = None
    rest_seconds: int = 90
    notes: Optional[str] = None


class LogCreate(BaseModel):
    plan_id: Optional[int] = None
    exercise_id: int
    set_number: int = 1
    reps: Optional[int] = None
    weight_kg: Optional[float] = None
    duration_seconds: Optional[int] = None
    notes: Optional[str] = None


class LogUpdate(BaseModel):
    plan_id: Optional[int] = None
    clear_plan: bool = False
    exercise_id: Optional[int] = None
    set_number: Optional[int] = None
    reps: Optional[int] = None
    weight_kg: Optional[float] = None
    duration_seconds: Optional[int] = None
    notes: Optional[str] = None


def _get_or_create_system_exercise(cur, user_id: int, name: str, category: str) -> int:
    cur.execute(
        """
        SELECT id FROM exercises
        WHERE user_id = %s AND (LOWER(name) = LOWER(%s) OR LOWER(SPLIT_PART(name, '/', 1)) LIKE LOWER(%s))
        LIMIT 1;
        """,
        (user_id, name, name.strip() + "%"),
    )
    row = cur.fetchone()
    if row:
        return row["id"]
    cur.execute(
        """
        INSERT INTO exercises (user_id, name, category, is_system)
        VALUES (%s, %s, %s, TRUE)
        RETURNING id;
        """,
        (user_id, name, category),
    )
    return cur.fetchone()["id"]


@router.get("/templates")
def list_templates(lang: str = "en", user: dict = Depends(get_current_user)):
    locale = lang if lang in WEEKDAY_SHORT else "en"
    result = []
    for tpl in WORKOUT_TEMPLATES:
        result.append({
            "code": tpl["code"],
            "pro_only": tpl["pro_only"],
            "locked": tpl["pro_only"] and user["tier"] != "pro",
            "title": tpl["title"][locale],
            "level": tpl["level"][locale],
            "items": tpl["items"],
        })
    return result


@router.post("/templates/{code}/start", status_code=201)
def start_template_workout(
    code: str,
    body: TemplateStartBody,
    user: dict = Depends(get_current_user),
):
    tpl = next((x for x in WORKOUT_TEMPLATES if x["code"] == code), None)
    if not tpl:
        raise HTTPException(status_code=404, detail="Template not found")
    if tpl["pro_only"] and user["tier"] != "pro":
        raise HTTPException(status_code=403, detail="PRO_REQUIRED")

    locale = body.lang if body.lang in WEEKDAY_SHORT else "en"
    today = date.today()
    wd = WEEKDAY_SHORT[locale][today.weekday()]
    plan_title = f"{today.strftime('%d.%m')} ({wd}) — {tpl['title'][locale]}"

    with get_conn() as conn:
        with conn.cursor() as cur:
            if user["tier"] != "pro":
                cur.execute(
                    "SELECT COUNT(*) AS cnt FROM workout_plans WHERE user_id = %s;",
                    (user["id"],),
                )
                if cur.fetchone()["cnt"] >= FREE_MAX_PLANS:
                    raise HTTPException(status_code=403, detail="LIMIT_PLANS_REACHED")

            cur.execute(
                """
                INSERT INTO workout_plans (user_id, title, scheduled_date, status, spot_id, notes)
                VALUES (%s, %s, %s, 'in_progress', %s, NULL)
                RETURNING id, title, scheduled_date, status, spot_id, notes, created_at;
                """,
                (user["id"], plan_title, today, body.spot_id),
            )
            new_plan = cur.fetchone()

            for idx, item in enumerate(tpl["items"], start=1):
                ex_id = _get_or_create_system_exercise(cur, user["id"], item["name"], item["category"])
                cur.execute(
                    """
                    INSERT INTO plan_items
                        (plan_id, exercise_id, sort_order, target_sets, target_reps, target_seconds, rest_seconds, notes)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, NULL);
                    """,
                    (
                        new_plan["id"],
                        ex_id,
                        idx,
                        item["sets"],
                        item["reps"],
                        item["sec"],
                        item.get("rest", 90),
                    ),
                )
        conn.commit()
    return new_plan


@router.post("/workouts/generate", status_code=201)
def generate_workout_by_muscles(
    body: MuscleGenerateBody,
    user: dict = Depends(get_current_user),
):
    clean_muscles = [m for m in dict.fromkeys(body.muscles) if m in MUSCLE_EXERCISE_BANK]
    if not clean_muscles:
        raise HTTPException(status_code=400, detail="Select at least one muscle group")

    if user["tier"] != "pro" and len(clean_muscles) > 2:
        raise HTTPException(status_code=403, detail="PRO_MUSCLE_LIMIT")

    level = body.level if body.level in ("beginner", "intermediate", "advanced") else "beginner"
    if user["tier"] != "pro" and level != "beginner":
        raise HTTPException(status_code=403, detail="PRO_REQUIRED")

    locale = body.lang if body.lang in WEEKDAY_SHORT else "en"
    today = date.today()
    wd = WEEKDAY_SHORT[locale][today.weekday()]
    muscle_names = [MUSCLE_LABELS[m][locale] for m in clean_muscles]
    plan_title = f"{today.strftime('%d.%m')} ({wd}) — {', '.join(muscle_names)}"

    with get_conn() as conn:
        with conn.cursor() as cur:
            if user["tier"] != "pro":
                cur.execute(
                    "SELECT COUNT(*) AS cnt FROM workout_plans WHERE user_id = %s;",
                    (user["id"],),
                )
                if cur.fetchone()["cnt"] >= FREE_MAX_PLANS:
                    raise HTTPException(status_code=403, detail="LIMIT_PLANS_REACHED")

            spot_equipment = None
            if body.spot_id is not None and user["tier"] == "pro":
                cur.execute(
                    "SELECT equipment FROM workout_spots WHERE id = %s;",
                    (body.spot_id,),
                )
                spot_row = cur.fetchone()
                if spot_row and spot_row["equipment"]:
                    spot_equipment = set(spot_row["equipment"])

            per_muscle_limit = 2 if len(clean_muscles) <= 2 else 1
            chosen_items = []
            seen_names = set()

            for m in clean_muscles:
                candidates = MUSCLE_EXERCISE_BANK[m]
                level_filtered = [c for c in candidates if level in c["levels"]]
                if not level_filtered:
                    level_filtered = candidates

                if spot_equipment is not None:
                    eq_filtered = [
                        c for c in level_filtered
                        if c["eq"] is None or c["eq"] in spot_equipment
                    ]
                    if eq_filtered:
                        level_filtered = eq_filtered

                picked = 0
                for cand in level_filtered:
                    if cand["name"] in seen_names:
                        continue
                    seen_names.add(cand["name"])
                    chosen_items.append((m, cand))
                    picked += 1
                    if picked >= per_muscle_limit:
                        break

            cur.execute(
                """
                INSERT INTO workout_plans (user_id, title, scheduled_date, status, spot_id, notes)
                VALUES (%s, %s, %s, 'in_progress', %s, NULL)
                RETURNING id, title, scheduled_date, status, spot_id, notes, created_at;
                """,
                (user["id"], plan_title, today, body.spot_id),
            )
            new_plan = cur.fetchone()

            for idx, (muscle_key, cand) in enumerate(chosen_items, start=1):
                ex_id = _get_or_create_system_exercise(cur, user["id"], cand["name"], muscle_key)
                cur.execute(
                    """
                    INSERT INTO plan_items
                        (plan_id, exercise_id, sort_order, target_sets, target_reps, target_seconds, rest_seconds, notes)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, NULL);
                    """,
                    (
                        new_plan["id"],
                        ex_id,
                        idx,
                        cand["sets"],
                        cand["reps"],
                        cand["sec"],
                        cand.get("rest", 90),
                    ),
                )
        conn.commit()
    return new_plan


@router.get("/plans")
def list_plans(user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    p.id,
                    p.title,
                    p.scheduled_date,
                    p.status,
                    p.spot_id,
                    s.title AS spot_title,
                    s.lat AS spot_lat,
                    s.lng AS spot_lng,
                    p.notes,
                    p.created_at
                FROM workout_plans p
                LEFT JOIN workout_spots s ON p.spot_id = s.id
                WHERE p.user_id = %s
                ORDER BY p.scheduled_date DESC, p.id DESC;
                """,
                (user["id"],),
            )
            return cur.fetchall()


@router.post("/plans", status_code=201)
def create_plan(item: PlanCreate, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            if user["tier"] != "pro":
                cur.execute(
                    "SELECT COUNT(*) AS cnt FROM workout_plans WHERE user_id = %s;",
                    (user["id"],),
                )
                if cur.fetchone()["cnt"] >= FREE_MAX_PLANS:
                    raise HTTPException(status_code=403, detail="LIMIT_PLANS_REACHED")

            cur.execute(
                """
                INSERT INTO workout_plans (user_id, title, scheduled_date, status, spot_id, notes)
                VALUES (%s, %s, COALESCE(%s, CURRENT_DATE), %s, %s, %s)
                RETURNING id, title, scheduled_date, status, spot_id, notes, created_at;
                """,
                (user["id"], item.title, item.scheduled_date, item.status, item.spot_id, item.notes),
            )
            row = cur.fetchone()
        conn.commit()
    return row


@router.post("/plans/{plan_id}/clone", status_code=201)
def clone_plan(plan_id: int, user: dict = Depends(require_pro)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, title, spot_id, notes
                FROM workout_plans
                WHERE id = %s AND user_id = %s;
                """,
                (plan_id, user["id"]),
            )
            source = cur.fetchone()
            if not source:
                raise HTTPException(status_code=404, detail="Source workout not found")

            cur.execute(
                """
                INSERT INTO workout_plans (user_id, title, scheduled_date, status, spot_id, notes)
                VALUES (%s, %s, CURRENT_DATE, 'in_progress', %s, %s)
                RETURNING id, title, scheduled_date, status, spot_id, notes, created_at;
                """,
                (user["id"], source["title"], source["spot_id"], source["notes"]),
            )
            new_plan = cur.fetchone()

            cur.execute(
                """
                INSERT INTO plan_items
                    (plan_id, exercise_id, sort_order, target_sets, target_reps, target_seconds, rest_seconds, notes)
                SELECT %s, exercise_id, sort_order, target_sets, target_reps, target_seconds, rest_seconds, notes
                FROM plan_items
                WHERE plan_id = %s
                ORDER BY sort_order ASC, id ASC;
                """,
                (new_plan["id"], plan_id),
            )
        conn.commit()
    return new_plan


@router.patch("/plans/{plan_id}")
def update_plan(plan_id: int, patch: PlanUpdate, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, title, scheduled_date, status, spot_id, notes, created_at
                FROM workout_plans
                WHERE id = %s AND user_id = %s;
                """,
                (plan_id, user["id"]),
            )
            current = cur.fetchone()
            if not current:
                raise HTTPException(status_code=404, detail="Workout not found")

            new_title = patch.title.strip() if patch.title and patch.title.strip() else current["title"]
            new_date = patch.scheduled_date if patch.scheduled_date is not None else current["scheduled_date"]
            new_status = patch.status.strip() if patch.status and patch.status.strip() else current["status"]
            new_spot_id = None if patch.clear_spot else (
                patch.spot_id if patch.spot_id is not None else current["spot_id"]
            )
            new_notes = patch.notes

            cur.execute(
                """
                UPDATE workout_plans
                SET title = %s,
                    scheduled_date = %s,
                    status = %s,
                    spot_id = %s,
                    notes = %s
                WHERE id = %s AND user_id = %s
                RETURNING id, title, scheduled_date, status, spot_id, notes, created_at;
                """,
                (new_title, new_date, new_status, new_spot_id, new_notes, plan_id, user["id"]),
            )
            updated = cur.fetchone()
        conn.commit()
    return updated


@router.delete("/plans/{plan_id}")
def delete_plan(plan_id: int, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            try:
                cur.execute(
                    "DELETE FROM workout_plans WHERE id = %s AND user_id = %s RETURNING id;",
                    (plan_id, user["id"]),
                )
                deleted = cur.fetchone()
            except psycopg.ForeignKeyViolation as exc:
                raise HTTPException(
                    status_code=409,
                    detail="Cannot delete workout: linked records exist",
                ) from exc
            if not deleted:
                raise HTTPException(status_code=404, detail="Workout not found")
        conn.commit()
    return {"deleted_id": deleted["id"]}


@router.get("/exercises")
def list_exercises(user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, name, category, notes, is_system, created_at
                FROM exercises
                WHERE user_id = %s
                ORDER BY id ASC;
                """,
                (user["id"],),
            )
            return cur.fetchall()


@router.post("/exercises", status_code=201)
def create_exercise(item: ExerciseCreate, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            if user["tier"] != "pro":
                cur.execute(
                    "SELECT COUNT(*) AS cnt FROM exercises WHERE user_id = %s AND is_system = FALSE;",
                    (user["id"],),
                )
                if cur.fetchone()["cnt"] >= FREE_MAX_EXERCISES:
                    raise HTTPException(status_code=403, detail="LIMIT_EXERCISES_REACHED")

            cur.execute(
                """
                INSERT INTO exercises (user_id, name, category, notes, is_system)
                VALUES (%s, %s, %s, %s, FALSE)
                RETURNING id, name, category, notes, is_system, created_at;
                """,
                (user["id"], item.name, item.category, item.notes),
            )
            row = cur.fetchone()
        conn.commit()
    return row


@router.patch("/exercises/{exercise_id}")
def update_exercise(exercise_id: int, patch: ExerciseUpdate, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, name, category, notes, is_system, created_at
                FROM exercises
                WHERE id = %s AND user_id = %s;
                """,
                (exercise_id, user["id"]),
            )
            current = cur.fetchone()
            if not current:
                raise HTTPException(status_code=404, detail="Exercise not found")

            new_name = patch.name.strip() if patch.name and patch.name.strip() else current["name"]
            new_category = patch.category
            new_notes = patch.notes

            cur.execute(
                """
                UPDATE exercises
                SET name = %s,
                    category = %s,
                    notes = %s
                WHERE id = %s AND user_id = %s
                RETURNING id, name, category, notes, is_system, created_at;
                """,
                (new_name, new_category, new_notes, exercise_id, user["id"]),
            )
            updated = cur.fetchone()
        conn.commit()
    return updated


@router.delete("/exercises/{exercise_id}")
def delete_exercise(exercise_id: int, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            try:
                cur.execute(
                    "DELETE FROM exercises WHERE id = %s AND user_id = %s RETURNING id;",
                    (exercise_id, user["id"]),
                )
                deleted = cur.fetchone()
            except psycopg.ForeignKeyViolation as exc:
                raise HTTPException(
                    status_code=409,
                    detail="Cannot delete exercise: it is used in sets or workout plans",
                ) from exc
            if not deleted:
                raise HTTPException(status_code=404, detail="Exercise not found")
        conn.commit()
    return {"deleted_id": deleted["id"]}


@router.get("/plan-items")
def list_plan_items(plan_id: Optional[int] = None, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            if plan_id is not None:
                cur.execute(
                    """
                    SELECT pi.id, pi.plan_id, pi.exercise_id, pi.sort_order,
                           pi.target_sets, pi.target_reps, pi.target_seconds, pi.rest_seconds, pi.notes
                    FROM plan_items pi
                    JOIN workout_plans p ON pi.plan_id = p.id
                    WHERE pi.plan_id = %s AND p.user_id = %s
                    ORDER BY pi.sort_order ASC, pi.id ASC;
                    """,
                    (plan_id, user["id"]),
                )
            else:
                cur.execute(
                    """
                    SELECT pi.id, pi.plan_id, pi.exercise_id, pi.sort_order,
                           pi.target_sets, pi.target_reps, pi.target_seconds, pi.rest_seconds, pi.notes
                    FROM plan_items pi
                    JOIN workout_plans p ON pi.plan_id = p.id
                    WHERE p.user_id = %s
                    ORDER BY pi.plan_id DESC, pi.sort_order ASC, pi.id ASC;
                    """,
                    (user["id"],),
                )
            return cur.fetchall()


@router.post("/plan-items", status_code=201)
def create_plan_item(item: PlanItemCreate, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id FROM workout_plans WHERE id = %s AND user_id = %s;",
                (item.plan_id, user["id"]),
            )
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Workout not found")

            cur.execute(
                "SELECT id FROM exercises WHERE id = %s AND user_id = %s;",
                (item.exercise_id, user["id"]),
            )
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Exercise not found")

            cur.execute(
                """
                INSERT INTO plan_items
                    (plan_id, exercise_id, sort_order, target_sets, target_reps, target_seconds, rest_seconds, notes)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING id, plan_id, exercise_id, sort_order, target_sets, target_reps, target_seconds, rest_seconds, notes;
                """,
                (
                    item.plan_id,
                    item.exercise_id,
                    item.sort_order,
                    item.target_sets or 3,
                    item.target_reps,
                    item.target_seconds,
                    max(0, item.rest_seconds),
                    item.notes,
                ),
            )
            row = cur.fetchone()
        conn.commit()
    return row


@router.delete("/plan-items/{item_id}")
def delete_plan_item(item_id: int, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                DELETE FROM plan_items pi
                USING workout_plans p
                WHERE pi.plan_id = p.id AND pi.id = %s AND p.user_id = %s
                RETURNING pi.id;
                """,
                (item_id, user["id"]),
            )
            deleted = cur.fetchone()
            if not deleted:
                raise HTTPException(status_code=404, detail="Plan item not found")
        conn.commit()
    return {"deleted_id": deleted["id"]}


@router.post("/logs", status_code=201)
def create_log(entry: LogCreate, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            if entry.plan_id is not None:
                cur.execute(
                    "SELECT id FROM workout_plans WHERE id = %s AND user_id = %s;",
                    (entry.plan_id, user["id"]),
                )
                if not cur.fetchone():
                    raise HTTPException(status_code=404, detail="Workout not found")

            cur.execute(
                "SELECT id FROM exercises WHERE id = %s AND user_id = %s;",
                (entry.exercise_id, user["id"]),
            )
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Exercise not found")

            cur.execute(
                """
                INSERT INTO workout_logs
                    (user_id, plan_id, exercise_id, set_number, reps, weight_kg, duration_seconds, notes)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING id, plan_id, exercise_id, set_number, reps, weight_kg, duration_seconds, notes, performed_at;
                """,
                (
                    user["id"],
                    entry.plan_id,
                    entry.exercise_id,
                    entry.set_number,
                    entry.reps,
                    entry.weight_kg,
                    entry.duration_seconds,
                    entry.notes,
                ),
            )
            row = cur.fetchone()
        conn.commit()
    return row


@router.get("/logs")
def list_logs(
    plan_id: Optional[int] = None,
    sort: str = "newest",
    user: dict = Depends(get_current_user),
):
    order_by = LOG_SORT_MAP.get(sort, LOG_SORT_MAP["newest"])
    with get_conn() as conn:
        with conn.cursor() as cur:
            if plan_id is not None:
                cur.execute(
                    f"""
                    SELECT id, plan_id, exercise_id, set_number, reps, weight_kg, duration_seconds, notes, performed_at
                    FROM workout_logs
                    WHERE user_id = %s AND plan_id = %s
                    ORDER BY {order_by};
                    """,
                    (user["id"], plan_id),
                )
            else:
                cur.execute(
                    f"""
                    SELECT id, plan_id, exercise_id, set_number, reps, weight_kg, duration_seconds, notes, performed_at
                    FROM workout_logs
                    WHERE user_id = %s
                    ORDER BY {order_by};
                    """,
                    (user["id"],),
                )
            return cur.fetchall()


@router.patch("/logs/{log_id}")
def update_log(log_id: int, patch: LogUpdate, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, plan_id, exercise_id, set_number, reps, weight_kg, duration_seconds, notes, performed_at
                FROM workout_logs
                WHERE id = %s AND user_id = %s;
                """,
                (log_id, user["id"]),
            )
            current = cur.fetchone()
            if not current:
                raise HTTPException(status_code=404, detail="Set not found")

            new_plan_id = None if patch.clear_plan else (
                patch.plan_id if patch.plan_id is not None else current["plan_id"]
            )
            if new_plan_id is not None:
                cur.execute(
                    "SELECT id FROM workout_plans WHERE id = %s AND user_id = %s;",
                    (new_plan_id, user["id"]),
                )
                if not cur.fetchone():
                    raise HTTPException(status_code=404, detail="Workout not found")

            new_exercise_id = patch.exercise_id if patch.exercise_id is not None else current["exercise_id"]
            new_set_number = patch.set_number if patch.set_number is not None else current["set_number"]
            new_reps = patch.reps
            new_weight_kg = patch.weight_kg
            new_duration_seconds = patch.duration_seconds
            new_notes = patch.notes

            cur.execute(
                """
                UPDATE workout_logs
                SET plan_id = %s,
                    exercise_id = %s,
                    set_number = %s,
                    reps = %s,
                    weight_kg = %s,
                    duration_seconds = %s,
                    notes = %s
                WHERE id = %s AND user_id = %s
                RETURNING id, plan_id, exercise_id, set_number, reps, weight_kg, duration_seconds, notes, performed_at;
                """,
                (
                    new_plan_id,
                    new_exercise_id,
                    new_set_number,
                    new_reps,
                    new_weight_kg,
                    new_duration_seconds,
                    new_notes,
                    log_id,
                    user["id"],
                ),
            )
            updated = cur.fetchone()
        conn.commit()
    return updated


@router.delete("/logs/{log_id}")
def delete_log(log_id: int, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM workout_logs WHERE id = %s AND user_id = %s RETURNING id;",
                (log_id, user["id"]),
            )
            deleted = cur.fetchone()
            if not deleted:
                raise HTTPException(status_code=404, detail="Set not found")
        conn.commit()
    return {"deleted_id": deleted["id"]}


@router.get("/export/csv")
def export_csv(
    plan_id: Optional[int] = None,
    lang: str = "en",
    user: dict = Depends(require_pro),
):
    locale = lang if lang in CSV_HEADERS else "en"
    with get_conn() as conn:
        with conn.cursor() as cur:
            query = """
                SELECT
                    l.id,
                    l.performed_at,
                    p.title AS plan_title,
                    p.scheduled_date AS plan_date,
                    e.name AS exercise_name,
                    e.category AS exercise_category,
                    l.set_number,
                    l.reps,
                    l.weight_kg,
                    l.duration_seconds,
                    l.notes
                FROM workout_logs l
                LEFT JOIN workout_plans p ON l.plan_id = p.id
                JOIN exercises e ON l.exercise_id = e.id
                WHERE l.user_id = %s
            """
            params = [user["id"]]
            if plan_id is not None:
                query += " AND l.plan_id = %s"
                params.append(plan_id)
            query += " ORDER BY l.id ASC;"

            cur.execute(query, tuple(params))
            rows = cur.fetchall()

    output = io.StringIO()
    writer = csv.writer(output, delimiter=";")
    writer.writerow(CSV_HEADERS[locale])

    for r in rows:
        performed = r["performed_at"].strftime("%Y-%m-%d %H:%M:%S") if r["performed_at"] else ""
        tonnage = ""
        if r["reps"] is not None and r["weight_kg"] is not None:
            tonnage = round(float(r["reps"]) * float(r["weight_kg"]), 2)

        writer.writerow([
            r["id"],
            performed,
            r["plan_title"] or CSV_NO_PLAN[locale],
            r["plan_date"] or "",
            localize_exercise_name(r["exercise_name"], locale),
            r["exercise_category"] or "",
            r["set_number"],
            r["reps"] if r["reps"] is not None else "",
            r["weight_kg"] if r["weight_kg"] is not None else "",
            r["duration_seconds"] if r["duration_seconds"] is not None else "",
            tonnage,
            r["notes"] or "",
        ])

    csv_bytes = output.getvalue().encode("utf-8-sig")
    filename = f"workouts_plan_{plan_id}_{locale}.csv" if plan_id is not None else f"workouts_all_{date.today()}_{locale}.csv"

    return StreamingResponse(
        io.BytesIO(csv_bytes),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )