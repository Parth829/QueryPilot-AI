import os
from typing import Optional
from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
import pandas as pd

load_dotenv()

# Default local PostgreSQL connection, override via environment variables
DB_HOST = os.environ.get("DB_HOST", "localhost")
DB_PORT = os.environ.get("DB_PORT", "5432")
DB_USER = os.environ.get("DB_USER", "postgres")
DB_PASS = os.environ.get("DB_PASS", "12345")
DB_NAME = os.environ.get("DB_NAME", "postgres")

DATABASE_URL = f"postgresql+psycopg2://{DB_USER}:{DB_PASS}@{DB_HOST}:{DB_PORT}/{DB_NAME}"

try:
    engine = create_engine(DATABASE_URL, pool_pre_ping=True)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
except Exception as e:
    print(f"Failed to create database engine: {e}")
    engine = None
    SessionLocal = None


def get_db():
    if not SessionLocal:
        yield None
        return
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _extract_tables(query: str, dialect: Optional[str] = None):
    """Extracts referenced table names from SQL using sqlglot, excluding CTE aliases."""
    import sqlglot

    try:
        parsed = sqlglot.parse_one(query, read=dialect)
        cte_aliases = {
            cte.alias_or_name.lower()
            for cte in parsed.find_all(sqlglot.exp.CTE)
            if cte.alias_or_name
        }
        return [
            table.name.lower()
            for table in parsed.find_all(sqlglot.exp.Table)
            if table.name and table.name.lower() not in cte_aliases
        ]
    except Exception:
        return []


def get_routing_engine(query: str, dialect: Optional[str] = None):
    """Dynamically routes the query to the correct connected data source based on table names."""
    try:
        from .data_sources import _CONNECTED_SOURCES

        if not _CONNECTED_SOURCES:
            return None

        if len(_CONNECTED_SOURCES) == 1:
            return _CONNECTED_SOURCES[0].engine

        tables = _extract_tables(query, dialect=dialect)
        if not tables:
            return _CONNECTED_SOURCES[-1].engine

        # Find which data source has these tables
        for src in _CONNECTED_SOURCES:
            src_tables = {t["name"].lower() for t in src.metadata_cache.get("tables", [])}
            if any(t in src_tables for t in tables):
                return src.engine

        # Avoid silently running against the wrong database when multiple sources are connected
        return None
    except Exception as e:
        print(f"Routing error: {e}")
        return None


def enforce_read_only(query: str, dialect: Optional[str] = None) -> Optional[str]:
    """Checks the SQL AST to ensure it is a single, purely read-only query."""
    import sqlglot

    read_only_types = (sqlglot.exp.Select, sqlglot.exp.Union)
    for opt_name in ("Intersect", "Except"):
        opt_cls = getattr(sqlglot.exp, opt_name, None)
        if opt_cls is not None:
            read_only_types = read_only_types + (opt_cls,)

    forbidden_types = tuple(
        cls
        for name in ("Insert", "Update", "Delete", "Drop", "Create", "Alter", "Command", "Grant", "Revoke", "TruncateTable")
        if (cls := getattr(sqlglot.exp, name, None)) is not None
    )

    try:
        statements = [s for s in sqlglot.parse(query, read=dialect) if s is not None]
        if len(statements) != 1:
            return "Security Violation: Only a single SELECT statement is permitted."
        parsed = statements[0]
        if not isinstance(parsed, read_only_types):
            return "Security Violation: Only SELECT queries are permitted."
        if forbidden_types:
            for node in parsed.walk():
                if isinstance(node, forbidden_types):
                    return f"Security Violation: '{node.key.upper()}' operations are not permitted."
        return None
    except Exception:
        # If sqlglot can't parse it, let the DB handle syntax errors
        return None


def _resolve_target_engine(query: str, dialect: Optional[str] = None):
    from .data_sources import _CONNECTED_SOURCES

    if _CONNECTED_SOURCES:
        routed = get_routing_engine(query, dialect=dialect)
        if routed is None:
            return None, "Could not route query: referenced tables do not match any connected data source."
        return routed, None

    if engine is None:
        return None, "No database connected. Please connect a data source in the UI."
    return engine, None


def execute_read_query(query: str, dialect: Optional[str] = None):
    """Executes a read-only query and returns the results as a list of dictionaries."""
    target_engine, err = _resolve_target_engine(query, dialect=dialect)
    if err:
        return {"status": "error", "message": err}

    violation = enforce_read_only(query, dialect=dialect)
    if violation:
        return {"status": "error", "message": violation}

    try:
        with target_engine.connect() as conn:
            result = conn.execute(text(query))
            if result.returns_rows:
                rows = result.fetchall()
                columns = result.keys()
                data = [dict(zip(columns, row)) for row in rows]
                return {"status": "success", "data": data}
            else:
                return {"status": "error", "message": "Query did not return any rows."}
    except Exception as e:
        return {"status": "error", "message": str(e)}


def execute_read_query_df(query: str, dialect: Optional[str] = None) -> pd.DataFrame:
    """Executes a query and returns a pandas DataFrame for forecasting/analysis."""
    target_engine, err = _resolve_target_engine(query, dialect=dialect)
    if err:
        return pd.DataFrame({"error": [err]})

    violation = enforce_read_only(query, dialect=dialect)
    if violation:
        return pd.DataFrame({"error": [violation]})

    try:
        with target_engine.connect() as conn:
            df = pd.read_sql(text(query), conn)
            return df
    except Exception as e:
        print(f"Query Execution Error: {e}")
        return pd.DataFrame({"error": [str(e)]})
