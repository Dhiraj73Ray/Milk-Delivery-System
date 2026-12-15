from database import Base
from sqlalchemy import Column, Integer, String, DateTime, Float, ForeignKey, Date, Time, UniqueConstraint
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship
from datetime import datetime
from zoneinfo import ZoneInfo
from sqlalchemy import Numeric

IST = ZoneInfo("Asia/Kolkata")

def ist_today():
    return datetime.now(IST).date()

def ist_time():
    return datetime.now(IST).time()

class DeliveryPartners(Base):
    __tablename__ = "delivery_partners"
    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    phone = Column(String, unique=True, nullable=False, index=True)
    area = Column(String, nullable=False)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())


class Areas(Base):
    __tablename__ = "areas"
    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)                          # jaisa admin ne likha (display)
    name_key = Column(String, unique=True, nullable=False, index=True)   # lowercase, spaces ek (match ke liye)
    created_at = Column(DateTime, server_default=func.now())


class MasterCustomers(Base):
    __tablename__  = "master_customers"
    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    phone = Column(String,  unique=True, nullable=False, index=True)
    address = Column(String, nullable=False)
    milk_type = Column(String, nullable=False)
    rate = Column(Float, nullable=False)
    delivery_partner_id = Column(Integer, ForeignKey("delivery_partners.id"), nullable=True)
    previous_balance = Column(Numeric(10, 2, asdecimal=False), nullable=False, default=0)
    default_quantity = Column(Float, nullable=False, default=1.0, server_default="1.0")
    area_id = Column(Integer, ForeignKey("areas.id"), nullable=True)
    status = Column(String, nullable=False, server_default="active")
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    area = relationship("Areas", lazy="joined")

    @property
    def area_name(self):
        return self.area.name if self.area else None


class DeliveryLogs(Base):
    __tablename__ = "delivery_logs"
    id = Column(Integer, primary_key=True)
    delivery_partner_id = Column(Integer, ForeignKey("delivery_partners.id"), nullable=False)
    customer_id = Column(Integer, ForeignKey("master_customers.id"), nullable=False)
    delivery_status = Column(String, server_default="done")
    milk_type = Column(String, nullable=True)     # us din asal mein kaunsa milk diya
    quantity_delivered = Column(Float, server_default="1.0")
    rate_applied = Column(Numeric(10, 2, asdecimal=False), nullable=True)
    amount = Column(Numeric(10, 2, asdecimal=False), nullable=True)
    delivery_time = Column(Time, default=ist_time, server_default=func.current_time(), nullable=False)
    delivery_date = Column(Date, default=ist_today, server_default=func.current_date(), nullable=False)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        UniqueConstraint("delivery_partner_id", "customer_id", "delivery_date"),
    )

class DeliveryOverrides(Base):
    """Kisi customer ke liye kisi ek din ka badlav (skip, ya alag quantity/milk type)."""
    __tablename__ = "delivery_overrides"
    id = Column(Integer, primary_key=True)
    customer_id = Column(Integer, ForeignKey("master_customers.id"), nullable=False)
    date = Column(Date, nullable=False, index=True)
    action = Column(String, nullable=False)       # "skip" | "change"
    quantity = Column(Float, nullable=True)
    milk_type = Column(String, nullable=True)
    note = Column(String, nullable=True)
    created_by = Column(Integer, nullable=True)   # users.id
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        UniqueConstraint("customer_id", "date", name="uq_override_customer_date"),
    )


class Payments(Base):
    __tablename__ = "payments"
    id = Column(Integer, primary_key=True)
    customer_id = Column(Integer, ForeignKey("master_customers.id"), nullable=False)
    amount = Column(Float, nullable=False)
    payment_mode = Column(String, nullable=True)
    for_month = Column(String, nullable=False)
    payment_date = Column(Date, default=ist_today, server_default=func.current_date(), nullable=False)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())


class MilkRates(Base):
    __tablename__ = "milk_rates"
    id = Column(Integer, primary_key=True)
    milk_type = Column(String, unique=True, nullable=False)
    rate = Column(Numeric(10, 2, asdecimal=False), nullable=False)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

class Users(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    phone = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    role = Column(String, server_default="delivery_partner")  # "admin" or "delivery_partner"
    delivery_partner_id = Column(Integer, ForeignKey("delivery_partners.id"), nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())


class MonthlyBills(Base):
    __tablename__ = "monthly_bills"
    __table_args__ = (
        UniqueConstraint("customer_id", "month", name="uq_bill_customer_month"),
    )
    id = Column(Integer, primary_key=True)
    customer_id = Column(Integer, ForeignKey("master_customers.id"), nullable=False)
    month = Column(String, nullable=False)
    total_litres = Column(Float, default=0)
    current_bill_amount = Column(Numeric(10, 2, asdecimal=False), nullable=False, default=0)
    previous_balance = Column(Numeric(10, 2, asdecimal=False), nullable=False, default=0)
    total_payable = Column(Numeric(10, 2, asdecimal=False), nullable=False, default=0)
    total_paid = Column(Numeric(10, 2, asdecimal=False), nullable=False, default=0)
    closing_balance = Column(Numeric(10, 2, asdecimal=False), nullable=False, default=0)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())