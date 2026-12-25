"""
Daily schedule = PLAN (customer ka default + admin ke us din ke badlav)
              + ACTUAL (partner ne jo kiya: done / cancelled / kam-zyada diya)

  - Plan  : master_customers (default_quantity, milk_type, rate) + delivery_overrides
  - Actual: delivery_logs
Bill/ledger delivery_logs se hi banta hai, wo logic yahan badla nahi hai.
"""
import os
from datetime import date, timedelta
from typing import Optional, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import get_db
from models import (MasterCustomers, DeliveryLogs, DeliveryOverrides, DeliveryPartners,
                    MilkRates, Areas, ist_today, ist_time)
from routers.bills import update_ledger, month_of
from auth.auth_utils import require_admin, require_any

router = APIRouter()

# Dusra milk dene par kaunsa rate lage:
#   "customer" -> customer ka apna rate (default)
#   "milk"     -> us milk type ka rate (milk_rates table se)
# Render ke Environment mein RATE_ON_MILK_SWAP=milk likh do, code nahi badalna padega.
RATE_ON_MILK_SWAP = os.getenv("RATE_ON_MILK_SWAP", "customer").strip().lower()

STATUS_ORDER = {"pending": 0, "done": 1, "cancelled": 2, "skipped": 3}
MAX_RANGE_DAYS = 366


# ---------- schemas ----------

class LogAction(BaseModel):
    status: Literal["done", "cancelled", "pending"]   # pending = galti se dabaya tha, undo
    quantity: Optional[float] = Field(default=None, gt=0, le=1000)
    milk_type: Optional[str] = None


class OverrideIn(BaseModel):
    customer_id: int
    date: date
    action: Literal["skip", "change"]
    quantity: Optional[float] = Field(default=None, gt=0, le=1000)
    milk_type: Optional[str] = None
    note: Optional[str] = Field(default=None, max_length=300)


class RangeIn(BaseModel):
    customer_id: int
    from_date: date
    to_date: date
    note: Optional[str] = Field(default=None, max_length=300)


# ---------- helpers ----------

def clean_milk_type(value: Optional[str]) -> Optional[str]:
    value = (value or "").strip()
    return value or None


def check_milk_type(db: Session, customer: MasterCustomers, milk_type: Optional[str]):
    if milk_type and milk_type != customer.milk_type:
        if not db.query(MilkRates.id).filter(MilkRates.milk_type == milk_type).first():
            raise HTTPException(status_code=400, detail=f"Milk type '{milk_type}' not found in milk rates")


def rate_for(customer: MasterCustomers, milk_type: str, rates: dict) -> float:
    own = float(customer.rate or 0)
    if RATE_ON_MILK_SWAP != "milk" or milk_type == customer.milk_type:
        return own
    return float(rates.get(milk_type, own))


def plan_for(customer: MasterCustomers, override: Optional[DeliveryOverrides], rates: dict) -> dict:
    qty = float(customer.default_quantity or 1.0)
    milk = customer.milk_type
    skip, note, action = False, None, None
    if override:
        action, note = override.action, override.note
        if override.action == "skip":
            skip = True
        else:
            if override.quantity:
                qty = float(override.quantity)
            if override.milk_type:
                milk = override.milk_type
    rate = rate_for(customer, milk, rates)
    return {
        "quantity": qty, "milk_type": milk, "rate": rate, "amount": round(qty * rate, 2),
        "skip": skip, "changed": action == "change", "note": note, "override": action,
    }


def check_partner_access(current_user: dict, partner_id: int):
    if current_user["role"] == "delivery_partner" and current_user.get("delivery_partner_id") != partner_id:
        raise HTTPException(status_code=403, detail="You can only access your own schedule")


