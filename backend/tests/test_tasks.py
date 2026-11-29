import requests
from conftest import BASE_URL


def test_locked_column_permission_and_move(teacher_headers, student_headers, course_id):
    # создаём закрытый столбец (allow_student_move=False)
    col_res = requests.post(
        f"{BASE_URL}/courses/{course_id}/columns",
        headers=teacher_headers,
        json={"title": "закрытый столбец", "color": "rose", "allow_student_move": False},
    )
    assert col_res.status_code == 201
    col_id = col_res.json()["id"]

    tasks_res = requests.get(f"{BASE_URL}/tasks/course/{course_id}", headers=student_headers)
    assert tasks_res.status_code == 200
    tasks = tasks_res.json()
    assert len(tasks) > 0, "у студента должна быть хотя бы одна задача"

    task = tasks[0]
    task_id = task["id"]
    orig_status = task["status"]
    orig_pos = task["position"]
    orig_col = task.get("column_id")

    try:
        # студент не может перенести задачу в закрытый столбец
        res_forbidden = requests.patch(
            f"{BASE_URL}/tasks/{task_id}/move",
            headers=student_headers,
            json={"status": orig_status, "position": orig_pos, "column_id": col_id},
        )
        assert res_forbidden.status_code == 403

        # преподаватель может перенести
        res_ok = requests.patch(
            f"{BASE_URL}/tasks/{task_id}/move",
            headers=teacher_headers,
            json={"status": orig_status, "position": orig_pos, "column_id": col_id},
        )
        assert res_ok.status_code == 200
        assert res_ok.json()["column_id"] == col_id

        # студент не может вытащить задачу из закрытого столбца
        res_out_forbidden = requests.patch(
            f"{BASE_URL}/tasks/{task_id}/move",
            headers=student_headers,
            json={"status": orig_status, "position": orig_pos, "column_id": None},
        )
        assert res_out_forbidden.status_code == 403
    finally:
        # возвращаем задачу и удаляем столбец
        requests.patch(
            f"{BASE_URL}/tasks/{task_id}/move",
            headers=teacher_headers,
            json={"status": orig_status, "position": orig_pos, "column_id": orig_col},
        )
        requests.delete(
            f"{BASE_URL}/courses/{course_id}/columns/{col_id}?delete_tasks=false",
            headers=teacher_headers,
        )


def test_submit_and_grade_task(teacher_headers, student_headers, course_id):
    tasks_res = requests.get(f"{BASE_URL}/tasks/course/{course_id}", headers=student_headers)
    assert tasks_res.status_code == 200
    task = tasks_res.json()[0]
    task_id = task["id"]

    # сохраняем исходное состояние, чтобы вернуть после теста
    orig_status = task["status"]
    orig_pos = task["position"]
    orig_col = task.get("column_id")
    orig_score = task.get("score")
    orig_teacher_comment = task.get("teacher_comment")

    try:
        # 1. студент сдаёт работу -> статус меняется на on_review
        submit_res = requests.patch(
            f"{BASE_URL}/tasks/{task_id}/submit",
            headers=student_headers,
            json={"comment": "тестовое решение"},
        )
        assert submit_res.status_code == 200
        assert submit_res.json()["status"] == "on_review"
        assert submit_res.json()["comment"] == "тестовое решение"

        # 2. студент не может сам себе поставить оценку
        student_grade = requests.patch(
            f"{BASE_URL}/tasks/{task_id}/grade",
            headers=student_headers,
            json={"score": 100, "status": "done"},
        )
        assert student_grade.status_code == 403

        # 3. преподаватель оценивает работу
        grade_res = requests.patch(
            f"{BASE_URL}/tasks/{task_id}/grade",
            headers=teacher_headers,
            json={"score": 95, "teacher_comment": "отлично!", "status": "done"},
        )
        assert grade_res.status_code == 200
        assert grade_res.json()["score"] == 95
        assert grade_res.json()["status"] == "done"
    finally:
        # восстанавливаем исходные статус и оценку
        requests.patch(
            f"{BASE_URL}/tasks/{task_id}/grade",
            headers=teacher_headers,
            json={
                "score": orig_score,
                "teacher_comment": orig_teacher_comment,
                "status": orig_status,
            },
        )
        requests.patch(
            f"{BASE_URL}/tasks/{task_id}/move",
            headers=teacher_headers,
            json={"status": orig_status, "position": orig_pos, "column_id": orig_col},
        )
