import os
import  uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, delete

from app.core.database import get_db
from app.models import CourseColumn
from app.models.course import Course, CourseGroup
from app.models.study_group import StudyGroup, GroupStudent
from app.models.user import User, UserRole
from app.models.assignment import Assignment
from app.models.student_task import StudentTask, TaskStatus
from app.schemas.course import CourseCreate, CourseUpdate, CourseResponse, CourseAssignGroup
from app.schemas.study_group import StudyGroupResponse
from app.schemas.course_column import CourseColumnCreate, CourseColumnUpdate, CourseColumnResponse
from app.api.deps import get_current_user

router = APIRouter(prefix="/courses", tags=["Дисциплины"])

# новая дисциплина
@router.post("/", response_model=CourseResponse, status_code=status.HTTP_201_CREATED)
async def create_course(
        course_in: CourseCreate,
        db: AsyncSession = Depends(get_db),
        current_user: User = Depends(get_current_user),
):
    if current_user.role not in (UserRole.TEACHER, UserRole.ADMIN):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="создавать дисциплины может только преподователь",
        )

    course = Course(
        title=course_in.title,
        description=course_in.description,
        teacher_id=current_user.id,
    )
    db.add(course)
    await db.commit()
    await db.refresh(course)
    return course

# получение списка доступных пользователю дисциплин
@router.get("/", response_model=list[CourseResponse])
async def get_courses(
        db: AsyncSession = Depends(get_db),
        current_user: User = Depends(get_current_user),
):
    if current_user.role == UserRole.TEACHER:
        query = (
            select(Course)
            .where(Course.teacher_id == current_user.id)
            .order_by(Course.title)
        )
    elif current_user.role == UserRole.STUDENT:
        # идем по цепочке курс - курсгруп - групстудент до студента
        query = (
            select(Course)
            .join(CourseGroup, CourseGroup.course_id == Course.id)
            .join(GroupStudent, GroupStudent.group_id == CourseGroup.group_id)
            .where(GroupStudent.user_id == current_user.id)
            .distinct()
            .order_by(Course.title)
        )
    else:
        # админ видит все курсы
        query = select(Course).order_by(Course.title)

    result = await db.execute(query)
    return result.scalars().all()


#привязать учебную группу
@router.post("/{course_id}/groups", status_code=status.HTTP_200_OK)
async def assign_group_to_course(
        course_id: uuid.UUID,
        data: CourseAssignGroup,
        db: AsyncSession = Depends(get_db),
        current_user: User = Depends(get_current_user),
):
    # проверка существования курса
    course_res = await db.execute(select(Course).where(Course.id == course_id))
    course = course_res.scalar_one_or_none()
    if not course:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Дисциплина не найдена",
        )

    # проверяем, чято курс рдеактирует его автор или админ
    if course.teacher_id != current_user.id and current_user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="У вас нет прав на управление этой дисциплиной"
        )

    # проверка существования группы
    group_res = await db.execute(select(StudyGroup).where(StudyGroup.id == data.group_id))
    group = group_res.scalar_one_or_none()
    if not group:
        raise HTTPException(status_code=404, detail="Группа не найдена")

    # проверка не привязана ли группа уже
    link_res = await db.execute(
        select(CourseGroup).where(
            CourseGroup.course_id == course_id,
            CourseGroup.group_id == data.group_id,
        )
    )
    if link_res.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="группа уже привязана к этой дисциплине")

    link = CourseGroup(course_id=course_id, group_id=data.group_id)
    db.add(link)
    await db.flush()

    # Досоздаем карточки по уже существующим заданиям курса для студентов привязанной группы
    assignments_res = await db.execute(
        select(Assignment).where(Assignment.course_id == course_id)
    )
    assignments = assignments_res.scalars().all()
    if assignments:
        students_res = await db.execute(
            select(GroupStudent.user_id).where(GroupStudent.group_id == data.group_id)
        )
        student_ids = students_res.scalars().all()
        if student_ids:
            existing_res = await db.execute(
                select(StudentTask.student_id, StudentTask.assignment_id).where(
                    StudentTask.assignment_id.in_([a.id for a in assignments]),
                    StudentTask.student_id.in_(student_ids),
                )
            )
            existing_pairs = set(existing_res.all())
            new_tasks = [
                StudentTask(
                    student_id=s_id,
                    assignment_id=a.id,
                    status=TaskStatus.TODO,
                    position=float(a.order),
                )
                for a in assignments
                for s_id in student_ids
                if (s_id, a.id) not in existing_pairs
            ]
            if new_tasks:
                db.add_all(new_tasks)

    await db.commit()
    return {"message": f"группа {group.name} привязана к дисциплине {course.title}"}

# получаем список групп, привязанных к дисциплине
@router.get("/{course_id}/groups", response_model=list[StudyGroupResponse])
async def get_course_groups(
        course_id: uuid.UUID,
        db: AsyncSession = Depends(get_db),
        current_user: User = Depends(get_current_user),
):
    course_res = await db.execute(select(Course).where(Course.id == course_id))
    if not course_res.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Дисциплина не найдена")

    query = (
        select(StudyGroup)
        .join(CourseGroup, CourseGroup.group_id == StudyGroup.id)
        .where(CourseGroup.course_id == course_id)
        .order_by(StudyGroup.name)
    )

    result = await db.execute(query)
    return result.scalars().all()


