import requests
from conftest import BASE_URL


def test_student_cannot_create_course(student_headers):
    res = requests.post(
        f"{BASE_URL}/courses/",
        headers=student_headers,
        json={"title": "запрещённый курс", "description": "не должен создаться"},
    )
    assert res.status_code == 403


def test_teacher_course_crud(teacher_headers, student_headers):
    # 1. создание курса преподавателем
    create_res = requests.post(
        f"{BASE_URL}/courses/",
        headers=teacher_headers,
        json={"title": "тестовая дисциплина", "description": "описание для теста"},
    )
    assert create_res.status_code == 201
    new_course_id = create_res.json()["id"]

    try:
        # 2. студент не может удалить чужой курс
        forbidden_del = requests.delete(
            f"{BASE_URL}/courses/{new_course_id}",
            headers=student_headers,
        )
        assert forbidden_del.status_code == 403

        # 3. преподаватель может обновить курс
        patch_res = requests.patch(
            f"{BASE_URL}/courses/{new_course_id}",
            headers=teacher_headers,
            json={"title": "обновлённая дисциплина"},
        )
        assert patch_res.status_code == 200
        assert patch_res.json()["title"] == "обновлённая дисциплина"
    finally:
        # 4. удаление тестового курса
        del_res = requests.delete(
            f"{BASE_URL}/courses/{new_course_id}",
            headers=teacher_headers,
        )
        assert del_res.status_code == 204
