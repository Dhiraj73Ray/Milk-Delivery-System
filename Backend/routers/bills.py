import re
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, literal_column
from sqlalchemy.orm import Session

from database import get_db
from models import (MasterCustomers, DeliveryLogs, Payments, DeliveryPartners,
                    MonthlyBills, ist_today)
from auth.auth_utils import require_admin

router = APIRouter()


# ---------- month helpers ----------

def month_of(d) -> str:
    return d.strftime("%Y-%m")


def current_month() -> str:
    return month_of(ist_today())


def get_next_month(month_str: str) -> str:
    year, month = map(int, month_str.split("-"))
    return f"{year + 1}-01" if month == 12 else f"{year}-{month + 1:02d}"


def validate_month(month_str: str) -> None:
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month_str):
        raise HTTPException(status_code=400, detail="Month must be in YYYY-MM format")


# ---------- ledger ----------

def update_ledger(customer_id: int, from_month: str | None, db: Session):
    """
    from_month se aaj tak ke monthly_bills rows banata/update karta hai.
    Usse purane months ko chhedta nahi: pichhle row ka closing_balance uthata hai.
    from_month=None matlab shuru se rebuild.
    Commit caller karega.
    """
    db.flush()

    # Row lock: ek customer ka ledger ek time par ek hi request update kare
    customer = (db.query(MasterCustomers)
                .filter(MasterCustomers.id == customer_id)
                .with_for_update(of=MasterCustomers).first())
    if not customer:
        return

    log_first, log_last = db.query(
        func.min(DeliveryLogs.delivery_date), func.max(DeliveryLogs.delivery_date)
    ).filter(DeliveryLogs.customer_id == customer_id).one()
    log_first = month_of(log_first) if log_first else None
    log_last = month_of(log_last) if log_last else None

    pay_first, pay_last = db.query(
        func.min(Payments.for_month), func.max(Payments.for_month)
    ).filter(Payments.customer_id == customer_id).one()

    bill_first, bill_last = db.query(
        func.min(MonthlyBills.month), func.max(MonthlyBills.month)
    ).filter(MonthlyBills.customer_id == customer_id).one()

    previous_bill = None
    if from_month:
        previous_bill = (db.query(MonthlyBills)
                         .filter(MonthlyBills.customer_id == customer_id,
                                 MonthlyBills.month < from_month)
                         .order_by(MonthlyBills.month.desc()).first())

    if previous_bill:
        start = get_next_month(previous_bill.month)   # beech ke khaali months bhi bharenge
        balance = float(previous_bill.closing_balance or 0)
    else:
        start = min([m for m in (from_month, log_first, pay_first, bill_first) if m],
                    default=current_month())
        balance = float(customer.previous_balance or 0)

    end = max(m for m in (current_month(), from_month, log_last, pay_last, bill_last) if m)

    # Har month ki alag query nahi: logs aur payments ek-ek grouped query mein
    year, month = map(int, start.split("-"))
    log_month = func.to_char(DeliveryLogs.delivery_date, literal_column("'YYYY-MM'"))

    logs = {
        m: (float(amount or 0), float(litres or 0))
        for m, amount, litres in db.query(
            log_month,
            func.sum(DeliveryLogs.amount),
            func.sum(DeliveryLogs.quantity_delivered),
        ).filter(
            DeliveryLogs.customer_id == customer_id,
            DeliveryLogs.delivery_status == "done",
            DeliveryLogs.delivery_date >= date(year, month, 1),
        ).group_by(log_month).all()
    }

    paid = {
        m: float(total or 0)
        for m, total in db.query(Payments.for_month, func.sum(Payments.amount))
        .filter(Payments.customer_id == customer_id, Payments.for_month >= start)
        .group_by(Payments.for_month).all()
    }

    bills = {
        b.month: b for b in db.query(MonthlyBills)
        .filter(MonthlyBills.customer_id == customer_id, MonthlyBills.month >= start).all()
    }

    month_str = start
    while month_str <= end:
        amount, litres = logs.get(month_str, (0.0, 0.0))
        total_paid = paid.get(month_str, 0.0)
        total_payable = round(balance + amount, 2)
        closing = round(total_payable - total_paid, 2)

        bill = bills.get(month_str)
        if not bill:
            bill = MonthlyBills(customer_id=customer_id, month=month_str)
            db.add(bill)

        bill.total_litres = litres
        bill.current_bill_amount = round(amount, 2)
        bill.previous_balance = round(balance, 2)
        bill.total_payable = total_payable
        bill.total_paid = round(total_paid, 2)
        bill.closing_balance = closing

        balance = closing
        month_str = get_next_month(month_str)

    db.flush()


