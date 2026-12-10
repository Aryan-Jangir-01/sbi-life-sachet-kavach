"""Database layer for SBI Life Sachet Kavach (MongoDB Atlas + Supabase + SQLite fallback)."""

from __future__ import annotations

import asyncio
import os
import re
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any

from dotenv import load_dotenv
import certifi
from pymongo import ASCENDING, DESCENDING, MongoClient, ReturnDocument
from supabase import Client, create_client

from .config import Settings, get_settings

load_dotenv()

SAFE_IDENTIFIER_RE = re.compile(r"^[A-Za-z0-9_-]{1,80}$")

_settings = get_settings()
SUPABASE_URL = _settings.supabase_url or os.getenv("SUPABASE_URL", "")
SUPABASE_KEY = _settings.supabase_key or os.getenv("SUPABASE_KEY", "")

supabase: Client | None = None
if not _settings.mongodb_enabled and _settings.supabase_enabled:
    try:
        supabase = create_client(_settings.supabase_url, _settings.supabase_key)
    except Exception:
        supabase = None


def validate_identifier(value: str, label: str = "id") -> str:
    cleaned = (value or "").strip()
    if not SAFE_IDENTIFIER_RE.match(cleaned):
        raise ValueError(f"Invalid {label} format.")
    return cleaned


