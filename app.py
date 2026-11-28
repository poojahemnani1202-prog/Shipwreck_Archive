import json
import sqlite3
import time
from flask import Flask, jsonify, render_template, request
from db import IS_POSTGRES, get_connection, init_db

app = Flask(__name__)

# Complete schema metadata mirroring shipwreckarchive.sql and the ER diagram
SCHEMA_META = {
    "Locations": {
        "pk": ["location_id"],
        "label": "Locations",
        "er_type": "entity",
        "description": "Geographic dive sites, sea regions, depths, and underwater visibility conditions.",
        "columns": [
            {"name": "location_id", "type": "integer", "pk": True, "auto": True},
            {"name": "sea_region", "type": "text", "required": True},
            {"name": "country_jurisdiction", "type": "text"},
            {"name": "latitude", "type": "number", "step": "0.000001"},
            {"name": "longitude", "type": "number", "step": "0.000001"},
            {"name": "depth_meters", "type": "number", "step": "0.01"},
            {"name": "water_temp_avg_c", "type": "number", "step": "0.1"},
            {"name": "visibility_rating", "type": "enum", "options": ["poor", "moderate", "good", "excellent"]},
        ],
    },
    "Organizations": {
        "pk": ["org_id"],
        "label": "Organizations",
        "er_type": "entity",
        "description": "Museums, universities, regulatory bodies, and conservation institutions.",
        "columns": [
            {"name": "org_id", "type": "integer", "pk": True, "auto": True},
            {"name": "name", "type": "text", "required": True},
            {"name": "org_type", "type": "enum", "options": ["museum", "university", "government", "private", "ngo"]},
            {"name": "country", "type": "text"},
            {"name": "contact_email", "type": "text"},
            {"name": "established_year", "type": "integer"},
        ],
    },
    "Wrecks": {
        "pk": ["wreck_id"],
        "label": "Wrecks",
        "er_type": "entity",
        "description": "Core shipwreck registry with sinking history, discovery dates, and protection status.",
        "columns": [
            {"name": "wreck_id", "type": "integer", "pk": True, "auto": True},
            {"name": "name", "type": "text", "required": True},
            {"name": "ship_type", "type": "text"},
            {"name": "nationality", "type": "text"},
            {"name": "sinking_date", "type": "text", "placeholder": "YYYY-MM-DD"},
            {"name": "cause_of_sinking", "type": "text"},
            {"name": "discovery_date", "type": "date"},
            {"name": "location_id", "type": "fk", "ref_table": "Locations", "ref_col": "location_id", "ref_label": "sea_region"},
            {"name": "historical_significance", "type": "textarea"},
            {"name": "status", "type": "enum", "options": ["undiscovered", "located", "protected", "partially_salvaged", "fully_salvaged"]},
        ],
    },
    "Vessels_History": {
        "pk": ["vessel_id"],
        "label": "Vessels_History",
        "er_type": "entity",
        "description": "1:1 original vessel specifications: shipyard builder, tonnage, class, and original purpose.",
        "columns": [
            {"name": "vessel_id", "type": "integer", "pk": True, "auto": True},
            {"name": "wreck_id", "type": "fk", "required": True, "unique": True, "ref_table": "Wrecks", "ref_col": "wreck_id", "ref_label": "name"},
            {"name": "builder", "type": "text"},
            {"name": "launch_date", "type": "text", "placeholder": "YYYY-MM-DD"},
            {"name": "ship_class", "type": "text"},
            {"name": "tonnage", "type": "number", "step": "0.01"},
            {"name": "crew_capacity", "type": "integer"},
            {"name": "flag_country", "type": "text"},
            {"name": "purpose", "type": "enum", "options": ["military", "cargo", "passenger", "fishing", "exploration"]},
        ],
    },
    "Divers": {
        "pk": ["diver_id"],
        "label": "Divers",
        "er_type": "entity",
        "description": "Certified maritime archaeologists, saturation divers, ROV pilots, and safety specialists.",
        "columns": [
            {"name": "diver_id", "type": "integer", "pk": True, "auto": True},
            {"name": "name", "type": "text", "required": True},
            {"name": "certification_level", "type": "text"},
            {"name": "certifying_body", "type": "text"},
            {"name": "org_id", "type": "fk", "ref_table": "Organizations", "ref_col": "org_id", "ref_label": "name"},
            {"name": "years_experience", "type": "integer"},
            {"name": "specialization", "type": "text"},
        ],
    },
    "Permits": {
        "pk": ["permit_id"],
        "label": "Permits",
        "er_type": "entity",
        "description": "Legal authorization permits issued by organizations for specific wreck surveys or excavations.",
        "columns": [
            {"name": "permit_id", "type": "integer", "pk": True, "auto": True},
            {"name": "issuing_org_id", "type": "fk", "required": True, "ref_table": "Organizations", "ref_col": "org_id", "ref_label": "name"},
            {"name": "wreck_id", "type": "fk", "required": True, "ref_table": "Wrecks", "ref_col": "wreck_id", "ref_label": "name"},
            {"name": "permit_type", "type": "text"},
            {"name": "issue_date", "type": "date", "required": True},
            {"name": "expiry_date", "type": "date", "required": True},
            {"name": "restrictions", "type": "textarea"},
            {"name": "approval_status", "type": "enum", "options": ["pending", "approved", "rejected", "expired"]},
        ],
    },
    "Expeditions": {
        "pk": ["expedition_id"],
        "label": "Expeditions",
        "er_type": "entity",
        "description": "Field dive & ROV operations targeting a wreck under a permit and lead diver.",
        "columns": [
            {"name": "expedition_id", "type": "integer", "pk": True, "auto": True},
            {"name": "wreck_id", "type": "fk", "required": True, "ref_table": "Wrecks", "ref_col": "wreck_id", "ref_label": "name"},
            {"name": "permit_id", "type": "fk", "ref_table": "Permits", "ref_col": "permit_id", "ref_label": "permit_type"},
            {"name": "lead_diver_id", "type": "fk", "ref_table": "Divers", "ref_col": "diver_id", "ref_label": "name"},
            {"name": "start_date", "type": "date", "required": True},
            {"name": "end_date", "type": "date"},
            {"name": "objective", "type": "text"},
            {"name": "budget", "type": "number", "step": "0.01"},
            {"name": "weather_conditions", "type": "text"},
            {"name": "status", "type": "enum", "options": ["planned", "ongoing", "completed", "aborted"]},
        ],
    },
    "Expedition_Divers": {
        "pk": ["expedition_id", "diver_id"],
        "label": "Expedition_Divers",
        "er_type": "weak_associative",
        "description": "Associative entity mapping divers to expeditions with role assignments and logged dive hours.",
        "columns": [
            {"name": "expedition_id", "type": "fk", "pk": True, "required": True, "ref_table": "Expeditions", "ref_col": "expedition_id", "ref_label": "objective"},
            {"name": "diver_id", "type": "fk", "pk": True, "required": True, "ref_table": "Divers", "ref_col": "diver_id", "ref_label": "name"},
            {"name": "role", "type": "enum", "options": ["lead", "support", "photographer", "safety", "archaeologist"]},
            {"name": "hours_logged", "type": "number", "step": "0.5"},
        ],
    },
    "Artifacts": {
        "pk": ["artifact_id"],
        "label": "Artifacts",
        "er_type": "entity",
        "description": "Cataloged objects recovered from shipwrecks, with material and recovery condition.",
        "columns": [
            {"name": "artifact_id", "type": "integer", "pk": True, "auto": True},
            {"name": "wreck_id", "type": "fk", "required": True, "ref_table": "Wrecks", "ref_col": "wreck_id", "ref_label": "name"},
            {"name": "expedition_id", "type": "fk", "ref_table": "Expeditions", "ref_col": "expedition_id", "ref_label": "objective"},
            {"name": "name", "type": "text", "required": True},
            {"name": "category", "type": "text"},
            {"name": "material", "type": "text"},
            {"name": "condition_on_recovery", "type": "enum", "options": ["excellent", "good", "fair", "poor", "fragmentary"]},
            {"name": "estimated_age_years", "type": "integer"},
            {"name": "recovery_date", "type": "date"},
        ],
    },
    "Artifact_Custody": {
        "pk": ["custody_id"],
        "label": "Artifact_Custody",
        "er_type": "entity",
        "description": "Chain-of-custody transfers tracking artifacts across museums and conservation labs.",
        "columns": [
            {"name": "custody_id", "type": "integer", "pk": True, "auto": True},
            {"name": "artifact_id", "type": "fk", "required": True, "ref_table": "Artifacts", "ref_col": "artifact_id", "ref_label": "name"},
            {"name": "org_id", "type": "fk", "required": True, "ref_table": "Organizations", "ref_col": "org_id", "ref_label": "name"},
            {"name": "transfer_date", "type": "date", "required": True},
            {"name": "storage_location", "type": "text"},
            {"name": "custody_type", "type": "enum", "options": ["permanent", "on_loan", "research", "conservation"]},
            {"name": "condition_notes", "type": "textarea"},
        ],
    },
    "Condition_Surveys": {
        "pk": ["survey_id"],
        "label": "Condition_Surveys",
        "er_type": "entity",
        "description": "Longitudinal structural integrity ratings (1–10) and environmental degradation logs.",
        "columns": [
            {"name": "survey_id", "type": "integer", "pk": True, "auto": True},
            {"name": "wreck_id", "type": "fk", "required": True, "ref_table": "Wrecks", "ref_col": "wreck_id", "ref_label": "name"},
            {"name": "surveyed_by", "type": "fk", "ref_table": "Divers", "ref_col": "diver_id", "ref_label": "name"},
            {"name": "survey_date", "type": "date", "required": True},
            {"name": "structural_integrity_rating", "type": "integer", "min": 1, "max": 10},
            {"name": "marine_growth_level", "type": "enum", "options": ["none", "light", "moderate", "heavy"]},
            {"name": "degradation_notes", "type": "textarea"},
            {"name": "threat_factors", "type": "text"},
        ],
    },
    "Expedition_Findings": {
        "pk": ["finding_id"],
        "label": "Expedition_Findings",
        "er_type": "entity",
        "description": "In-situ discoveries logged during expeditions with GPS markers, photo refs, and significance.",
        "columns": [
            {"name": "finding_id", "type": "integer", "pk": True, "auto": True},
            {"name": "expedition_id", "type": "fk", "required": True, "ref_table": "Expeditions", "ref_col": "expedition_id", "ref_label": "objective"},
            {"name": "finding_date", "type": "date", "required": True},
            {"name": "description", "type": "textarea"},
            {"name": "gps_marker", "type": "text"},
            {"name": "photo_reference", "type": "text"},
            {"name": "significance_level", "type": "enum", "options": ["minor", "notable", "major", "historic"]},
        ],
    },
}