def build_schedule(db: Session, day: date, partner_id: Optional[int] = None,
                   only_customer_id: Optional[int] = None, sort: str = "status") -> dict:
    """Ek din ki merged list. Queries fix hain (customers ke hisaab se badhti nahi)."""
    rates = {r.milk_type: float(r.rate) for r in db.query(MilkRates).all()}

    log_q = db.query(DeliveryLogs).filter(DeliveryLogs.delivery_date == day)
    if partner_id is not None:
        log_q = log_q.filter(DeliveryLogs.delivery_partner_id == partner_id)
    if only_customer_id is not None:
        log_q = log_q.filter(DeliveryLogs.customer_id == only_customer_id)
    logs = {}
    for log in log_q.order_by(DeliveryLogs.id).all():
        logs[log.customer_id] = log          # ek customer ke do mile toh latest

    cust_q = db.query(MasterCustomers).filter(MasterCustomers.status == "active")
    if partner_id is not None:
        cust_q = cust_q.filter(MasterCustomers.delivery_partner_id == partner_id)
    if only_customer_id is not None:
        cust_q = cust_q.filter(MasterCustomers.id == only_customer_id)
    customers = {c.id: c for c in cust_q.all()}

    # Jis customer ka us din log ban chuka hai wo list se gayab na ho (band/transfer hone par bhi)
    missing = [cid for cid in logs if cid not in customers]
    if missing:
        for c in db.query(MasterCustomers).filter(MasterCustomers.id.in_(missing)).all():
            customers[c.id] = c

    overrides = {}
    if customers:
        for o in db.query(DeliveryOverrides).filter(
                DeliveryOverrides.date == day, DeliveryOverrides.customer_id.in_(list(customers))).all():
            overrides[o.customer_id] = o

    area_names = {a.id: a.name for a in db.query(Areas).all()}

    items = []
    for cid, c in customers.items():
        plan = plan_for(c, overrides.get(cid), rates)
        log = logs.get(cid)
        if log:
            status = log.delivery_status or "done"
        else:
            status = "skipped" if plan["skip"] else "pending"
        items.append({
            "customer_id": cid,
            "name": c.name,
            "phone": c.phone,
            "address": c.address,
            "area_id": c.area_id,
            "area": area_names.get(c.area_id),
            "delivery_partner_id": c.delivery_partner_id,
            "status": status,
            "plan": plan,
            "default": {"quantity": float(c.default_quantity or 1.0), "milk_type": c.milk_type, "rate": float(c.rate or 0)},
            "log": None if not log else {
                "log_id": log.id,
                "quantity": float(log.quantity_delivered or 0),
                "milk_type": log.milk_type or c.milk_type,
                "rate_applied": None if log.rate_applied is None else float(log.rate_applied),
                "amount": None if log.amount is None else float(log.amount),
                "time": str(log.delivery_time) if log.delivery_time else None,
            },
        })

    if sort == "area":
        items.sort(key=lambda i: ((i["area"] or "~").lower(), (i["address"] or "").lower(), i["name"].lower()))
    else:   # pending upar, done, cancelled, skipped neeche; har group mein area -> address
        items.sort(key=lambda i: (STATUS_ORDER.get(i["status"], 9), (i["area"] or "~").lower(),
                                  (i["address"] or "").lower(), i["name"].lower()))

    counts = {s: sum(1 for i in items if i["status"] == s) for s in STATUS_ORDER}
    summary = {
        "total": len(items), **counts,
        "planned_litres": round(sum(i["plan"]["quantity"] for i in items if not i["plan"]["skip"]), 2),
        "delivered_litres": round(sum(i["log"]["quantity"] for i in items if i["status"] == "done"), 2),
    }
    milk_types = [{"milk_type": k, "rate": v} for k, v in sorted(rates.items())]
    return {"date": str(day), "summary": summary, "milk_types": milk_types, "items": items}


def get_customer_or_404(db: Session, customer_id: int) -> MasterCustomers:
    customer = db.query(MasterCustomers).filter(MasterCustomers.id == customer_id).first()
    if not customer or customer.status == "deleted":
        raise HTTPException(status_code=404, detail="Customer not found")
    return customer


# ---------- read ----------

