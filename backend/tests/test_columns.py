import requests
from conftest import BASE_URL


def test_student_cannot_create_column(student_headers, course_id):
    res = requests.post(
        f"{BASE_URL}/courses/{course_id}/columns",
        headers=student_headers,
        json={"title": "хак", "color": "rose"},
    )
    assert res.status_code == 403


def test_teacher_column_crud(teacher_headers, student_headers, course_id):
    # 1. создание столбца
    create_res = requests.post(
        f"{BASE_URL}/courses/{course_id}/columns",
        headers=teacher_headers,
        json={
            "title": "тестовый столбец",
            "color": "emerald",
            "allow_student_move": False,
        },
    )
    assert create_res.status_code == 201
    col = create_res.json()
    col_id = col["id"]
    assert col["allow_student_move"] is False

    try:
        # 2. получение списка (доступно и студенту)
        list_res = requests.get(
            f"{BASE_URL}/courses/{course_id}/columns",
            headers=student_headers,
        )
        assert list_res.status_code == 200
        assert any(c["id"] == col_id for c in list_res.json())

        # 3. обновление столбца
        patch_res = requests.patch(
            f"{BASE_URL}/courses/{course_id}/columns/{col_id}",
            headers=teacher_headers,
            json={"title": "новое имя", "color": "amber", "allow_student_move": True},
        )
        assert patch_res.status_code == 200
        assert patch_res.json()["title"] == "новое имя"
        assert patch_res.json()["allow_student_move"] is True
    finally:
        # 4. удаление
        del_res = requests.delete(
            f"{BASE_URL}/courses/{course_id}/columns/{col_id}?delete_tasks=false",
            headers=teacher_headers,
        )
        assert del_res.status_code == 204


def test_delete_column_with_delete_tasks_true(teacher_headers, student_headers, course_id):
    # создаём временный курс, чтобы не трогать реальные задания
    temp_course_res = requests.post(
        f"{BASE_URL}/courses/",
        headers=teacher_headers,
        json={"title": "временный курс для удаления столбца"},
    )
    assert temp_course_res.status_code == 201
    temp_course_id = temp_course_res.json()["id"]

    try:
        groups_res = requests.get(f"{BASE_URL}/groups/", headers=teacher_headers)
        if groups_res.status_code == 200 and groups_res.json():
            requests.post(
                f"{BASE_URL}/courses/{temp_course_id}/groups",
                headers=teacher_headers,
                json={"group_id": groups_res.json()[0]["id"]},
            )

        col_res = requests.post(
            f"{BASE_URL}/courses/{temp_course_id}/columns",
            headers=teacher_headers,
            json={"title": "на удаление с задачами", "color": "rose"},
        )
        assert col_res.status_code == 201
        col_id = col_res.json()["id"]

        asgn_res = requests.post(
            f"{BASE_URL}/assignments/",
            headers=teacher_headers,
            json={"course_id": temp_course_id, "title": "временное задание", "order": 1},
        )
        assert asgn_res.status_code == 201
        asgn_id = asgn_res.json()["id"]

        # находим карточку студента и переносим в новый столбец
        tasks_res = requests.get(f"{BASE_URL}/tasks/course/{temp_course_id}", headers=student_headers)
        assert tasks_res.status_code == 200
        target_task = next((t for t in tasks_res.json() if t["assignment_id"] == asgn_id), None)

        if target_task:
            task_id = target_task["id"]
            move_res = requests.patch(
                f"{BASE_URL}/tasks/{task_id}/move",
                headers=teacher_headers,
                json={"status": "todo", "position": 1.0, "column_id": col_id},
            )
            assert move_res.status_code == 200

            # удаляем столбец с delete_tasks=true
            del_res = requests.delete(
                f"{BASE_URL}/courses/{temp_course_id}/columns/{col_id}?delete_tasks=true",
                headers=teacher_headers,
            )
            assert del_res.status_code == 204

            # проверяем, что карточка действительно удалилась
            after_res = requests.get(f"{BASE_URL}/tasks/course/{temp_course_id}", headers=student_headers)
            assert not any(t["id"] == task_id for t in after_res.json())
    finally:
        requests.delete(f"{BASE_URL}/courses/{temp_course_id}", headers=teacher_headers)
