export const PROJECT_NAME_LIMIT = 80;
export const TASK_TEXT_LIMIT = 300;

export function stateFromRecords(records) {
  const entries = Object.entries(records).sort(([, a], [, b]) =>
    a.time - b.time || a.tie.localeCompare(b.tie, "en"));
  const projects = new Map();
  for (const [key, record] of entries) {
    if (!key.startsWith("project:") || !record.value) continue;
    const id = key.slice("project:".length);
    projects.set(id, { id, name: records[`name:${id}`]?.value ?? record.value, tasks: [], sections: [] });
  }
  for (const [key, record] of entries) {
    if (!key.startsWith("section:") || !record.value) continue;
    const id = key.slice("section:".length);
    projects.get(record.value.projectId)?.sections.push({
      id, name: records[`sectionName:${id}`]?.value ?? record.value.name,
      order: records[`sectionOrder:${id}`]?.value ?? record.time,
      collapsed: records[`sectionFold:${id}`]?.value === true,
    });
  }
  for (const project of projects.values()) project.sections.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  for (const [key, record] of entries) {
    if (!key.startsWith("task:") || !record.value) continue;
    const id = key.slice("task:".length);
    const { projectId, text } = record.value;
    const completedAt = records[`done:${id}`]?.value ?? null;
    const project = projects.get(projectId);
    const target = records[`taskSection:${id}`] ? records[`taskSection:${id}`].value : record.value.sectionId;
    project?.tasks.push({
      sectionId: project.sections.some((section) => section.id === target) ? target : null,
      id, text: records[`text:${id}`]?.value ?? text,
      completed: completedAt !== null, completedAt, memo: records[`taskMemo:${id}`]?.value ?? null,
    });
  }
  const selected = records.active?.value;
  return {
    projects: [...projects.values()],
    activeProjectId: projects.has(selected) ? selected : projects.keys().next().value ?? null,
    hideCompleted: records.hide?.value ?? false,
    theme: records.theme?.value ?? null,
  };
}

export function createProjectStore(state = stateFromRecords({}), save = () => {}) {
  return {
    snapshot() {
      return state;
    },
    listProjects() {
      return state.projects;
    },
    activeProject() {
      return state.projects.find((project) => project.id === state.activeProjectId);
    },
    selectProject(id) {
      state.activeProjectId = id;
      save({ active: id });
    },
    setHideCompleted(hidden) {
      state.hideCompleted = hidden;
      save({ hide: hidden });
    },
    setTheme(theme) {
      state.theme = theme;
      save({ theme });
    },
    addProject(name) {
      const project = { id: crypto.randomUUID(), name, tasks: [], sections: [] };
      state.projects.push(project);
      state.activeProjectId = project.id;
      save({ [`project:${project.id}`]: name, active: project.id });
    },
    renameProject(name) {
      const project = this.activeProject();
      project.name = name;
      save({ [`name:${project.id}`]: name });
    },
    deleteProject() {
      const project = this.activeProject();
      const index = state.projects.indexOf(project);
      state.projects.splice(index, 1);
      state.activeProjectId = (state.projects[index] ?? state.projects[index - 1])?.id ?? null;
      const changes = { [`project:${project.id}`]: null, active: state.activeProjectId };
      for (const task of project.tasks) changes[`task:${task.id}`] = null;
      for (const section of project.sections) changes[`section:${section.id}`] = null;
      save(changes);
    },
    addSection(name) {
      const project = this.activeProject();
      const id = crypto.randomUUID();
      const order = Math.max(Date.now(), (project.sections.at(-1)?.order ?? 0) + 1);
      project.sections.push({ id, name, order, collapsed: false });
      save({ [`section:${id}`]: { projectId: project.id, name }, [`sectionOrder:${id}`]: order });
    },
    updateSection(id, field, value) {
      const section = this.activeProject().sections.find((item) => item.id === id);
      if (!section) return;
      section[field] = value;
      save({ [`${field === "name" ? "sectionName" : "sectionFold"}:${id}`]: value });
    },
    moveSection(id, offset) {
      const { sections } = this.activeProject();
      const index = sections.findIndex((item) => item.id === id);
      const other = index + offset;
      if (index < 0 || !sections[other]) return;
      [sections[index], sections[other]] = [sections[other], sections[index]];
      const start = Math.min(index, other);
      const first = sections[start];
      const second = sections[start + 1];
      const changes = {};
      // Normalize ranks together when two devices have assigned equal ranks.
      if (first.order === second.order) {
        sections.forEach((section, rank) => {
          section.order = rank;
          changes[`sectionOrder:${section.id}`] = rank;
        });
      } else {
        [first.order, second.order] = [second.order, first.order];
        changes[`sectionOrder:${first.id}`] = first.order;
        changes[`sectionOrder:${second.id}`] = second.order;
      }
      save(changes);
    },
    deleteSection(id, deleteTasks) {
      const project = this.activeProject();
      project.sections = project.sections.filter((section) => section.id !== id);
      const changes = { [`section:${id}`]: null };
      project.tasks = project.tasks.filter((task) => {
        if (task.sectionId !== id) return true;
        if (deleteTasks) changes[`task:${task.id}`] = null;
        else task.sectionId = null;
        return !deleteTasks;
      });
      save(changes);
    },
    moveTask(id, sectionId) {
      const task = this.activeProject().tasks.find((item) => item.id === id);
      if (!task) return;
      task.sectionId = sectionId;
      save({ [`taskSection:${id}`]: sectionId });
    },
    addTask(text, sectionId = null) {
      const project = this.activeProject();
      const task = { id: crypto.randomUUID(), text, sectionId, completed: false, completedAt: null, memo: null };
      project.tasks.push(task);
      save({ [`task:${task.id}`]: { projectId: project.id, text, ...(sectionId ? { sectionId } : {}) } });
    },
    updateTask(id, changes) {
      const task = this.activeProject().tasks.find((item) => item.id === id);
      if (!task) return;
      if ("memo" in changes) {
        task.memo = changes.memo;
        save({ [`taskMemo:${id}`]: task.memo });
      }
      if ("text" in changes) {
        task.text = changes.text;
        save({ [`text:${id}`]: task.text });
      }
      if ("completed" in changes && task.completed !== changes.completed) {
        task.completed = changes.completed;
        task.completedAt = task.completed ? new Date().toISOString() : null;
        save({ [`done:${id}`]: task.completedAt });
      }
    },
    deleteTask(id) {
      const project = this.activeProject();
      project.tasks = project.tasks.filter((task) => task.id !== id);
      save({ [`task:${id}`]: null });
    },
    progress() {
      const { tasks } = this.activeProject();
      const total = tasks.length;
      const completed = tasks.filter((task) => task.completed).length;
      const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
      return { total, completed, percent };
    },
  };
}