PRESET_QUERIES = [
    {
        "id": "q1",
        "title": "1. Wrecks with Location & Status",
        "description": "List all wrecks joined with their sea region, jurisdiction, depth, and current status.",
        "sql": """SELECT w.wreck_id, w.name AS wreck_name, w.ship_type, w.sinking_date,
       l.sea_region, l.country_jurisdiction, l.depth_meters, w.status
FROM Wrecks w
LEFT JOIN Locations l ON w.location_id = l.location_id
ORDER BY l.depth_meters DESC;""",
    },
    {
        "id": "q2",
        "title": "2. Wrecks Under Active Approved Permit",
        "description": "Find wrecks currently covered by an approved permit whose expiry date has not passed.",
        "sql": """SELECT w.name AS wreck_name, p.permit_id, p.permit_type,
       o.name AS issuing_organization, p.issue_date, p.expiry_date, p.approval_status
FROM Permits p
JOIN Wrecks w ON p.wreck_id = w.wreck_id
JOIN Organizations o ON p.issuing_org_id = o.org_id
WHERE p.approval_status = 'approved'
  AND p.expiry_date >= CURRENT_DATE
ORDER BY p.expiry_date;""",
    },
    {
        "id": "q3",
        "title": "3. Artifacts in Custody by Organization",
        "description": "Retrieve artifacts along with their custody organization, transfer date, and storage location.",
        "sql": """SELECT o.name AS organization, a.name AS artifact_name, a.category,
       ac.custody_type, ac.transfer_date, ac.storage_location
FROM Artifact_Custody ac
JOIN Artifacts a ON ac.artifact_id = a.artifact_id
JOIN Organizations o ON ac.org_id = o.org_id
ORDER BY o.name, ac.transfer_date DESC;""",
    },
    {
        "id": "q4",
        "title": "4. Structural Condition Trend Over Time",
        "description": "Track structural integrity ratings (1-10) across repeated surveys for each wreck.",
        "sql": """SELECT w.name AS wreck_name, cs.survey_date, cs.structural_integrity_rating,
       cs.marine_growth_level, d.name AS surveyed_by, cs.threat_factors
FROM Condition_Surveys cs
JOIN Wrecks w ON cs.wreck_id = w.wreck_id
LEFT JOIN Divers d ON cs.surveyed_by = d.diver_id
ORDER BY w.name, cs.survey_date ASC;""",
    },
    {
        "id": "q5",
        "title": "5. Divers Assigned to More Than One Expedition",
        "description": "Identify multi-expedition divers using GROUP BY and HAVING COUNT > 1.",
        "sql": """SELECT d.diver_id, d.name AS diver_name, d.specialization,
       COUNT(ed.expedition_id) AS expedition_count,
       ROUND(SUM(ed.hours_logged), 1) AS total_hours
FROM Divers d
JOIN Expedition_Divers ed ON d.diver_id = ed.diver_id
GROUP BY d.diver_id, d.name, d.specialization
HAVING COUNT(ed.expedition_id) > 1
ORDER BY expedition_count DESC, total_hours DESC;""",
    },
    {
        "id": "q6",
        "title": "6. Artifact Count Recovered per Wreck",
        "description": "Aggregate recovered artifact counts across every registered shipwreck.",
        "sql": """SELECT w.wreck_id, w.name AS wreck_name, COUNT(a.artifact_id) AS artifact_count
FROM Wrecks w
LEFT JOIN Artifacts a ON w.wreck_id = a.wreck_id
GROUP BY w.wreck_id, w.name
ORDER BY artifact_count DESC;""",
    },
    {
        "id": "q7",
        "title": "7. Total Diver Hours Logged per Expedition",
        "description": "Calculate crew size and cumulative logged hours for each expedition.",
        "sql": """SELECT e.expedition_id, w.name AS wreck_name, e.objective, e.status,
       COUNT(ed.diver_id) AS crew_size,
       COALESCE(ROUND(SUM(ed.hours_logged), 1), 0) AS total_diver_hours
FROM Expeditions e
JOIN Wrecks w ON e.wreck_id = w.wreck_id
LEFT JOIN Expedition_Divers ed ON e.expedition_id = ed.expedition_id
GROUP BY e.expedition_id, w.name, e.objective, e.status
ORDER BY total_diver_hours DESC;""",
    },
    {
        "id": "q8",
        "title": "8. Wrecks Without a Completed Expedition",
        "description": "Find wrecks that have not yet had any expedition reach 'completed' status.",
        "sql": """SELECT w.wreck_id, w.name AS wreck_name, w.status
FROM Wrecks w
WHERE NOT EXISTS (
    SELECT 1 FROM Expeditions e
    WHERE e.wreck_id = w.wreck_id AND e.status = 'completed'
);""",
    },
    {
        "id": "q9",
        "title": "9. Major & Historic Expedition Findings",
        "description": "Retrieve high-significance findings with wreck name, GPS marker, and photo reference.",
        "sql": """SELECT ef.finding_id, w.name AS wreck_name, ef.finding_date,
       ef.significance_level, ef.gps_marker, ef.photo_reference, ef.description
FROM Expedition_Findings ef
JOIN Expeditions e ON ef.expedition_id = e.expedition_id
JOIN Wrecks w ON e.wreck_id = w.wreck_id
WHERE ef.significance_level IN ('major', 'historic')
ORDER BY ef.finding_date DESC;""",
    },
    {
        "id": "q10",
        "title": "10. Organizations Holding the Most Artifacts",
        "description": "Rank institutions by distinct artifacts held in custody records.",
        "sql": """SELECT o.org_id, o.name AS organization, o.org_type, o.country,
       COUNT(DISTINCT ac.artifact_id) AS artifacts_held
FROM Organizations o
LEFT JOIN Artifact_Custody ac ON o.org_id = ac.org_id
GROUP BY o.org_id, o.name, o.org_type, o.country
ORDER BY artifacts_held DESC;""",
    },
]


