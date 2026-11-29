import pytest
import requests

BASE_URL = "http://localhost:8000/api/v1"


def login_and_get_token(email: str, password: str) -> str:
    res = requests.post(
        f"{BASE_URL}/auth/login",
        data={"username": email, "password": password},
    )
    assert res.status_code == 200, f"не удалось войти за {email}: {res.text}"
    return res.json()["access_token"]


@pytest.fixture(scope="session")
def teacher_headers():
    token = login_and_get_token("teacher@mail.com", "password")
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="session")
def student_headers():
    token = login_and_get_token("user@togu.dv", "password")
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="session")
def course_id(teacher_headers):
    res = requests.get(f"{BASE_URL}/courses/", headers=teacher_headers)
    assert res.status_code == 200
    courses = res.json()
    assert len(courses) > 0, "у преподавателя должен быть хотя бы один курс"
    return courses[0]["id"]
