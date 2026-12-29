import importlib.util
from typing import List, Dict, Any, Tuple
from urllib.parse import urlparse
from sqlalchemy import create_engine, inspect, text
from .vector_store import add_schema_info, remove_source_schema

DIALECT_MAP: Dict[str, Tuple[str, str]] = {
    "mysql": ("mysql", "MySQL"),
    "mariadb": ("mysql", "MySQL"),
    "postgresql": ("postgres", "PostgreSQL"),
    "postgres": ("postgres", "PostgreSQL"),
    "sqlite": ("sqlite", "SQLite"),
    "mssql": ("tsql", "SQL Server"),
    "snowflake": ("snowflake", "Snowflake"),
    "bigquery": ("bigquery", "BigQuery"),
}

DRIVER_HINTS: Dict[str, Tuple[str, str]] = {
    "pymysql": ("MySQL", "pip install pymysql"),
    "psycopg2": ("PostgreSQL", "pip install psycopg2-binary"),
    "pyodbc": ("SQL Server", "pip install pyodbc (or pymssql)"),
    "pymssql": ("SQL Server", "pip install pymssql"),
    "snowflake": ("Snowflake", "pip install snowflake-sqlalchemy"),
    "sqlalchemy_bigquery": ("BigQuery", "pip install sqlalchemy-bigquery"),
}


def _has_module(module_name: str) -> bool:
    try:
        return importlib.util.find_spec(module_name) is not None
    except (ImportError, ModuleNotFoundError, ValueError):
        return False


def get_available_drivers() -> Dict[str, Dict[str, Any]]:
    """Reports which database drivers are installed on the running backend."""
    has_pyodbc = _has_module("pyodbc")
    has_pymssql = _has_module("pymssql")
    return {
        "PostgreSQL": {"installed": _has_module("psycopg2"), "install_cmd": "pip install psycopg2-binary"},
        "MySQL": {"installed": _has_module("pymysql"), "install_cmd": "pip install pymysql"},
        "SQLite": {"installed": True, "install_cmd": "Built-in"},
        "SQL Server": {
            "installed": has_pyodbc or has_pymssql,
            "install_cmd": "pip install pymssql (or pyodbc + OS ODBC driver)",
        },
        "Snowflake": {"installed": _has_module("snowflake.sqlalchemy"), "install_cmd": "pip install snowflake-sqlalchemy"},
        "BigQuery": {"installed": _has_module("sqlalchemy_bigquery"), "install_cmd": "pip install sqlalchemy-bigquery"},
    }


def map_sqlalchemy_dialect(sa_dialect: str) -> Tuple[str, str]:
    """Maps SQLAlchemy engine.dialect.name to (sqlglot_dialect, human_label)."""
    key = (sa_dialect or "").lower()
    return DIALECT_MAP.get(key, ("postgres", sa_dialect or "SQL"))


def _normalize_connection_string(conn_str: str) -> str:
    """Normalizes common URL schemes to explicit SQLAlchemy 2.0/2.1 drivers."""
    cleaned = conn_str.strip()
    if cleaned.startswith("mysql://"):
        return cleaned.replace("mysql://", "mysql+pymysql://", 1)
    if cleaned.startswith("mariadb://"):
        return cleaned.replace("mariadb://", "mysql+pymysql://", 1)
    if cleaned.startswith("postgres://"):
        return cleaned.replace("postgres://", "postgresql+psycopg2://", 1)
    if cleaned.startswith("postgresql://"):
        return cleaned.replace("postgresql://", "postgresql+psycopg2://", 1)
    if cleaned.startswith("sqlserver://"):
        driver = "pymssql" if _has_module("pymssql") and not _has_module("pyodbc") else "pyodbc"
        return cleaned.replace("sqlserver://", f"mssql+{driver}://", 1)
    if cleaned.startswith("mssql://"):
        driver = "pymssql" if _has_module("pymssql") and not _has_module("pyodbc") else "pyodbc"
        return cleaned.replace("mssql://", f"mssql+{driver}://", 1)
    if cleaned.startswith("sqlite:///"):
        # Normalize Windows backslashes so SQLAlchemy parses paths cleanly
        prefix = "sqlite:///"
        return prefix + cleaned[len(prefix):].replace("\\", "/")
    return cleaned


def _format_connection_error(raw_err: Exception, conn_str: str) -> str:
    """Produces actionable error messages for missing drivers and unreachable localhost."""
    msg = str(raw_err)
    lower = msg.lower()

    if "no module named" in lower or "can't load plugin" in lower:
        for mod, (label, cmd) in DRIVER_HINTS.items():
            if mod in lower or label.lower() in lower:
                return f"Missing {label} driver on this backend server. Install it with: `{cmd}`. Details: {msg}"

    try:
        parsed = urlparse(conn_str)
        host = (parsed.hostname or "").lower()
    except Exception:
        host = ""

    if host in ("localhost", "127.0.0.1", "::1") and ("connection refused" in lower or "errno 111" in lower or "2003" in lower):
        if "errno 111" in lower:
            return (
                f"Cannot reach '{host}' from this deployed Linux backend. "
                "Cloud servers (like Render) cannot connect to `localhost` on your computer. "
                "Run the backend locally for local databases, or use a publicly reachable database URL. "
                f"Details: {msg}"
            )
        return (
            f"Cannot connect to local database at '{host}'. "
            "Make sure the database server is running and the port/credentials are correct. "
            f"Details: {msg}"
        )

    return f"Connection failed: {msg}"