@router.get("/schedule/partner/{partner_id}/date/{day}")
def partner_schedule(partner_id: int, day: date, sort: Literal["status", "area"] = "status",
                     db: Session = Depends(get_db), current_user: dict = Depends(require_any)):
    check_partner_access(current_user, partner_id)
    result = build_schedule(db, day, partner_id=partner_id, sort=sort)
    partner = db.query(DeliveryPartners).filter(DeliveryPartners.id == partner_id).first()
    result["partner"] = {"id": partner_id, "name": partner.name if partner else None,
                         "area": partner.area if partner else None}
    return result


@router.get("/schedule/date/{day}")
def admin_schedule(day: date, partner_id: Optional[int] = None, sort: Literal["status", "area"] = "area",
                   db: Session = Depends(get_db), current_user: dict = Depends(require_admin)):
    return build_schedule(db, day, partner_id=partner_id, sort=sort)


@router.get("/schedule/overrides/upcoming")
def upcoming_overrides(days: int = 14, db: Session = Depends(get_db), current_user: dict = Depends(require_admin)):
    """Aane wale dino ke saare badlav ek jagah (admin ko yaad rahe kya set kiya tha)."""
    start = ist_today()
    end = start + timedelta(days=max(1, min(days, 90)))
    rows = (db.query(DeliveryOverrides, MasterCustomers.name)
            .join(MasterCustomers, MasterCustomers.id == DeliveryOverrides.customer_id)
            .filter(DeliveryOverrides.date >= start, DeliveryOverrides.date <= end)
            .order_by(DeliveryOverrides.date, MasterCustomers.name).all())
    return [{"customer_id": o.customer_id, "customer_name": name, "date": str(o.date), "action": o.action,
             "quantity": o.quantity, "milk_type": o.milk_type, "note": o.note} for o, name in rows]


# ---------- partner: ek tap mein log (create / update / undo) ----------

@router.put("/schedule/partner/{partner_id}/date/{day}/customer/{customer_id}")
def set_delivery(partner_id: int, day: date, customer_id: int, body: LogAction,
                 db: Session = Depends(get_db), current_user: dict = Depends(require_any)):
    """
    Idempotent: do baar dabane par bhi ek hi log. Kharab network mein retry safe hai.
      done      -> quantity/milk_type nahi diya toh plan wala
      cancelled -> quantity 0, amount 0
      pending   -> log hata do (undo)
    """
    check_partner_access(current_user, partner_id)
    if day > ist_today():
        raise HTTPException(status_code=400, detail="Future date ki delivery log nahi ho sakti")

    try:
        customer = get_customer_or_404(db, customer_id)
        if current_user["role"] == "delivery_partner" and customer.delivery_partner_id != partner_id:
            raise HTTPException(status_code=403, detail="Ye customer aapka nahi hai")
        if not db.query(DeliveryPartners.id).filter(DeliveryPartners.id == partner_id).first():
            raise HTTPException(status_code=404, detail="Partner not found")

        existing = db.query(DeliveryLogs).filter(
            DeliveryLogs.delivery_partner_id == partner_id,
            DeliveryLogs.customer_id == customer_id,
            DeliveryLogs.delivery_date == day).first()

        override = db.query(DeliveryOverrides).filter(
            DeliveryOverrides.customer_id == customer_id,
            DeliveryOverrides.date == day).first()

        if (current_user["role"] == "delivery_partner" and existing is None
                and override and override.action == "skip"):
            raise HTTPException(status_code=403, detail="Admin ne aaj ke liye band kiya hai, refresh karo")
            
        if body.status == "pending":
            if existing:
                db.delete(existing)
        else:
            rates = {r.milk_type: float(r.rate) for r in db.query(MilkRates).all()}
            plan = plan_for(customer, override, rates)
            override = db.query(DeliveryOverrides).filter(
                DeliveryOverrides.customer_id == customer_id, DeliveryOverrides.date == day).first()

            milk_type = clean_milk_type(body.milk_type) or plan["milk_type"]
            check_milk_type(db, customer, milk_type)
            rate = rate_for(customer, milk_type, rates)

            if body.status == "done":
                qty = body.quantity if body.quantity is not None else plan["quantity"]
                amount = round(qty * rate, 2)
            else:
                qty, amount = 0.0, 0.0

            if existing:
                log = existing
            else:
                log = DeliveryLogs(delivery_partner_id=partner_id, customer_id=customer_id, delivery_date=day)
                db.add(log)
            log.delivery_status = body.status
            log.quantity_delivered = qty
            log.milk_type = milk_type
            log.rate_applied = rate
            log.amount = amount
            log.delivery_time = ist_time()

        db.flush()
        update_ledger(customer_id, month_of(day), db)
        db.commit()
        result = build_schedule(db, day, partner_id=partner_id, only_customer_id=customer_id)
        return {"item": result["items"][0] if result["items"] else None}
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Ye delivery abhi hi update ho chuki hai, refresh karo")
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail="error: " + str(e))


