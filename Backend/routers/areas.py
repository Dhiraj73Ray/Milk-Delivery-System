import re
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database import get_db
from models import Areas
from auth.auth_utils import require_admin

router = APIRouter()


# ---------- matching helpers ----------

def area_key(name: str) -> str:
    """'  Kolshet  Road! ' -> 'kolshet road'  (lowercase, punctuation hata ke, spaces ek)"""
    cleaned = re.sub(r"[^\w\s]", " ", (name or "").lower())
    return " ".join(cleaned.split())


def area_tokens(key: str) -> set:
    # 1-2 letter ke tukde (jaise 'no', 'a') match mein ginte nahi
    return {t for t in key.split() if len(t) >= 3}


def find_area_matches(db: Session, name: str):
    """(exact, partial) : exact = same naam (case/space ignore), partial = koi ek word common."""
    key = area_key(name)
    tokens = area_tokens(key)
    exact, partial = None, []
    for area in db.query(Areas).order_by(Areas.name).all():
        if area.name_key == key:
            exact = area
        elif tokens & area_tokens(area.name_key):
            partial.append(area)
    return exact, partial


def resolve_area(db: Session, area_id: Optional[int], area_name: Optional[str], confirm_new: bool) -> Optional[int]:
    """
    Customer create/update ke time area_id nikalta hai.
      - area_id diya hai          -> wahi (exist karna chahiye)
      - naam bilkul match         -> purani area reuse
      - koi word match, confirm nahi -> 409 + suggestions (UI admin ko dikhaye)
      - koi match nahi (ya confirm) -> nayi area ban jaati hai
    """
    if area_id is not None:
        if not db.query(Areas.id).filter(Areas.id == area_id).first():
            raise HTTPException(status_code=400, detail="Area not found")
        return area_id

    name = " ".join((area_name or "").split())
    if not name:
        return None

    exact, partial = find_area_matches(db, name)
    if exact:
        return exact.id

    if partial and not confirm_new:
        raise HTTPException(status_code=409, detail={
            "code": "similar_area",
            "message": f"'{name}' se milti-julti area pehle se hai. Wahi chunni hai, ya nayi banani hai?",
            "suggestions": [{"id": a.id, "name": a.name} for a in partial],
        })

    new_area = Areas(name=name, name_key=area_key(name))
    db.add(new_area)
    db.flush()
    return new_area.id


# ---------- routes ----------

@router.get("/areas")
def list_areas(db: Session = Depends(get_db), current_user: dict = Depends(require_admin)):
    return [{"id": a.id, "name": a.name} for a in db.query(Areas).order_by(Areas.name).all()]


@router.get("/areas/suggest")
def suggest_areas(q: str, db: Session = Depends(get_db), current_user: dict = Depends(require_admin)):
    """Admin type karte waqt UI isse suggestions dikhaye."""
    if not area_key(q):
        return {"exact": None, "similar": []}
    exact, partial = find_area_matches(db, q)
    return {
        "exact": {"id": exact.id, "name": exact.name} if exact else None,
        "similar": [{"id": a.id, "name": a.name} for a in partial],
    }
