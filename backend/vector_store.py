import chromadb
from typing import List, Dict, Any, Optional

# Initialize ChromaDB local persistent store
chroma_client = chromadb.PersistentClient(path="./chroma_db")

# Create or get collections
schema_collection = chroma_client.get_or_create_collection(name="db_schemas")
glossary_collection = chroma_client.get_or_create_collection(name="business_glossary")

# --- In-Memory Caches scoped by source_name ---
# Key format: "{source_name}::{table_name}"
_SCHEMA_CACHE: Dict[str, str] = {}
_SCHEMA_COMPACT_CACHE: Dict[str, str] = {}
_GLOSSARY_CACHE: Dict[str, str] = {}

# Structured metadata keyed by "{source_name}::{table_name}"
# -> {"source": ..., "table": ..., "columns": [...], "column_types": [...], ...}
_TABLE_METADATA: Dict[str, Dict[str, Any]] = {}

SAMPLE_SOURCE = "__sample__"


def _cache_key(source_name: Optional[str], table_name: str) -> str:
    src = source_name or SAMPLE_SOURCE
    return f"{src}::{table_name}"


def _doc_id(source_name: Optional[str], table_name: str) -> str:
    if source_name:
        safe_src = source_name.replace(" ", "_").replace(":", "_")
        return f"schema_{safe_src}__{table_name}"
    return f"schema_{table_name}"


def add_schema_info(
    table_name: str,
    schema_description: str,
    columns: List[Dict[str, str]],
    owner: Optional[str] = None,
    business_definition: Optional[str] = None,
    sample_queries: Optional[List[str]] = None,
    sensitivity: Optional[str] = None,
    source_name: Optional[str] = None,
):
    """
    Adds table schema info to the vector store, in-memory cache, AND structured metadata.
    Scoped by source_name so multiple databases do not collide or pollute prompts.
    """
    src = source_name or SAMPLE_SOURCE
    key = _cache_key(src, table_name)

    doc = f"Table: {table_name}\n"
    if owner:
        doc += f"Owner: {owner}\n"
    if business_definition:
        doc += f"Business Definition: {business_definition}\n"
    if sensitivity:
        doc += f"Data Sensitivity: {sensitivity}\n"
    doc += f"Description: {schema_description}\nColumns:\n"
    for col in columns:
        desc = f": {col['description']}" if col.get("description") else ""
        doc += f"- {col['name']} ({col['type']}){desc}\n"
    if sample_queries:
        doc += "Sample Questions:\n"
        for sq in sample_queries:
            doc += f"  - {sq}\n"

    col_summary = ", ".join(f"{col['name']} {col['type']}" for col in columns)
    compact_doc = f"- {table_name} ({col_summary})"

    _SCHEMA_CACHE[key] = doc
    _SCHEMA_COMPACT_CACHE[key] = compact_doc
    _TABLE_METADATA[key] = {
        "source": src,
        "table": table_name,
        "columns": [col["name"] for col in columns],
        "owner": owner,
        "sensitivity": sensitivity,
        "business_definition": business_definition,
    }

    meta = {"table": table_name, "source": src}
    if owner:
        meta["owner"] = owner
    if sensitivity:
        meta["sensitivity"] = sensitivity
    try:
        schema_collection.upsert(
            documents=[doc],
            metadatas=[meta],
            ids=[_doc_id(source_name, table_name)],
        )
    except Exception as e:
        print(f"ChromaDB upsert warning for '{table_name}': {e}")


def remove_source_schema(source_name: str):
    """Removes all cached and persisted schema metadata for a disconnected data source."""
    keys_to_remove = [k for k, meta in _TABLE_METADATA.items() if meta.get("source") == source_name]
    for k in keys_to_remove:
        _SCHEMA_CACHE.pop(k, None)
        _SCHEMA_COMPACT_CACHE.pop(k, None)
        _TABLE_METADATA.pop(k, None)

    try:
        existing = schema_collection.get(where={"source": source_name})
        if existing and existing.get("ids"):
            schema_collection.delete(ids=existing["ids"])
    except Exception as e:
        print(f"Error removing schema for source '{source_name}': {e}")