# ---------- admin: us din ke badlav ----------

def _check_future(day: date):
    if day < ist_today():
        raise HTTPException(status_code=400, detail="Beete hue din ka schedule nahi badal sakte (logs edit karo)")


@router.put("/schedule/override")
def set_override(body: OverrideIn, db: Session = Depends(get_db), current_user: dict = Depends(require_admin)):
    _check_future(body.date)
    try:
        customer = get_customer_or_404(db, body.customer_id)
        milk_type = clean_milk_type(body.milk_type)
        if body.action == "change":
            if body.quantity is None and not milk_type:
                raise HTTPException(status_code=400, detail="Change ke liye quantity ya milk type do")
            check_milk_type(db, customer, milk_type)

        row = db.query(DeliveryOverrides).filter(
            DeliveryOverrides.customer_id == body.customer_id, DeliveryOverrides.date == body.date).first()
        if not row:
            row = DeliveryOverrides(customer_id=body.customer_id, date=body.date)
            db.add(row)
        row.action = body.action
        row.quantity = body.quantity if body.action == "change" else None
        row.milk_type = milk_type if body.action == "change" else None
        row.note = (body.note or "").strip() or None
        row.created_by = current_user.get("user_id")
        db.commit()
        result = build_schedule(db, body.date, only_customer_id=body.customer_id)
        return result["items"][0]
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Override abhi hi update hua hai, dobara try karo")
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail="error: " + str(e))


@router.delete("/schedule/override/customer/{customer_id}/date/{day}")
def clear_override(customer_id: int, day: date, db: Session = Depends(get_db), current_user: dict = Depends(require_admin)):
    """Badlav hata do, customer wapas apne default plan par."""
    try:
        deleted = db.query(DeliveryOverrides).filter(
            DeliveryOverrides.customer_id == customer_id, DeliveryOverrides.date == day).delete()
        db.commit()
        return {"deleted": deleted}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail="error: " + str(e))


def _range_days(body: RangeIn):
    if body.to_date < body.from_date:
        raise HTTPException(status_code=400, detail="to_date, from_date se pehle nahi ho sakti")
    _check_future(body.from_date)
    count = (body.to_date - body.from_date).days + 1
    if count > MAX_RANGE_DAYS:
        raise HTTPException(status_code=400, detail=f"Ek baar mein maximum {MAX_RANGE_DAYS} din")
    return [body.from_date + timedelta(days=i) for i in range(count)]


@router.post("/schedule/override/range")
def skip_range(body: RangeIn, db: Session = Depends(get_db), current_user: dict = Depends(require_admin)):
    """'Ye customer 5 se 10 tak band' — us range ke har din ke liye skip."""
    days = _range_days(body)
    try:
        get_customer_or_404(db, body.customer_id)
        existing = {o.date: o for o in db.query(DeliveryOverrides).filter(
            DeliveryOverrides.customer_id == body.customer_id,
            DeliveryOverrides.date >= days[0], DeliveryOverrides.date <= days[-1]).all()}
        note = (body.note or "").strip() or None
        for d in days:
            row = existing.get(d)
            if not row:
                row = DeliveryOverrides(customer_id=body.customer_id, date=d)
                db.add(row)
            row.action, row.quantity, row.milk_type, row.note = "skip", None, None, note
            row.created_by = current_user.get("user_id")
        db.commit()
        return {"days": len(days), "from_date": str(days[0]), "to_date": str(days[-1])}
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail="error: " + str(e))


