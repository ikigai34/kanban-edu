from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.core.security import hash_password
from app.models.user import User, UserRole

DEMO_USERS = [
    {
        "email": "user@togu.dv",
        "full_name": "Иван Иванов",
        "role": UserRole.STUDENT,
        "password": "password",
    },
    {
        "email": "vasilieva@togu.dv",
        "full_name": "Васильева Е.А.",
        "role": UserRole.TEACHER,
        "password": "password",
    },
    {
        "email": "teacher@mail.com",
        "full_name": "Преподаватель ТОГУ",
        "role": UserRole.TEACHER,
        "password": "password",
    },
]


async def seed_demo_data() -> None:
    """Ensure default demo accounts exist without overwriting existing DB data."""
    try:
        async with AsyncSessionLocal() as session:
            result = await session.execute(
                select(User.email).where(User.email.in_([u["email"] for u in DEMO_USERS]))
            )
            existing_emails = set(result.scalars().all())

            created = False
            for user_data in DEMO_USERS:
                if user_data["email"] in existing_emails:
                    continue
                session.add(
                    User(
                        email=user_data["email"],
                        hashed_password=hash_password(user_data["password"]),
                        full_name=user_data["full_name"],
                        role=user_data["role"],
                        is_active=True,
                    )
                )
                created = True

            if created:
                await session.commit()
    except Exception as exc:
        print(f"[seed_demo_data] skipped: {exc}")