def add_business_glossary(term: str, definition: str, logic: str):
    """Adds KPI definitions and business terms to both cache and vector store."""
    doc = f"Term: {term}\nDefinition: {definition}\nLogic: {logic}"
    _GLOSSARY_CACHE[term] = doc
    try:
        glossary_collection.upsert(
            documents=[doc],
            metadatas=[{"term": term}],
            ids=[f"term_{term.replace(' ', '_')}"],
        )
    except Exception as e:
        print(f"ChromaDB glossary upsert warning for '{term}': {e}")


def _select_keys(active_sources: Optional[List[str]]) -> List[str]:
    """Selects cache keys belonging to active_sources (or sample data if none connected)."""
    if active_sources:
        active_set = set(active_sources)
        return [k for k, meta in _TABLE_METADATA.items() if meta.get("source") in active_set]
    return [k for k, meta in _TABLE_METADATA.items() if meta.get("source") == SAMPLE_SOURCE]


def get_all_schema_context(
    active_sources: Optional[List[str]] = None,
    compact_threshold: int = 15,
) -> str:
    """
    Returns schema context scoped ONLY to active connected sources.
    Switches to a compact single-line-per-table format when there are many tables
    (e.g. large schemas like Rfam) to stay fast and avoid LLM token limits.
    """
    keys = _select_keys(active_sources)
    use_compact = len(keys) > compact_threshold

    context = "Database Schemas:\n"
    if not keys:
        context += "\n(No tables indexed for the active connection.)\n"
    elif use_compact:
        context += "(Compact format: table_name (column type, ...))\n"
        for k in sorted(keys):
            context += f"{_SCHEMA_COMPACT_CACHE[k]}\n"
    else:
        for k in sorted(keys):
            context += f"\n{_SCHEMA_CACHE[k]}\n"

    # Only include sample business glossary when using the built-in sample DB
    if not active_sources and _GLOSSARY_CACHE:
        context += "\nBusiness Glossary:\n"
        for doc in _GLOSSARY_CACHE.values():
            context += f"\n{doc}\n"

    return context


def get_table_metadata(active_sources: Optional[List[str]] = None) -> Dict[str, Dict[str, Any]]:
    """Returns {table_name: metadata} scoped to active sources for SQL validation."""
    keys = _select_keys(active_sources)
    result: Dict[str, Dict[str, Any]] = {}
    for k in keys:
        meta = _TABLE_METADATA[k]
        result[meta["table"]] = meta
    return result


def search_schema(query: str, n_results: int = 5, active_sources: Optional[List[str]] = None) -> str:
    """Searches for relevant schemas scoped to active sources."""
    keys = _select_keys(active_sources)
    if len(keys) <= 10:
        return get_all_schema_context(active_sources=active_sources)

    try:
        query_kwargs: Dict[str, Any] = {"query_texts": [query], "n_results": n_results}
        if active_sources:
            if len(active_sources) == 1:
                query_kwargs["where"] = {"source": active_sources[0]}
            else:
                query_kwargs["where"] = {"source": {"$in": list(active_sources)}}
        results = schema_collection.query(**query_kwargs)
        context = "Relevant Database Schemas:\n"
        if results["documents"] and len(results["documents"][0]) > 0:
            for doc in results["documents"][0]:
                context += f"\n{doc}\n"
        return context
    except Exception as e:
        print(f"Schema search error: {e}")
        return get_all_schema_context(active_sources=active_sources)


def search_glossary(query: str, n_results: int = 2) -> str:
    """Searches for relevant KPI definitions."""
    if len(_GLOSSARY_CACHE) <= 10:
        context = "Relevant Business Glossary:\n"
        for doc in _GLOSSARY_CACHE.values():
            context += f"\n{doc}\n"
        return context

    try:
        results = glossary_collection.query(query_texts=[query], n_results=n_results)
        context = "Relevant Business Glossary:\n"
        if results["documents"] and len(results["documents"][0]) > 0:
            for doc in results["documents"][0]:
                context += f"\n{doc}\n"
        return context
    except Exception as e:
        print(f"Glossary search error: {e}")
        return "No glossary context found."


