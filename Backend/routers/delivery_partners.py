from fastapi import APIRouter, Depends, HTTPException
from schemas import DeliveryPartnerCreate, DeliveryPartnerUpdate, DeliveryPartner
from database import get_db
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from models import DeliveryPartners, Areas
from routers.areas import resolve_area
from typing import Optional
from sqlalchemy import text
from auth.auth_utils import require_admin


router = APIRouter()

def _area_name_by_id(db: Session, area_id: Optional[int]) -> str:
    if area_id is None:
        return ""
    row = db.query(Areas).filter(Areas.id == area_id).first()
    if not row:
        raise HTTPException(status_code=400, detail="Area not found")
    return row.name

@router.post("/delivery-partners", response_model=DeliveryPartner)
def create_partner(partner: DeliveryPartnerCreate, db: Session = Depends(get_db), current_user: dict = Depends(require_admin)):

    if partner.phone and db.query(DeliveryPartners.id).filter(DeliveryPartners.phone == partner.phone).first():
        raise HTTPException(status_code=400, detail="Phone number already exists")

    # Dynamic area resolution: creates new area in areas table when confirmed / no partial match
    if partner.area_id is not None or (partner.area_name or "").strip():
        area_id = resolve_area(db, partner.area_id, partner.area_name, partner.confirm_new_area)
        area_value = _area_name_by_id(db, area_id)
    else:
        area_value = partner.area or ""

    new_partner = DeliveryPartners(
        name=partner.name,
        phone=partner.phone,
        area=area_value
    )
    try:
        db.add(new_partner)
        db.commit()
        db.refresh(new_partner)
        return new_partner
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Phone number already exists") 
    
@router.get("/delivery-partners", response_model = list[DeliveryPartner])
def get_all_partners(db: Session = Depends(get_db),current_user: dict = Depends(require_admin)):
    try:
        partners = db.query(DeliveryPartners).all()
        return partners
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail="error: "+str(e))
    
@router.get("/delivery-partners/{partners_id}", response_model = DeliveryPartner)
def get_partners_id(partners_id: int, db: Session = Depends(get_db),current_user: dict = Depends(require_admin)):
    try:
        partners = db.query(DeliveryPartners).filter(DeliveryPartners.id == partners_id).first()
        if partners is None:
            raise HTTPException(status_code=404, detail="Partner not found")
        return partners
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail="error: "+str(e))
    

@router.patch("/delivery-partners/{partners_id}", response_model=DeliveryPartner)
def update_partner(partner: DeliveryPartnerUpdate, partners_id: int, db: Session = Depends(get_db), current_user: dict = Depends(require_admin)):
    try:
        partners = db.query(DeliveryPartners).filter(DeliveryPartners.id == partners_id).first()
        if partners is None:
            raise HTTPException(status_code=404, detail="Partner not found")

        # Dynamic area resolution (409/400 propagate before touching partner fields)
        if partner.area_id is not None or (partner.area_name or "").strip():
            area_id = resolve_area(db, partner.area_id, partner.area_name, partner.confirm_new_area)
            partners.area = _area_name_by_id(db, area_id)
        elif partner.area is not None:
            partners.area = partner.area

        if partner.name is not None:
            partners.name = partner.name
        if partner.phone is not None:
            partners.phone = partner.phone
        db.commit()
        db.refresh(partners)
        return partners
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Phone number already exists")
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail="error: " + str(e))   

@router.delete("/delivery-partners/{partner_id}", response_model = DeliveryPartner)
def delete_partner_id(partner_id: int, db: Session = Depends(get_db),current_user: dict = Depends(require_admin)):
    try:
        partner = db.query(DeliveryPartners).filter(DeliveryPartners.id == partner_id).first()
        if partner is None:
            raise HTTPException(status_code=404, detail="Partner not found")
        db.delete(partner)
        db.commit()
        return (f"partner {partner.name} with id {partner.id} successfully deleted.")
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail="error: "+str(e))
    

@router.delete("/delivery-partners")
def delete_all_partners(db: Session = Depends(get_db),current_user: dict = Depends(require_admin)):
    try:
        db.query(DeliveryPartners).delete()
        db.commit()
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail="error: "+str(e))

@router.delete("/delivery-partners/reset/all")
def reset_partners(db: Session = Depends(get_db),current_user: dict = Depends(require_admin)):
    try:
        db.execute(text("TRUNCATE TABLE delivery_partners RESTART IDENTITY"))
        db.commit()
        return {"message": "Table reset successfully"}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=str(e))