class EnterpriseDataSource:
    def __init__(self, name: str, source_type: str, connection_string: str):
        self.name = name
        self.source_type = source_type
        self.connection_string = connection_string
        self.is_connected = False
        self.engine = None
        self.dialect_name = "postgres"
        self.dialect_label = "PostgreSQL"
        self.metadata_cache: Dict[str, Any] = {}

    def connect(self) -> bool:
        """Connect to any supported database with dialect-appropriate engine options."""
        conn_str = _normalize_connection_string(self.connection_string)
        try:
            engine_kwargs: Dict[str, Any] = {"pool_pre_ping": True}

            if conn_str.startswith(("mysql+", "postgresql://", "postgresql+")):
                engine_kwargs["pool_recycle"] = 300
                engine_kwargs["connect_args"] = {"connect_timeout": 10}
            elif conn_str.startswith("mssql+pymssql"):
                engine_kwargs["pool_recycle"] = 300
                engine_kwargs["connect_args"] = {"timeout": 10, "login_timeout": 10}
            elif conn_str.startswith("mssql+pyodbc"):
                engine_kwargs["pool_recycle"] = 300
                engine_kwargs["connect_args"] = {"timeout": 10}
            elif conn_str.startswith("sqlite:"):
                engine_kwargs["connect_args"] = {"check_same_thread": False}
                engine_kwargs.pop("pool_pre_ping", None)

            self.engine = create_engine(conn_str, **engine_kwargs)
            self.dialect_name, self.dialect_label = map_sqlalchemy_dialect(self.engine.dialect.name)

            with self.engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            self.is_connected = True
            return True
        except Exception as e:
            raise Exception(_format_connection_error(e, conn_str))

    def extract_metadata(self) -> Dict[str, Any]:
        """Extracts real schema metadata from the connected database."""
        if not self.is_connected:
            raise Exception("Source not connected")

        inspector = inspect(self.engine)
        tables_data = []

        table_names = inspector.get_table_names()
        for t_name in table_names:
            try:
                cols = inspector.get_columns(t_name)
            except Exception as e:
                print(f"Skipping columns for table '{t_name}': {e}")
                continue
            col_data = [{"name": c["name"], "type": str(c["type"]), "description": ""} for c in cols]
            tables_data.append({
                "name": t_name,
                "description": f"Table {t_name} extracted from {self.dialect_label}",
                "columns": col_data,
            })

        self.metadata_cache = {"tables": tables_data}
        return self.metadata_cache

    def sync_to_chroma(self):
        """Extracts metadata and syncs it to the source-scoped ChromaDB registry."""
        metadata = self.extract_metadata()
        # Clear any old metadata under this source name first
        remove_source_schema(self.name)
        for table in metadata.get("tables", []):
            add_schema_info(
                table_name=table["name"],
                schema_description=table["description"],
                columns=table["columns"],
                source_name=self.name,
            )
        return True


# Simple in-memory registry for connected sources
_CONNECTED_SOURCES: List[EnterpriseDataSource] = []


def get_active_source_names() -> List[str]:
    """Returns names of all currently connected data sources."""
    return [src.name for src in _CONNECTED_SOURCES if src.is_connected]


def get_active_dialect() -> Tuple[str, str]:
    """Returns (sqlglot_dialect, human_label) for the active data source."""
    for src in reversed(_CONNECTED_SOURCES):
        if src.is_connected:
            return src.dialect_name, src.dialect_label
    return "postgres", "PostgreSQL"


def add_data_source(name: str, source_type: str, connection_string: str) -> Dict[str, Any]:
    try:
        # Prevent duplicates
        for src in _CONNECTED_SOURCES:
            if src.name == name:
                return {"success": False, "error": f"A data source named '{name}' already exists."}
            if src.connection_string == connection_string:
                return {"success": False, "error": f"This database is already connected as '{src.name}'."}

        source = EnterpriseDataSource(name, source_type, connection_string)
        source.connect()
        source.sync_to_chroma()
        _CONNECTED_SOURCES.append(source)

        num_tables = len(source.metadata_cache.get("tables", []))
        num_cols = sum(len(t["columns"]) for t in source.metadata_cache.get("tables", []))

        return {
            "success": True,
            "stats": {
                "tables": num_tables,
                "columns": num_cols,
                "dialect": source.dialect_label,
            },
        }
    except Exception as e:
        return {"success": False, "error": str(e)}


def get_data_sources() -> List[Dict[str, Any]]:
    return [
        {
            "name": src.name,
            "type": src.source_type,
            "dialect": src.dialect_label,
            "connected": src.is_connected,
        }
        for src in _CONNECTED_SOURCES
    ]


