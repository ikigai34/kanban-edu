'use client';

import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { User, Course, CourseColumn, StudentTask, Assignment, AppNotification, ToastMessage, TaskStatus, TaskPriority } from '@/types';
import {
  getCurrentUser,
  loginUser,
  getCourses,
  getMyTasksForCourse,
  getCourseTasksForTeacher,
  getCourseAssignments,
  getCourseColumns,
  createCourseColumn,
  updateCourseColumn,
  deleteCourseColumn,
  updateCourse,
  deleteCourse,
  getCourseGroups,
  getGroupStudents,
  removeToken,
} from '@/lib/api';
import {
  getStoredNotifications,
  markStoredNotificationsAsRead,
  markSingleStoredNotificationAsRead,
  addStoredNotification,
  saveCoursePrefs,
} from '@/lib/storage';
import { extractHashtags } from '@/lib/tagUtils';
import { useCanvas } from '@/hooks/useCanvas';
import { useTheme } from '@/hooks/useTheme';
import { Header } from '@/components/Header';
import { Sidebar } from '@/components/Sidebar';
import { KanbanBoard, isTaskInfo } from '@/components/KanbanBoard';
import { TaskDrawer } from '@/components/TaskDrawer';
import { AuthModal } from '@/components/AuthModal';
import { CreateCourseModal } from '@/components/CreateCourseModal';
import { CreateAssignmentModal } from '@/components/CreateAssignmentModal';
import { CourseSettingsModal } from '@/components/CourseSettingsModal';
import { ColumnFormModal, DeleteColumnModal } from '@/components/ColumnModal';
import { ToastContainer } from '@/components/Toast';

const STATUS_LABELS: Record<TaskStatus, string> = {
  info: '«Информация»',
  todo: '«К выполнению»',
  in_progress: '«В работе»',
  on_review: '«На проверке»',
  revision: '«На доработке»',
  done: '«Сдано / Зачтено»',
};

