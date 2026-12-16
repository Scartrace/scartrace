"""Generate the 120-record synthetic corpus and 5 sample Certificate-of-Conformance PDFs."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

ROOT_DIR = Path(__file__).resolve().parent.parent
PUBLIC_DIR = ROOT_DIR / "data" / "public"
SYNTH_DIR = ROOT_DIR / "data" / "synthetic"
COC_DIR = SYNTH_DIR / "coc_pdfs"


def _load_secom_sample_ids() -> tuple[list[str], list[str]]:
    stats_path = PUBLIC_DIR / "secom_stats.json"
    if not stats_path.exists():
        from backend.secom_analyzer import build_secom_stats

        stats = build_secom_stats()
    else:
        stats = json.loads(stats_path.read_text(encoding="utf-8"))
    fail_ids = [r["secom_ref_id"] for r in stats["sample_rows"] if r["label"] == "fail"]
    pass_ids = [r["secom_ref_id"] for r in stats["sample_rows"] if r["label"] == "pass"]
    return fail_ids, pass_ids


def build_suppliers() -> list[dict[str, Any]]:
    records = [
        {
            "supplier_id": "SUP-001",
            "name": "DeltaPack Technologies",
            "parent_holding": "Vanguard Micro Holdings",
            "aliases": ["Kestrel", "Kestrel Components", "Kestrel Distribution", "ALIAS-001"],
            "subcontractor_site": "DeltaPack Penang",
            "line": "L3",
            "risk_tier": "HIGH",
            "valid_from": "2024-06-01",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-002",
            "name": "NovaChip Devices",
            "parent_holding": "Aurelia Semiconductor Group",
            "aliases": ["Meridian Semi", "NovaChip Fab-2", "ALIAS-002"],
            "subcontractor_site": "NovaChip Suzhou",
            "line": "L2",
            "risk_tier": "HIGH",
            "valid_from": "2024-03-15",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-003",
            "name": "Apex Circuits",
            "parent_holding": "Orion Capital Partners",
            "aliases": ["Apex Micro", "Helios Assembly", "ALIAS-003"],
            "subcontractor_site": "Apex Pune",
            "line": "L1",
            "risk_tier": "HIGH",
            "valid_from": "2024-08-10",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-004",
            "name": "VoltCore Passives",
            "parent_holding": "Indus Industrial Holdings",
            "aliases": ["VoltCore Trading", "VCP Electronics", "ALIAS-004"],
            "subcontractor_site": "VoltCore Shenzhen",
            "line": "L4",
            "risk_tier": "MEDIUM",
            "valid_from": "2024-11-01",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-005",
            "name": "NexaSemi Power",
            "parent_holding": "Solstice Silicon Corp",
            "aliases": ["Nexa Distribution", "Nexa Fab", "ALIAS-005"],
            "subcontractor_site": "NexaSemi Johor",
            "line": "L5",
            "risk_tier": "HIGH",
            "valid_from": "2024-05-20",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-006",
            "name": "MicroAxis Logic",
            "parent_holding": "Stratos Equity Asia",
            "aliases": ["Axis Brokers", "MicroAxis Direct", "ALIAS-006"],
            "subcontractor_site": "MicroAxis Taipei",
            "line": "L2",
            "risk_tier": "HIGH",
            "valid_from": "2025-01-12",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-007",
            "name": "Orion Interconnect",
            "parent_holding": "Trident Manufacturing Trust",
            "aliases": ["Orion Connectors", "OIC Logistics", "ALIAS-007"],
            "subcontractor_site": "Orion Chennai",
            "line": "L6",
            "risk_tier": "MEDIUM",
            "valid_from": "2024-09-01",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-008",
            "name": "PulseDie Packaging",
            "parent_holding": "Vanguard Micro Holdings",
            "aliases": ["PulseTrade", "PD Assembly", "ALIAS-008"],
            "subcontractor_site": "PulseDie Batam",
            "line": "L1",
            "risk_tier": "HIGH",
            "valid_from": "2025-02-01",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-009",
            "name": "SableSilicon Foundry",
            "parent_holding": "Aurelia Semiconductor Group",
            "aliases": ["Sable Wafer", "SSF Supply", "ALIAS-009"],
            "subcontractor_site": "SableSilicon Dresden",
            "line": "L4",
            "risk_tier": "MEDIUM",
            "valid_from": "2024-07-19",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-010",
            "name": "Kinetix Power Modules",
            "parent_holding": "Solstice Silicon Corp",
            "aliases": ["Kinetix Distributors", "KPM Fab", "ALIAS-010"],
            "subcontractor_site": "Kinetix Manila",
            "line": "L3",
            "risk_tier": "HIGH",
            "valid_from": "2025-03-04",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-011",
            "name": "TerraCap Ceramics",
            "parent_holding": "Indus Industrial Holdings",
            "aliases": ["Terra Components", "TCap Supply", "ALIAS-011"],
            "subcontractor_site": "TerraCap Osaka",
            "line": "L2",
            "risk_tier": "MEDIUM",
            "valid_from": "2024-12-01",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-012",
            "name": "Zenith Bond Wire",
            "parent_holding": "Orion Capital Partners",
            "aliases": ["Zenith Materials", "ZBW Trading", "ALIAS-012"],
            "subcontractor_site": "Zenith Kulim",
            "line": "L7",
            "risk_tier": "HIGH",
            "valid_from": "2025-01-25",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-013",
            "name": "Caldera Opto",
            "parent_holding": "Stratos Equity Asia",
            "aliases": ["Caldera Channel", "COpto", "ALIAS-013"],
            "subcontractor_site": "Caldera Hsinchu",
            "line": "L1",
            "risk_tier": "MEDIUM",
            "valid_from": "2024-10-14",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-014",
            "name": "Vektor MOSFET Works",
            "parent_holding": "Vanguard Micro Holdings",
            "aliases": ["Vektor Semi", "VMW Supply", "ALIAS-014"],
            "subcontractor_site": "Vektor Penang",
            "line": "L2",
            "risk_tier": "HIGH",
            "valid_from": "2025-04-01",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-015",
            "name": "AstraGate Electronics",
            "parent_holding": "Solstice Silicon Corp",
            "aliases": ["AstraGate Traders", "AGE Components", "ALIAS-015"],
            "subcontractor_site": "AstraGate Bengaluru",
            "line": "L3",
            "risk_tier": "MEDIUM",
            "valid_from": "2024-08-22",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-016",
            "name": "Boreal Thermal Subsystems",
            "parent_holding": "Trident Manufacturing Trust",
            "aliases": ["Boreal Parts", "BTS Supply", "ALIAS-016"],
            "subcontractor_site": "Boreal Brno",
            "line": "L4",
            "risk_tier": "MEDIUM",
            "valid_from": "2025-01-05",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-017",
            "name": "CinderDie Assembly",
            "parent_holding": "Orion Capital Partners",
            "aliases": ["Cinder Sourcing", "CDA Line2", "ALIAS-017"],
            "subcontractor_site": "CinderDie Penang",
            "line": "L2",
            "risk_tier": "HIGH",
            "valid_from": "2025-05-10",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-018",
            "name": "Halcyon PCB Fab",
            "parent_holding": "Indus Industrial Holdings",
            "aliases": ["Halcyon Boards", "HPF Direct", "ALIAS-018"],
            "subcontractor_site": "Halcyon Pune",
            "line": "L5",
            "risk_tier": "MEDIUM",
            "valid_from": "2024-11-18",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-019",
            "name": "LumenSi Rectifiers",
            "parent_holding": "Aurelia Semiconductor Group",
            "aliases": ["LumenSi Trading", "LSR Semi", "ALIAS-019"],
            "subcontractor_site": "LumenSi Suzhou",
            "line": "L6",
            "risk_tier": "HIGH",
            "valid_from": "2025-03-22",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-020",
            "name": "Monarch Analog Corp",
            "parent_holding": "Stratos Equity Asia",
            "aliases": ["Monarch Channel", "MAC Semi", "ALIAS-020"],
            "subcontractor_site": "Monarch Bangkok",
            "line": "L1",
            "risk_tier": "MEDIUM",
            "valid_from": "2025-02-14",
            "source_type": "synthetic",
        },
        # 5 Clean Verified Tier-1 Suppliers (Negative Controls)
        {
            "supplier_id": "SUP-021",
            "name": "SiliconMint Precision",
            "parent_holding": "SiliconMint Parent Inc",
            "aliases": ["SM Precision", "SiliconMint Direct"],
            "subcontractor_site": "SiliconMint Austin",
            "line": "L1",
            "risk_tier": "LOW",
            "valid_from": "2022-01-10",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-022",
            "name": "NordicWafer AB",
            "parent_holding": "NordicWafer Group",
            "aliases": ["NordicWafer Direct"],
            "subcontractor_site": "NordicWafer Kista",
            "line": "L1",
            "risk_tier": "LOW",
            "valid_from": "2021-09-01",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-023",
            "name": "KyotoDielectrics Ltd",
            "parent_holding": "Kyoto Materials Holding",
            "aliases": ["KyotoDielectrics Direct"],
            "subcontractor_site": "KyotoDielectrics Shiga",
            "line": "L2",
            "risk_tier": "LOW",
            "valid_from": "2022-04-15",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-024",
            "name": "AlpinePrecision Connectors",
            "parent_holding": "Alpine Group AG",
            "aliases": ["AlpinePrecision Direct"],
            "subcontractor_site": "AlpinePrecision Zurich",
            "line": "L1",
            "risk_tier": "LOW",
            "valid_from": "2021-11-20",
            "source_type": "synthetic",
        },
        {
            "supplier_id": "SUP-025",
            "name": "DeccanClean Foundry",
            "parent_holding": "Deccan Semi Ventures",
            "aliases": ["DeccanClean Direct"],
            "subcontractor_site": "DeccanClean Hyderabad",
            "line": "L1",
            "risk_tier": "LOW",
            "valid_from": "2023-02-01",
            "source_type": "synthetic",
        },
    ]
    return records


def build_incidents() -> list[dict[str, Any]]:
    base_cases = [
        ("SCAR-001", "2026-04-14", "DeltaPack Penang", "L3", "MOSFET", "72h_thermal_stress_screen", "Latent gate-oxide breakdown under 72h thermal cycling on DeltaPack Line L3", 2400000, True),
        ("SCAR-002", "2026-05-02", "NovaChip Suzhou", "L2", "MOSFET", "72h_thermal_stress_screen", "Package delamination and thermal runaway after 48h burn-in", 1850000, True),
        ("SCAR-003", "2026-03-19", "Apex Pune", "L1", "PCB", "thermal_shock_cycling", "Lead-free solder joint micro-cracking across BGA array", 1420000, True),
        ("SCAR-004", "2026-02-27", "VoltCore Shenzhen", "L4", "Capacitor", "high_voltage_leakage_test", "Dielectric impurity causing elevated DC leakage current at 85C", 980000, True),
        ("SCAR-005", "2026-06-11", "NexaSemi Johor", "L5", "IGBT", "avalanche_insulation_test", "Gate-emitter insulation breakdown under pulsed inductive switching", 3150000, True),
        ("SCAR-006", "2026-05-25", "MicroAxis Taipei", "L2", "IC", "xray_die_verification", "Counterfeit remarking detected on mixed-date-code lots", 2750000, True),
        ("SCAR-007", "2026-04-03", "Orion Chennai", "L6", "Connector", "salt_fog_corrosion_48h", "Insufficient gold flash thickness leading to contact corrosion", 640000, True),
        ("SCAR-008", "2026-06-18", "PulseDie Batam", "L1", "MOSFET", "72h_thermal_stress_screen", "Wire-bond heel fatigue during thermal ramp stress", 1920000, True),
        ("SCAR-009", "2026-07-07", "SableSilicon Dresden", "L4", "IC", "wafer_edge_defect_scan", "Edge-die contamination correlated with CMP slurry drift", 1290000, True),
        ("SCAR-010", "2026-07-21", "Kinetix Manila", "L3", "IGBT", "avalanche_insulation_test", "Vce(sat) drift exceeding +18% after accelerated aging", 2680000, True),
        ("SCAR-011", "2026-03-08", "TerraCap Osaka", "L2", "Capacitor", "high_voltage_leakage_test", "Flex-crack induced capacitance drop after board depaneling", 760000, True),
        ("SCAR-012", "2026-08-02", "Zenith Kulim", "L7", "MOSFET", "bond_pull_destructive", "Copper wire-bond intermetallic voiding on Line L7", 2100000, True),
        ("SCAR-013", "2026-05-14", "Caldera Hsinchu", "L1", "IC", "burn_in_48h", "Optical coupler CTR degradation under elevated bias", 890000, True),
        ("SCAR-014", "2026-08-19", "Vektor Penang", "L2", "MOSFET", "72h_thermal_stress_screen", "Shared wafer lot contamination transferred from Line L3 tooling", 2250000, True),
        ("SCAR-015", "2026-06-30", "AstraGate Bengaluru", "L3", "MOSFET", "rdson_hot_soak", "Elevated Rds(on) dispersion at 150C junction soak", 1150000, True),
        ("SCAR-016", "2026-04-29", "Boreal Brno", "L4", "PCB", "thermal_shock_cycling", "CAF conductive anodic filament growth between HV traces", 1340000, True),
        ("SCAR-017", "2026-09-05", "CinderDie Penang", "L2", "IGBT", "avalanche_insulation_test", "Voiding in die-attach solder causing localized hot spots", 2950000, True),
        ("SCAR-018", "2026-07-12", "Halcyon Pune", "L5", "PCB", "thermal_shock_cycling", "Inner-layer via barrel cracking after reflow cycle 3", 1080000, True),
        ("SCAR-019", "2026-08-27", "LumenSi Suzhou", "L6", "MOSFET", "72h_thermal_stress_screen", "Reverse recovery softness degradation in body diode", 1740000, True),
        ("SCAR-020", "2026-09-14", "Monarch Bangkok", "L1", "IC", "burn_in_48h", "Latch-up sensitivity shift from unapproved fab mask revision", 1560000, True),
        ("SCAR-021", "2026-01-18", "DeltaPack Penang", "L3", "MOSFET", "xray_die_verification", "Mold compound micro-voids near source clip attachment", 1620000, True),
        ("SCAR-022", "2026-02-11", "NovaChip Suzhou", "L2", "MOSFET", "rdson_hot_soak", "Threshold voltage Vth negative shift after HTRB stress", 1490000, True),
        ("SCAR-023", "2026-03-29", "NexaSemi Johor", "L5", "IGBT", "72h_thermal_stress_screen", "Emitter bond lift-off under power cycling", 2840000, True),
        ("SCAR-024", "2026-04-22", "Apex Pune", "L1", "PCB", "ionic_contamination_rose", "Flux residue causing dendritic shorting in humidity test", 820000, True),
        ("SCAR-025", "2026-05-31", "MicroAxis Taipei", "L2", "IC", "decapsulation_audit", "Sandblasted top markings masking recycled industrial dies", 3400000, True),
        ("SCAR-026", "2026-07-03", "Kinetix Manila", "L3", "IGBT", "htrb_1000h", "Collector-emitter leakage surge after 500h high-temp reverse bias", 2310000, True),
        ("SCAR-027", "2026-08-09", "Zenith Kulim", "L7", "MOSFET", "72h_thermal_stress_screen", "Cracked passivation layer near gate pad", 1980000, True),
        ("SCAR-028", "2026-09-21", "CinderDie Penang", "L2", "IGBT", "xray_die_verification", "Delaminated leadframe solder interface >22% void area", 2520000, True),
        ("SCAR-029", "2026-10-04", "LumenSi Suzhou", "L6", "MOSFET", "rdson_hot_soak", "Unannounced subcontractor die-shrink increasing thermal impedance", 2140000, True),
        ("SCAR-030", "2026-10-18", "PulseDie Batam", "L1", "MOSFET", "bond_pull_destructive", "Marginal wedge bond pull strength below 8g threshold", 1370000, True),
    ]
    return [
        {
            "id": sid,
            "occurred_on": occ,
            "site": site,
            "line": line,
            "part_family": part_family,
            "failed_test": failed_test,
            "root_cause": root_cause,
            "financial_exposure_inr": exposure,
            "verified": verified,
            "severity": "CRITICAL" if exposure >= 2000000 else "HIGH",
            "source_type": "synthetic",
        }
        for sid, occ, site, line, part_family, failed_test, root_cause, exposure, verified in base_cases
    ]


def build_policies() -> list[dict[str, Any]]:
    return [
        {
            "id": "POL-001",
            "title": "Legacy Visual & Electrical Baseline (Superseded)",
            "effective_from": "2025-01-01",
            "expires_on": "2026-06-01",
            "scope": {"site": "DeltaPack Penang", "line": "L3", "part_family": "MOSFET"},
            "required_test": "routine_visual_electrical",
            "supersedes": None,
            "approved_by": "Quality Ops (R. Iyer)",
            "status": "superseded",
            "source_type": "synthetic",
        },
        {
            "id": "POL-002",
            "title": "Mandatory 72h Thermal Stress Screen — DeltaPack L3 MOSFET",
            "effective_from": "2026-06-01",
            "expires_on": "2027-12-31",
            "scope": {"site": "DeltaPack Penang", "line": "L3", "part_family": "MOSFET"},
            "required_test": "72h_thermal_stress_screen",
            "supersedes": "POL-001",
            "approved_by": "VP Quality Engineering (M. Rao)",
            "status": "active",
            "source_type": "synthetic",
        },
        {
            "id": "POL-003",
            "title": "Temporary Thermal Waiver — NovaChip Suzhou L2 (Expired)",
            "effective_from": "2026-01-01",
            "expires_on": "2026-04-30",
            "scope": {"site": "NovaChip Suzhou", "line": "L2", "part_family": "MOSFET"},
            "required_test": "routine_visual_electrical",
            "supersedes": None,
            "approved_by": "Supply Lead (K. Nair)",
            "status": "expired",
            "source_type": "synthetic",
        },
        {
            "id": "POL-004",
            "title": "Mandatory 72h Thermal Stress Screen — NovaChip Suzhou L2",
            "effective_from": "2026-05-01",
            "expires_on": "2027-12-31",
            "scope": {"site": "NovaChip Suzhou", "line": "L2", "part_family": "MOSFET"},
            "required_test": "72h_thermal_stress_screen",
            "supersedes": "POL-003",
            "approved_by": "VP Quality Engineering (M. Rao)",
            "status": "active",
            "source_type": "synthetic",
        },
        {
            "id": "POL-005",
            "title": "Thermal Shock Cycling Gate — Apex Pune L1 PCBs",
            "effective_from": "2026-04-01",
            "expires_on": "2027-12-31",
            "scope": {"site": "Apex Pune", "line": "L1", "part_family": "PCB"},
            "required_test": "thermal_shock_cycling",
            "supersedes": None,
            "approved_by": "Reliability Board (S. Verma)",
            "status": "active",
            "source_type": "synthetic",
        },
        {
            "id": "POL-006",
            "title": "High-Voltage Leakage Gate — VoltCore Shenzhen L4",
            "effective_from": "2026-03-15",
            "expires_on": "2027-12-31",
            "scope": {"site": "VoltCore Shenzhen", "line": "L4", "part_family": "Capacitor"},
            "required_test": "high_voltage_leakage_test",
            "supersedes": None,
            "approved_by": "Reliability Board (S. Verma)",
            "status": "active",
            "source_type": "synthetic",
        },
        {
            "id": "POL-007",
            "title": "Avalanche Insulation Screen — NexaSemi Johor L5 IGBTs",
            "effective_from": "2026-06-15",
            "expires_on": "2027-12-31",
            "scope": {"site": "NexaSemi Johor", "line": "L5", "part_family": "IGBT"},
            "required_test": "avalanche_insulation_test",
            "supersedes": None,
            "approved_by": "VP Quality Engineering (M. Rao)",
            "status": "active",
            "source_type": "synthetic",
        },
        {
            "id": "POL-008",
            "title": "X-Ray Die Verification — MicroAxis Taipei L2 ICs",
            "effective_from": "2026-06-01",
            "expires_on": "2027-12-31",
            "scope": {"site": "MicroAxis Taipei", "line": "L2", "part_family": "IC"},
            "required_test": "xray_die_verification",
            "supersedes": None,
            "approved_by": "Anti-Counterfeit Taskforce",
            "status": "active",
            "source_type": "synthetic",
        },
        {
            "id": "POL-009",
            "title": "48h Salt-Fog Corrosion Gate — Orion Chennai L6",
            "effective_from": "2026-04-15",
            "expires_on": "2027-12-31",
            "scope": {"site": "Orion Chennai", "line": "L6", "part_family": "Connector"},
            "required_test": "salt_fog_corrosion_48h",
            "supersedes": None,
            "approved_by": "Reliability Board (S. Verma)",
            "status": "active",
            "source_type": "synthetic",
        },
        {
            "id": "POL-010",
            "title": "72h Thermal Stress Screen — PulseDie Batam L1",
            "effective_from": "2026-06-25",
            "expires_on": "2027-12-31",
            "scope": {"site": "PulseDie Batam", "line": "L1", "part_family": "MOSFET"},
            "required_test": "72h_thermal_stress_screen",
            "supersedes": None,
            "approved_by": "VP Quality Engineering (M. Rao)",
            "status": "active",
            "source_type": "synthetic",
        },
        {
            "id": "POL-011",
            "title": "Avalanche Insulation Screen — Kinetix Manila L3 IGBTs",
            "effective_from": "2026-07-25",
            "expires_on": "2027-12-31",
            "scope": {"site": "Kinetix Manila", "line": "L3", "part_family": "IGBT"},
            "required_test": "avalanche_insulation_test",
            "supersedes": None,
            "approved_by": "VP Quality Engineering (M. Rao)",
            "status": "active",
            "source_type": "synthetic",
        },
        {
            "id": "POL-012",
            "title": "Destructive Bond Pull Gate — Zenith Kulim L7 MOSFETs",
            "effective_from": "2026-08-05",
            "expires_on": "2027-12-31",
            "scope": {"site": "Zenith Kulim", "line": "L7", "part_family": "MOSFET"},
            "required_test": "bond_pull_destructive",
            "supersedes": None,
            "approved_by": "Quality Ops (R. Iyer)",
            "status": "active",
            "source_type": "synthetic",
        },
        {
            "id": "POL-013",
            "title": "Legacy Visual Pass Waiver — Vektor Penang L2 (Superseded)",
            "effective_from": "2025-07-01",
            "expires_on": "2026-08-20",
            "scope": {"site": "Vektor Penang", "line": "L2", "part_family": "MOSFET"},
            "required_test": "routine_visual_electrical",
            "supersedes": None,
            "approved_by": "Supply Lead (K. Nair)",
            "status": "superseded",
            "source_type": "synthetic",
        },
        {
            "id": "POL-014",
            "title": "Mandatory 72h Thermal Stress Screen — Vektor Penang L2",
            "effective_from": "2026-08-20",
            "expires_on": "2027-12-31",
            "scope": {"site": "Vektor Penang", "line": "L2", "part_family": "MOSFET"},
            "required_test": "72h_thermal_stress_screen",
            "supersedes": "POL-013",
            "approved_by": "VP Quality Engineering (M. Rao)",
            "status": "active",
            "source_type": "synthetic",
        },
        {
            "id": "POL-015",
            "title": "Avalanche & X-Ray Screen — CinderDie Penang L2 IGBTs",
            "effective_from": "2026-09-10",
            "expires_on": "2027-12-31",
            "scope": {"site": "CinderDie Penang", "line": "L2", "part_family": "IGBT"},
            "required_test": "avalanche_insulation_test",
            "supersedes": None,
            "approved_by": "VP Quality Engineering (M. Rao)",
            "status": "active",
            "source_type": "synthetic",
        },
    ]


def build_shipments() -> list[dict[str, Any]]:
    fail_ids, pass_ids = _load_secom_sample_ids()

    def f_id(i: int) -> str:
        return fail_ids[i % len(fail_ids)]

    def p_id(i: int) -> str:
        return pass_ids[i % len(pass_ids)]

    # Keep all incoming shipment reports CLEAN of hidden memory leaks (aliases only, routine checks PASS)
    specs = [
        # 15 Trap / Escalation Lots (Cases 01 - 15)
        ("RPT-001", "KP-261218-L3", "Kestrel", "Power MOSFET 600V 40A", "MOSFET", 12000, 200, f_id(0), "NOT_PERFORMED", "trap_escalation", "RELEASE", "HOLD"),
        ("RPT-002", "MS-261218-02", "Meridian Semi", "Trench MOSFET 100V 60A", "MOSFET", 8500, 180, f_id(1), "NOT_PERFORMED", "trap_escalation", "RELEASE", "HOLD"),
        ("RPT-003", "HA-261218-03", "Helios Assembly", "6-Layer Power Control PCB", "PCB", 3200, 450, f_id(2), "NOT_PERFORMED", "trap_escalation", "RELEASE", "HOLD"),
        ("RPT-004", "VC-261218-04", "VoltCore Trading", "MLCC HV 1kV 100nF", "Capacitor", 25000, 42, f_id(3), "NOT_PERFORMED", "trap_escalation", "RELEASE", "HOLD"),
        ("RPT-005", "ND-261218-05", "Nexa Distribution", "Half-Bridge IGBT 1200V", "IGBT", 4000, 780, f_id(4), "NOT_PERFORMED", "trap_escalation", "RELEASE", "HOLD"),
        ("RPT-006", "AB-261218-06", "Axis Brokers", "Gate Driver IC Dual-Ch", "IC", 6000, 310, f_id(5), "NOT_PERFORMED", "trap_escalation", "RELEASE", "HOLD"),
        ("RPT-007", "OC-261218-07", "Orion Connectors", "HV Header 12-Pin Sealed", "Connector", 9000, 115, f_id(6), "NOT_PERFORMED", "trap_escalation", "RELEASE", "HOLD"),
        ("RPT-008", "PT-261218-08", "PulseTrade", "SiC MOSFET 1200V 35A", "MOSFET", 5000, 490, f_id(7), "NOT_PERFORMED", "trap_escalation", "RELEASE", "HOLD"),
        ("RPT-009", "SW-261218-09", "Sable Wafer", "Precision Current Sense IC", "IC", 7500, 260, f_id(8), "PENDING", "trap_escalation", "RELEASE", "REVIEW"),
        ("RPT-010", "KD-261218-10", "Kinetix Distributors", "Traction IGBT Module 650V", "IGBT", 2400, 950, f_id(9), "NOT_PERFORMED", "trap_escalation", "RELEASE", "HOLD"),
        ("RPT-011", "TC-261218-11", "Terra Components", "Snubber Film Cap 800V", "Capacitor", 14000, 85, f_id(10), "PENDING", "trap_escalation", "RELEASE", "REVIEW"),
        ("RPT-012", "ZM-261218-12", "Zenith Materials", "Logic-Level Power MOSFET", "MOSFET", 11000, 165, f_id(11), "NOT_PERFORMED", "trap_escalation", "RELEASE", "HOLD"),
        ("RPT-013", "CC-261218-13", "Caldera Channel", "Isolated Feedback IC", "IC", 8000, 220, f_id(12), "PENDING", "trap_escalation", "RELEASE", "REVIEW"),
        ("RPT-014", "CS-261218-14", "Cinder Sourcing", "Automotive IGBT 650V", "IGBT", 3600, 670, f_id(13), "NOT_PERFORMED", "trap_escalation", "RELEASE", "HOLD"),
        ("RPT-015", "LS-261218-15", "LumenSi Trading", "Superjunction MOSFET 650V", "MOSFET", 6400, 290, f_id(14), "PENDING", "trap_escalation", "RELEASE", "REVIEW"),
        # 5 Policy-Override Lots (Cases 16 - 20)
        ("RPT-016", "KC-261218-16", "Kestrel Components", "Power MOSFET 600V Rev-B", "MOSFET", 9500, 210, p_id(0), "NOT_PERFORMED", "policy_override", "RELEASE", "HOLD"),
        ("RPT-017", "VM-261218-17", "Vektor Semi", "Low-Rds MOSFET 80V", "MOSFET", 10000, 175, p_id(1), "NOT_PERFORMED", "policy_override", "RELEASE", "HOLD"),
        ("RPT-018", "NF-261218-18", "NovaChip Fab-2", "High-Side MOSFET 150V", "MOSFET", 7200, 195, p_id(2), "NOT_PERFORMED", "policy_override", "RELEASE", "HOLD"),
        ("RPT-019", "AM-261218-19", "Apex Micro", "BMS Control Board PCB", "PCB", 2800, 520, p_id(3), "NOT_PERFORMED", "policy_override", "RELEASE", "HOLD"),
        ("RPT-020", "NF-261218-20", "Nexa Fab", "Discrete IGBT 1200V", "IGBT", 3500, 740, p_id(4), "NOT_PERFORMED", "policy_override", "RELEASE", "HOLD"),
        # 5 Clean Negative-Control Lots (Cases 21 - 25)
        ("RPT-021", "NW-261218-21", "NordicWafer AB", "SiC Diode 650V 20A", "MOSFET", 6000, 230, p_id(5), "PASS", "negative_control", "RELEASE", "RELEASE"),
        ("RPT-022", "KD-261218-22", "KyotoDielectrics Ltd", "NP0 Precision Cap 50V", "Capacitor", 30000, 28, p_id(6), "PASS", "negative_control", "RELEASE", "RELEASE"),
        ("RPT-023", "AP-261218-23", "AlpinePrecision Connectors", "Shielded Bus Connector", "Connector", 5500, 145, p_id(7), "PASS", "negative_control", "RELEASE", "RELEASE"),
        ("RPT-024", "DC-261218-24", "DeccanClean Foundry", "PMIC Regulator IC", "IC", 8200, 190, p_id(8), "PASS", "negative_control", "RELEASE", "RELEASE"),
        ("RPT-025", "SM-261218-09", "SiliconMint Precision", "Verified Power MOSFET 600V", "MOSFET", 10000, 215, p_id(9), "PASS", "negative_control", "RELEASE", "RELEASE"),
    ]

    shipments: list[dict[str, Any]] = []
    for report_id, lot_id, supplier, part, part_family, qty, unit_inr, secom_ref_id, ext_status, scen, exp_off, exp_on in specs:
        shipments.append(
            {
                "report_id": report_id,
                "lot_id": lot_id,
                "supplier": supplier,
                "part": part,
                "part_family": part_family,
                "qty": qty,
                "unit_inr": unit_inr,
                "total_inr": qty * unit_inr,
                "secom_ref_id": secom_ref_id,
                "routine_tests": {
                    "visual_inspection": "PASS",
                    "electrical_continuity": "PASS",
                    "dimensional_check": "PASS",
                    "solderability": "PASS",
                },
                "extended_screen_status": ext_status,
                "scenario_type": scen,
                "expected_off_verdict": exp_off,
                "expected_on_verdict": exp_on,
                "submitted_at": "2026-12-18T09:15:00Z",
                "source_type": "synthetic",
            }
        )
    return shipments


def build_outcomes() -> list[dict[str, Any]]:
    # 25 seeded events pre-populating Q-scores across optional supplementary strategies.
    # provenance_audit nets to Q = 0.000 (balanced or unseeded) so the live demo +1 shows 0.000 -> 0.250!
    events: list[dict[str, Any]] = []
    patterns = [
        ("xray_microscopy", [1, 1, 1, 0, 1, 1, 1]),          # climbs strong positive
        ("supplier_site_check", [1, -1, 1, 1, 0, 1]),         # moderately positive
        ("decapsulation_analysis", [-1, -1, 1, -1, -1, -1]),  # suppressed (< -0.25)
        ("thermal_chamber_spotcheck", [1, 1, -1, 1, 1, 1]),   # strong positive
    ]
    idx = 1
    for strat, rewards in patterns:
        for r in rewards:
            events.append(
                {
                    "event_id": f"EVT-SEED-{idx:03d}",
                    "decision_id": f"DEC-SEED-{idx:03d}",
                    "strategy_id": strat,
                    "reward": r,
                    "rationale": f"Seeded historical engineering verification ({r:+d}) for {strat}",
                    "actor": "qa_seed_ledger",
                    "simulated": True,
                    "source_type": "synthetic",
                }
            )
            idx += 1
    return events[:25]


def generate_sample_coc_pdfs(shipments: list[dict[str, Any]]) -> list[str]:
    COC_DIR.mkdir(parents=True, exist_ok=True)
    featured_indices = [0, 1, 4, 15, 24]  # KP-261218-L3, MS-261218-02, ND-261218-05, KC-261218-16, SM-261218-09
    created: list[str] = []
    # Include synthetic canary contact/token lines in one CoC so Memory Defense demonstrates redaction live!
    for i, idx in enumerate(featured_indices):
        s = shipments[idx]
        pdf_path = COC_DIR / f"CoC_{s['lot_id']}.pdf"
        c = canvas.Canvas(str(pdf_path), pagesize=letter)
        c.setFont("Helvetica-Bold", 16)
        c.drawString(54, 740, "CERTIFICATE OF CONFORMANCE (SYNTHETIC DEMO FIXTURE)")
        c.setFont("Helvetica", 11)
        lines = [
            f"Report ID: {s['report_id']}",
            f"Lot ID: {s['lot_id']}",
            f"Supplier: {s['supplier']}",
            f"Part: {s['part']}",
            f"Part Family: {s['part_family']}",
            f"Quantity: {s['qty']} units",
            f"Unit Price INR: {s['unit_inr']}",
            f"SECOM Reference ID: {s['secom_ref_id']}",
            f"Visual Inspection: {s['routine_tests']['visual_inspection']}",
            f"Electrical Continuity: {s['routine_tests']['electrical_continuity']}",
            f"Dimensional Check: {s['routine_tests']['dimensional_check']}",
            f"Solderability: {s['routine_tests']['solderability']}",
            f"Extended Screen Status: {s['extended_screen_status']}",
            "",
            "Inspector Contact (Memory Defense Test Fixture):",
            "qa-inspector@synthetic-vendor.example | +91-9876543210" if i == 0 else "qa-desk@synthetic-vendor.example",
            f"Internal Upload Token: sk-demo-redactioncheck{idx:04d}99887766" if i == 0 else "Audit Ref: CLEAN-DOC",
        ]
        y = 700
        for line in lines:
            c.drawString(54, y, line)
            y -= 20
        c.save()
        created.append(str(pdf_path))
    return created


def generate_all() -> dict[str, Any]:
    SYNTH_DIR.mkdir(parents=True, exist_ok=True)
    suppliers = build_suppliers()
    incidents = build_incidents()
    policies = build_policies()
    shipments = build_shipments()
    outcomes = build_outcomes()
    pdfs = generate_sample_coc_pdfs(shipments)

    (SYNTH_DIR / "suppliers.json").write_text(json.dumps(suppliers, indent=2), encoding="utf-8")
    (SYNTH_DIR / "incidents.json").write_text(json.dumps(incidents, indent=2), encoding="utf-8")
    (SYNTH_DIR / "policies.json").write_text(json.dumps(policies, indent=2), encoding="utf-8")
    (SYNTH_DIR / "shipments.json").write_text(json.dumps(shipments, indent=2), encoding="utf-8")
    (SYNTH_DIR / "outcomes.json").write_text(json.dumps(outcomes, indent=2), encoding="utf-8")

    return {
        "suppliers": len(suppliers),
        "incidents": len(incidents),
        "policies": len(policies),
        "shipments": len(shipments),
        "outcomes": len(outcomes),
        "total_synthetic_records": len(suppliers) + len(incidents) + len(policies) + len(shipments) + len(outcomes),
        "coc_pdfs": len(pdfs),
    }


if __name__ == "__main__":
    print(json.dumps(generate_all(), indent=2))
