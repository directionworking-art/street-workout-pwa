import os
import psycopg
from psycopg.rows import dict_row

_RAW_DSN = os.getenv(
    "WORKOUT_DB_DSN",
    "postgresql://postgres:1Q4w7e8r)@localhost:5432/workout_db",
)
DB_DSN = _RAW_DSN.replace("postgres://", "postgresql://", 1) if _RAW_DSN.startswith("postgres://") else _RAW_DSN

DEFAULT_EXERCISES = [
    ("Pull-ups / Подтягивания", "back", "Classic overhand grip"),
    ("Dips / Отжимания на брусьях", "chest / triceps", "Full range of motion"),
    ("Push-ups / Отжимания от пола", "chest", None),
    ("Muscle-up / Выход силой", "full body", "Bar or rings"),
    ("Australian pull-ups / Австралийские подтягивания", "back", "Low bar"),
    ("Plank / Планка", "core", "Timed hold in seconds"),
]

INITIAL_SPOTS = [
    (
        "Park Krowoderski — Street Workout",
        50.0889,
        19.9218,
        ["pullup_bar", "dip_bars", "monkey_bars", "wall_bars", "abs_bench"],
        "High & low bars, parallel bars, rubber surface",
    ),
    (
        "Park Jordana — Workout Zone",
        50.0628,
        19.9154,
        ["pullup_bar", "dip_bars", "monkey_bars", "outdoor_gym"],
        "Shaded area near Błonia",
    ),
]


def get_conn():
    return psycopg.connect(DB_DSN, row_factory=dict_row)


def init_db():
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id SERIAL PRIMARY KEY,
                    email VARCHAR(255) UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    tier VARCHAR(20) NOT NULL DEFAULT 'free',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS workout_spots (
                    id SERIAL PRIMARY KEY,
                    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                    title VARCHAR(160) NOT NULL,
                    lat DOUBLE PRECISION NOT NULL,
                    lng DOUBLE PRECISION NOT NULL,
                    equipment TEXT[] NOT NULL DEFAULT '{}',
                    notes TEXT,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS workout_plans (
                    id SERIAL PRIMARY KEY,
                    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
                    title VARCHAR(200) NOT NULL,
                    scheduled_date DATE NOT NULL DEFAULT CURRENT_DATE,
                    status VARCHAR(30) NOT NULL DEFAULT 'planned',
                    spot_id INTEGER REFERENCES workout_spots(id) ON DELETE SET NULL,
                    notes TEXT,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS exercises (
                    id SERIAL PRIMARY KEY,
                    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
                    name VARCHAR(200) NOT NULL,
                    category VARCHAR(100),
                    notes TEXT,
                    is_system BOOLEAN NOT NULL DEFAULT FALSE,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS plan_items (
                    id SERIAL PRIMARY KEY,
                    plan_id INTEGER NOT NULL REFERENCES workout_plans(id) ON DELETE CASCADE,
                    exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE RESTRICT,
                    sort_order INTEGER NOT NULL DEFAULT 1,
                    target_sets INTEGER DEFAULT 3,
                    target_reps INTEGER,
                    target_seconds INTEGER,
                    rest_seconds INTEGER NOT NULL DEFAULT 90,
                    notes TEXT
                );
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS workout_logs (
                    id SERIAL PRIMARY KEY,
                    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
                    plan_id INTEGER REFERENCES workout_plans(id) ON DELETE SET NULL,
                    exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE RESTRICT,
                    set_number INTEGER NOT NULL DEFAULT 1,
                    reps INTEGER,
                    weight_kg DOUBLE PRECISION,
                    duration_seconds INTEGER,
                    notes TEXT,
                    performed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )

            # Safe migrations for existing databases
            cur.execute(
                "ALTER TABLE workout_plans ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE CASCADE;"
            )
            cur.execute(
                "ALTER TABLE workout_plans ADD COLUMN IF NOT EXISTS spot_id INTEGER REFERENCES workout_spots(id) ON DELETE SET NULL;"
            )
            cur.execute(
                "ALTER TABLE plan_items ADD COLUMN IF NOT EXISTS rest_seconds INTEGER NOT NULL DEFAULT 90;"
            )
            cur.execute(
                "ALTER TABLE exercises ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE CASCADE;"
            )
            cur.execute(
                "ALTER TABLE exercises ADD COLUMN IF NOT EXISTS is_system BOOLEAN NOT NULL DEFAULT FALSE;"
            )
            cur.execute(
                "ALTER TABLE workout_logs ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE CASCADE;"
            )

            cur.execute("CREATE INDEX IF NOT EXISTS idx_workout_plans_user_id ON workout_plans(user_id);")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_exercises_user_id ON exercises(user_id);")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_workout_logs_user_id ON workout_logs(user_id);")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_workout_spots_user_id ON workout_spots(user_id);")

            cur.execute("SELECT COUNT(*) AS cnt FROM workout_spots;")
            if cur.fetchone()["cnt"] == 0:
                for title, lat, lng, eq, notes in INITIAL_SPOTS:
                    cur.execute(
                        """
                        INSERT INTO workout_spots (user_id, title, lat, lng, equipment, notes)
                        VALUES (NULL, %s, %s, %s, %s, %s);
                        """,
                        (title, lat, lng, eq, notes),
                    )
        conn.commit()


def claim_orphan_records(user_id: int):
    """Привязывает старые записи (без user_id) к первому зарегистрированному аккаунту."""
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*) AS cnt FROM users;")
            total_users = cur.fetchone()["cnt"]
            if total_users == 1:
                cur.execute("UPDATE workout_plans SET user_id = %s WHERE user_id IS NULL;", (user_id,))
                cur.execute("UPDATE exercises SET user_id = %s WHERE user_id IS NULL;", (user_id,))
                cur.execute("UPDATE workout_logs SET user_id = %s WHERE user_id IS NULL;", (user_id,))
        conn.commit()


def seed_default_exercises(user_id: int):
    """Добавляет стартовый системный набор упражнений при регистрации."""
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*) AS cnt FROM exercises WHERE user_id = %s;", (user_id,))
            if cur.fetchone()["cnt"] == 0:
                for name, category, notes in DEFAULT_EXERCISES:
                    cur.execute(
                        """
                        INSERT INTO exercises (user_id, name, category, notes, is_system)
                        VALUES (%s, %s, %s, %s, TRUE);
                        """,
                        (user_id, name, category, notes),
                    )
        conn.commit()