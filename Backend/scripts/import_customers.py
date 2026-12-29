"""
Bulk import customers from Excel (.xlsx) or CSV (.csv).

Usage (from Backend/ with venv active):
    python scripts/import_customers.py path/to/file.xlsx --dry-run
    python scripts/import_customers.py path/to/file.xlsx
    python scripts/import_customers.py path/to/file.xlsx --sheet "Sheet1" --wipe
    python scripts/import_customers.py path/to/file.csv --dry-run

Rules:
- Columns are auto-detected by header name (flexible matching).
- Address is used as both `name` and `address` if no separate Name column exists.
- Missing phone -> unique placeholder phone generated (editable later).
- Milk type matching:
    * exact (case-insensitive) or fuzzy match (~82% similarity) against milk_rates
    * if DB rate == sheet rate: normal
    * if DB rate != sheet rate: DB milk_rates unchanged; customer.rate = sheet rate
    * if milk type is genuinely new: created once in milk_rates, then reused
- Partner and Area are auto-created if missing.
- Duplicate phone in DB -> row skipped and reported.
"""
import argparse
import csv
import difflib
import os
import re
import sys
import uuid

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from database import SessionLocal
from models import (
    MasterCustomers,
    DeliveryPartners,
    Areas,
    MilkRates,
    DeliveryLogs,
    DeliveryOverrides,
    Payments,
    MonthlyBills,
)
from routers.areas import area_key
from routers.bills import update_ledger, current_month


# ---------- header matching ----------

HEADER_SYNONYMS = {
    "address": {
        "address", "customersaddress", "customeraddress", "flat", "building",
        "name", "customername", "addressname", "customer", "houseno",
    },
    "phone": {
        "phone", "contact", "contactno", "contactnumber", "mobile", "mobile no",
        "phoneno", "phonenumber", "cell", "number",
    },
    "partner": {
        "partner", "deliverypartner", "partnername", "deliverypartnername", "dp",
    },
    "milk_type": {
        "milktype", "milk", "type", "milkt", "milktpe",
    },
    "rate": {
        "rate", "price", "rateperlitre", "ratelitre", "rateinr", "perlitre",
    },
    "area": {
        "area", "servicearea", "route", "zone", "areaname",
    },
    "qty": {
        "ltrs", "liters", "litres", "qty", "quantity", "defaultquantity", "qtyday",
        "ltr", "liter", "litre",
    },
    "previous_balance": {
        "previousbalance", "prevbalance", "balance", "openingbalance",
    },
}

