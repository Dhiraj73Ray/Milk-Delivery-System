from datetime import datetime, timedelta
from jose import JWTError, jwt
import bcrypt
from fastapi import Depends, HTTPException, status, Request # 👈 Added Request
from sqlalchemy.orm import Session
from database import get_db
import os
from dotenv import load_dotenv

load_dotenv()

SECRET_KEY = os.getenv("SECRET_KEY")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 2  # 2 hours

# ❌ REMOVED: oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")

# --- Production-Safe Password Hashing ---
def hash_password(password: str) -> str:
    password_bytes = password.encode('utf-8')
    salt = bcrypt.gensalt()
    hashed_bytes = bcrypt.hashpw(password_bytes, salt)
    return hashed_bytes.decode('utf-8')

def verify_password(plain: str, hashed: str) -> bool:
    try:
        plain_bytes = plain.encode('utf-8')
        hashed_bytes = hashed.encode('utf-8')
        return bcrypt.checkpw(plain_bytes, hashed_bytes)
    except Exception:
        return False

# --- Token Helper ---
def create_access_token(data: dict) -> str:
    to_encode = data.copy()
    expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode["exp"] = expire
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

# --- get_current_user dependency ---
def get_current_user(
    request: Request, # 👈 Changed from token: str = Depends(oauth2_scheme)
    db: Session = Depends(get_db)
):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    
    # 👈 Extract token from the HttpOnly Cookie
    token = request.cookies.get("access_token")
    
    if not token:
        raise credentials_exception

    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        phone: str = payload.get("sub")# type: ignore
        role: str = payload.get("role")# type: ignore
        user_id: int = payload.get("user_id")# type: ignore
        delivery_partner_id: int = payload.get("delivery_partner_id")# type: ignore
        if phone is None or role is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    return {"phone": phone, "role": role, "user_id": user_id, "delivery_partner_id": delivery_partner_id}

# --- Permission Guards ---
def require_admin(current_user: dict = Depends(get_current_user)):
    if current_user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Admins only")
    return current_user

def require_delivery_partner(current_user: dict = Depends(get_current_user)):
    if current_user["role"] != "delivery_partner":
        raise HTTPException(status_code=403, detail="Delivery partners only")
    return current_user

def require_any(current_user: dict = Depends(get_current_user)):
    return current_user