class SachetKavachDB:
    """Repository supporting MongoDB Atlas (MONGODB_URI), Supabase, or local SQLite."""

    def __init__(self, settings: Settings | None = None, mongo_db: Any = None) -> None:
        self.settings = settings or get_settings()
        self.mongo_client: MongoClient | None = None
        self.mongo_db: Any = mongo_db
        self.client: Client | None = None
        self.storage_error: str | None = None

        if self.mongo_db is None and self.settings.mongodb_enabled:
            try:
                mongo_kwargs: dict[str, Any] = {"serverSelectionTimeoutMS": 5000}
                if self.settings.mongodb_uri.startswith("mongodb+srv://") or "tls=true" in self.settings.mongodb_uri.lower():
                    mongo_kwargs["tlsCAFile"] = certifi.where()
                self.mongo_client = MongoClient(self.settings.mongodb_uri, **mongo_kwargs)
                self.mongo_db = self.mongo_client[self.settings.mongodb_db_name]
            except Exception as exc:
                self.mongo_client = None
                self.mongo_db = None
                self.storage_error = re.sub(r"://[^@]+@", "://<REDACTED>@", str(exc))

        if self.mongo_db is None and self.settings.supabase_enabled:
            if (
                supabase is not None
                and self.settings.supabase_url == _settings.supabase_url
                and self.settings.supabase_key == _settings.supabase_key
            ):
                self.client = supabase
            else:
                try:
                    self.client = create_client(self.settings.supabase_url, self.settings.supabase_key)
                except Exception:
                    self.client = None

    @property
    def storage_mode(self) -> str:
        if self.mongo_db is not None:
            return "mongodb"
        if self.client is not None:
            return "supabase"
        return "sqlite-local"

    @staticmethod
    def _seed_records() -> tuple[dict[str, Any], dict[str, Any]]:
        now = datetime.now(timezone.utc)
        rider = {
            "id": "RIDER-101",
            "name": "Ramesh Kumar",
            "age": 27,
            "nominee_name": "Sunita Devi",
            "nominee_relation": "Wife",
            "total_earnings": 450.0,
            "total_premium_paid": 18.0,
            "active_cover": 300000,
            "policy_status": "ACTIVE",
            "rides_completed": 6,
            "created_at": (now - timedelta(days=5)).isoformat(),
        }
        txn = {
            "id": "TXN-1001",
            "rider_id": "RIDER-101",
            "ride_earning": 75.0,
            "premium_deducted": 3.0,
            "risk_level": "NORMAL SHIFT",
            "cover_granted": 300000,
            "created_at": (now - timedelta(hours=3)).isoformat(),
        }
        return rider, txn

    def _connect_sqlite(self) -> sqlite3.Connection:
        self.settings.sqlite_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self.settings.sqlite_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    def _init_mongo_sync(self) -> None:
        if self.mongo_client is not None:
            self.mongo_client.admin.command("ping")

        riders_col = self.mongo_db["riders"]
        txns_col = self.mongo_db["micro_transactions"]
        claims_col = self.mongo_db["claims"]

        riders_col.create_index([("id", ASCENDING)], unique=True)
        txns_col.create_index([("id", ASCENDING)], unique=True)
        txns_col.create_index([("rider_id", ASCENDING), ("created_at", DESCENDING)])
        claims_col.create_index([("id", ASCENDING)], unique=True)
        claims_col.create_index([("rider_id", ASCENDING), ("created_at", DESCENDING)])

        if riders_col.count_documents({}) == 0:
            seed_rider, seed_txn = self._seed_records()
            riders_col.insert_one(dict(seed_rider))
            txns_col.insert_one(dict(seed_txn))

    def _init_sqlite_sync(self) -> None:
        with self._connect_sqlite() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS riders (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    age INTEGER NOT NULL,
                    nominee_name TEXT NOT NULL,
                    nominee_relation TEXT NOT NULL,
                    total_earnings REAL NOT NULL DEFAULT 0,
                    total_premium_paid REAL NOT NULL DEFAULT 0,
                    active_cover INTEGER NOT NULL DEFAULT 200000,
                    policy_status TEXT NOT NULL DEFAULT 'ACTIVE',
                    rides_completed INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS micro_transactions (
                    id TEXT PRIMARY KEY,
                    rider_id TEXT NOT NULL REFERENCES riders(id) ON DELETE CASCADE,
                    ride_earning REAL NOT NULL,
                    premium_deducted REAL NOT NULL,
                    risk_level TEXT NOT NULL,
                    cover_granted INTEGER NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS claims (
                    id TEXT PRIMARY KEY,
                    rider_id TEXT NOT NULL REFERENCES riders(id) ON DELETE CASCADE,
                    rider_name TEXT NOT NULL,
                    nominee_name TEXT NOT NULL,
                    claim_type TEXT NOT NULL DEFAULT 'DEATH',
                    incident_date TEXT,
                    beneficiary_name TEXT,
                    upi_reference TEXT,
                    payout_amount INTEGER NOT NULL,
                    ai_verification TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'APPROVED FOR INSTANT PAYOUT',
                    created_at TEXT NOT NULL
                );
                """
            )
            existing_claim_cols = {
                row["name"] for row in conn.execute("PRAGMA table_info(claims)").fetchall()
            }
            claim_migrations = (
                ("claim_type", "TEXT NOT NULL DEFAULT 'DEATH'"),
                ("incident_date", "TEXT"),
                ("beneficiary_name", "TEXT"),
                ("upi_reference", "TEXT"),
            )
            for col_name, col_def in claim_migrations:
                if col_name not in existing_claim_cols:
                    conn.execute(f"ALTER TABLE claims ADD COLUMN {col_name} {col_def}")
            count = conn.execute("SELECT COUNT(*) FROM riders").fetchone()[0]
            if count == 0:
                seed_rider, seed_txn = self._seed_records()
                conn.execute(
                    """
                    INSERT INTO riders (
                        id, name, age, nominee_name, nominee_relation,
                        total_earnings, total_premium_paid, active_cover,
                        policy_status, rides_completed, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        seed_rider["id"],
                        seed_rider["name"],
                        seed_rider["age"],
                        seed_rider["nominee_name"],
                        seed_rider["nominee_relation"],
                        seed_rider["total_earnings"],
                        seed_rider["total_premium_paid"],
                        seed_rider["active_cover"],
                        seed_rider["policy_status"],
                        seed_rider["rides_completed"],
                        seed_rider["created_at"],
                    ),
                )
                conn.execute(
                    """
                    INSERT INTO micro_transactions (
                        id, rider_id, ride_earning, premium_deducted,
                        risk_level, cover_granted, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        seed_txn["id"],
                        seed_txn["rider_id"],
                        seed_txn["ride_earning"],
                        seed_txn["premium_deducted"],
                        seed_txn["risk_level"],
                        seed_txn["cover_granted"],
                        seed_txn["created_at"],
                    ),
                )
            conn.commit()

    async def init_db(self) -> None:
        if self.mongo_db is not None:
            await asyncio.to_thread(self._init_mongo_sync)
        elif self.client is None:
            await asyncio.to_thread(self._init_sqlite_sync)

    @staticmethod
    def _normalize_rider(row: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": str(row["id"]),
            "name": str(row["name"]),
            "age": int(row["age"]),
            "nominee_name": str(row["nominee_name"]),
            "nominee_relation": str(row["nominee_relation"]),
            "total_earnings": round(float(row.get("total_earnings") or 0.0), 2),
            "total_premium_paid": round(float(row.get("total_premium_paid") or 0.0), 2),
            "active_cover": int(float(row.get("active_cover") or 200000)),
            "policy_status": str(row.get("policy_status") or "ACTIVE"),
            "rides_completed": int(row.get("rides_completed") or 0),
            "created_at": str(row.get("created_at") or datetime.now(timezone.utc).isoformat()),
        }

    @staticmethod
    def _normalize_txn(row: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": str(row["id"]),
            "rider_id": str(row["rider_id"]),
            "ride_earning": round(float(row["ride_earning"]), 2),
            "premium_deducted": round(float(row["premium_deducted"]), 2),
            "risk_level": str(row["risk_level"]),
            "cover_granted": int(float(row["cover_granted"])),
            "created_at": str(row.get("created_at") or datetime.now(timezone.utc).isoformat()),
        }

    @staticmethod
    def _normalize_claim(row: dict[str, Any]) -> dict[str, Any]:
        raw_type = str(row.get("claim_type") or "DEATH").strip().upper()
        claim_type = raw_type if raw_type in {"DEATH", "PTD"} else "DEATH"
        rider_name = str(row["rider_name"])
        nominee_name = str(row["nominee_name"])
        default_beneficiary = rider_name if claim_type == "PTD" else nominee_name
        raw_incident = row.get("incident_date")
        raw_beneficiary = row.get("beneficiary_name")
        raw_upi = row.get("upi_reference")
        return {
            "id": str(row["id"]),
            "rider_id": str(row["rider_id"]),
            "rider_name": rider_name,
            "nominee_name": nominee_name,
            "claim_type": claim_type,
            "incident_date": str(raw_incident).strip() if raw_incident else None,
            "beneficiary_name": (
                str(raw_beneficiary).strip() if raw_beneficiary else default_beneficiary
            ),
            "upi_reference": str(raw_upi).strip() if raw_upi else None,
            "payout_amount": int(float(row["payout_amount"])),
            "ai_verification": str(row["ai_verification"]),
            "status": str(row.get("status") or "APPROVED FOR INSTANT PAYOUT"),
            "created_at": str(row.get("created_at") or datetime.now(timezone.utc).isoformat()),
        }

    async def insert_rider(self, rider: dict[str, Any]) -> dict[str, Any]:
        now_iso = rider.get("created_at") or datetime.now(timezone.utc).isoformat()
        payload = {**rider, "created_at": now_iso}

        if self.mongo_db is not None:
            def _mongo_exec():
                doc = self._normalize_rider(payload)
                self.mongo_db["riders"].insert_one(dict(doc))
                return doc

            return await asyncio.to_thread(_mongo_exec)

        if self.client is not None:
            def _supa_exec():
                res = self.client.table("riders").insert(payload).execute()
                return res.data[0] if res.data else payload

            created = await asyncio.to_thread(_supa_exec)
            return self._normalize_rider(created)

        def _sqlite_exec() -> dict[str, Any]:
            with self._connect_sqlite() as conn:
                conn.execute("BEGIN IMMEDIATE")
                conn.execute(
                    """
                    INSERT INTO riders (
                        id, name, age, nominee_name, nominee_relation,
                        total_earnings, total_premium_paid, active_cover,
                        policy_status, rides_completed, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        payload["id"],
                        payload["name"],
                        int(payload["age"]),
                        payload["nominee_name"],
                        payload["nominee_relation"],
                        float(payload["total_earnings"]),
                        float(payload["total_premium_paid"]),
                        int(payload["active_cover"]),
                        payload["policy_status"],
                        int(payload["rides_completed"]),
                        payload["created_at"],
                    ),
                )
                conn.commit()
            return self._normalize_rider(payload)

        return await asyncio.to_thread(_sqlite_exec)

    async def get_rider(self, rider_id: str) -> dict[str, Any] | None:
        safe_id = validate_identifier(rider_id, "rider_id")

        if self.mongo_db is not None:
            def _mongo_exec():
                row = self.mongo_db["riders"].find_one({"id": safe_id}, {"_id": 0})
                return self._normalize_rider(row) if row else None

            return await asyncio.to_thread(_mongo_exec)

        if self.client is not None:
            def _supa_exec():
                res = self.client.table("riders").select("*").eq("id", safe_id).execute()
                return res.data[0] if res.data else None

            row = await asyncio.to_thread(_supa_exec)
            return self._normalize_rider(row) if row else None

        def _sqlite_exec():
            with self._connect_sqlite() as conn:
                row = conn.execute("SELECT * FROM riders WHERE id = ?", (safe_id,)).fetchone()
                return self._normalize_rider(dict(row)) if row else None

        return await asyncio.to_thread(_sqlite_exec)

    async def complete_ride_atomic(
        self,
        rider_id: str,
        ride_earning: float,
        deduction: float,
        risk_level: str,
        cover_granted: int,
        txn_id: str,
    ) -> tuple[dict[str, Any], dict[str, Any]] | None:
        safe_id = validate_identifier(rider_id, "rider_id")
        now_iso = datetime.now(timezone.utc).isoformat()

        if self.mongo_db is not None:
            def _mongo_exec():
                updated = self.mongo_db["riders"].find_one_and_update(
                    {"id": safe_id},
                    {
                        "$inc": {
                            "total_earnings": float(ride_earning),
                            "total_premium_paid": float(deduction),
                            "rides_completed": 1,
                        },
                        "$set": {"active_cover": int(cover_granted)},
                    },
                    projection={"_id": 0},
                    return_document=ReturnDocument.AFTER,
                )
                if not updated:
                    return None
                txn_doc = self._normalize_txn(
                    {
                        "id": txn_id,
                        "rider_id": safe_id,
                        "ride_earning": ride_earning,
                        "premium_deducted": deduction,
                        "risk_level": risk_level,
                        "cover_granted": int(cover_granted),
                        "created_at": now_iso,
                    }
                )
                self.mongo_db["micro_transactions"].insert_one(dict(txn_doc))
                return self._normalize_rider(updated), txn_doc

            return await asyncio.to_thread(_mongo_exec)

        if self.client is not None:
            def _supa_exec():
                res = self.client.table("riders").select("*").eq("id", safe_id).execute()
                if not res.data:
                    return None
                rider = res.data[0]
                updated_fields = {
                    "total_earnings": round(float(rider["total_earnings"]) + ride_earning, 2),
                    "total_premium_paid": round(float(rider["total_premium_paid"]) + deduction, 2),
                    "active_cover": int(cover_granted),
                    "rides_completed": int(rider["rides_completed"]) + 1,
                }
                self.client.table("riders").update(updated_fields).eq("id", safe_id).execute()
                txn_row = {
                    "id": txn_id,
                    "rider_id": safe_id,
                    "ride_earning": ride_earning,
                    "premium_deducted": deduction,
                    "risk_level": risk_level,
                    "cover_granted": cover_granted,
                    "created_at": now_iso,
                }
                self.client.table("micro_transactions").insert(txn_row).execute()
                return (
                    self._normalize_rider({**rider, **updated_fields}),
                    self._normalize_txn(txn_row),
                )

            return await asyncio.to_thread(_supa_exec)

        def _sqlite_exec():
            with self._connect_sqlite() as conn:
                conn.execute("BEGIN IMMEDIATE")
                row = conn.execute("SELECT * FROM riders WHERE id = ?", (safe_id,)).fetchone()
                if not row:
                    conn.rollback()
                    return None
                rider = dict(row)
                new_earnings = round(float(rider["total_earnings"]) + ride_earning, 2)
                new_premium = round(float(rider["total_premium_paid"]) + deduction, 2)
                new_rides = int(rider["rides_completed"]) + 1
                conn.execute(
                    """
                    UPDATE riders
                    SET total_earnings = ?, total_premium_paid = ?, active_cover = ?, rides_completed = ?
                    WHERE id = ?
                    """,
                    (new_earnings, new_premium, int(cover_granted), new_rides, safe_id),
                )
                conn.execute(
                    """
                    INSERT INTO micro_transactions (
                        id, rider_id, ride_earning, premium_deducted,
                        risk_level, cover_granted, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (txn_id, safe_id, ride_earning, deduction, risk_level, int(cover_granted), now_iso),
                )
                conn.commit()
                updated_rider = self._normalize_rider(
                    {
                        **rider,
                        "total_earnings": new_earnings,
                        "total_premium_paid": new_premium,
                        "active_cover": int(cover_granted),
                        "rides_completed": new_rides,
                    }
                )
                txn = self._normalize_txn(
                    {
                        "id": txn_id,
                        "rider_id": safe_id,
                        "ride_earning": ride_earning,
                        "premium_deducted": deduction,
                        "risk_level": risk_level,
                        "cover_granted": int(cover_granted),
                        "created_at": now_iso,
                    }
                )
                return updated_rider, txn

        return await asyncio.to_thread(_sqlite_exec)

    async def mark_policy_settled(self, rider_id: str) -> dict[str, Any] | None:
        """Transition a rider's policy_status from ACTIVE to CLAIM_SETTLED."""
        safe_id = validate_identifier(rider_id, "rider_id")

        if self.mongo_db is not None:
            def _mongo_exec():
                updated = self.mongo_db["riders"].find_one_and_update(
                    {"id": safe_id},
                    {"$set": {"policy_status": "CLAIM_SETTLED"}},
                    projection={"_id": 0},
                    return_document=ReturnDocument.AFTER,
                )
                return self._normalize_rider(updated) if updated else None

            return await asyncio.to_thread(_mongo_exec)

        if self.client is not None:
            def _supa_exec():
                res = (
                    self.client.table("riders")
                    .update({"policy_status": "CLAIM_SETTLED"})
                    .eq("id", safe_id)
                    .execute()
                )
                if res.data:
                    return self._normalize_rider(res.data[0])
                fetched = self.client.table("riders").select("*").eq("id", safe_id).execute()
                return self._normalize_rider(fetched.data[0]) if fetched.data else None

            return await asyncio.to_thread(_supa_exec)

        def _sqlite_exec():
            with self._connect_sqlite() as conn:
                conn.execute("BEGIN IMMEDIATE")
                cur = conn.execute(
                    "UPDATE riders SET policy_status = 'CLAIM_SETTLED' WHERE id = ?",
                    (safe_id,),
                )
                if cur.rowcount == 0:
                    conn.rollback()
                    return None
                row = conn.execute("SELECT * FROM riders WHERE id = ?", (safe_id,)).fetchone()
                conn.commit()
                return self._normalize_rider(dict(row)) if row else None

        return await asyncio.to_thread(_sqlite_exec)

    async def insert_claim(self, claim: dict[str, Any]) -> dict[str, Any]:
        now_iso = claim.get("created_at") or datetime.now(timezone.utc).isoformat()
        payload = {**claim, "created_at": now_iso}
        doc = self._normalize_claim(payload)

        if self.mongo_db is not None:
            def _mongo_exec():
                self.mongo_db["claims"].insert_one(dict(doc))
                return doc

            return await asyncio.to_thread(_mongo_exec)

        if self.client is not None:
            def _supa_exec():
                res = self.client.table("claims").insert(dict(doc)).execute()
                return res.data[0] if res.data else dict(doc)

            created = await asyncio.to_thread(_supa_exec)
            return self._normalize_claim(created)

        def _sqlite_exec():
            with self._connect_sqlite() as conn:
                conn.execute("BEGIN IMMEDIATE")
                conn.execute(
                    """
                    INSERT INTO claims (
                        id, rider_id, rider_name, nominee_name,
                        claim_type, incident_date, beneficiary_name, upi_reference,
                        payout_amount, ai_verification, status, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        doc["id"],
                        doc["rider_id"],
                        doc["rider_name"],
                        doc["nominee_name"],
                        doc["claim_type"],
                        doc["incident_date"],
                        doc["beneficiary_name"],
                        doc["upi_reference"],
                        doc["payout_amount"],
                        doc["ai_verification"],
                        doc["status"],
                        doc["created_at"],
                    ),
                )
                conn.commit()
            return doc

        return await asyncio.to_thread(_sqlite_exec)

    async def get_rider_transactions(self, rider_id: str, limit: int = 20) -> list[dict[str, Any]]:
        safe_id = validate_identifier(rider_id, "rider_id")

        if self.mongo_db is not None:
            def _mongo_exec():
                cursor = (
                    self.mongo_db["micro_transactions"]
                    .find({"rider_id": safe_id}, {"_id": 0})
                    .sort("created_at", DESCENDING)
                    .limit(limit)
                )
                return [self._normalize_txn(row) for row in cursor]

            return await asyncio.to_thread(_mongo_exec)

        if self.client is not None:
            def _supa_exec():
                res = (
                    self.client.table("micro_transactions")
                    .select("*")
                    .eq("rider_id", safe_id)
                    .order("created_at", desc=True)
                    .limit(limit)
                    .execute()
                )
                return [self._normalize_txn(r) for r in (res.data or [])]

            return await asyncio.to_thread(_supa_exec)

        def _sqlite_exec():
            with self._connect_sqlite() as conn:
                rows = conn.execute(
                    "SELECT * FROM micro_transactions WHERE rider_id = ? ORDER BY created_at DESC LIMIT ?",
                    (safe_id, limit),
                ).fetchall()
                return [self._normalize_txn(dict(r)) for r in rows]

        return await asyncio.to_thread(_sqlite_exec)

    async def get_dashboard_data(self) -> dict[str, Any]:
        if self.mongo_db is not None:
            def _mongo_exec():
                riders = list(
                    self.mongo_db["riders"]
                    .find({}, {"_id": 0})
                    .sort("created_at", DESCENDING)
                )
                txns = list(
                    self.mongo_db["micro_transactions"]
                    .find({}, {"_id": 0})
                    .sort("created_at", DESCENDING)
                    .limit(20)
                )
                all_txn_meta = list(
                    self.mongo_db["micro_transactions"].find({}, {"_id": 0, "risk_level": 1})
                )
                claims = list(
                    self.mongo_db["claims"]
                    .find({}, {"_id": 0})
                    .sort("created_at", DESCENDING)
                )
                return {
                    "riders": [self._normalize_rider(r) for r in riders],
                    "transactions": [self._normalize_txn(t) for t in txns],
                    "claims": [self._normalize_claim(c) for c in claims],
                    "total_transactions": len(all_txn_meta),
                    "high_risk_shifts": sum(
                        1 for t in all_txn_meta if "HIGH" in str(t.get("risk_level") or "").upper()
                    ),
                }

            return await asyncio.to_thread(_mongo_exec)

        if self.client is not None:
            def _supa_exec():
                riders = (
                    self.client.table("riders")
                    .select("*")
                    .order("created_at", desc=True)
                    .execute()
                    .data
                    or []
                )
                txns = (
                    self.client.table("micro_transactions")
                    .select("*")
                    .order("created_at", desc=True)
                    .limit(20)
                    .execute()
                    .data
                    or []
                )
                all_txn_meta = (
                    self.client.table("micro_transactions")
                    .select("risk_level")
                    .execute()
                    .data
                    or []
                )
                claims = (
                    self.client.table("claims")
                    .select("*")
                    .order("created_at", desc=True)
                    .execute()
                    .data
                    or []
                )
                return {
                    "riders": [self._normalize_rider(r) for r in riders],
                    "transactions": [self._normalize_txn(t) for t in txns],
                    "claims": [self._normalize_claim(c) for c in claims],
                    "total_transactions": len(all_txn_meta),
                    "high_risk_shifts": sum(
                        1 for t in all_txn_meta if "HIGH" in str(t.get("risk_level") or "").upper()
                    ),
                }

            return await asyncio.to_thread(_supa_exec)

        def _sqlite_exec():
            with self._connect_sqlite() as conn:
                riders = conn.execute("SELECT * FROM riders ORDER BY created_at DESC").fetchall()
                txns = conn.execute(
                    "SELECT * FROM micro_transactions ORDER BY created_at DESC LIMIT 20"
                ).fetchall()
                txn_stats = conn.execute(
                    """
                    SELECT
                        COUNT(*) AS total_cnt,
                        COALESCE(SUM(CASE WHEN UPPER(risk_level) LIKE '%HIGH%' THEN 1 ELSE 0 END), 0) AS high_cnt
                    FROM micro_transactions
                    """
                ).fetchone()
                claims = conn.execute("SELECT * FROM claims ORDER BY created_at DESC").fetchall()
                return {
                    "riders": [self._normalize_rider(dict(r)) for r in riders],
                    "transactions": [self._normalize_txn(dict(t)) for t in txns],
                    "claims": [self._normalize_claim(dict(c)) for c in claims],
                    "total_transactions": int(txn_stats["total_cnt"] if txn_stats else 0),
                    "high_risk_shifts": int(txn_stats["high_cnt"] if txn_stats else 0),
                }

        return await asyncio.to_thread(_sqlite_exec)