def norm_header(h: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", str(h or "").lower())

def map_headers(raw_headers):
    """Returns dict logical_key -> column_index"""
    mapping = {}
    for idx, h in enumerate(raw_headers):
        key = norm_header(h)
        if not key:
            continue
        for logical, synonyms in HEADER_SYNONYMS.items():
            if logical in mapping:
                continue
            if key in synonyms or any(key.startswith(s) or s in key for s in synonyms):
                mapping[logical] = idx
                break
    return mapping


# ---------- file readers ----------

def read_csv_rows(path):
    with open(path, "r", encoding="utf-8-sig", newline="") as f:
        sample = f.read(4096)
        f.seek(0)
        delimiter = ","
        try:
            dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
            delimiter = dialect.delimiter
        except Exception:
            pass
        reader = csv.reader(f, delimiter=delimiter)
        return [list(r) for r in reader if any(str(c).strip() for c in r)]


def read_xlsx_rows(path, sheet_name=None):
    try:
        import openpyxl
    except ImportError:
        raise SystemExit(
            "openpyxl is not installed. Run: pip install openpyxl\n"
            "Or save the sheet as CSV and pass the .csv file instead."
        )
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb[sheet_name] if sheet_name else wb.active
    rows = []
    for row in ws.iter_rows(values_only=True):
        vals = ["" if c is None else c for c in row]
        if any(str(c).strip() for c in vals):
            rows.append(vals)
    wb.close()
    return rows


def read_table(path, sheet_name=None):
    ext = os.path.splitext(path)[1].lower()
    if ext == ".csv":
        return read_csv_rows(path)
    if ext in (".xlsx", ".xlsm"):
        return read_xlsx_rows(path, sheet_name)
    if ext == ".xls":
        raise SystemExit(
            "Old .xls format is not supported. Open in Excel and 'Save As' .xlsx or .csv."
        )
    raise SystemExit(f"Unsupported file type: {ext}")


# ---------- helpers ----------

def to_float(v, default=None):
    if v is None or str(v).strip() == "":
        return default
    try:
        return float(str(v).strip().replace("₹", "").replace(",", ""))
    except Exception:
        return default


def norm_milk(name: str) -> str:
    return re.sub(r"\s+", " ", str(name or "").strip().lower())


def unique_placeholder_phone(db, prefix="NO-PHONE"):
    for _ in range(1000):
        candidate = f"{prefix}-{uuid.uuid4().hex[:8].upper()}"
        if not db.query(MasterCustomers.id).filter(MasterCustomers.phone == candidate).first():
            return candidate
    raise RuntimeError("Could not generate placeholder phone")


def unique_partner_phone(db, prefix="PARTNER-TMP"):
    for _ in range(1000):
        candidate = f"{prefix}-{uuid.uuid4().hex[:8].upper()}"
        if not db.query(DeliveryPartners.id).filter(DeliveryPartners.phone == candidate).first():
            return candidate
    raise RuntimeError("Could not generate placeholder partner phone")


class Importer:
    def __init__(self, db, dry_run=False):
        self.db = db
        self.dry_run = dry_run
        self.created_partners = []
        self.created_areas = []
        self.created_milks = []
        self.inserted = 0
        self.skipped = []
        self.updated_custom_rate = 0

        self.partner_cache = {}
        self.milk_cache = {}  # norm -> MilkRates
        self.area_cache = {}  # name_key -> Areas
        self._load_caches()

    def _load_caches(self):
        for p in self.db.query(DeliveryPartners).all():
            self.partner_cache[p.name.strip().lower()] = p
        for m in self.db.query(MilkRates).all():
            self.milk_cache[norm_milk(m.milk_type)] = m
        for a in self.db.query(Areas).all():
            self.area_cache[a.name_key] = a

    def resolve_partner(self, name, default_area=""):
        name = (name or "").strip()
        if not name:
            return None
        key = name.lower()
        if key in self.partner_cache:
            return self.partner_cache[key]
        p = DeliveryPartners(
            name=name,
            phone=unique_partner_phone(self.db),
            area=default_area or "",
        )
        self.db.add(p)
        self.db.flush()
        self.partner_cache[key] = p
        self.created_partners.append(name)
        return p

    def resolve_area(self, name):
        name = (name or "").strip()
        if not name:
            return None
        key = area_key(name)
        if key in self.area_cache:
            return self.area_cache[key]
        a = Areas(name=name, name_key=key)
        self.db.add(a)
        self.db.flush()
        self.area_cache[key] = a
        self.created_areas.append(name)
        return a

    def resolve_milk(self, raw_name, row_rate):
        """
        Returns (canonical_milk_type, customer_rate).
        - matches existing milk type (exact or fuzzy)
        - does NOT create duplicate milk type for different rate
        - sets customer_rate to row_rate if provided, else DB rate
        """
        raw_name = (raw_name or "").strip()
        if not raw_name:
            return None, row_rate

        key = norm_milk(raw_name)
        existing = self.milk_cache.get(key)

        if not existing:
            # fuzzy match against existing names
            candidates = list(self.milk_cache.keys())
            close = difflib.get_close_matches(key, candidates, n=1, cutoff=0.82)
            if close:
                existing = self.milk_cache[close[0]]
                print(f"  [milk] '{raw_name}' matched existing '{existing.milk_type}'")

        if existing:
            db_rate = float(existing.rate or 0)
            cust_rate = row_rate if row_rate is not None else db_rate
            if cust_rate != db_rate:
                self.updated_custom_rate += 1
            return existing.milk_type, cust_rate

        # Brand new milk type -> create once
        if row_rate is None:
            raise ValueError(f"New milk type '{raw_name}' has no rate in row")
        m = MilkRates(milk_type=raw_name, rate=row_rate)
        self.db.add(m)
        self.db.flush()
        self.milk_cache[key] = m
        self.created_milks.append((raw_name, row_rate))
        return raw_name, row_rate

    def import_row(self, idx, row, header_map, default_qty=1.0, default_area="", default_partner=""):
        def get(key):
            ci = header_map.get(key)
            if ci is None or ci >= len(row):
                return ""
            return row[ci]

        address = str(get("address") or "").strip()
        if not address:
            self.skipped.append((idx, "empty address"))
            return

        phone = str(get("phone") or "").strip()
        if not phone:
            phone = unique_placeholder_phone(self.db)

        # duplicate phone check
        if self.db.query(MasterCustomers.id).filter(MasterCustomers.phone == phone).first():
            self.skipped.append((idx, f"phone {phone} already exists"))
            return

        partner_name = str(get("partner") or "").strip() or default_partner
        area_name = str(get("area") or "").strip() or default_area
        milk_raw = str(get("milk_type") or "").strip()
        row_rate = to_float(get("rate"))
        qty = to_float(get("qty"), default_qty) or default_qty
        prev_bal = to_float(get("previous_balance"), 0.0) or 0.0

        if not milk_raw:
            self.skipped.append((idx, "missing milk type"))
            return

        try:
            partner = self.resolve_partner(partner_name, default_area=area_name)
            area = self.resolve_area(area_name)
            milk_type, cust_rate = self.resolve_milk(milk_raw, row_rate)

            c = MasterCustomers(
                name=address,
                phone=phone,
                address=address,
                milk_type=milk_type,
                rate=cust_rate,
                delivery_partner_id=partner.id if partner else None,
                previous_balance=prev_bal,
                default_quantity=qty,
                area_id=area.id if area else None,
                status="active",
            )
            self.db.add(c)
            self.db.flush()
            update_ledger(c.id, current_month(), self.db)
            self.inserted += 1
        except Exception as e:
            self.db.rollback()
            self.skipped.append((idx, f"error: {e}"))


def wipe_customer_data(db):
    print("Wiping customers and related logs/bills/payments/overrides...")
    db.query(DeliveryLogs).delete()
    db.query(DeliveryOverrides).delete()
    db.query(Payments).delete()
    db.query(MonthlyBills).delete()
    db.query(MasterCustomers).delete()
    db.commit()
    print("Wiped.")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("file", help="Path to .xlsx or .csv file")
    ap.add_argument("--sheet", default=None, help="Excel sheet name (default: active sheet)")
    ap.add_argument("--dry-run", action="store_true", help="Parse and validate without writing")
    ap.add_argument("--wipe", action="store_true", help="Delete existing customers + logs/bills/payments first")
    ap.add_argument("--default-qty", type=float, default=1.0)
    ap.add_argument("--default-area", default="")
    ap.add_argument("--default-partner", default="")
    args = ap.parse_args()

    rows = read_table(args.file, args.sheet)
    if not rows:
        raise SystemExit("File is empty.")

    header_map = map_headers(rows[0])
    print("Detected columns:")
    for k, v in header_map.items():
        print(f"  {k:18s} <- column {v+1}: {rows[0][v]!r}")

    missing = [k for k in ("address", "milk_type") if k not in header_map]
    if missing:
        raise SystemExit(f"Could not detect required columns: {missing}. Check header row.")

    data_rows = rows[1:]
    print(f"\nData rows: {len(data_rows)}")
    print(f"Dry run: {args.dry_run}\n")

    db = SessionLocal()
    try:
        if args.wipe and not args.dry_run:
            wipe_customer_data(db)

        imp = Importer(db, dry_run=args.dry_run)
        for i, row in enumerate(data_rows, start=2):
            imp.import_row(
                i, row, header_map,
                default_qty=args.default_qty,
                default_area=args.default_area,
                default_partner=args.default_partner,
            )

        if args.dry_run:
            db.rollback()
            print("\n[Dry run] Rolled back all changes.")
        else:
            db.commit()
            print("\nCommitted.")

        print(f"\nInserted customers: {imp.inserted}")
        print(f"Customers with custom rate different from milk_rates: {imp.updated_custom_rate}")
        if imp.created_partners:
            print(f"Created partners: {imp.created_partners}")
        if imp.created_areas:
            print(f"Created areas: {imp.created_areas}")
        if imp.created_milks:
            print(f"Created milk types: {imp.created_milks}")
        if imp.skipped:
            print(f"\nSkipped rows ({len(imp.skipped)}):")
            for idx, reason in imp.skipped[:50]:
                print(f"  row {idx}: {reason}")
            if len(imp.skipped) > 50:
                print(f"  ... and {len(imp.skipped) - 50} more")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()