def rebuild_all_ledgers(db: Session) -> int:
    ids = [row.id for row in db.query(MasterCustomers.id).order_by(MasterCustomers.id)]
    for customer_id in ids:
        update_ledger(customer_id, None, db)
    return len(ids)


def fetch_bill(customer_id: int, for_month: str, db: Session):
    """Row hai toh seedha padho. Nahi hai tabhi banao."""
    query = db.query(MonthlyBills).filter(
        MonthlyBills.customer_id == customer_id, MonthlyBills.month == for_month)

    bill = query.first()
    if bill:
        return bill

    first_month = db.query(func.min(MonthlyBills.month)).filter(
        MonthlyBills.customer_id == customer_id).scalar()
    if first_month and for_month < first_month:
        return None   # us month mein customer tha hi nahi

    update_ledger(customer_id, for_month, db)
    return query.first()


def bill_response(customer, partner, bill):
    return {
        "customer_id": customer.id,
        "customer_name": customer.name,
        "partner_id": partner.id if partner else None,
        "partner_name": partner.name if partner else "No Partner",
        "status": customer.status,
        "month": bill.month,
        "rate_per_litre": customer.rate,
        "total_litres": bill.total_litres,
        "total_amount": bill.current_bill_amount,
        "previous_balance": bill.previous_balance,
        "grand_total": bill.total_payable,
        "total_paid": bill.total_paid,
        "balance": bill.closing_balance,
    }


def check_bill_month(for_month: str):
    validate_month(for_month)
    if for_month > current_month():
        raise HTTPException(status_code=400, detail="Bill for a future month cannot be generated")


# ---------- routes ----------

@router.get("/bills/customer/{customer_id}/month/{for_month}")
def get_customer_bill(customer_id: int, for_month: str, db: Session = Depends(get_db), current_user: dict = Depends(require_admin)):
    check_bill_month(for_month)
    try:
        customer = db.query(MasterCustomers).filter(MasterCustomers.id == customer_id).first()
        if not customer:
            raise HTTPException(status_code=404, detail="Customer not found")

        bill = fetch_bill(customer_id, for_month, db)
        if not bill:
            raise HTTPException(status_code=404, detail="No bill for this customer in this month")

        partner = db.query(DeliveryPartners).filter(DeliveryPartners.id == customer.delivery_partner_id).first()
        response = bill_response(customer, partner, bill)
        db.commit()
        return response
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail="error: " + str(e))


@router.get("/bills/month/{for_month}")
def get_all_bills_for_month(for_month: str, db: Session = Depends(get_db), current_user: dict = Depends(require_admin)):
    check_bill_month(for_month)
    try:
        customers = db.query(MasterCustomers).order_by(MasterCustomers.id).all()
        partners = {p.id: p for p in db.query(DeliveryPartners).all()}
        result = []

        for customer in customers:
            bill = fetch_bill(customer.id, for_month, db)
            if not bill:
                continue
            # Hold/stopped customer tabhi dikhe jab koi hisaab baaki ya activity ho
            has_money = any((bill.total_payable, bill.total_paid, bill.closing_balance,
                             bill.previous_balance))
            if customer.status != "active" and not has_money:
                continue
            result.append(bill_response(customer, partners.get(customer.delivery_partner_id), bill))

        db.commit()
        return result
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail="error: " + str(e))


@router.post("/bills/rebuild")
def rebuild_bills(db: Session = Depends(get_db), current_user: dict = Depends(require_admin)):
    """Sirf ek baar (ya DB mein manually edit karne ke baad) chalana hai."""
    try:
        count = rebuild_all_ledgers(db)
        db.commit()
        return {"message": f"Ledger rebuilt for {count} customers"}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail="error: " + str(e))
