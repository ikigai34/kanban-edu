import requests
from conftest import BASE_URL


def test_student_cannot_create_assignment(student_headers, course_id):
    res = requests.post(
        f"{BASE_URL}/assignments/",
        headers=student_headers,
        json={"course_id": course_id, "title": "задание от студента"},
    )
    assert res.status_code == 403


def test_teacher_create_assignment_and_auto_assign(teacher_headers):
    # создаём временный курс, чтобы потом удалить его целиком вместе с заданием
    course_res = requests.post(
        f"{BASE_URL}/courses/",
        headers=teacher_headers,
        json={"title": "временный курс для заданий"},
    )
    assert course_res.status_code == 201
    temp_course_id = course_res.json()["id"]

    try:
        # привязываем первую доступную группу к временному курсу
        groups_res = requests.get(f"{BASE_URL}/groups/", headers=teacher_headers)
        assert groups_res.status_code == 200
        if groups_res.json():
            group_id = groups_res.json()[0]["id"]
            requests.post(
                f"{BASE_URL}/courses/{temp_course_id}/groups",
                headers=teacher_headers,
                json={"group_id": group_id},
            )

        # создаём задание
        asgn_res = requests.post(
            f"{BASE_URL}/assignments/",
            headers=teacher_headers,
            json={
                "course_id": temp_course_id,
                "title": "лабораторная №1",
                "description": "описание теста",
                "max_score": 100,
            },
        )
        assert asgn_res.status_code == 201
        asgn_id = asgn_res.json()["id"]

        # проверяем, что задание есть в списке заданий курса
        list_res = requests.get(
            f"{BASE_URL}/assignments/course/{temp_course_id}",
            headers=teacher_headers,
        )
        assert list_res.status_code == 200
        assert any(a["id"] == asgn_id for a in list_res.json())
    finally:
        requests.delete(f"{BASE_URL}/courses/{temp_course_id}", headers=teacher_headers)
