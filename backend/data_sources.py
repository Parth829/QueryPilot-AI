from typing import List, Dict, Any, Tuple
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


def map_sqlalchemy_dialect(sa_dialect: str) -> Tuple[str, str]:
    """Maps SQLAlchemy engine.dialect.name to (sqlglot_dialect, human_label)."""
    key = (sa_dialect or "").lower()
    return DIALECT_MAP.get(key, ("postgres", sa_dialect or "SQL"))


def _normalize_connection_string(conn_str: str) -> str:
    """Normalizes common URL schemes for SQLAlchemy 2.0 drivers."""
    cleaned = conn_str.strip()
    if cleaned.startswith("mysql://"):
        return cleaned.replace("mysql://", "mysql+pymysql://", 1)
    if cleaned.startswith("postgres://"):
        return cleaned.replace("postgres://", "postgresql://", 1)
    return cleaned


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
        """Connect to the database with resilience options for remote servers."""
        try:
            conn_str = _normalize_connection_string(self.connection_string)
            engine_kwargs: Dict[str, Any] = {"pool_pre_ping": True}

            if conn_str.startswith(("mysql+", "postgresql://", "postgresql+")):
                engine_kwargs["pool_recycle"] = 300
                engine_kwargs["connect_args"] = {"connect_timeout": 10}

            self.engine = create_engine(conn_str, **engine_kwargs)
            self.dialect_name, self.dialect_label = map_sqlalchemy_dialect(self.engine.dialect.name)

            with self.engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            self.is_connected = True
            return True
        except Exception as e:
            raise Exception(f"Connection failed: {str(e)}")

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