def _rows_to_dicts(rows):
    return [dict(r) for r in rows]


def _coerce_value(col_meta, raw_val):
    if raw_val is None or raw_val == "":
        return None
    ctype = col_meta["type"]
    if ctype in ("integer", "fk") and col_meta.get("ref_col") != "str":
        return int(raw_val)
    if ctype == "number":
        return float(raw_val)
    return str(raw_val)


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/schema")
def api_schema():
    conn = get_connection()
    try:
        counts = {}
        fk_options = {}
        for tname in SCHEMA_META:
            counts[tname] = conn.execute(f"SELECT COUNT(*) AS cnt FROM {tname}").fetchone()["cnt"]
        # Preload human-readable lookup options for FK dropdowns
        for tname, meta in SCHEMA_META.items():
            pk_col = meta["pk"][0]
            if len(meta["pk"]) == 1:
                label_col = next(
                    (c["name"] for c in meta["columns"] if c["name"] in ("name", "sea_region", "objective", "permit_type", "description")),
                    pk_col,
                )
                rows = conn.execute(f"SELECT {pk_col} AS id, {label_col} AS label FROM {tname} ORDER BY {pk_col}").fetchall()
                fk_options[tname] = [{"id": r["id"], "label": f"#{r['id']} — {r['label']}"} for r in rows]
        return jsonify({
            "engine": "PostgreSQL" if IS_POSTGRES else "SQLite",
            "tables": SCHEMA_META,
            "counts": counts,
            "fk_options": fk_options,
        })
    finally:
        conn.close()


