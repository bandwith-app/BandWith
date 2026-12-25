import { changeCopy, keptRead } from '@/lib/offline/keptCopy';
import { useCopyAsShown } from '@/lib/offline/useCopyAsShown';
import { SavedCopyLine } from '@/app/components/bw/LoadFailed';
import { useBackOnline } from '@/app/hooks/useBackOnline';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSystemBack } from '@/lib/backStack';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  ChevronDown,
  LayoutTemplate,
  CheckSquare,
  Copy,
  MoreHorizontal,
  Edit2,
  Trash2,
  Loader2,
  Calendar,
  RefreshCw,
  Sparkles,
} from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { ScreenHeader, IconButton, SearchField, Card, Tag, BwSheet } from '@/app/components/bw/Screen';
import { PillButton, PillField, Selector, FormError } from '@/app/components/bw/Form';
import {
  createTemplate,
  deleteTemplate,
  duplicateTemplate,
  insertStarterTemplates,
  listTemplates,
  mergeList,
  updateTemplate,
  type TaskTemplate,
  type TemplateCategory,
  type TemplateInput,
  type TemplateTask,
} from '@/lib/services/taskTemplates';
import { UseTemplateSheet, type TemplateTargetEvent, type TemplateTargetKind } from '@/app/components/templates/UseTemplateSheet';
import { dateName, useT } from '@/lib/i18n';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { useAlive } from '@/lib/useAlive';
import { TodoEditor } from '@/app/components/tasks/TodoEditor';
import { taskPeopleNames, type TaskPerson } from '@/app/components/tasks/people';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { isDeleting, pendingDeletes, scheduleDelete } from '@/lib/deferredDelete';
import { dismissAppToast, showAppToast } from '@/lib/appToast';
import { formDraftKey, readFormDraft, useFormDraft } from '@/lib/formDraft';
import { patchedFormTodo } from '@/lib/todos';
import { UserError } from '@/lib/userError';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { SaveStatus } from '@/app/components/bw/SaveStatus';
import { useSaveAction } from '@/lib/saveAction';
import { newUuid } from '@/lib/uuid';

export type { TaskTemplate, TemplateTask } from '@/lib/services/taskTemplates';

type TaskItem = TemplateTask;

interface TaskTemplatesViewProps {
  onBack: () => void;
  bandId: string;
  /**
   * "Use this template" in the details sheet. The parent opens the matching
   * create flow pre-filled with `template.tasks`. The sheet closes either way.
   */
  onUseTemplate?: (template: TaskTemplate, kind: TemplateTargetKind) => void;
  /** The band's upcoming gigs, rehearsals and quotes ("Add to an existing one"). */
  events?: TemplateTargetEvent[];
  userId?: string | null;
  /** Feedback after the tasks were added to an existing event or draft. */
  onNotify?: (message: string, undo?: () => void) => void;
  /** The band's members, who a to-do of a list can be given to. */
  people?: TaskPerson[];
  /** Only active admins write templates (migration 074); members read them. Defaults to true. */
  canEdit?: boolean;
}

/** What the form holds, to tell whether anything changed since it opened. */
const formSnapshot = (name: string, description: string, category: TemplateCategory, tasks: TemplateTask[]) =>
  JSON.stringify([name.trim(), (description ?? '').trim(), category, tasks.map((x) => [x.title, x.dueOffset ?? null, !!x.required, x.who ?? []])]);

const KINDS: TemplateCategory[] = ['wedding', 'corporate', 'festival', 'private', 'rehearsal', 'other'];
const NO_PEOPLE: TaskPerson[] = [];

/** A list being written, kept on the device until it is saved or thrown away. */
interface ListDraft {
  name: string;
  description: string;
  category: TemplateCategory;
  tasks: TaskItem[];
  typed: string;
  /** The list as it was when the writing began: what others changed since stays. */
  base?: TemplateInput;
}

/** One screen per band: a list still on its way when the band is switched never lands under the other. */
export const TaskTemplatesView: React.FC<TaskTemplatesViewProps> = (props) => <BandTaskTemplates key={props.bandId} {...props} />;

