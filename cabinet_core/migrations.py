import datetime as dt


SCHEMA_VERSION = 2


def _migration_1(conn):
    conn.execute(
        """CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
        )"""
    )


def _migration_2(conn):
    statements = (
        """CREATE TABLE IF NOT EXISTS operation_errors (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            request_id TEXT NOT NULL,
            method TEXT NOT NULL,
            path TEXT NOT NULL,
            error_type TEXT NOT NULL,
            message TEXT NOT NULL,
            created_at TEXT NOT NULL
        )""",
        "CREATE INDEX IF NOT EXISTS idx_operation_errors_created ON operation_errors(created_at DESC)",
        "CREATE INDEX IF NOT EXISTS idx_toys_updated ON toys(updated_at DESC)",
        "CREATE INDEX IF NOT EXISTS idx_toys_category ON toys(category, purchased_on DESC)",
        "CREATE INDEX IF NOT EXISTS idx_toys_platform ON toys(platform, purchased_on DESC)",
        "CREATE INDEX IF NOT EXISTS idx_gallery_filename ON gallery_images(filename)",
    )
    for statement in statements:
        conn.execute(statement)


MIGRATIONS = (
    (1, "migration registry", _migration_1),
    (2, "maintenance indexes and operation errors", _migration_2),
)


def run_migrations(conn):
    current = int(conn.execute("PRAGMA user_version").fetchone()[0])
    for version, name, migrate in MIGRATIONS:
        if version <= current:
            continue
        conn.execute("SAVEPOINT toy_schema_migration")
        try:
            migrate(conn)
            conn.execute(
                "INSERT OR REPLACE INTO schema_migrations(version, name, applied_at) VALUES (?, ?, ?)",
                (version, name, dt.datetime.now().replace(microsecond=0).isoformat()),
            )
            conn.execute(f"PRAGMA user_version = {version}")
            conn.execute("RELEASE SAVEPOINT toy_schema_migration")
        except Exception:
            conn.execute("ROLLBACK TO SAVEPOINT toy_schema_migration")
            conn.execute("RELEASE SAVEPOINT toy_schema_migration")
            raise
        current = version
    return current