@app.route("/api/overview")
def api_overview():
    conn = get_connection()
    try:
        kpis = {
            "wrecks": conn.execute("SELECT COUNT(*) AS cnt FROM Wrecks").fetchone()["cnt"],
            "active_permits": conn.execute("SELECT COUNT(*) AS cnt FROM Permits WHERE approval_status = 'approved'").fetchone()["cnt"],
            "expeditions": conn.execute("SELECT COUNT(*) AS cnt FROM Expeditions").fetchone()["cnt"],
            "artifacts": conn.execute("SELECT COUNT(*) AS cnt FROM Artifacts").fetchone()["cnt"],
            "dive_hours": round(float(conn.execute("SELECT COALESCE(SUM(hours_logged),0) AS cnt FROM Expedition_Divers").fetchone()["cnt"]), 1),
            "surveys": conn.execute("SELECT COUNT(*) AS cnt FROM Condition_Surveys").fetchone()["cnt"],
            "divers": conn.execute("SELECT COUNT(*) AS cnt FROM Divers").fetchone()["cnt"],
            "findings": conn.execute("SELECT COUNT(*) AS cnt FROM Expedition_Findings").fetchone()["cnt"],
        }

        wrecks_geo = _rows_to_dicts(conn.execute("""
            SELECT w.wreck_id, w.name, w.ship_type, w.sinking_date, w.status, w.nationality,
                   l.sea_region, l.country_jurisdiction, l.latitude, l.longitude, l.depth_meters,
                   l.visibility_rating, vh.tonnage, vh.purpose,
                   (SELECT COUNT(*) FROM Artifacts a WHERE a.wreck_id = w.wreck_id) AS artifact_count,
                   (SELECT COUNT(*) FROM Expeditions e WHERE e.wreck_id = w.wreck_id) AS expedition_count,
                   (SELECT cs.structural_integrity_rating FROM Condition_Surveys cs
                    WHERE cs.wreck_id = w.wreck_id ORDER BY cs.survey_date DESC LIMIT 1) AS latest_integrity
            FROM Wrecks w
            LEFT JOIN Locations l ON w.location_id = l.location_id
            LEFT JOIN Vessels_History vh ON w.wreck_id = vh.wreck_id
            ORDER BY l.depth_meters DESC
        """).fetchall())

        status_breakdown = _rows_to_dicts(conn.execute("""
            SELECT status, COUNT(*) AS count FROM Wrecks GROUP BY status
        """).fetchall())

        survey_trends = _rows_to_dicts(conn.execute("""
            SELECT w.wreck_id, w.name AS wreck_name, cs.survey_date, cs.structural_integrity_rating, cs.marine_growth_level
            FROM Condition_Surveys cs
            JOIN Wrecks w ON cs.wreck_id = w.wreck_id
            ORDER BY cs.survey_date ASC
        """).fetchall())

        custody_by_org = _rows_to_dicts(conn.execute("""
            SELECT o.name, o.org_type, COUNT(DISTINCT ac.artifact_id) AS artifact_count
            FROM Organizations o
            LEFT JOIN Artifact_Custody ac ON o.org_id = ac.org_id
            GROUP BY o.org_id, o.name, o.org_type
            ORDER BY artifact_count DESC
        """).fetchall())

        recent_findings = _rows_to_dicts(conn.execute("""
            SELECT ef.finding_id, ef.finding_date, ef.significance_level, ef.description,
                   ef.gps_marker, ef.photo_reference, w.name AS wreck_name, w.wreck_id
            FROM Expedition_Findings ef
            JOIN Expeditions e ON ef.expedition_id = e.expedition_id
            JOIN Wrecks w ON e.wreck_id = w.wreck_id
            ORDER BY ef.finding_date DESC
            LIMIT 6
        """).fetchall())

        return jsonify({
            "kpis": kpis,
            "wrecks": wrecks_geo,
            "status_breakdown": status_breakdown,
            "survey_trends": survey_trends,
            "custody_by_org": custody_by_org,
            "recent_findings": recent_findings,
        })
    finally:
        conn.close()