@router.post("/schedule/override/range/clear")
def clear_range(body: RangeIn, db: Session = Depends(get_db), current_user: dict = Depends(require_admin)):
    """Range ke saare badlav hata do (customer jaldi wapas aa gaya)."""
    days = _range_days(body)
    try:
        deleted = db.query(DeliveryOverrides).filter(
            DeliveryOverrides.customer_id == body.customer_id,
            DeliveryOverrides.date >= days[0], DeliveryOverrides.date <= days[-1]).delete()
        db.commit()
        return {"deleted": deleted}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail="error: " + str(e))


class BulkOverrideIn(BaseModel):
    dry_run: bool = False
    action: Literal["skip", "change", "clear"]

    # kise apply karna hai — in sabko AND (intersection) kiya jaata hai
    customer_ids: Optional[list[int]] = None
    area_ids: Optional[list[int]] = None
    partner_ids: Optional[list[int]] = None
    milk_types: Optional[list[str]] = None   # customer ke DEFAULT milk_type se match

    # kab apply karna hai — ya to range do, ya dates ki list, dono nahi
    from_date: Optional[date] = None
    to_date: Optional[date] = None
    dates: Optional[list[date]] = None

    # "change" ke liye
    quantity: Optional[float] = Field(default=None, gt=0, le=1000)
    milk_type: Optional[str] = None
    note: Optional[str] = Field(default=None, max_length=300)


MAX_BULK_COMBINATIONS = 20000   # customers x dates, Render free tier ko bachane ke liye


# ---------- helpers (naye) ----------

def _resolve_bulk_dates(body: BulkOverrideIn) -> list:
    if body.dates:
        days = sorted(set(body.dates))
    elif body.from_date and body.to_date:
        if body.to_date < body.from_date:
            raise HTTPException(status_code=400, detail="to_date, from_date se pehle nahi ho sakti")
        count = (body.to_date - body.from_date).days + 1
        if count > MAX_RANGE_DAYS:
            raise HTTPException(status_code=400, detail=f"Ek baar mein maximum {MAX_RANGE_DAYS} din")
        days = [body.from_date + timedelta(days=i) for i in range(count)]
    else:
        raise HTTPException(status_code=400, detail="Ya toh dates do, ya from_date+to_date")

    if days and days[0] < ist_today():
        raise HTTPException(status_code=400, detail="Beete hue din ka schedule nahi badal sakte")
    if len(days) > MAX_RANGE_DAYS:
        raise HTTPException(status_code=400, detail=f"Ek baar mein maximum {MAX_RANGE_DAYS} din")
    return days


def _resolve_bulk_customers(db: Session, body: BulkOverrideIn) -> list:
    q = db.query(MasterCustomers).filter(MasterCustomers.status == "active")
    if body.customer_ids:
        q = q.filter(MasterCustomers.id.in_(body.customer_ids))
    if body.area_ids:
        q = q.filter(MasterCustomers.area_id.in_(body.area_ids))
    if body.partner_ids:
        q = q.filter(MasterCustomers.delivery_partner_id.in_(body.partner_ids))
    if body.milk_types:
        q = q.filter(MasterCustomers.milk_type.in_(body.milk_types))

    if not (body.customer_ids or body.area_ids or body.partner_ids or body.milk_types):
        raise HTTPException(status_code=400, detail="Kam se kam ek customer ya ek filter (area/partner/milk) chuno")

    customers = q.all()
    if not customers:
        raise HTTPException(status_code=400, detail="In filters se koi active customer nahi mila")
    return customers