export default function Home() {
  const { isDark, toggleTheme } = useTheme();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);

  const [tasks, setTasks] = useState<StudentTask[]>([]);
  const [customColumns, setCustomColumns] = useState<CourseColumn[]>([]);
  const [courseStudents, setCourseStudents] = useState<{ id: string; full_name: string; group: string }[]>([]);

  // Управление Task Drawer с сохранением состояния для плавной анимации входа и выхода
  const [drawerTask, setDrawerTask] = useState<StudentTask | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Поиск и фильтрация по тегам, группам и студентам
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  // Сайдбар и модальные окна
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isCreateCourseOpen, setIsCreateCourseOpen] = useState(false);
  const [isCreateAssignmentOpen, setIsCreateAssignmentOpen] = useState(false);
  const [createAssignmentInitialPriority, setCreateAssignmentInitialPriority] = useState<TaskPriority>('normal');
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [isColumnFormOpen, setIsColumnFormOpen] = useState(false);
  const [editingColumn, setEditingColumn] = useState<CourseColumn | null>(null);
  const [deletingColumnInfo, setDeletingColumnInfo] = useState<{ column: CourseColumn; taskCount: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const latestRefreshIdRef = useRef(0);

  // Уведомления и всплывающие тосты
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = (toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newToast: ToastMessage = { ...toast, id };
    setToasts((prev) => [...prev, newToast]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const handleMarkAllAsRead = () => {
    if (!currentUser?.id) return;
    const updated = markStoredNotificationsAsRead(currentUser.id);
    setNotifications(updated);
  };

  const handleSelectNotification = (taskId?: string, notifId?: string) => {
    if (notifId && currentUser?.id) {
      const updated = markSingleStoredNotificationAsRead(currentUser.id, notifId);
      setNotifications(updated);
    }
    if (taskId) {
      const targetTask = tasks.find((t) => t.id === taskId);
      if (targetTask) {
        if (targetTask.assignment && targetTask.assignment.course_id !== selectedCourseId) {
          setSelectedCourseId(targetTask.assignment.course_id);
        }
        setDrawerTask(targetTask);
        setIsDrawerOpen(true);
      }
    }
  };

  // Перемещение карточки между колонками -> всплывающее уведомление
  const handleCardMoved = (
    task: StudentTask,
    oldContainer: string,
    newContainer: string
  ) => {
    const title =
      task.assignment?.title.replace(/#[a-zA-Zа-яА-ЯёЁ0-9_-]+/g, '').trim() ||
      'Задание';
    const customCol = customColumns.find((c) => c.id === newContainer);
    const label = customCol
      ? `«${customCol.title}»`
      : STATUS_LABELS[newContainer as TaskStatus] || newContainer;
    addToast({
      title: title,
      description: `Перемещено в: ${label}`,
      status: customCol ? undefined : (newContainer as TaskStatus),
    });
  };

  // Действие преподавателя (оценка / отправка на доработку) -> уведомление и тост
  const handleTeacherAction = (data: {
    taskId: string;
    studentId: string;
    taskTitle: string;
    status: TaskStatus;
    score?: number | null;
    teacherComment?: string | null;
  }) => {
    if (data.studentId) {
      addStoredNotification(data.studentId, {
        taskId: data.taskId,
        courseTitle: selectedCourse?.title,
        taskTitle: data.taskTitle,
        status: data.status,
        statusLabel: STATUS_LABELS[data.status],
        score: data.score,
        teacherName: currentUser?.full_name || 'Преподаватель',
        teacherComment: data.teacherComment,
      });
      if (currentUser?.id === data.studentId) {
        setNotifications(getStoredNotifications(currentUser.id));
      }
    }
    addToast({
      title: data.taskTitle,
      description:
        data.status === 'done'
          ? `Зачтено! Оценка: ${data.score !== null ? data.score + ' б.' : 'Зачет'}`
          : data.status === 'revision'
          ? 'Работа отправлена на доработку'
          : `Статус изменен на ${STATUS_LABELS[data.status]}`,
      status: data.status,
    });
  };

  // Сдача работы студентом -> тост
  const handleStudentSubmitted = (task: StudentTask) => {
    const title =
      task.assignment?.title.replace(/#[a-zA-Zа-яА-ЯёЁ0-9_-]+/g, '').trim() ||
      'Задание';
    addToast({
      title: title,
      description: 'Работа успешно отправлена на проверку преподавателю',
      status: 'on_review',
      type: 'success',
    });
  };

  // Интерактивный 2D Холст (Kaiten Pan & Zoom)
  const {
    transform,
    setTransform,
    isPanning,
    isSpacePressed,
    isHandToolActive,
    setIsHandToolActive,
    zoomIn,
    zoomOut,
    resetView,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
  } = useCanvas({
    minScale: 0.4,
    maxScale: 2.0,
    initialScale: 1.0,
  });

  const isTeacher = currentUser?.role === 'teacher' || currentUser?.role === 'admin';

  const loadCourses = useCallback(async (user?: User | null) => {
    try {
      const courseList = await getCourses();
      setCourses(courseList);
      if (courseList.length > 0) {
        setSelectedCourseId((prev) => {
          if (prev && courseList.some((c) => c.id === prev)) return prev;
          return courseList[0].id;
        });
      } else {
        setSelectedCourseId(null);
      }
    } catch (err) {
      console.error('Ошибка загрузки дисциплин из БД:', err);
      setCourses([]);
      setSelectedCourseId(null);
    }
  }, []);

  // Инициализация приложения: авторизация в реальном FastAPI бэкенде
  useEffect(() => {
    const initApp = async () => {
      try {
        let user = await getCurrentUser();
        if (!user) {
          // Если токена нет, входим под студентом по умолчанию из БД
          try {
            const loginRes = await loginUser('user@togu.dv', 'password');
            user = loginRes.user || await getCurrentUser();
          } catch {
            setIsAuthModalOpen(true);
            setLoading(false);
            return;
          }
        }
        setCurrentUser(user);
        setNotifications(user ? getStoredNotifications(user.id) : []);
        await loadCourses(user);
      } catch (err) {
        console.error('Ошибка инициализации приложения:', err);
        setIsAuthModalOpen(true);
      } finally {
        setTimeout(() => setLoading(false), 200);
      }
    };

    initApp();
  }, [loadCourses]);

  // Загрузка задач, групп и студентов для выбранного курса
  const refreshTasks = useCallback(async (courseId: string, user: User | null) => {
    const requestId = ++latestRefreshIdRef.current;
    try {
      const teacherRole = user?.role === 'teacher' || user?.role === 'admin';

      const loadStudentsPromise = teacherRole
        ? (async (): Promise<{ id: string; full_name: string; group: string }[]> => {
            try {
              const groups = await getCourseGroups(courseId);
              const nested = await Promise.all(
                groups.map(async (g) => {
                  const list = await getGroupStudents(g.id);
                  return list.map((s) => ({
                    id: s.id,
                    full_name: s.full_name,
                    group: g.name,
                  }));
                })
              );
              return nested.flat();
            } catch (err) {
              console.warn('Не удалось загрузить группы курса:', err);
              return [];
            }
          })()
        : Promise.resolve<{ id: string; full_name: string; group: string }[]>([]);

      // Параллельная загрузка задач, заданий, столбцов и (для преподавателя) студентов курса
      const [students, rawTasks, assignments, columns] = await Promise.all([
        loadStudentsPromise,
        teacherRole
          ? getCourseTasksForTeacher(courseId)
          : getMyTasksForCourse(courseId),
        getCourseAssignments(courseId).catch(() => [] as Assignment[]),
        getCourseColumns(courseId).catch(() => [] as CourseColumn[]),
      ]);

      if (requestId !== latestRefreshIdRef.current) return;

      if (teacherRole) {
        setCourseStudents(students);
      } else {
        setCourseStudents([]);
      }
      setCustomColumns(columns);

      const assignmentMap = new Map<string, Assignment>();
      assignments.forEach((a) => assignmentMap.set(a.id, a));

      const studentMap = new Map<string, { id: string; full_name: string; group: string }>();
      students.forEach((s) => studentMap.set(s.id, s));

      let bookmarkedIds: string[] = [];
      try {
        bookmarkedIds = JSON.parse(localStorage.getItem('kanban_bookmarked_ids') || '[]');
      } catch {}

      const enrichedTasks: StudentTask[] = rawTasks.map((t) => {
        const asgn = assignmentMap.get(t.assignment_id) || t.assignment;
        const isBookmarked = bookmarkedIds.includes(t.assignment_id) || bookmarkedIds.includes(t.id);
        let finalAsgn = asgn;
        if (asgn && isBookmarked) {
          const currentTags = asgn.tags || [];
          if (!currentTags.some((tag) => tag.toLowerCase() === '#закладки')) {
            finalAsgn = {
              ...asgn,
              tags: [...currentTags, '#закладки'],
            };
          }
        }

        return {
          ...t,
          assignment: finalAsgn,
          student: studentMap.get(t.student_id) || (user && user.id === t.student_id ? {
            id: user.id,
            full_name: user.full_name,
            group: user.group || 'ПО-41',
          } : undefined),
        };
      });

      // Если в курсе преподавателя есть задания без карточек студентов (например, группы ещё не привязаны),
      // показываем их на доске, чтобы преподаватель видел и мог редактировать/удалять эти задания
      if (teacherRole) {
        const coveredAssignmentIds = new Set(enrichedTasks.map((t) => t.assignment_id));
        assignments.forEach((asgn) => {
          if (!coveredAssignmentIds.has(asgn.id)) {
            const isBookmarked = bookmarkedIds.includes(asgn.id);
            const finalTags = isBookmarked
              ? Array.from(new Set([...(asgn.tags || []), '#закладки']))
              : asgn.tags;
            enrichedTasks.push({
              id: `unassigned-${asgn.id}`,
              student_id: user?.id || '',
              assignment_id: asgn.id,
              status: 'todo',
              position: asgn.order || 1,
              created_at: asgn.created_at,
              updated_at: asgn.created_at,
              assignment: {
                ...asgn,
                tags: finalTags,
              },
            });
          }
        });
      }

      setTasks(enrichedTasks);

      // Обновляем открытую карточку без вызова бесконечного цикла
      setDrawerTask((prev) => {
        if (!prev) return null;
        const found = enrichedTasks.find((t) => t.id === prev.id);
        return found || prev;
      });
    } catch (err) {
      console.error('Ошибка загрузки задач из БД:', err);
    }
  }, []);

  useEffect(() => {
    if (!selectedCourseId || !currentUser) return;
    refreshTasks(selectedCourseId, currentUser);
  }, [selectedCourseId, currentUser?.id, currentUser?.role, refreshTasks]);

  const filteredStudents = useMemo(() => {
    if (!selectedGroup) return courseStudents;
    return courseStudents.filter((s) => s.group === selectedGroup);
  }, [courseStudents, selectedGroup]);

  const availableTags = useMemo(() => {
    const tagSet = new Set<string>();
    tasks.forEach((t) => {
      if (t.assignment) {
        (t.assignment.tags || []).forEach((tag) => tagSet.add(tag.toLowerCase()));
        extractHashtags(t.assignment.title).forEach((tag) => tagSet.add(tag.toLowerCase()));
      }
    });
    return Array.from(tagSet);
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const seenTodoAssignmentIds = new Set<string>();

    return tasks.filter((t) => {
      // 1. Фильтрация по роли
      if (!isTeacher) {
        // Студент видит свои задачи
        if (currentUser && t.student_id !== currentUser.id) return false;
      } else {
        // Преподаватель:
        // В колонке "todo" и "info" показываем по одной карточке на задание (пул заданий курса)
        if (t.status === 'todo' || isTaskInfo(t)) {
          if (seenTodoAssignmentIds.has(t.assignment_id)) {
            return false;
          }
          seenTodoAssignmentIds.add(t.assignment_id);
        } else {
          // В колонках проверок ("on_review", "revision", "done"):
          // Фильтр по студенту
          if (selectedStudentId && t.student_id !== selectedStudentId) {
            return false;
          }
          // Фильтр по группе
          if (selectedGroup && t.student?.group && t.student.group !== selectedGroup) {
            return false;
          }
        }
      }

      const assignment = t.assignment;
      if (!assignment) return true;

      // 2. Быстрый поиск
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const titleMatch = assignment.title.toLowerCase().includes(query);
        const descMatch = (assignment.description || '').toLowerCase().includes(query);
        const studentMatch = (t.student?.full_name || '').toLowerCase().includes(query);
        const groupMatch = (t.student?.group || '').toLowerCase().includes(query);
        const tagMatch = (assignment.tags || []).some((tg) =>
          tg.toLowerCase().includes(query)
        );
        if (!titleMatch && !descMatch && !tagMatch && !studentMatch && !groupMatch) return false;
      }

      // 3. Фильтр по тегам
      if (selectedTag) {
        const allCardTags = [
          ...(assignment.tags || []).map((tg) => tg.toLowerCase()),
          ...extractHashtags(assignment.title),
        ];
        const hasTag = allCardTags.some(
          (tg) => tg.toLowerCase() === selectedTag.toLowerCase()
        );
        if (!hasTag) return false;
      }

      return true;
    });
  }, [tasks, searchQuery, selectedTag, isTeacher, currentUser, selectedGroup, selectedStudentId]);

  // Плавное открытие карточки
  const handleCardClick = (task: StudentTask) => {
    setDrawerTask(task);
    setIsDrawerOpen(true);
  };

  // Плавное закрытие карточки (с ожиданием анимации выхода)
  const handleCloseDrawer = () => {
    setIsDrawerOpen(false);
    setTimeout(() => {
      setDrawerTask(null);
    }, 350);
  };

  const handleLogout = () => {
    removeToken();
    setCurrentUser(null);
    setTasks([]);
    setCourses([]);
    setCustomColumns([]);
    setCourseStudents([]);
    setNotifications([]);
    setSelectedCourseId(null);
    setSelectedGroup(null);
    setSelectedStudentId(null);
    setSelectedTag(null);
    setSearchQuery('');
    setIsAuthModalOpen(true);
  };

  const handleAuthSuccess = async (user: User) => {
    setTasks([]);
    setCustomColumns([]);
    setCourseStudents([]);
    setSelectedCourseId(null);
    setSelectedGroup(null);
    setSelectedStudentId(null);
    setSelectedTag(null);
    setSearchQuery('');
    setCurrentUser(user);
    setNotifications(getStoredNotifications(user.id));
    setIsAuthModalOpen(false);
    await loadCourses(user);
  };

  const handleSwitchRole = async (newRole: 'student' | 'teacher') => {
    try {
      setLoading(true);
      handleCloseDrawer();
      if (newRole === 'teacher') {
        await loginUser('teacher@mail.com', 'password');
      } else {
        await loginUser('user@togu.dv', 'password');
      }
      const user = await getCurrentUser();
      setCurrentUser(user);
      setNotifications(user ? getStoredNotifications(user.id) : []);
      setSelectedGroup(null);
      setSelectedStudentId(null);
      await loadCourses(user);
    } catch (err) {
      console.error('Ошибка смены роли:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleTaskUpdated = (updatedTask: StudentTask) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === updatedTask.id ? updatedTask : t))
    );
    setDrawerTask(updatedTask);
  };

  const handleAssignmentUpdated = (updatedAssignment: Assignment) => {
    const parsedTags = Array.from(
      new Set([
        ...extractHashtags(updatedAssignment.title),
        ...extractHashtags(updatedAssignment.description),
      ])
    );

    const mergeAssignment = (prevAsgn?: Assignment): Assignment => {
      const hadBookmark = prevAsgn?.tags?.some((tg) => tg.toLowerCase() === '#закладки');
      const finalTags = hadBookmark
        ? Array.from(new Set([...parsedTags, '#закладки']))
        : parsedTags;
      return {
        ...prevAsgn,
        ...updatedAssignment,
        tags: finalTags,
      };
    };

    setTasks((prev) =>
      prev.map((t) =>
        t.assignment_id === updatedAssignment.id
          ? { ...t, assignment: mergeAssignment(t.assignment) }
          : t
      )
    );
    setDrawerTask((prev) =>
      prev && prev.assignment_id === updatedAssignment.id
        ? { ...prev, assignment: mergeAssignment(prev.assignment) }
        : prev
    );
    addToast({
      title: updatedAssignment.title.replace(/#[a-zA-Zа-яА-ЯёЁ0-9_-]+/g, '').trim() || 'Задание',
      description: 'Изменения задания сохранены',
      type: 'success',
    });
  };

  const handleAssignmentDeleted = (assignmentId: string) => {
    setTasks((prev) => prev.filter((t) => t.assignment_id !== assignmentId));
    handleCloseDrawer();
    addToast({
      title: 'Задание удалено',
      description: 'Задание и карточки студентов удалены',
      type: 'info',
    });
  };

  const handleTasksChange = (updatedTasks: StudentTask[]) => {
    setTasks((prev) => {
      const updatedMap = new Map(updatedTasks.map((t) => [t.id, t]));
      return prev.map((t) => updatedMap.get(t.id) || t);
    });
  };

  const handleSaveCourseSettings = async (updatedCourse: Course) => {
    if (!isTeacher) return;
    try {
      saveCoursePrefs(updatedCourse.id, {
        color: updatedCourse.color,
        code: updatedCourse.code,
      });

      // Мгновенное обновление стейта в интерфейсе
      setCourses((prev) =>
        prev.map((c) =>
          c.id === updatedCourse.id
            ? {
                ...c,
                title: updatedCourse.title,
                description: updatedCourse.description,
                color: updatedCourse.color,
                code: updatedCourse.code,
              }
            : c
        )
      );

      await updateCourse(updatedCourse.id, {
        title: updatedCourse.title,
        description: updatedCourse.description || undefined,
        color: updatedCourse.color,
        code: updatedCourse.code,
      });
      await loadCourses(currentUser);
      setEditingCourse(null);
    } catch (err) {
      console.error('Ошибка сохранения настроек дисциплины:', err);
    }
  };

  const handleDeleteCourse = async (courseId: string) => {
    if (!isTeacher) {
      alert('Удаление дисциплин разрешено только преподавателям.');
      return;
    }
    try {
      await deleteCourse(courseId);
      const remaining = await getCourses();
      setCourses(remaining);
      if (selectedCourseId === courseId) {
        setSelectedCourseId(remaining.length > 0 ? remaining[0].id : null);
      }
      if (remaining.length === 0) {
        setTasks([]);
        setCustomColumns([]);
        setCourseStudents([]);
      }
      setEditingCourse(null);
      addToast({
        title: 'Дисциплина удалена',
        description: 'Курс и связанные задания удалены',
        type: 'info',
      });
    } catch (err: any) {
      console.error('Ошибка удаления дисциплины:', err);
      addToast({
        title: 'Не удалось удалить дисциплину',
        description: err?.message || 'Ошибка сервера',
        type: 'error',
      });
    }
  };

  // Создание / редактирование кастомного столбца дисциплины
  const handleSaveColumn = async (data: {
    title: string;
    color: string;
    allow_student_move: boolean;
  }) => {
    if (!selectedCourseId || !isTeacher) return;
    try {
      if (editingColumn) {
        const updated = await updateCourseColumn(selectedCourseId, editingColumn.id, {
          title: data.title,
          color: data.color,
          allow_student_move: data.allow_student_move,
        });
        setCustomColumns((prev) =>
          prev.map((c) => (c.id === updated.id ? updated : c))
        );
        addToast({
          title: updated.title,
          description: 'Столбец обновлён',
          type: 'success',
        });
      } else {
        const created = await createCourseColumn(selectedCourseId, {
          title: data.title,
          color: data.color,
          allow_student_move: data.allow_student_move,
        });
        setCustomColumns((prev) => [...prev, created]);
        addToast({
          title: created.title,
          description: 'Новый столбец добавлен на доску',
          type: 'success',
        });
      }
      setEditingColumn(null);
    } catch (err: any) {
      addToast({
        title: 'Ошибка работы со столбцом',
        description: err?.message || 'Проверьте наличие эндпоинтов столбцов на бекэнде',
        type: 'error',
      });
      throw err;
    }
  };

  // Удаление кастомного столбца (с выбором удаления карточек)
  const handleConfirmDeleteColumn = async (deleteTasks: boolean) => {
    if (!selectedCourseId || !deletingColumnInfo || !isTeacher) return;
    const { column } = deletingColumnInfo;
    try {
      await deleteCourseColumn(selectedCourseId, column.id, deleteTasks);
      setCustomColumns((prev) => prev.filter((c) => c.id !== column.id));
      setTasks((prev) =>
        deleteTasks
          ? prev.filter((t) => t.column_id !== column.id)
          : prev.map((t) => (t.column_id === column.id ? { ...t, column_id: null } : t))
      );
      addToast({
        title: column.title,
        description: deleteTasks
          ? 'Столбец и его карточки удалены'
          : 'Столбец удалён, карточки возвращены в стандартные колонки',
        type: 'info',
      });
    } catch (err: any) {
      addToast({
        title: 'Не удалось удалить столбец',
        description: err?.message || 'Ошибка сервера',
        type: 'error',
      });
      throw err;
    }
  };

  const handleToggleBookmark = useCallback((task: StudentTask) => {
    const taskId = task.id;
    const assignmentId = task.assignment_id;

    setTasks((prev) =>
      prev.map((t) => {
        const isTarget = t.id === taskId || (assignmentId && t.assignment_id === assignmentId);
        if (!isTarget) return t;

        const currentTags = t.assignment?.tags || [];
        const rawTags = [
          ...currentTags,
          ...extractHashtags(t.assignment?.title || ''),
          ...extractHashtags(t.assignment?.description || ''),
        ].map((tag) => tag.toLowerCase());

        const isCurrentlyBookmarked = rawTags.includes('#закладки');

        let newTags: string[];
        let newTitle = t.assignment?.title || '';

        if (isCurrentlyBookmarked) {
          newTags = currentTags.filter((tag) => tag.toLowerCase() !== '#закладки');
          newTitle = newTitle.replace(/#закладки\b/gi, '').trim();
        } else {
          newTags = [...currentTags.filter((tag) => tag.toLowerCase() !== '#закладки'), '#закладки'];
        }

        return {
          ...t,
          assignment: t.assignment
            ? {
                ...t.assignment,
                tags: newTags,
                title: newTitle,
              }
            : undefined,
        };
      })
    );

    try {
      const stored: string[] = JSON.parse(localStorage.getItem('kanban_bookmarked_ids') || '[]');
      const idToStore = assignmentId || taskId;
      const index = stored.indexOf(idToStore);
      if (index !== -1) {
        stored.splice(index, 1);
      } else {
        stored.push(idToStore);
      }
      localStorage.setItem('kanban_bookmarked_ids', JSON.stringify(stored));
    } catch (e) {
      console.warn('Не удалось сохранить закладку:', e);
    }
  }, []);

  const selectedCourse = courses.find((c) => c.id === selectedCourseId) || courses[0];

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-100 dark:bg-[#181818] font-sans antialiased text-slate-800 dark:text-neutral-100">
        <div className="h-16 bg-white dark:bg-[#181818] border-b border-slate-200 dark:border-[#2a2a2a] animate-pulse px-6" />
        <div className="flex-1 w-full max-w-[1920px] mx-auto p-5 flex gap-5 h-[calc(100vh-64px)]">
          <div className="w-76 bg-white dark:bg-[#161616] rounded-2xl border border-slate-200 dark:border-[#2a2a2a] animate-pulse" />
          <div className="flex-1 flex gap-5 bg-slate-50 dark:bg-[#1e1e1e] rounded-2xl border border-slate-200 dark:border-[#2a2a2a] p-6">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="w-[330px] bg-slate-200/60 dark:bg-[#252525] rounded-2xl animate-pulse shrink-0 h-full"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-100/70 dark:bg-[#181818] font-sans antialiased text-slate-800 dark:text-neutral-100 select-none overflow-hidden">
      {/* 1. Верхняя панель (Header) */}
      <Header
        user={currentUser}
        selectedCourse={selectedCourse}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        selectedTag={selectedTag}
        onSelectTag={setSelectedTag}
        availableTags={availableTags}
        canvasTransform={transform}
        onZoomIn={zoomIn}
        onZoomOut={zoomOut}
        onResetZoom={resetView}
        onLogout={handleLogout}
        onSwitchRole={handleSwitchRole}
        onOpenCourseSettings={() => setEditingCourse(selectedCourse)}
        notifications={notifications}
        onMarkAllAsRead={handleMarkAllAsRead}
        onSelectNotification={handleSelectNotification}
        selectedGroup={selectedGroup}
        onSelectGroup={(g) => {
          setSelectedGroup(g);
          setSelectedStudentId(null);
        }}
        selectedStudentId={selectedStudentId}
        onSelectStudent={setSelectedStudentId}
        students={filteredStudents}
        isDark={isDark}
        onToggleTheme={toggleTheme}
      />

      {/* 2. Основное рабочее пространство */}
      <div className="flex-1 w-full max-w-[1920px] mx-auto p-3.5 md:p-4.5 flex gap-4 overflow-hidden h-[calc(100vh-64px)]">
        {/* Левый сайдбар со списком дисциплин */}
        <Sidebar
          courses={courses}
          selectedCourseId={selectedCourseId}
          onSelectCourse={(id) => {
            setSelectedCourseId(id);
            handleCloseDrawer();
            resetView();
          }}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          user={currentUser}
          onOpenCreateCourse={() => setIsCreateCourseOpen(true)}
          onOpenCourseSettings={(course) => setEditingCourse(course)}
        />

        {/* Центральная зона: 2D Холст Канбана */}
        <main className="flex-1 flex flex-col overflow-hidden relative rounded-2xl">
          <KanbanBoard
            tasks={filteredTasks}
            customColumns={customColumns}
            onTasksChange={handleTasksChange}
            onCardClick={handleCardClick}
            onTagClick={(tag) => setSelectedTag(tag === selectedTag ? null : tag)}
            onToggleBookmark={handleToggleBookmark}
            currentUser={currentUser}
            courseTitle={selectedCourse?.title || ''}
            onOpenCreateAssignment={(columnId) => {
              setCreateAssignmentInitialPriority(columnId === 'info' ? 'info' : 'normal');
              setIsCreateAssignmentOpen(true);
            }}
            onOpenCreateColumn={() => {
              setEditingColumn(null);
              setIsColumnFormOpen(true);
            }}
            onEditColumn={(col) => {
              setEditingColumn(col);
              setIsColumnFormOpen(true);
            }}
            onDeleteColumn={(col, taskCount) => {
              setDeletingColumnInfo({ column: col, taskCount });
            }}
            transform={transform}
            setTransform={setTransform}
            isPanning={isPanning}
            isSpacePressed={isSpacePressed}
            isHandToolActive={isHandToolActive}
            setIsHandToolActive={setIsHandToolActive}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onCardMoved={handleCardMoved}
          />

          {/* 
            ПЛАВНО ВЫЕЗЖАЮЩИЙ И УЕЗЖАЮЩИЙ TASK DRAWER:
            Блюрит ТОЛЬКО холст (сайдбар остается чистым), 
            плавно выезжает справа и задвигается обратно без мгновенных исчезновений 
          */}
          <TaskDrawer
            task={drawerTask}
            isOpen={isDrawerOpen}
            currentUser={currentUser}
            onClose={handleCloseDrawer}
            onTaskUpdated={handleTaskUpdated}
            onTeacherAction={handleTeacherAction}
            onStudentSubmitted={handleStudentSubmitted}
            onAssignmentUpdated={handleAssignmentUpdated}
            onAssignmentDeleted={handleAssignmentDeleted}
          />
        </main>
      </div>

      {/* Модальное окно настроек дисциплины */}
      <CourseSettingsModal
        isOpen={!!editingCourse}
        course={editingCourse}
        currentUser={currentUser}
        onClose={() => setEditingCourse(null)}
        onSave={handleSaveCourseSettings}
        onDelete={handleDeleteCourse}
      />

      {/* Модальное окно авторизации и регистрации */}
      <AuthModal isOpen={isAuthModalOpen} onSuccess={handleAuthSuccess} />

      {/* Модальное окно создания дисциплины */}
      <CreateCourseModal
        isOpen={isCreateCourseOpen}
        onClose={() => setIsCreateCourseOpen(false)}
        onCourseCreated={async (newCourse) => {
          const list = await getCourses();
          setCourses(list);
          setSelectedCourseId(newCourse.id);
        }}
      />

      {/* Модальное окно создания задания */}
      {selectedCourseId && (
        <CreateAssignmentModal
          isOpen={isCreateAssignmentOpen}
          courseId={selectedCourseId}
          initialPriority={createAssignmentInitialPriority}
          onClose={() => setIsCreateAssignmentOpen(false)}
          onAssignmentCreated={async () => {
            if (selectedCourseId && currentUser) {
              await refreshTasks(selectedCourseId, currentUser);
            }
          }}
        />
      )}

      {/* Модальное окно создания/редактирования кастомного столбца */}
      <ColumnFormModal
        isOpen={isColumnFormOpen}
        editingColumn={editingColumn}
        onClose={() => {
          setIsColumnFormOpen(false);
          setEditingColumn(null);
        }}
        onSubmit={handleSaveColumn}
      />

      {/* Модальное окно подтверждения удаления столбца */}
      <DeleteColumnModal
        isOpen={!!deletingColumnInfo}
        column={deletingColumnInfo?.column || null}
        taskCount={deletingColumnInfo?.taskCount || 0}
        onClose={() => setDeletingColumnInfo(null)}
        onConfirm={handleConfirmDeleteColumn}
      />

      {/* Всплывающие системные уведомления (Toasts) */}
      <ToastContainer toasts={toasts} onDismiss={removeToast} />
    </div>
  );
}