@app.route("/api/wrecks")
def api_wrecks():
    q = request.args.get("q", "").strip().lower()
    status = request.args.get("status", "").strip()
    conn = get_connection()
    try:
        rows = _rows_to_dicts(conn.execute("""
            SELECT w.*, l.sea_region, l.country_jurisdiction, l.latitude, l.longitude,
                   l.depth_meters, l.water_temp_avg_c, l.visibility_rating,
                   vh.builder, vh.launch_date, vh.ship_class, vh.tonnage, vh.crew_capacity, vh.purpose,
                   (SELECT COUNT(*) FROM Artifacts a WHERE a.wreck_id = w.wreck_id) AS artifact_count,
                   (SELECT COUNT(*) FROM Expeditions e WHERE e.wreck_id = w.wreck_id) AS expedition_count,
                   (SELECT COUNT(*) FROM Permits p WHERE p.wreck_id = w.wreck_id AND p.approval_status='approved') AS approved_permits,
                   (SELECT cs.structural_integrity_rating FROM Condition_Surveys cs
                    WHERE cs.wreck_id = w.wreck_id ORDER BY cs.survey_date DESC LIMIT 1) AS latest_integrity
            FROM Wrecks w
            LEFT JOIN Locations l ON w.location_id = l.location_id
            LEFT JOIN Vessels_History vh ON w.wreck_id = vh.wreck_id
            ORDER BY w.wreck_id
        """).fetchall())
        if q:
            rows = [
                r for r in rows
                if q in (r["name"] or "").lower()
                or q in (r["ship_type"] or "").lower()
                or q in (r["sea_region"] or "").lower()
                or q in (r["nationality"] or "").lower()
            ]
        if status:
            rows = [r for r in rows if r["status"] == status]
        return jsonify(rows)
    finally:
        conn.close()