const BandTaskTemplates: React.FC<TaskTemplatesViewProps> = ({ onBack, bandId, onUseTemplate, events = [], userId, onNotify, canEdit = true, people = NO_PEOPLE }) => {
  const t = useT();
  const categoryLabel: Record<TemplateCategory, string> = {
    wedding: t('Wedding'),
    corporate: t('Corporate'),
    festival: t('Festival'),
    private: t('Private party'),
    rehearsal: t('Rehearsal'),
    other: t('Other'),
  };
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<TaskTemplate | null>(null);
  /** "Use this list" choices (new gig / rehearsal / quote, or add to one). */
  const [usingTemplate, setUsingTemplate] = useState<TaskTemplate | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  // A row's menu is the top layer: Back and Escape close just the menu.
  useSystemBack(!!menuOpenId, () => setMenuOpenId(null));

  // Create / edit form state (`editingId` set = editing an existing row)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formCategory, setFormCategory] = useState<TemplateCategory>('other');
  const [formTasks, setFormTasks] = useState<TaskItem[]>([]);
  /** A to-do typed and not added yet. */
  const [typed, setTyped] = useState('');
  const [showDetails, setShowDetails] = useState(false);
  /** Save pressed with something missing: said by its field. */
  const [missing, setMissing] = useState<'name' | 'todos' | null>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const laptop = useLaptopPose();
  /** The form as it opened: anything different is something to keep (237). */
  const [formStart, setFormStart] = useState('');

  /** The list the form began from. */
  const base = useRef<TemplateInput | undefined>(undefined);
  /** When what is on screen was written, another time and never saved: said, with a way out. */
  const [resumed, setResumed] = useState<string | null>(null);
  /** One more at every opening: no row of the last form stays open in the next. */
  const [formNo, setFormNo] = useState(0);
  /** The form's own Undo: it goes with the form. */
  const undoToast = useRef<string | undefined>(undefined);
  const dropUndo = () => {
    dismissAppToast(undoToast.current);
    undoToast.current = undefined;
  };
  useEffect(() => dropUndo, []);

  const resetForm = () => {
    dropUndo();
    setFormNo((n) => n + 1);
    base.current = undefined;
    setResumed(null);
    setEditingId(null);
    setFormName('');
    setFormDescription('');
    setFormCategory('other');
    setFormTasks([]);
    setTyped('');
    setShowDetails(false);
    setMissing(null);
  };

  const showInForm = (list: TemplateInput) => {
    setFormName(list.name);
    setFormDescription(list.description ?? '');
    setFormCategory(list.category);
    setFormTasks(list.tasks.map((task) => ({ ...task })));
  };

  /** What was typed the last time and never saved, on the list as it is now. */
  const takeDraft = (id: string | null, now?: TemplateInput) => {
    const found = readFormDraft<ListDraft>(formDraftKey('todo-list', userId, bandId, id ?? 'new'));
    if (!found) return;
    const kept = found.value;
    showInForm(now && kept.base ? mergeList(kept.base, kept, now) : kept);
    setTyped(kept.typed);
    setResumed(found.savedAt);
  };

  const openCreate = () => {
    resetForm();
    // A list open in its sheet (z-110) would cover the new list's screen.
    setSelectedTemplate(null);
    setFormStart(formSnapshot('', '', 'other', []));
    takeDraft(null);
    persist.reset();
    setShowCreateModal(true);
  };

  /** Closes the form now, whatever was typed (after the question, or saved). */
  const closeFormNow = () => {
    setShowCreateModal(false);
    resetForm();
  };

  // A to-do typed and not added yet is saved too.
  const tasksToSave: TaskItem[] = typed.trim() ? [...formTasks, { id: 'pending', title: typed.trim(), required: false }] : formTasks;

  /** Saves the list; throws (in words) when it wasn't saved. Never closes the form. */
  const writeTemplate = async () => {
    if (!formName.trim() || tasksToSave.length === 0) throw new UserError(t('Give the list a name and at least one to-do.'));
    // Texts corrected in place (238): trimmed; a task emptied out is dropped.
    const tasks = tasksToSave
      .map((task) => ({ ...task, title: task.title.trim(), ...(task.id === 'pending' ? { id: newUuid() } : {}) }))
      .filter((task) => task.title);
    if (tasks.length === 0) throw new UserError(t('Give the list a name and at least one to-do.'));
    const input = { name: formName, description: formDescription, category: formCategory, tasks };
    const { data, error } = editingId ? await updateTemplate(editingId, input, base.current) : await createTemplate(bandId, input);
    if (error || !data) throw error ?? new UserError(t('The list was not saved'));
    setTemplates((prev) => (editingId ? prev.map((tpl) => (tpl.id === data.id ? data : tpl)) : [data, ...prev]));
    setSelectedTemplate((cur) => (cur && cur.id === data.id ? data : cur));
    return data;
  };
  // The error stays by the button, with Try again (271); "Saved" as the toast, the form closes.
  const clearDraft = useRef<() => void>(() => {});
  const persist = useSaveAction(writeTemplate, { fallback: t('The list was not saved'), toast: true, onSaved: () => { clearDraft.current(); closeFormNow(); } });
  const saving = persist.saving;
  const handleSaveTemplate = () => {
    if (!formName.trim()) {
      setMissing('name');
      nameField.current?.focus();
      return;
    }
    if (tasksToSave.length === 0) return setMissing('todos');
    void persist.run();
  };

  // 219: refused for good (no longer an admin, or the list is gone): the saved list, read-only.
  const refused = persist.refused;
  useEffect(() => {
    const saved = refused && editingId ? templates.find((tpl) => tpl.id === editingId) : undefined;
    if (!saved) return;
    setFormName(saved.name);
    setFormDescription(saved.description);
    setFormCategory(saved.category);
    setFormTasks(saved.tasks.map((task) => ({ ...task })));
    setTyped('');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the refusal comes
  }, [refused]);

  // Something typed or changed: Back, the header's Back and the system Back ask first (237).
  const formDirty =
    showCreateModal && !refused && (formSnapshot(formName, formDescription, formCategory, formTasks) !== formStart || typed.trim() !== '');
  const draft = useFormDraft<ListDraft>(
    showCreateModal ? formDraftKey('todo-list', userId, bandId, editingId ?? 'new') : null,
    { name: formName, description: formDescription, category: formCategory, tasks: formTasks, typed, base: base.current },
    formDirty,
  );
  clearDraft.current = draft.clear;
  const canSaveForm = !!formName.trim() && tasksToSave.length > 0;
  const guard = useLeaveGuard({
    dirty: formDirty,
    busy: saving,
    onSave: canSaveForm ? () => persist.run() : undefined,
    saveError: persist.error,
    title: editingId ? t('Save your changes?') : t('Save this list?'),
    onLeave: closeFormNow,
    onDiscard: () => draft.clear(),
    zIndex: 120,
  });
  const closeForm = () => {
    if (saving) return;
    guard.leave(closeFormNow);
  };
  // Back closes only the form (after asking), never the whole To-do lists page.
  useSystemBack(showCreateModal, () => {
    closeForm();
    return true;
  });
  // A new value: an old "not saved" no longer applies to it.
  const { reset: resetSave } = persist;
  const refusedRef = useRef(refused);
  refusedRef.current = refused;
  useEffect(() => {
    if (!refusedRef.current) resetSave();
    setMissing(null);
  }, [formName, formDescription, formCategory, formTasks, typed, resetSave]);

  const alive = useAlive();
  /** The lists on screen are the copy kept on this device, from then (no signal). */
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const freshFor = useRef<string | null>(null);
  useCopyAsShown('todo-lists', bandId, templates, { fresh: () => freshFor.current === bandId, keep: (was, now) => [...now, ...was.filter((tpl) => isDeleting(`todo-list:${tpl.id}`) && !now.some((n) => n.id === tpl.id))] });
  const loadTemplates = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const { data, error, savedAt: at } = await keptRead('todo-lists', bandId, () => listTemplates(bandId), () => freshFor.current === bandId);
    if (!alive.current) return;
    if (error) setLoadError(error.message);
    else {
      if (!at) freshFor.current = bandId;
      setSavedAt(at ?? null);
      // One just removed, its Undo still offered.
      const going = new Set(pendingDeletes().map((d) => d.key));
      setTemplates((data || []).filter((tpl) => !going.has(`todo-list:${tpl.id}`)));
    }
    setLoading(false);
  }, [bandId]);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);
  useBackOnline(loadTemplates, savedAt !== null || !!loadError);

  const handleAddStarters = async () => {
    if (seeding) return;
    setSeeding(true);
    setListError(null);
    const { data, error } = await insertStarterTemplates(bandId);
    setSeeding(false);
    if (error || !data) {
      setListError(error?.message || t('Could not add the starter lists.'));
      return;
    }
    setTemplates((prev) => [...data, ...prev]);
  };

  const filteredTemplates = templates.filter(template =>
    template.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    template.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
    template.tasks.some((task) => task.title.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const handleDuplicate = async (template: TaskTemplate) => {
    setMenuOpenId(null);
    if (busyId) return;
    setBusyId(template.id);
    setListError(null);
    const { data, error } = await duplicateTemplate(template);
    setBusyId(null);
    if (error || !data) {
      setListError(`${t('Couldn\'t duplicate "{name}".', { name: template.name })} ${error?.message ?? ''}`.trim());
      return;
    }
    setTemplates((prev) => [data, ...prev]);
  };

  // Off the page at once, with Undo; the band loses it when the time for Undo is over.
  const handleDelete = (template: TaskTemplate) => {
    setMenuOpenId(null);
    const at = templates.findIndex((tpl) => tpl.id === template.id);
    setTemplates((prev) => prev.filter((tpl) => tpl.id !== template.id));
    setSelectedTemplate((cur) => (cur && cur.id === template.id ? null : cur));
    scheduleDelete({
      key: `todo-list:${template.id}`,
      label: template.name,
      message: t('“{title}” removed', { title: template.name }),
      // The page may have closed by the time it is deleted.
      run: async () => {
        const out = await deleteTemplate(template.id);
        if (!out.error) void changeCopy<TaskTemplate[]>('todo-lists', bandId, (was) => was.filter((tpl) => tpl.id !== template.id));
        return out;
      },
      restore: () => setTemplates((prev) => (prev.some((tpl) => tpl.id === template.id) ? prev : [...prev.slice(0, at), template, ...prev.slice(at)])),
    });
  };

  const handleEdit = (template: TaskTemplate) => {
    resetForm();
    setEditingId(template.id);
    base.current = { name: template.name, description: template.description, category: template.category, tasks: template.tasks };
    showInForm(base.current);
    setFormStart(formSnapshot(template.name, template.description, template.category, template.tasks));
    takeDraft(template.id, base.current);
    persist.reset();
    setShowCreateModal(true);
    setMenuOpenId(null);
  };

  // A default list is kept as it is: "Edit a copy" duplicates it and opens the copy (240).
  const [copyError, setCopyError] = useState<string | null>(null);
  useEffect(() => setCopyError(null), [selectedTemplate]);
  const handleEditCopy = async (template: TaskTemplate) => {
    if (busyId) return;
    setBusyId(template.id);
    setCopyError(null);
    const { data, error } = await duplicateTemplate(template);
    setBusyId(null);
    if (error || !data) {
      setCopyError(t('Couldn\'t copy "{name}". Try again.', { name: template.name }));
      return;
    }
    setTemplates((prev) => [data, ...prev]);
    setSelectedTemplate(null);
    handleEdit(data);
  };

  const handleUseTemplate = () => {
    const template = selectedTemplate;
    setSelectedTemplate(null);
    if (template) setUsingTemplate(template);
  };

  const formatDueOffset = (offset?: number | null) => {
    if (offset == null || Number.isNaN(Number(offset))) return null;
    const n = Number(offset);
    if (n === 0) return t('Day of event');
    const count = Math.abs(n);
    if (n < 0) return count === 1 ? t('{count} day before', { count }) : t('{count} days before', { count });
    return count === 1 ? t('{count} day after', { count }) : t('{count} days after', { count });
  };

  const removeTodo = (id: string) => {
    const at = formTasks.findIndex((task) => task.id === id);
    if (at < 0) return;
    const gone = formTasks[at];
    setFormTasks((prev) => prev.filter((task) => task.id !== id));
    dropUndo();
    undoToast.current = showAppToast(t('“{title}” removed', { title: gone.title }), 'info', {
      label: t('Undo'),
      onClick: () => setFormTasks((prev) => (prev.some((task) => task.id === id) ? prev : [...prev.slice(0, at), gone, ...prev.slice(at)])),
    });
  };
  const saved = editingId ? templates.find((tpl) => tpl.id === editingId) : undefined;
  /** Without what was written another time: the list as it is, or an empty one. */
  const startOver = () => {
    const was = { list: { name: formName, description: formDescription, category: formCategory, tasks: formTasks }, typed, from: base.current };
    draft.clear();
    if (saved) handleEdit(saved);
    else openCreate();
    undoToast.current = showAppToast(t('Draft deleted'), 'info', {
      label: t('Undo'),
      onClick: () => {
        base.current = was.from;
        showInForm(was.list);
        setTyped(was.typed);
      },
    });
  };
  const countText = (n: number) => (n === 1 ? t('{count} to-do', { count: n }) : t('{count} to-dos', { count: n }));
  const detailsText = [formCategory !== 'other' ? categoryLabel[formCategory] : null, formDescription.trim() || null].filter(Boolean).join(' · ');
  const nameInput = (
    <PillField
      ref={nameField}
      label={t('List name')}
      value={formName}
      autoFocus={!editingId}
      onChange={(e) => setFormName(e.target.value)}
      placeholder={t('Festival preparation')}
      error={missing === 'name' ? t('Give the list a name.') : undefined}
    />
  );

  return (
    <motion.div
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
      className="bw-pane-hub fixed inset-0 z-[70] bg-background text-foreground flex flex-col overflow-y-auto"
      style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
    >
      <ScreenHeader
        sticky
        onBack={onBack}
        overline={t('Ready for every gig')}
        title={t('To-do lists')}
        actions={
          <>
            <AcademyHelpButton article="todo-and-task-templates" />
            {canEdit && <IconButton label={t('New to-do list')} variant="filled" icon={<Plus />} onClick={openCreate} />}
          </>
        }
      />

      <div className="flex-1 flex flex-col gap-4 px-4 pt-4 max-w-2xl mx-auto w-full" style={{ paddingBottom: 'calc(var(--safe-bottom) + 40px)' }}>
        {templates.length > 6 && <SearchField value={searchQuery} onChange={setSearchQuery} label={t('Search to-do lists')} placeholder={t('Search to-do lists…')} />}

        {listError && <FormError>{listError}</FormError>}
        <SavedCopyLine savedAt={savedAt} />

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        ) : loadError ? (
          <Card className="items-center text-center py-10 gap-4" role="alert">
            <LayoutTemplate className="w-10 h-10 text-muted-foreground" />
            <div className="flex flex-col gap-1">
              <h2 className="bw-h3">{t("Couldn't load the to-do lists")}</h2>
              <p className="bw-body-sm text-muted-foreground max-w-xs [overflow-wrap:anywhere]">{loadError}</p>
            </div>
            <PillButton size="md" fullWidth={false} icon={<RefreshCw className="w-4 h-4" />} onClick={loadTemplates}>
              {t('Try again')}
            </PillButton>
          </Card>
        ) : filteredTemplates.length === 0 ? (
          <Card className="items-center text-center py-10 gap-4">
            <LayoutTemplate className="w-10 h-10 text-muted-foreground" />
            <div className="flex flex-col gap-1">
              <h2 className="bw-h3">{searchQuery ? t('No matches') : t('No to-do lists yet')}</h2>
              <p className="bw-body-sm text-muted-foreground max-w-xs">
                {searchQuery
                  ? t('Try another name or description.')
                  : canEdit
                    ? t('Write once what every gig needs, then add it to a gig in one tap.')
                    : // A-10: a member can't create lists; say who does.
                      t('Your band’s checklists show here once an admin adds them.')}
              </p>
            </div>
            {!searchQuery && canEdit && (
              <div className="flex flex-wrap justify-center gap-2">
                <PillButton size="md" fullWidth={false} icon={<Plus className="w-4 h-4" />} onClick={openCreate}>
                  {t('New to-do list')}
                </PillButton>
                <PillButton
                  size="md"
                  variant="outline"
                  fullWidth={false}
                  icon={<Sparkles className="w-4 h-4" />}
                  loading={seeding}
                  onClick={handleAddStarters}
                >
                  {t('Add starter lists')}
                </PillButton>
              </div>
            )}
          </Card>
        ) : (
          <ul className="flex flex-col gap-4">
            {filteredTemplates.map((template, index) => {
              const summary = [template.is_default ? t('Default list') : null, countText(template.tasks.length), template.tasks.map((task) => task.title).join(', ')]
                .filter(Boolean)
                .join(' · ');
              return (
                <motion.li
                  key={template.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(index * 0.03, 0.3) }}
                  className="relative"
                >
                  <Card className="relative">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => (canEdit && !template.is_default ? handleEdit(template) : setSelectedTemplate(template))}
                        className="flex-1 min-w-0 min-h-11 text-left flex flex-col gap-1.5 after:absolute after:inset-0 after:rounded-[24px] after:content-['']"
                      >
                        <h3 className="bw-h3 text-foreground [overflow-wrap:anywhere]">{template.name}</h3>
                        <p className="bw-body-sm text-muted-foreground line-clamp-2">{summary}</p>
                      </button>
                      {canEdit && <button
                        type="button"
                        onClick={() => setMenuOpenId(menuOpenId === template.id ? null : template.id)}
                        aria-label={t('Actions for {name}', { name: template.name })}
                        aria-expanded={menuOpenId === template.id}
                        disabled={busyId === template.id}
                        className="relative z-10 -mr-3 w-11 h-11 flex items-center justify-center shrink-0 self-start text-foreground"
                      >
                        {busyId === template.id ? (
                          <Loader2 className="w-[18px] h-[18px] animate-spin" />
                        ) : (
                          <MoreHorizontal className="w-[18px] h-[18px]" />
                        )}
                      </button>}
                    </div>
                  </Card>

                  <AnimatePresence>
                    {menuOpenId === template.id && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="absolute right-3 top-11 z-20 min-w-[168px] p-1 rounded-[16px] bg-popover text-popover-foreground shadow-lg border border-border origin-top-right"
                        role="menu"
                      >
                        {[
                          { label: t('Use on a gig'), icon: <CheckSquare className="w-4 h-4" />, run: () => { setMenuOpenId(null); setUsingTemplate(template); } },
                          // A default list stays as it is: changes go on a copy (240).
                          ...(template.is_default
                            ? [{ label: t('Edit a copy'), icon: <Edit2 className="w-4 h-4" />, run: () => { setMenuOpenId(null); void handleEditCopy(template); } }]
                            : [
                                { label: t('Edit'), icon: <Edit2 className="w-4 h-4" />, run: () => handleEdit(template) },
                                { label: t('Duplicate'), icon: <Copy className="w-4 h-4" />, run: () => handleDuplicate(template) },
                                { label: t('Delete'), icon: <Trash2 className="w-4 h-4" />, run: () => handleDelete(template), danger: true },
                              ]),
                        ].map((item) => (
                          <button
                            key={item.label}
                            type="button"
                            role="menuitem"
                            onClick={item.run}
                            className={cn(
                              'w-full h-11 px-3 flex items-center gap-3 rounded-[12px] bw-body-sm font-medium text-left hover:bg-foreground/[0.06]',
                              'danger' in item && item.danger ? 'text-destructive' : 'text-foreground',
                            )}
                          >
                            {item.icon}
                            {item.label}
                          </button>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Template details (Figma Sheet, Style=Dark) */}
      {/* Portal: inside this screen (its own z-70 layer, a scroller) the sheet
          sat under other layers and iOS gave its X and drag no touches. */}
      <BwSheet
        open={!!selectedTemplate}
        onClose={() => setSelectedTemplate(null)}
        portal
        zIndex={110}
        overline={t('To-do list')}
        title={selectedTemplate?.name ?? ''}
        footer={
          canEdit && selectedTemplate ? (
            <div className="flex flex-col gap-2">
              {copyError && <FormError>{copyError}</FormError>}
              <PillButton icon={<CheckSquare className="w-[18px] h-[18px]" />} onClick={handleUseTemplate}>
                {t('Use on a gig')}
              </PillButton>
              {selectedTemplate.is_default && (
                <PillButton
                  variant="outline"
                  icon={<Edit2 className="w-[18px] h-[18px]" />}
                  loading={busyId === selectedTemplate.id}
                  onClick={() => void handleEditCopy(selectedTemplate)}
                >
                  {t('Edit a copy')}
                </PillButton>
              )}
            </div>
          ) : undefined
        }
      >
        {selectedTemplate && (
          <div className="flex flex-col gap-4">
            {selectedTemplate.is_default && (
              <div className="flex">
                <Tag variant="solid">{t('Default list')}</Tag>
              </div>
            )}
            {selectedTemplate.description && <p className="bw-body-md text-sheet-foreground/80">{selectedTemplate.description}</p>}
            {/* What can be done with it, and by whom (240): members otherwise saw no button and no reason. */}
            {(selectedTemplate.is_default || !canEdit) && (
              <p className="bw-body-sm text-sheet-foreground/80">
                {selectedTemplate.is_default ? t('Admins add lists to gigs. Default lists can’t be deleted.') : t('Admins add lists to gigs.')}
              </p>
            )}
            <p className="bw-label-sm text-sheet-foreground/85">{countText(selectedTemplate.tasks.length)}</p>
            <ol className="flex flex-col gap-2">
              {selectedTemplate.tasks.map((task, i) => {
                const due = formatDueOffset(task.dueOffset);
                const who = taskPeopleNames(task.who ?? [], people, { id: userId, label: t('You') });
                return (
                  <li key={task.id} className="flex items-center gap-3 p-4 rounded-[16px] bg-sheet-foreground/[0.08]">
                    <span className="w-8 h-8 rounded-full border-[1.5px] border-sheet-foreground/40 flex items-center justify-center bw-label-sm shrink-0">
                      {i + 1}
                    </span>
                    <div className="flex-1 min-w-0 flex flex-col gap-1">
                      <p className="bw-body-lg [overflow-wrap:anywhere]">{task.title}</p>
                      {(due || who || task.required) && (
                        <div className="flex items-center gap-2 flex-wrap">
                          {due && (
                            <span className="bw-body-sm text-sheet-foreground/70 inline-flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5" />
                              {due}
                            </span>
                          )}
                          {who && <span className="bw-body-sm text-sheet-foreground/70 [overflow-wrap:anywhere]">{who}</span>}
                          {task.required && <Tag variant="accent">{t('Required')}</Tag>}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </BwSheet>

      {/* Create template — full screen */}
      {/* On <body>, not inside the list-column hub, which clips fixed layers. */}
      {createPortal(
      <AnimatePresence>
        {showCreateModal && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ type: 'tween', duration: 0.25 }}
            className="bw-pane-detail bw-fold-form fixed inset-0 z-[100] flex flex-col bg-background text-foreground"
          >
            <div className="flex flex-col shrink-0">
              <ScreenHeader
                pane
                onBack={closeForm}
                overline={t('To-do lists')}
                title={editingId ? t('Edit to-do list') : t('New to-do list')}
                titleSize="h1"
              />
              {/* Half open as a laptop: the name on the upper half, the to-dos under the fold. */}
              {laptop && <fieldset disabled={refused} className="px-4 pt-4 max-w-xl mx-auto w-full">{nameInput}</fieldset>}
            </div>

            <div className="flex-1 overflow-y-auto px-4 pt-6 pb-8 max-w-xl mx-auto w-full flex flex-col gap-6">
              {resumed && !refused && (
                <div role="status" className="rounded-2xl border border-border bg-muted/40 p-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="bw-body-md min-w-0">{t('Continuing your draft from {date}', { date: dateName(new Date(resumed), { day: 'numeric', month: 'short' }) })}</p>
                  <PillButton size="sm" variant="outline" fullWidth={false} onClick={startOver}>
                    {t('Start over')}
                  </PillButton>
                </div>
              )}
              <fieldset disabled={refused} className="contents">
              {!laptop && nameInput}
              <section className="flex flex-col gap-3">
                <h2 className="bw-label-sm text-muted-foreground">{t('To-dos')}</h2>
                <TodoEditor
                  key={formNo}
                  rows={formTasks.map((task) => ({ id: task.id, title: task.title, who: task.who ?? [], offset: task.dueOffset ?? null, required: task.required }))}
                  people={people}
                  meId={userId}
                  disabled={refused}
                  text={typed}
                  onText={setTyped}
                  liveTitles
                  hint={t('What has to be done, who does it and by when.')}
                  onAdd={(titles) => {
                    const add = titles.map((title): TaskItem => ({ id: newUuid(), title, required: false }));
                    setFormTasks((prev) => [...prev, ...add]);
                    return add.map((task) => task.id);
                  }}
                  onChange={(id, patch) =>
                    setFormTasks((prev) =>
                      prev.map((task) => {
                        if (task.id !== id) return task;
                        const { offset, due: _due, dueTouched, ...next } = patchedFormTodo<TaskItem & { offset?: number | null; due?: string | null; dueTouched?: boolean }>(task, patch);
                        return dueTouched ? { ...next, dueOffset: offset ?? undefined } : next;
                      }),
                    )
                  }
                  onRemove={removeTodo}
                  onMove={(from, to) =>
                    setFormTasks((prev) => {
                      const next = [...prev];
                      const [moved] = next.splice(from, 1);
                      if (moved) next.splice(to, 0, moved);
                      return next;
                    })
                  }
                />
                {missing === 'todos' && <FormError>{t('Add at least one to-do.')}</FormError>}
              </section>

              <section className="rounded-[24px] bg-card">
                <button
                  type="button"
                  aria-expanded={showDetails}
                  onClick={() => setShowDetails((v) => !v)}
                  className="w-full min-h-[56px] px-4 py-2 rounded-[24px] flex items-center gap-3 text-left"
                >
                  <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                    <span className="bw-body-md">{t('Details')}</span>
                    <span className="bw-label-xs text-muted-foreground line-clamp-2 [overflow-wrap:anywhere]">{detailsText || t('Description, kind of event')}</span>
                  </span>
                  <ChevronDown aria-hidden className={cn('w-5 h-5 shrink-0 transition-transform motion-reduce:transition-none', showDetails && 'rotate-180')} />
                </button>
                {showDetails && (
                  <div className="px-4 pt-2 pb-4 flex flex-col gap-4">
                    <PillField label={t('Description')} value={formDescription} onChange={(e) => setFormDescription(e.target.value)} placeholder={t('Gear packing and stage protocol')} />
                    <div className="flex flex-col gap-2" role="group" aria-label={t('Kind of event')}>
                      <span className="bw-label-sm text-muted-foreground" aria-hidden>{t('Kind of event')}</span>
                      <div className="flex flex-wrap gap-2">
                        {KINDS.map((cat) => (
                          <Selector key={cat} size="md" selected={formCategory === cat} onClick={() => setFormCategory(cat)}>
                            {categoryLabel[cat]}
                          </Selector>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </section>
              </fieldset>
            </div>

            <div className="shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
              <div className="max-w-xl mx-auto w-full flex flex-col gap-2">
                <SaveStatus save={persist} />
                {!refused &&
                  (saved && !formDirty ? (
                    <PillButton
                      icon={<CheckSquare className="w-[18px] h-[18px]" />}
                      onClick={() => {
                        closeFormNow();
                        setUsingTemplate(saved);
                      }}
                    >
                      {t('Use on a gig')}
                    </PillButton>
                  ) : (
                    <PillButton onClick={handleSaveTemplate} loading={saving}>
                      {editingId ? t('Save changes') : t('Save list')}
                    </PillButton>
                  ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body,
      )}
      {guard.sheet}

      <UseTemplateSheet
        open={!!usingTemplate}
        onClose={() => setUsingTemplate(null)}
        template={usingTemplate}
        events={events}
        userId={userId}
        bandId={bandId}
        people={people}
        onNew={(kind) => {
          const tpl = usingTemplate;
          setUsingTemplate(null);
          if (tpl) onUseTemplate?.(tpl, kind);
        }}
        onAdded={(message, undo) => {
          setUsingTemplate(null);
          onNotify?.(message, undo);
        }}
      />

    </motion.div>
  );
};

export default TaskTemplatesView;