def get_schema_overview() -> List[Dict[str, Any]]:
    """Returns table/column trees for all connected data sources."""
    overview = []
    for src in _CONNECTED_SOURCES:
        if not src.is_connected:
            continue
        tables = [
            {
                "name": t["name"],
                "columns": [{"name": c["name"], "type": c["type"]} for c in t.get("columns", [])],
            }
            for t in src.metadata_cache.get("tables", [])
        ]
        overview.append({
            "name": src.name,
            "type": src.source_type,
            "dialect": src.dialect_label,
            "tables": tables,
        })
    return overview


def generate_starter_questions() -> List[Dict[str, str]]:
    """Generates up to 3 domain-aware starter questions from the connected schema."""
    all_tables = []
    for src in _CONNECTED_SOURCES:
        if src.is_connected:
            all_tables.extend(src.metadata_cache.get("tables", []))

    if not all_tables:
        return []

    # Prefer user-facing tables (skip internal '_' tables like _lock unless none else exist)
    all_tables = sorted(
        all_tables,
        key=lambda t: (t.get("name", "").startswith("_"), -len(t.get("columns", []))),
    )

    def _is_numeric(col_type: str) -> bool:
        t = (col_type or "").lower()
        return any(k in t for k in ("int", "float", "double", "decimal", "numeric", "real", "bigint"))

    def _is_text(col_type: str) -> bool:
        t = (col_type or "").lower()
        return any(k in t for k in ("char", "text", "enum", "string", "varchar"))

    def _is_date(col_type: str, col_name: str) -> bool:
        t = (col_type or "").lower()
        n = (col_name or "").lower()
        return any(k in t for k in ("date", "time", "year")) or "date" in n or n.endswith("_at")

    suggestions: List[Dict[str, str]] = []

    # 1. Pick a rich table for top-N by a numeric metric (non-ID column preferred)
    numeric_candidate = None
    for t in all_tables:
        cols = t.get("columns", [])
        num_cols = [c for c in cols if _is_numeric(c["type"]) and "id" not in c["name"].lower() and "acc" not in c["name"].lower()]
        if num_cols:
            numeric_candidate = (t, num_cols[0])
            break
    if numeric_candidate:
        t, col = numeric_candidate
        suggestions.append({
            "title": f"Top {t['name']} records",
            "description": f"Rank by highest {col['name']}",
            "query": f"Show the top 10 records from {t['name']} ordered by {col['name']} descending",
            "icon": "trending",
        })

    # 2. Pick a table with a categorical/text column for breakdown/distribution
    cat_candidate = None
    for t in all_tables:
        cols = t.get("columns", [])
        cat_cols = [
            c for c in cols
            if _is_text(c["type"])
            and not any(skip in c["name"].lower() for skip in ("desc", "comment", "url", "seq", "note", "body", "email", "md5", "sha", "acc"))
        ]
        if cat_cols:
            preferred = next((c for c in cat_cols if any(k in c["name"].lower() for k in ("type", "category", "status", "region", "kind", "class", "group", "author", "name"))), cat_cols[0])
            cat_candidate = (t, preferred)
            break
    if cat_candidate:
        t, col = cat_candidate
        suggestions.append({
            "title": f"{t['name']} breakdown",
            "description": f"Count distribution by {col['name']}",
            "query": f"Count records in {t['name']} grouped by {col['name']} (top 10)",
            "icon": "globe",
        })

    # 3. Time trend or row-count overview
    date_candidate = None
    for t in all_tables:
        cols = t.get("columns", [])
        d_cols = [c for c in cols if _is_date(c["type"], c["name"])]
        if d_cols:
            date_candidate = (t, d_cols[0])
            break

    if date_candidate:
        t, col = date_candidate
        suggestions.append({
            "title": f"{t['name']} activity over time",
            "description": f"Trend based on {col['name']}",
            "query": f"Show the count of records in {t['name']} over time using {col['name']}",
            "icon": "trending",
        })
    elif len(all_tables) >= 1:
        t = all_tables[min(1, len(all_tables) - 1)]
        suggestions.append({
            "title": f"Explore {t['name']}",
            "description": f"Preview records from {t['name']} ({len(t.get('columns', []))} columns)",
            "query": f"Show the first 10 rows from {t['name']}",
            "icon": "database",
        })

    # Guarantee 3 cards if we have tables
    idx = 0
    while len(suggestions) < 3 and idx < len(all_tables):
        t = all_tables[idx]
        q = f"How many total rows are in {t['name']}?"
        if not any(s["query"] == q for s in suggestions):
            suggestions.append({
                "title": f"Count {t['name']}",
                "description": f"Total records in {t['name']}",
                "query": q,
                "icon": "database",
            })
        idx += 1

    return suggestions[:3]


def remove_data_source(name: str) -> bool:
    global _CONNECTED_SOURCES
    target = next((src for src in _CONNECTED_SOURCES if src.name == name), None)
    if not target:
        return False
    if target.engine is not None:
        try:
            target.engine.dispose()
        except Exception:
            pass
    remove_source_schema(name)
    _CONNECTED_SOURCES = [src for src in _CONNECTED_SOURCES if src.name != name]
    return True