# ---------- POST /schedule/overrides/bulk ----------

@router.post("/schedule/overrides/bulk")
def bulk_override(body: BulkOverrideIn, db: Session = Depends(get_db),
                  current_user: dict = Depends(require_admin)):
    """
    Multiple customers x multiple dates, ek hi call mein — filters (area/partner/milk)
    se ya seedhe customer_ids se. dry_run=true pe sirf preview, kuch likhta nahi.
    """
    customers = _resolve_bulk_customers(db, body)
    days = _resolve_bulk_dates(body)

    if len(customers) * len(days) > MAX_BULK_COMBINATIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Bahut zyada combinations ({len(customers)} customers x {len(days)} din). "
                   f"Range ya customers kam karo."
        )

    milk_type = clean_milk_type(body.milk_type)
    if body.action == "change":
        if body.quantity is None and not milk_type:
            raise HTTPException(status_code=400, detail="Change ke liye quantity ya milk type do")
        if milk_type and not db.query(MilkRates.id).filter(MilkRates.milk_type == milk_type).first():
            raise HTTPException(status_code=400, detail=f"Milk type '{milk_type}' not found in milk rates")

    sample_names = sorted(c.name for c in customers)[:5]

    if body.dry_run:
        affected = len(customers) * len(days)
        return {
            "dry_run": True,
            "action": body.action,
            "affected_customers": len(customers),
            "affected_dates": len(days),
            "applied": 0,
            "from_date": str(days[0]),
            "to_date": str(days[-1]),
            "sample_customers": sample_names,
        }

    try:
        customer_ids = [c.id for c in customers]
        applied = 0

        if body.action == "clear":
            applied = (db.query(DeliveryOverrides)
                       .filter(DeliveryOverrides.customer_id.in_(customer_ids),
                               DeliveryOverrides.date.in_(days))
                       .delete(synchronize_session=False))
        else:
            existing = {
                (o.customer_id, o.date): o
                for o in db.query(DeliveryOverrides).filter(
                    DeliveryOverrides.customer_id.in_(customer_ids),
                    DeliveryOverrides.date.in_(days)).all()
            }
            note = (body.note or "").strip() or None
            for cid in customer_ids:
                for d in days:
                    row = existing.get((cid, d))
                    if not row:
                        row = DeliveryOverrides(customer_id=cid, date=d)
                        db.add(row)
                    row.action = body.action
                    row.quantity = body.quantity if body.action == "change" else None
                    row.milk_type = milk_type if body.action == "change" else None
                    row.note = note
                    row.created_by = current_user.get("user_id")
                    applied += 1

        db.commit()
        return {
            "dry_run": False,
            "action": body.action,
            "affected_customers": len(customers),
            "affected_dates": len(days),
            "applied": applied,
            "from_date": str(days[0]),
            "to_date": str(days[-1]),
            "sample_customers": sample_names,
        }
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Ek ya zyada override abhi hi update hue, dobara try karo")
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail="error: " + str(e))


# ---------- GET /schedule/calendar ----------