@app.route("/api/wrecks/<int:wreck_id>")
def api_wreck_detail(wreck_id):
    conn = get_connection()
    try:
        wreck = conn.execute("""
            SELECT w.*, l.sea_region, l.country_jurisdiction, l.latitude, l.longitude,
                   l.depth_meters, l.water_temp_avg_c, l.visibility_rating
            FROM Wrecks w
            LEFT JOIN Locations l ON w.location_id = l.location_id
            WHERE w.wreck_id = ?
        """, (wreck_id,)).fetchone()
        if not wreck:
            return jsonify({"error": "Wreck not found"}), 404

        vessel = conn.execute("SELECT * FROM Vessels_History WHERE wreck_id = ?", (wreck_id,)).fetchone()
        permits = _rows_to_dicts(conn.execute("""
            SELECT p.*, o.name AS issuing_org_name, o.org_type
            FROM Permits p
            JOIN Organizations o ON p.issuing_org_id = o.org_id
            WHERE p.wreck_id = ?
            ORDER BY p.issue_date DESC
        """, (wreck_id,)).fetchall())

        expeditions = _rows_to_dicts(conn.execute("""
            SELECT e.*, d.name AS lead_diver_name,
                   (SELECT COUNT(*) FROM Expedition_Divers ed WHERE ed.expedition_id = e.expedition_id) AS crew_count,
                   (SELECT COALESCE(SUM(ed.hours_logged), 0) FROM Expedition_Divers ed WHERE ed.expedition_id = e.expedition_id) AS total_hours
            FROM Expeditions e
            LEFT JOIN Divers d ON e.lead_diver_id = d.diver_id
            WHERE e.wreck_id = ?
            ORDER BY e.start_date DESC
        """, (wreck_id,)).fetchall())

        artifacts = _rows_to_dicts(conn.execute("""
            SELECT a.*,
                   (SELECT o.name FROM Artifact_Custody ac
                    JOIN Organizations o ON ac.org_id = o.org_id
                    WHERE ac.artifact_id = a.artifact_id
                    ORDER BY ac.transfer_date DESC LIMIT 1) AS current_custodian
            FROM Artifacts a
            WHERE a.wreck_id = ?
            ORDER BY a.recovery_date DESC
        """, (wreck_id,)).fetchall())

        surveys = _rows_to_dicts(conn.execute("""
            SELECT cs.*, d.name AS diver_name
            FROM Condition_Surveys cs
            LEFT JOIN Divers d ON cs.surveyed_by = d.diver_id
            WHERE cs.wreck_id = ?
            ORDER BY cs.survey_date ASC
        """, (wreck_id,)).fetchall())

        findings = _rows_to_dicts(conn.execute("""
            SELECT ef.*, e.objective AS expedition_objective
            FROM Expedition_Findings ef
            JOIN Expeditions e ON ef.expedition_id = e.expedition_id
            WHERE e.wreck_id = ?
            ORDER BY ef.finding_date DESC
        """, (wreck_id,)).fetchall())

        return jsonify({
            "wreck": dict(wreck),
            "vessel_history": dict(vessel) if vessel else None,
            "permits": permits,
            "expeditions": expeditions,
            "artifacts": artifacts,
            "surveys": surveys,
            "findings": findings,
        })
    finally:
        conn.close()


