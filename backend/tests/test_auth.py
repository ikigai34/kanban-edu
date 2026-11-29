import requests
from conftest import BASE_URL


def test_login_success():
    res = requests.post(
        f"{BASE_URL}/auth/login",
        data={"username": "teacher@mail.com", "password": "password"},
    )
    assert res.status_code == 200
    data = res.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"


def test_login_wrong_password():
    res = requests.post(
        f"{BASE_URL}/auth/login",
        data={"username": "teacher@mail.com", "password": "wrong_password"},
    )
    assert res.status_code == 400


def test_get_me_authorized(student_headers):
    res = requests.get(f"{BASE_URL}/auth/me", headers=student_headers)
    assert res.status_code == 200
    data = res.json()
    assert data["email"] == "user@togu.dv"
    assert data["role"] == "student"


def test_get_me_unauthorized():
    res = requests.get(f"{BASE_URL}/auth/me")
    assert res.status_code == 401