@router.get("/schedule/calendar")
def schedule_calendar(from_date: date, to_date: date,
                      partner_id: Optional[int] = None,
                      area_id: Optional[int] = None,
                      milk_type: Optional[str] = None,
                      include_logs: bool = True,
                      db: Session = Depends(get_db),
                      current_user: dict = Depends(require_admin)):
    """
    Ek call mein poore month/range ka data: customer list + unke overrides/logs
    is range mein + din-wise summary. Calendar grid isi se banta hai, 30 alag
    /schedule/date/{day} calls nahi karne padte.
    """
    if to_date < from_date:
        raise HTTPException(status_code=400, detail="to_date, from_date se pehle nahi ho sakti")
    span = (to_date - from_date).days + 1
    if span > MAX_RANGE_DAYS:
        raise HTTPException(status_code=400, detail=f"Ek baar mein maximum {MAX_RANGE_DAYS} din")

    rates = {r.milk_type: float(r.rate) for r in db.query(MilkRates).all()}

    cust_q = db.query(MasterCustomers).filter(MasterCustomers.status == "active")
    if partner_id is not None:
        cust_q = cust_q.filter(MasterCustomers.delivery_partner_id == partner_id)
    if area_id is not None:
        cust_q = cust_q.filter(MasterCustomers.area_id == area_id)
    if milk_type:
        cust_q = cust_q.filter(MasterCustomers.milk_type == milk_type)
    customers = cust_q.all()
    customer_ids = [c.id for c in customers]

    area_names = {a.id: a.name for a in db.query(Areas).all()}
    partner_names = {p.id: p.name for p in db.query(DeliveryPartners).all()}

    overrides_by_cust = {}
    if customer_ids:
        for o in db.query(DeliveryOverrides).filter(
                DeliveryOverrides.customer_id.in_(customer_ids),
                DeliveryOverrides.date >= from_date, DeliveryOverrides.date <= to_date).all():
            overrides_by_cust.setdefault(o.customer_id, {})[o.date] = o

    logs_by_cust = {}
    if include_logs and customer_ids:
        for log in db.query(DeliveryLogs).filter(
                DeliveryLogs.customer_id.in_(customer_ids),
                DeliveryLogs.delivery_date >= from_date, DeliveryLogs.delivery_date <= to_date).all():
            logs_by_cust.setdefault(log.customer_id, {})[log.delivery_date] = log

    day_list = [from_date + timedelta(days=i) for i in range(span)]

    customers_out = []
    day_stats = {d: {"total_customers": 0, "skipped": 0, "changed": 0,
                     "planned_litres": 0.0, "delivered_litres": 0.0} for d in day_list}

    for c in customers:
        c_overrides = overrides_by_cust.get(c.id, {})
        c_logs = logs_by_cust.get(c.id, {})

        overrides_out = [{
            "date": str(d), "action": o.action, "quantity": o.quantity,
            "milk_type": o.milk_type, "note": o.note,
        } for d, o in sorted(c_overrides.items())]

        logs_out = [{
            "date": str(d), "status": log.delivery_status,
            "quantity": float(log.quantity_delivered or 0),
            "milk_type": log.milk_type or c.milk_type,
            "amount": None if log.amount is None else float(log.amount),
        } for d, log in sorted(c_logs.items())]

        customers_out.append({
            "customer_id": c.id, "name": c.name, "phone": c.phone,
            "area_id": c.area_id, "area": area_names.get(c.area_id),
            "delivery_partner_id": c.delivery_partner_id,
            "partner_name": partner_names.get(c.delivery_partner_id),
            "default_quantity": float(c.default_quantity or 1.0),
            "default_milk_type": c.milk_type,
            "default_rate": float(c.rate or 0),
            "overrides": overrides_out,
            "logs": logs_out,
        })

        for d in day_list:
            stat = day_stats[d]
            stat["total_customers"] += 1
            plan = plan_for(c, c_overrides.get(d), rates)
            if plan["skip"]:
                stat["skipped"] += 1
            else:
                stat["planned_litres"] += plan["quantity"]
            if plan["changed"]:
                stat["changed"] += 1
            log = c_logs.get(d)
            if log and log.delivery_status == "done":
                stat["delivered_litres"] += float(log.quantity_delivered or 0)

    days_out = [{
        "date": str(d),
        "total_customers": day_stats[d]["total_customers"],
        "skipped": day_stats[d]["skipped"],
        "changed": day_stats[d]["changed"],
        "planned_litres": round(day_stats[d]["planned_litres"], 2),
        "delivered_litres": round(day_stats[d]["delivered_litres"], 2),
    } for d in day_list]

    milk_types_out = [{"milk_type": k, "rate": v} for k, v in sorted(rates.items())]

    return {
        "from_date": str(from_date), "to_date": str(to_date),
        "milk_types": milk_types_out,
        "customers": customers_out,
        "days": days_out,
    }
