'use client';

import React, { useState, useEffect } from 'react';
import { CourseColumn } from '@/types';
import { COLUMN_COLOR_THEMES } from '@/lib/mockData';
import { X, Columns3, Trash2, AlertTriangle, Check } from 'lucide-react';

interface ColumnFormModalProps {
  isOpen: boolean;
  editingColumn: CourseColumn | null;
  onClose: () => void;
  onSubmit: (data: { title: string; color: string; allow_student_move: boolean }) => Promise<void>;
}

export const ColumnFormModal: React.FC<ColumnFormModalProps> = ({
  isOpen,
  editingColumn,
  onClose,
  onSubmit,
}) => {
  const [title, setTitle] = useState('');
  const [color, setColor] = useState('indigo');
  const [allowStudentMove, setAllowStudentMove] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTitle(editingColumn?.title || '');
      setColor(editingColumn?.color || 'indigo');
      setAllowStudentMove(editingColumn?.allow_student_move ?? true);
      setError(null);
    }
  }, [isOpen, editingColumn]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;

    try {
      setIsSaving(true);
      setError(null);
      await onSubmit({ title: trimmed, color, allow_student_move: allowStudentMove });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Не удалось сохранить столбец');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#1c1c1c] rounded-2xl shadow-2xl border border-slate-200/90 dark:border-[#2a2a2a] overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-100 dark:border-[#2a2a2a] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Columns3 className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-base text-slate-900 dark:text-neutral-100">
              {editingColumn ? 'Редактировать столбец' : 'Новый столбец'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-neutral-200 rounded-lg hover:bg-slate-100 dark:hover:bg-[#2a2a2a] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-medium">
              {error}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
              Название столбца
            </label>
            <input
              type="text"
              required
              maxLength={100}
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например: Лабораторные, Материалы, Проекты"
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-[#333333] rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-slate-900 dark:text-neutral-100 placeholder-slate-400 dark:placeholder-neutral-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-2">
              Цветовой акцент шапки
            </label>
            <div className="flex flex-wrap gap-2">
              {Object.entries(COLUMN_COLOR_THEMES).map(([key, theme]) => {
                const isSelected = color === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setColor(key)}
                    title={theme.label}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all ${
                      isSelected
                        ? 'bg-slate-900 dark:bg-[#2f2f2f] text-white border-slate-900 dark:border-neutral-500 shadow-2xs'
                        : 'bg-slate-50 dark:bg-[#242424] text-slate-600 dark:text-neutral-300 border-slate-200 dark:border-[#333333] hover:bg-slate-100 dark:hover:bg-[#2a2a2a]'
                    }`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-full ${theme.swatch}`} />
                    <span>{theme.label}</span>
                    {isSelected && <Check className="w-3 h-3 opacity-80" />}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#242424] border border-slate-200/80 dark:border-[#333333] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={allowStudentMove}
              onChange={(e) => setAllowStudentMove(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <div className="text-xs">
              <span className="font-semibold text-slate-800 dark:text-neutral-200 block">
                Разрешить студентам перетаскивать задания в этот столбец
              </span>
              <span className="text-slate-500 dark:text-neutral-400 mt-0.5 block">
                {allowStudentMove
                  ? 'Студенты смогут свободно перемещать свои карточки в этот столбец и из него.'
                  : 'Только преподаватель сможет переносить карточки в этот столбец и обратно.'}
              </span>
            </div>
          </label>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-medium">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-[#2a2a2a] rounded-xl transition-colors"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={isSaving || !title.trim()}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl transition-colors shadow-xs"
            >
              {isSaving ? 'Сохранение...' : editingColumn ? 'Сохранить' : 'Создать столбец'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface DeleteColumnModalProps {
  isOpen: boolean;
  column: CourseColumn | null;
  taskCount: number;
  onClose: () => void;
  onConfirm: (deleteTasks: boolean) => Promise<void>;
}

export const DeleteColumnModal: React.FC<DeleteColumnModalProps> = ({
  isOpen,
  column,
  taskCount,
  onClose,
  onConfirm,
}) => {
  const [deleteTasks, setDeleteTasks] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDeleteTasks(false);
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen || !column) return null;

  const handleConfirm = async () => {
    try {
      setIsDeleting(true);
      setError(null);
      await onConfirm(deleteTasks);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Не удалось удалить столбец');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#1c1c1c] rounded-2xl shadow-2xl border border-slate-200/90 dark:border-[#2a2a2a] overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6 space-y-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-neutral-100">
                Удалить столбец «{column.title}»?
              </h3>
              <p className="text-xs text-slate-500 dark:text-neutral-400 mt-1 leading-relaxed">
                {taskCount > 0
                  ? `В этом столбце сейчас находится карточек: ${taskCount}. Вы можете оставить их на доске или удалить вместе со столбцом.`
                  : 'Столбец пуст и будет удалён с доски дисциплины.'}
              </p>
            </div>
          </div>

          {taskCount > 0 && (
            <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#242424] border border-slate-200/80 dark:border-[#333333] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={deleteTasks}
                onChange={(e) => setDeleteTasks(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
              />
              <div className="text-xs">
                <span className="font-semibold text-slate-800 dark:text-neutral-200 block">
                  Удалить также все карточки в этом столбце
                </span>
                <span className="text-slate-500 dark:text-neutral-400 mt-0.5 block">
                  {deleteTasks
                    ? 'Карточки и их прикреплённые файлы будут удалены безвозвратно.'
                    : 'Если не отмечать, карточки просто вернутся в свои стандартные столбцы.'}
                </span>
              </div>
            </label>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-medium">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-[#2a2a2a] rounded-xl transition-colors"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={isDeleting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-xl transition-colors shadow-xs"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isDeleting ? 'Удаление...' : 'Удалить столбец'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