@app.route("/api/operations")
def api_operations():
    """Joined operational views for Expeditions, Permits, Divers, and Artifacts/Custody."""
    conn = get_connection()
    try:
        expeditions = _rows_to_dicts(conn.execute("""
            SELECT e.*, w.name AS wreck_name, d.name AS lead_diver_name, p.permit_type, p.approval_status AS permit_status,
                   COALESCE((SELECT SUM(ed.hours_logged) FROM Expedition_Divers ed WHERE ed.expedition_id = e.expedition_id), 0) AS total_hours
            FROM Expeditions e
            JOIN Wrecks w ON e.wreck_id = w.wreck_id
            LEFT JOIN Divers d ON e.lead_diver_id = d.diver_id
            LEFT JOIN Permits p ON e.permit_id = p.permit_id
            ORDER BY e.start_date DESC
        """).fetchall())

        for exp in expeditions:
            exp["crew"] = _rows_to_dicts(conn.execute("""
                SELECT ed.*, d.name AS diver_name, d.specialization
                FROM Expedition_Divers ed
                JOIN Divers d ON ed.diver_id = d.diver_id
                WHERE ed.expedition_id = ?
            """, (exp["expedition_id"],)).fetchall())
            exp["findings"] = _rows_to_dicts(conn.execute("""
                SELECT * FROM Expedition_Findings WHERE expedition_id = ? ORDER BY finding_date DESC
            """, (exp["expedition_id"],)).fetchall())

        permits = _rows_to_dicts(conn.execute("""
            SELECT p.*, w.name AS wreck_name, o.name AS issuing_org_name
            FROM Permits p
            JOIN Wrecks w ON p.wreck_id = w.wreck_id
            JOIN Organizations o ON p.issuing_org_id = o.org_id
            ORDER BY p.issue_date DESC
        """).fetchall())

        divers = _rows_to_dicts(conn.execute("""
            SELECT d.*, o.name AS org_name,
                   (SELECT COUNT(*) FROM Expedition_Divers ed WHERE ed.diver_id = d.diver_id) AS expedition_count,
                   (SELECT COALESCE(SUM(ed.hours_logged), 0) FROM Expedition_Divers ed WHERE ed.diver_id = d.diver_id) AS total_hours
            FROM Divers d
            LEFT JOIN Organizations o ON d.org_id = o.org_id
            ORDER BY total_hours DESC
        """).fetchall())

        artifacts = _rows_to_dicts(conn.execute("""
            SELECT a.*, w.name AS wreck_name, e.objective AS expedition_objective
            FROM Artifacts a
            JOIN Wrecks w ON a.wreck_id = w.wreck_id
            LEFT JOIN Expeditions e ON a.expedition_id = e.expedition_id
            ORDER BY a.artifact_id DESC
        """).fetchall())

        for art in artifacts:
            art["custody_chain"] = _rows_to_dicts(conn.execute("""
                SELECT ac.*, o.name AS org_name, o.org_type, o.country
                FROM Artifact_Custody ac
                JOIN Organizations o ON ac.org_id = o.org_id
                WHERE ac.artifact_id = ?
                ORDER BY ac.transfer_date ASC
            """, (art["artifact_id"],)).fetchall())

        organizations = _rows_to_dicts(conn.execute("""
            SELECT o.*,
                   (SELECT COUNT(*) FROM Divers d WHERE d.org_id = o.org_id) AS diver_count,
                   (SELECT COUNT(*) FROM Permits p WHERE p.issuing_org_id = o.org_id) AS permit_count,
                   (SELECT COUNT(DISTINCT ac.artifact_id) FROM Artifact_Custody ac WHERE ac.org_id = o.org_id) AS artifact_count
            FROM Organizations o
            ORDER BY o.org_id
        """).fetchall())

        return jsonify({
            "expeditions": expeditions,
            "permits": permits,
            "divers": divers,
            "artifacts": artifacts,
            "organizations": organizations,
        })
    finally:
        conn.close()


@app.route("/api/tables/<table_name>", methods=["GET"])
def api_table_list(table_name):
    if table_name not in SCHEMA_META:
        return jsonify({"error": f"Unknown table: {table_name}"}), 404
    conn = get_connection()
    try:
        rows = _rows_to_dicts(conn.execute(f"SELECT * FROM {table_name}").fetchall())
        return jsonify({"table": table_name, "meta": SCHEMA_META[table_name], "rows": rows})
    finally:
        conn.close()


@app.route("/api/tables/<table_name>", methods=["POST"])
def api_table_insert(table_name):
    if table_name not in SCHEMA_META:
        return jsonify({"error": f"Unknown table: {table_name}"}), 404
    data = request.get_json(force=True) or {}
    meta = SCHEMA_META[table_name]
    insert_cols = [c for c in meta["columns"] if not c.get("auto")]
    cols_to_write = []
    vals = []
    try:
        for col in insert_cols:
            cname = col["name"]
            if cname in data:
                v = _coerce_value(col, data[cname])
                if col.get("required") and v is None:
                    return jsonify({"error": f"Field '{cname}' is required."}), 400
                cols_to_write.append(cname)
                vals.append(v)
            elif col.get("required"):
                return jsonify({"error": f"Field '{cname}' is required."}), 400

        placeholders = ", ".join(["?"] * len(cols_to_write))
        col_sql = ", ".join(cols_to_write)
        conn = get_connection()
        try:
            pk_cols = meta["pk"]
            if IS_POSTGRES and len(pk_cols) == 1:
                cur = conn.execute(
                    f"INSERT INTO {table_name} ({col_sql}) VALUES ({placeholders}) RETURNING {pk_cols[0]} AS id",
                    vals,
                )
                row = cur.fetchone()
                last_id = row["id"] if row else None
            else:
                cur = conn.execute(f"INSERT INTO {table_name} ({col_sql}) VALUES ({placeholders})", vals)
                last_id = cur.lastrowid
            conn.commit()
            return jsonify({"ok": True, "lastrowid": last_id}), 201
        except Exception as exc:
            return jsonify({"error": f"Database constraint violation: {exc}"}), 400
        finally:
            conn.close()
    except ValueError as exc:
        return jsonify({"error": f"Invalid field value: {exc}"}), 400


