# Save this as create_admin.py in your Backend folder
from passlib.context import CryptContext
from database import SessionLocal
from models import Users

pwd_context = CryptContext(schemes=['bcrypt'], deprecated='auto')
db = SessionLocal()

# Hash the password
hashed = pwd_context.hash('admin123')
print(f"Hash: {hashed}")

# Update or create admin
admin = db.query(Users).filter(Users.phone == 'admin').first()
if admin:
    admin.hashed_password = hashed
    print("Admin password updated")
else:
    admin = Users(
        name='Admin',
        phone='admin',
        hashed_password=hashed,
        role='admin'
    )
    db.add(admin)
    print("Admin created")

db.commit()
db.close()
print("Done!")