def _warm_cache():
    """Loads existing ChromaDB documents into the source-scoped in-memory cache on startup."""
    try:
        schema_docs = schema_collection.get()
        if schema_docs and schema_docs["documents"]:
            for i, doc in enumerate(schema_docs["documents"]):
                meta = schema_docs["metadatas"][i] if schema_docs["metadatas"] else {}
                table_name = meta.get("table", f"table_{i}")
                # Legacy rows without a "source" metadata field are treated as stale/unscoped
                src = meta.get("source") or "__legacy__"
                key = _cache_key(src, table_name)
                _SCHEMA_CACHE[key] = doc

                cols = []
                col_pairs = []
                for line in doc.split("\n"):
                    if line.startswith("- ") and "(" in line:
                        col_part = line[2:]
                        col_name = col_part.split(" (")[0].strip()
                        col_type = col_part.split(" (")[1].split(")")[0].strip()
                        cols.append(col_name)
                        col_pairs.append(f"{col_name} {col_type}")

                _SCHEMA_COMPACT_CACHE[key] = f"- {table_name} ({', '.join(col_pairs)})"
                _TABLE_METADATA[key] = {
                    "source": src,
                    "table": table_name,
                    "columns": cols,
                    "owner": meta.get("owner"),
                    "sensitivity": meta.get("sensitivity"),
                    "business_definition": None,
                }

        glossary_docs = glossary_collection.get()
        if glossary_docs and glossary_docs["documents"]:
            for i, doc in enumerate(glossary_docs["documents"]):
                meta = glossary_docs["metadatas"][i] if glossary_docs["metadatas"] else {}
                term = meta.get("term", f"term_{i}")
                _GLOSSARY_CACHE[term] = doc
    except Exception as e:
        print(f"Cache warm-up error: {e}")


def init_sample_data():
    try:
        if schema_collection.count() == 0:
            add_schema_info(
                table_name="sales",
                schema_description="Contains all historical sales transactions.",
                owner="finance",
                business_definition="A completed purchase transaction recorded at POS or online.",
                sensitivity="internal",
                source_name=SAMPLE_SOURCE,
                sample_queries=[
                    "Show total revenue by region",
                    "What were monthly sales last quarter?",
                    "Which product category has the highest demand?",
                ],
                columns=[
                    {"name": "id", "type": "int", "description": "Transaction ID"},
                    {"name": "date", "type": "date", "description": "Date of sale"},
                    {"name": "product_id", "type": "int", "description": "ID of product sold"},
                    {"name": "region", "type": "varchar", "description": "Region of sale (e.g., North India)"},
                    {"name": "quantity", "type": "int", "description": "Number of items sold"},
                    {"name": "revenue", "type": "numeric", "description": "Total revenue from sale"},
                    {"name": "category", "type": "varchar", "description": "Product category"},
                ],
            )
            add_schema_info(
                table_name="products",
                schema_description="Product catalog.",
                owner="product_ops",
                business_definition="Master list of all sellable items.",
                sensitivity="public",
                source_name=SAMPLE_SOURCE,
                sample_queries=["List all products", "What is the price of Product A?"],
                columns=[
                    {"name": "product_id", "type": "int", "description": "Product ID"},
                    {"name": "name", "type": "varchar", "description": "Product name (e.g., Product A)"},
                    {"name": "price", "type": "numeric", "description": "Current price"},
                ],
            )

            add_business_glossary(
                term="Demand",
                definition="The total quantity of a product expected to be sold.",
                logic="SUM(quantity) FROM sales",
            )
            add_business_glossary(
                term="Gross Revenue",
                definition="Total revenue before any deductions.",
                logic="SUM(revenue) FROM sales",
            )
            add_business_glossary(
                term="Net Revenue",
                definition="Revenue after deducting returns and discounts.",
                logic="SUM(revenue) - SUM(returns) FROM sales (returns column if exists)",
            )
        else:
            _warm_cache()
    except Exception as e:
        print(f"Error initializing sample data: {e}")


init_sample_data()