def _coerce_pks(meta, pk_parts):
    coerced = []
    for col_name, raw in zip(meta["pk"], pk_parts):
        col_meta = next(c for c in meta["columns"] if c["name"] == col_name)
        coerced.append(_coerce_value(col_meta, raw))
    return coerced


@app.route("/api/tables/<table_name>/<path:pk_val>", methods=["PUT"])
def api_table_update(table_name, pk_val):
    if table_name not in SCHEMA_META:
        return jsonify({"error": f"Unknown table: {table_name}"}), 404
    meta = SCHEMA_META[table_name]
    pk_cols = meta["pk"]
    pk_parts = pk_val.split("::")
    if len(pk_parts) != len(pk_cols):
        return jsonify({"error": "Invalid primary key format."}), 400

    data = request.get_json(force=True) or {}
    editable_cols = [c for c in meta["columns"] if not c.get("auto") and c["name"] not in pk_cols]
    sets = []
    vals = []
    try:
        for col in editable_cols:
            cname = col["name"]
            if cname in data:
                v = _coerce_value(col, data[cname])
                if col.get("required") and v is None:
                    return jsonify({"error": f"Field '{cname}' is required."}), 400
                sets.append(f"{cname} = ?")
                vals.append(v)
        if not sets:
            return jsonify({"error": "No updatable fields provided."}), 400
        where_clause = " AND ".join(f"{col} = ?" for col in pk_cols)
        vals.extend(_coerce_pks(meta, pk_parts))
        conn = get_connection()
        try:
            cur = conn.execute(f"UPDATE {table_name} SET {', '.join(sets)} WHERE {where_clause}", vals)
            conn.commit()
            if cur.rowcount == 0:
                return jsonify({"error": "Record not found."}), 404
            return jsonify({"ok": True})
        except Exception as exc:
            return jsonify({"error": f"Database constraint violation: {exc}"}), 400
        finally:
            conn.close()
    except ValueError as exc:
        return jsonify({"error": f"Invalid field value: {exc}"}), 400


@app.route("/api/tables/<table_name>/<path:pk_val>", methods=["DELETE"])
def api_table_delete(table_name, pk_val):
    if table_name not in SCHEMA_META:
        return jsonify({"error": f"Unknown table: {table_name}"}), 404
    meta = SCHEMA_META[table_name]
    pk_cols = meta["pk"]
    pk_parts = pk_val.split("::")
    if len(pk_parts) != len(pk_cols):
        return jsonify({"error": "Invalid primary key format."}), 400
    where_clause = " AND ".join(f"{col} = ?" for col in pk_cols)
    conn = get_connection()
    try:
        cur = conn.execute(f"DELETE FROM {table_name} WHERE {where_clause}", _coerce_pks(meta, pk_parts))
        conn.commit()
        if cur.rowcount == 0:
            return jsonify({"error": "Record not found."}), 404
        return jsonify({"ok": True})
    except Exception as exc:
        return jsonify({"error": f"Cannot delete record because another table references it: {exc}"}), 400
    finally:
        conn.close()


@app.route("/api/queries/presets")
def api_query_presets():
    return jsonify(PRESET_QUERIES)


@app.route("/api/queries/run", methods=["POST"])
def api_query_run():
    body = request.get_json(force=True) or {}
    sql = (body.get("sql") or "").strip()
    if not sql:
        return jsonify({"error": "SQL query cannot be empty."}), 400

    # Restrict console execution to read-only SELECT / WITH / PRAGMA queries
    lowered = sql.lstrip("(").lower()
    if not (lowered.startswith("select") or lowered.startswith("with") or lowered.startswith("pragma")):
        return jsonify({"error": "SQL Lab Console only allows read-only SELECT, WITH, or PRAGMA queries. Use the Database Studio for INSERT/UPDATE/DELETE."}), 400

    # Prevent stacked statements
    stripped_no_trailing = sql.rstrip("; \n\t\r")
    if ";" in stripped_no_trailing:
        return jsonify({"error": "Please run one SQL statement at a time."}), 400

    conn = get_connection()
    start = time.perf_counter()
    try:
        cur = conn.execute(sql)
        cols = [desc[0] for desc in cur.description] if cur.description else []
        dict_rows = cur.fetchall()
        rows = [[r[c] for c in cols] for r in dict_rows]
        elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
        return jsonify({"columns": cols, "rows": rows, "row_count": len(rows), "elapsed_ms": elapsed_ms})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400
    finally:
        conn.close()


@app.route("/api/reset-db", methods=["POST"])
def api_reset_db():
    init_db(force_reset=True)
    return jsonify({"ok": True})


if __name__ == "__main__":
    init_db(force_reset=False)
    app.run(host="127.0.0.1", port=5000, debug=False)