# обновление дисциплины
@router.patch("/{course_id}", response_model=CourseResponse)
async def update_course(
    course_id: uuid.UUID,
    data: CourseUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    course_res = await db.execute(select(Course).where(Course.id == course_id))
    course = course_res.scalar_one_or_none()
    if not course:
        raise HTTPException(status_code=404, detail="Дисциплина не найдена")

    if course.teacher_id != current_user.id and current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="У вас нет прав на редактирование этой дисциплины")

    if data.title is not None:
        course.title = data.title
    if data.description is not None:
        course.description = data.description

    await db.commit()
    await db.refresh(course)
    return course

# удаление дисциплины
@router.delete("/{course_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_course(
    course_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    course_res = await db.execute(select(Course).where(Course.id == course_id))
    course = course_res.scalar_one_or_none()
    if not course:
        raise HTTPException(status_code=404, detail="Дисциплина не найдена")

    if course.teacher_id != current_user.id and current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="У вас нет прав на удаление этой дисциплины")

    await db.delete(course)
    await db.commit()
    return None

# получение кастомных столбцов
@router.get("/{course_id}/columns", response_model=list[CourseColumnResponse])
async def get_course_columns(
        course_id: uuid.UUID,
        db: AsyncSession = Depends(get_db),
        current_user: User = Depends(get_current_user),
):
    course = await(db.get(Course, course_id))
    if not course:
        raise HTTPException(status_code=404)

    query = (
        select(CourseColumn)
        .where(CourseColumn.course_id == course_id)
        .order_by(CourseColumn.order, CourseColumn.created_at)
    )

    result = await db.execute(query)
    return result.scalars().all()

# создание столбца
@router.post("/{course_id}/columns", response_model=CourseColumnResponse, status_code=status.HTTP_201_CREATED)
async def create_course_column(
        course_id: uuid.UUID,
        col_in: CourseColumnCreate,
        db: AsyncSession = Depends(get_db),
        current_user: User = Depends(get_current_user),
):
    course = await db.get(Course, course_id)
    if not course:
        raise HTTPException(status_code=404)

    if current_user.role != UserRole.ADMIN and course.teacher_id != current_user.id:
        raise HTTPException(status_code=403)

    if col_in.order is None:
        count_query = (
            select(func.count())
            .select_from(CourseColumn)
            .where(CourseColumn.course_id == course_id)
        )
        count_res = await db.execute(count_query)
        order_val = count_res.scalar_one() or 0
    else:
        order_val = col_in.order

    column = CourseColumn(
        course_id=course_id,
        title=col_in.title,
        order=order_val,
        color=col_in.color,
        allow_student_move=col_in.allow_student_move,
    )
    db.add(column)
    await db.commit()
    await db.refresh(column)
    return column

# редактирование столбца
@router.patch("/{course_id}/columns/{column_id}", response_model=CourseColumnResponse)
async def update_course_column(
        course_id: uuid.UUID,
        column_id: uuid.UUID,
        col_in: CourseColumnUpdate,
        db: AsyncSession = Depends(get_db),
        current_user: User = Depends(get_current_user),
):
    course = await db.get(Course, course_id)
    if not course:
        raise HTTPException(status_code=404)

    if current_user.role != UserRole.ADMIN and course.teacher_id != current_user.id:
        raise HTTPException(status_code=403)

    column = await db.get(CourseColumn, column_id)
    if not column or column.course_id != course_id:
        raise HTTPException(status_code=404)

    update_data = col_in.model_dump(exclude_unset=True)
    for Field, value in update_data.items():
        setattr(column, Field, value)

    await db.commit()
    await db.refresh(column)
    return column


# удаление столбца
@router.delete("/{course_id}/columns/{column_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_course_column(
        course_id: uuid.UUID,
        column_id: uuid.UUID,
        delete_tasks: bool = False, # статус удалять ли картчоки в колонке
        db: AsyncSession = Depends(get_db),
        current_user: User = Depends(get_current_user),
):
    course = await db.get(Course, course_id)
    if not course:
        raise HTTPException(status_code=404)

    if current_user.role != UserRole.ADMIN and course.teacher_id != current_user.id:
        raise HTTPException(status_code=403)

    column = await db.get(CourseColumn, column_id)
    if not column or column.course_id != course_id:
        raise HTTPException(status_code=404, detail="Столбец не найден")

    files_to_delete: list[str] = []

    if delete_tasks:
        files_res = await db.execute(
            select(StudentTask.file_url).where(
                StudentTask.column_id == column_id,
                StudentTask.file_url.is_not(None),
            )
        )
        files_to_delete = [url for url in files_res.scalars().all() if url.startswith("/uploads")]
        await db.execute(
            delete(StudentTask).where(StudentTask.column_id == column_id)
        )

    await db.delete(column)
    await db.commit()

    for file_url in files_to_delete:
        file_path = file_url.lstrip("/")
        try:
            if os.path.exists(file_path):
                os.remove(file_path)
        except OSError:
            pass

    return None