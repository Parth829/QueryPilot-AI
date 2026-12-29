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
    """Normalizes common URL schemes to explicit SQLAlchemy drivers (works on SQLAlchemy 2.0 and 2.1+)."""
    cleaned = conn_str.strip()
    if cleaned.startswith("mysql://"):
        return cleaned.replace("mysql://", "mysql+pymysql://", 1)
    if cleaned.startswith("postgres://"):
        return cleaned.replace("postgres://", "postgresql+psycopg2://", 1)
    if cleaned.startswith("postgresql://"):
        return cleaned.replace("postgresql://", "postgresql+psycopg2://", 1)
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


def get_schema_summary(source_name: str = None) -> Dict[str, List[Dict[str, Any]]]:
    """Returns tables and columns for connected data sources (for sidebar schema browser)."""
    result: Dict[str, List[Dict[str, Any]]] = {}
    for src in _CONNECTED_SOURCES:
        if source_name and src.name != source_name:
            continue
        tables = src.metadata_cache.get("tables", [])
        result[src.name] = [
            {
                "name": t["name"],
                "columns": [
                    {"name": c["name"], "type": c["type"]}
                    for c in t.get("columns", [])
                ],
            }
            for t in tables
        ]
    return result


def generate_dynamic_suggestions(limit: int = 3) -> List[Dict[str, str]]:
    """Generates domain-aware starter questions from the connected database's actual tables/columns."""
    if not _CONNECTED_SOURCES:
        return []

    tables = []
    for src in _CONNECTED_SOURCES:
        for t in src.metadata_cache.get("tables", []):
            tables.append((src.name, t))

    if not tables:
        return []

    numeric_hints = ("int", "num", "dec", "float", "double", "real", "bigint", "smallint", "money")
    date_hints = ("date", "time", "stamp", "year")

    # Prioritize tables with richer column counts (often the core fact/entity tables)
    def table_score(item):
        _, t = item
        cols = t.get("columns", [])
        name = t.get("name", "").lower()
        bonus = 3 if not name.startswith("_") and "log" not in name and "tmp" not in name else 0
        return bonus + min(len(cols), 12)

    ranked = sorted(tables, key=table_score, reverse=True)
    suggestions: List[Dict[str, str]] = []

    def pick_columns(cols):
        num_col = next(
            (c["name"] for c in cols if any(h in c["type"].lower() for h in numeric_hints) and not c["name"].lower().endswith("_id") and c["name"].lower() != "id"),
            None,
        )
        date_col = next(
            (c["name"] for c in cols if any(h in c["type"].lower() for h in date_hints) or "date" in c["name"].lower()),
            None,
        )
        cat_col = next(
            (
                c["name"]
                for c in cols
                if ("char" in c["type"].lower() or "text" in c["type"].lower() or "enum" in c["type"].lower())
                and not any(s in c["name"].lower() for s in ("_id", "_acc", "_key", "uuid"))
                and c["name"].lower() not in ("id", "name", "description", "comment", "url")
            ),
            next(
                (
                    c["name"]
                    for c in cols
                    if ("char" in c["type"].lower() or "text" in c["type"].lower() or "enum" in c["type"].lower())
                    and not c["name"].lower().endswith("_id")
                ),
                None,
            ),
        )
        return num_col, date_col, cat_col

    primary_src, primary_tbl = ranked[0]
    p_name = primary_tbl["name"]
    p_cols = primary_tbl.get("columns", [])
    num_col, date_col, cat_col = pick_columns(p_cols)

    # Card 1: Top-N ranking or preview of primary table
    if num_col:
        suggestions.append({
            "kind": "rank",
            "title": f"Top {p_name}",
            "subtitle": f"Rank records by {num_col}",
            "query": f"Show the top 10 rows from {p_name} ordered by {num_col} descending",
        })
    else:
        suggestions.append({
            "kind": "preview",
            "title": f"Explore {p_name}",
            "subtitle": f"Inspect sample records from {p_name}",
            "query": f"Show the first 10 records from {p_name}",
        })

    # Card 2: Grouped distribution or time trend on primary/secondary table
    if cat_col:
        suggestions.append({
            "kind": "group",
            "title": f"{p_name} by {cat_col}",
            "subtitle": f"Compare counts across {cat_col}",
            "query": f"Count records in {p_name} grouped by {cat_col} (top 10)",
        })
    elif date_col and num_col:
        suggestions.append({
            "kind": "trend",
            "title": f"{num_col} Trend",
            "subtitle": f"Analyze changes over {date_col}",
            "query": f"Show {num_col} over {date_col} from {p_name}",
        })
    elif len(ranked) > 1:
        s_name = ranked[1][1]["name"]
        suggestions.append({
            "kind": "preview",
            "title": f"Explore {s_name}",
            "subtitle": f"Preview top rows from {s_name}",
            "query": f"Show the first 10 records from {s_name}",
        })

    # Card 3: Secondary table summary or total count comparison
    if len(ranked) > 1 and len(suggestions) < limit:
        s_name = ranked[1][1]["name"]
        s_num, s_date, s_cat = pick_columns(ranked[1][1].get("columns", []))
        if s_cat:
            suggestions.append({
                "kind": "summary",
                "title": f"{s_name} Breakdown",
                "subtitle": f"Distribution by {s_cat}",
                "query": f"Show top 10 {s_cat} counts in {s_name}",
            })
        elif s_num:
            suggestions.append({
                "kind": "summary",
                "title": f"{s_name} Summary",
                "subtitle": f"Average and max {s_num}",
                "query": f"What are the count, average, and maximum {s_num} in {s_name}?",
            })
        else:
            suggestions.append({
                "kind": "summary",
                "title": f"Count {s_name}",
                "subtitle": f"Check total records in {s_name}",
                "query": f"How many total rows are in {s_name}?",
            })
    elif len(suggestions) < limit:
        suggestions.append({
            "kind": "summary",
            "title": f"Count {p_name}",
            "subtitle": f"Total records in {p_name}",
            "query": f"How many total rows are in {p_name}?",
        })

    return suggestions[:limit]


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
